import Foundation

enum ScanMode: String {
  case baseline = "baseline-v1"
  case breathing = "breathing-v1"
  case sections = "sections-v1"
  case combined = "combined-v1"

  var usesBreath: Bool { self == .breathing || self == .combined }
  var usesSections: Bool { self == .sections || self == .combined }
}

/// Frame times come from ARFrame.timestamp, never the completion time of Vision work.
/// A side silhouette measures abdominal depth. Broad views supply a stability check
/// only, since their projected width need not fall during normal expiration.
struct BreathCycle {
  struct Point {
    let time: Double
    let width: Double
  }
  struct Window {
    let start: Double
    let observedFall: Bool
    let drop: Double
    let duration: Double
    let count: Int
    let exhaleSeconds: Double
  }
  enum Event {
    case waiting, breatheOut, retry
    case capture(Window)
  }

  let side: Bool
  let started: Double
  private(set) var exhale: Double?
  private(set) var points: [Point] = []
  private var lastMissing: Double = -.infinity

  init(side: Bool, started: Double) {
    self.side = side
    self.started = started
  }

  mutating func add(time: Double, width: Double?, speaking: Bool) -> Event {
    guard time >= started, time > max(lastMissing, points.last?.time ?? -.infinity) else { return .waiting }
    if time - started > 9 { return .retry }
    if let width = width, width.isFinite, width > 0 {
      points.append(Point(time: time, width: width))
    } else {
      // A missing waist must break the stable window.
      lastMissing = time
    }
    guard let cue = exhale else {
      if !speaking, time - started >= 1.9 {
        exhale = time
        return .breatheOut
      }
      return .waiting
    }
    let elapsed = time - cue
    if elapsed > 5 { return .retry }
    // Still cue a gentle exhale on time if the measurement drops out.
    guard lastMissing < time, !speaking, elapsed >= 1.9 else { return .waiting }

    // A sustained, nearly level tail is more reliable than picking the smallest
    // width in a breath. Do not join samples across a stalled camera.
    let tail = points.filter { $0.time > lastMissing && $0.time >= max(cue + 0.85, time - 1.25) }
    guard tail.count >= 4, let first = tail.first, time - first.time >= 0.75,
          zip(tail, tail.dropFirst()).allSatisfy({ $1.time - $0.time <= 0.42 }) else { return .waiting }
    let widths = tail.map { $0.width }
    let sorted = widths.sorted()
    let third = max(2, widths.count / 3)
    let drift = abs(median(Array(widths.suffix(third))) - median(Array(widths.prefix(third))))
    guard sorted[sorted.count - 1] - sorted[0] <= 0.012, drift <= 0.0035 else { return .waiting }

    // Use sustained widths around the cue, never a single high sample. Require
    // a quiet, longer post-cue interval if there was no resolvable excursion.
    let peak = points.filter { $0.time >= cue - 1.1 && $0.time <= cue + 0.65 }
    let before = peak.map { $0.width }
    let drop = before.count >= 3 ? median(before) - median(widths) : 0
    let observed = side && drop >= 0.004
    if !observed {
      guard elapsed >= 2.7 else { return .waiting }
      if side {
        guard before.count >= 3, drop > -0.004 else { return .waiting }
        let recent = points.filter { $0.time > lastMissing && $0.time >= time - 1.65 }
        guard let start = recent.first, time - start.time >= 1.35,
              zip(recent, recent.dropFirst()).allSatisfy({ $1.time - $0.time <= 0.42 }),
              abs(median(Array(recent.prefix(third)).map { $0.width }) - median(widths)) <= 0.004 else {
          return .waiting
        }
      }
    }
    return .capture(Window(start: first.time, observedFall: observed, drop: drop,
                           duration: time - first.time, count: widths.count, exhaleSeconds: elapsed))
  }

  private func median(_ values: [Double]) -> Double {
    let ordered = values.sorted()
    return (ordered[(ordered.count - 1) / 2] + ordered[ordered.count / 2]) / 2
  }
}

enum ScanSite: String, CaseIterable {
  case waist, hip
  func level(_ levels: ScanLevels) -> Double { self == .waist ? levels.waist : levels.hip }
}

/// All views share one front-calibrated grid. Select a common plane only after
/// all four holds, so that width and depth always describe the same level.
enum TorsoSections {
  static let centre = 12
  static let indices = 0...(2 * centre)
  static func step(_ levels: ScanLevels) -> Double {
    // Anchor separation is 0.36 shoulder-to-pelvis lengths. Search ±10%
    // of a torso length around each anchor, never the whole silhouette.
    (levels.hip - levels.waist) / (0.36 * 10 * Double(centre))
  }

  static func grid(site: ScanSite, levels: ScanLevels, maskSpan: Int) -> [Double] {
    let spacing = step(levels)
    let grid = indices.map { site.level(levels) + Double($0 - centre) * spacing }
    // Low resolution can map adjacent levels to the same mask row. Avoid
    // treating a handful of duplicated chords as a supported contour.
    let distinct = Set(grid.map { Int($0 * Double(maskSpan)) })
    return distinct.count >= 9 ? grid : []
  }

  /// One temporal reading per candidate level. Missing rows stay missing.
  /// The original centre chord is also retained for a paired comparison.
  typealias Profile = [ScanReading?]
  static func aggregate(_ frames: [[Double?]]) -> Profile {
    indices.map { i -> ScanReading? in
      let reading = ScanReading(frames.compactMap { $0.indices.contains(i) ? $0[i] : nil })
      guard reading.accepted != nil, reading.samples - reading.discarded >= (3 * frames.count + 4) / 5 else { return nil }
      return reading
    }
  }

  struct Choice {
    let index: Int
    let reason: String
    let supported: Int
  }

  static func choose(_ site: ScanSite, profiles: [Profile]) -> Choice {
    let values = indices.map { i -> Double? in
      let widths = profiles.compactMap { $0.indices.contains(i) ? $0[i]?.accepted : nil }
      guard widths.count == 4, profiles.count == 4 else { return nil }
      for pair in 0...1 {
        let a = widths[pair], b = widths[pair + 2]
        guard 200 * abs(a - b) / (a + b) <= 10 + 1e-10 else { return nil }
      }
      let a = (widths[0] + widths[2]) / 4
      let b = (widths[1] + widths[3]) / 4
      return Double.pi * (3 * (a + b) - ((3 * a + b) * (a + 3 * b)).squareRoot())
    }
    let supported = values.compactMap { $0 }.count
    func anchor(_ reason: String) -> Choice { Choice(index: centre, reason: reason, supported: supported) }
    guard supported >= 15, let original = values[centre] else { return anchor("limitedCoverage") }

    // A five-level median suppresses isolated segmentation errors. Require a
    // supported neighbourhood on both sides. Never promote a single spike,
    // an arm joined to the silhouette, or a cutoff at the end of the search.
    var candidates: [(index: Int, girth: Double)] = []
    for i in 2..<(values.count - 2) {
      let local = values[(i-2)...(i+2)].compactMap { $0 }.sorted()
      guard let value = values[i], local.count >= 4, values[i-1] != nil, values[i+1] != nil else { continue }
      let smooth = (local[(local.count-1)/2] + local[local.count/2]) / 2
      guard abs(value - smooth) <= 0.008, local[local.count-1] - local[0] <= 0.035 else { continue }
      candidates.append((i, smooth))
    }
    guard candidates.count >= 9, let middle = candidates.first(where: { $0.index == centre }) else {
      return anchor("limitedCoverage")
    }
    let direction = site == .waist ? -1.0 : 1.0
    guard let best = candidates.map({ direction * $0.girth }).max(),
          best - direction * middle.girth >= 0.006 else { return anchor("flat") }

    // Require a supported turn in the contour on both flanks. Near ties
    // favour the starting line. A disconnected dip can be an occlusion.
    let plateau = candidates.filter { best - direction * $0.girth <= 0.003 }
    guard let first = plateau.first, let last = plateau.last,
          let left = candidates.last(where: { $0.index < first.index && best - direction * $0.girth >= 0.005 }),
          let right = candidates.first(where: { $0.index > last.index && best - direction * $0.girth >= 0.005 })
    else { return anchor("boundary") }
    let span = min(centre, left.index)...max(centre, right.index)
    guard values[span].allSatisfy({ $0 != nil }),
          zip(plateau, plateau.dropFirst()).allSatisfy({ $1.index - $0.index <= 2 }) else {
      return anchor("limitedCoverage")
    }
    guard let chosen = plateau.min(by: { abs($0.index - centre) < abs($1.index - centre) }),
          let actual = values[chosen.index],
          direction * (actual - original) >= 0.003 else { return anchor("flat") }
    return Choice(index: chosen.index, reason: "profile", supported: supported)
  }
}

extension ScanLevels {
  /// Ignore an isolated bad joint detection while checking both sites on
  /// the same set of front frames. Reject a moving or split calibration.
  static func stableAnchors(_ frames: [ScanLevels]) -> ScanLevels? {
    guard frames.count == 7 else { return nil }
    let w = frames.map { $0.waist }.sorted()[3]
    let h = frames.map { $0.hip }.sorted()[3]
    let core = frames.filter { abs($0.waist - w) <= 0.009 && abs($0.hip - h) <= 0.009 }
    guard core.count >= 5 else { return nil }
    return consensus(core)
  }
}

/// Store each site's profile from the same attempt as the accepted centre
/// reading. This matters when only the back hip needs a second hold.
struct SectionHold {
  private var profiles: [ScanSite: TorsoSections.Profile] = [:]

  mutating func retain(_ site: ScanSite, frames: [[Double?]]) {
    guard profiles[site] == nil else { return }
    profiles[site] = TorsoSections.aggregate(frames)
  }

  static func resolve(holds: [SectionHold], anchors: ScanLevels, rows: inout [[String: Any]]) {
    guard rows.count == 4, holds.count == 4 else { return }
    let step = TorsoSections.step(anchors)
    for site in ScanSite.allCases {
      let key = site.rawValue
      let profiles = holds.map { $0.profiles[site] ?? [] }
      let choice = TorsoSections.choose(site, profiles: profiles)
      let offset = choice.index - TorsoSections.centre
      for i in rows.indices {
        var levels = rows[i]["levels"] as? [String: Double] ?? [:]
        var readings = rows[i]["readings"] as? [String: [String: Any]] ?? [:]
        var sections = rows[i]["sections"] as? [String: [String: Any]] ?? [:]
        let profile = profiles[i]
        // Millimetres are just a compact diagnostic. Selection and final
        // dimensions use the unrounded readings in metres.
        let trace: [Any] = profile.map { reading in
          if let width = reading?.accepted { return Int((width * 1000).rounded()) }
          return NSNull()
        }
        sections[key] = [
          "anchorLevel": site.level(anchors), "step": step, "offset": offset,
          "anchorMetres": rows[i][key] ?? NSNull(), "profileMm": trace,
          "supported": choice.supported, "reason": choice.reason
        ]
        if offset != 0, let reading = profile[choice.index], let width = reading.accepted {
          levels[key] = site.level(anchors) + Double(offset) * step
          readings[key] = reading.details
          rows[i][key] = width
        }
        rows[i]["levels"] = levels
        rows[i]["readings"] = readings
        rows[i]["sections"] = sections
      }
    }
  }
}
