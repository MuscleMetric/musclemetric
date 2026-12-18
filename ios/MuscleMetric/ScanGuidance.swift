/// The apparent distance between left and right joints shrinks on a quarter
/// turn. Use fractions of body height so stepping closer cannot fake a turn.
struct ScanPose {
  enum View { case broad, profile, uncertain }
  let shoulders: Double?
  let hips: Double?

  var canCalibrate: Bool {
    guard let shoulders = shoulders, let hips = hips else { return false }
    return shoulders >= 0.156 && hips > 0.066
  }

  var view: View {
    // Provisional demo thresholds. Leave a gap for partial turns and jitter.
    var spans: [Double] = []
    if let shoulders = shoulders { spans.append(shoulders / 0.20) }
    if let hips = hips { spans.append(hips / 0.12) }
    guard !spans.isEmpty else { return .uncertain }
    if spans.allSatisfy({ $0 <= 0.55 }) { return .profile }
    if spans.allSatisfy({ $0 >= 0.78 }) { return .broad }
    return .uncertain
  }

  struct Widths {
    let waist: Double?
    let hip: Double?
  }

  static func classify(_ poses: [ScanPose], widths: Widths, front: Widths?) -> View {
    guard !poses.isEmpty else { return .uncertain }
    let views = poses.map { $0.view }
    let profile = views.filter { $0 == .profile }.count
    let broad = views.filter { $0 == .broad }.count
    if profile > views.count / 2 { return .profile }
    if broad > views.count / 2 { return .broad }
    // The far joints can disappear in profile. Only fall back to stable
    // measurements from the same sites, and never override conflicting votes.
    guard let front = front, profile == 0 || broad == 0 else { return .uncertain }
    var ratios: [Double] = []
    if let w = widths.waist, let f = front.waist, f > 0 { ratios.append(w / f) }
    if let h = widths.hip, let f = front.hip, f > 0 { ratios.append(h / f) }
    guard !ratios.isEmpty else { return .uncertain }
    if broad == 0, ratios.allSatisfy({ $0 < 0.98 }), ratios.contains(where: { $0 <= 0.90 }) {
      return .profile
    }
    if profile == 0, ratios.allSatisfy({ (0.94...1.10).contains($0) }) { return .broad }
    return .uncertain
  }
}

/// Ignore transient errors and give each correction once per view.
struct ScanCorrections {
  private var pending = ""
  private var since = 0.0
  private var spoken = Set<String>()
  private var nextAllowed = 0.0

  mutating func clearPending() { pending = "" }

  mutating func shouldSpeak(_ text: String, at now: Double, busy: Bool, sustained: Bool = false) -> Bool {
    if pending != text { pending = text; since = now }
    guard !busy, now >= nextAllowed, sustained || now - since >= 1.0, !spoken.contains(text) else { return false }
    spoken.insert(text)
    nextAllowed = now + 7
    return true
  }
}

/// Body-relative distances from the crown. Derive these from the front,
/// then keep the same levels when far-side joints disappear during a turn.
struct ScanLevels {
  let waist: Double
  let hip: Double

  static func anchored(shoulder: Double, pelvis: Double) -> ScanLevels? {
    let torso = pelvis - shoulder
    guard (0.10...0.29).contains(shoulder), (0.39...0.56).contains(pelvis),
          (0.20...0.39).contains(torso) else { return nil }
    // Proxies only. Vision does not supply a rib margin or iliac crest.
    return ScanLevels(waist: shoulder + 0.70 * torso, hip: pelvis + 0.06 * torso)
  }

  static func consensus(_ frames: [ScanLevels]) -> ScanLevels? {
    guard frames.count >= 3 else { return nil }
    let waist = frames.map { $0.waist }.sorted()
    let hip = frames.map { $0.hip }.sorted()
    guard waist[waist.count - 1] - waist[0] <= 0.025, hip[hip.count - 1] - hip[0] <= 0.025 else { return nil }
    return ScanLevels(waist: waist[waist.count / 2], hip: hip[hip.count / 2])
  }
}

/// Coordinates are in units of body height. "across" follows the raw
/// sensor y direction. Never trim an arm by guessing a new torso edge.
struct ScanArm {
  struct Point {
    let down: Double
    let across: Double
  }
  let start: Point
  let end: Point

  func crosses(_ level: Double, run: ClosedRange<Double>) -> Bool {
    let minLevel = min(start.down, end.down)
    let maxLevel = max(start.down, end.down)
    let margin = 0.014
    guard level >= minLevel - margin, level <= maxLevel + margin else { return false }
    if maxLevel - minLevel < 0.01 {
      return min(start.across, end.across) <= run.upperBound + margin &&
        max(start.across, end.across) >= run.lowerBound - margin
    }
    let t = min(1.0, max(0.0, (level - start.down) / (end.down - start.down)))
    let centre = start.across + t * (end.across - start.across)
    return centre >= run.lowerBound - margin && centre <= run.upperBound + margin
  }
}

struct ScanReading {
  let sampleMetres: [Double]
  let samples: Int
  let median: Double?
  let spread: Double?
  let discarded: Int
  let rawSpread: Double?

  init(_ values: [Double]) {
    sampleMetres = values.filter { $0.isFinite && $0 > 0 }
    var sorted = sampleMetres.sorted()
    samples = sorted.count
    rawSpread = sorted.count >= 2 ? sorted[sorted.count - 1] - sorted[0] : nil
    // Only remove a single isolated extreme beside a tight cluster. Do
    // not trim drift, two clusters or a sustained asymmetric reading.
    if sorted.count >= 6 {
      let last = sorted.count - 1
      if sorted[1] - sorted[0] > 0.025 && sorted[last] - sorted[1] <= 0.015 {
        sorted.removeFirst()
      } else if sorted[last] - sorted[last - 1] > 0.025 && sorted[last - 1] - sorted[0] <= 0.015 {
        sorted.removeLast()
      }
    }
    discarded = samples - sorted.count
    median = sorted.isEmpty ? nil : sorted[sorted.count / 2]
    spread = sorted.count >= 2 ? sorted[sorted.count - 1] - sorted[0] : nil
  }

  var accepted: Double? {
    guard samples - discarded >= 4, let range = spread, range <= 0.025 else { return nil }
    return median
  }

  var details: [String: Any] {
    var result: [String: Any] = ["sampleMetres": sampleMetres, "samples": samples, "discarded": discarded]
    if let value = median { result["median"] = value }
    if let range = spread { result["spread"] = range }
    if let raw = rawSpread { result["rawSpread"] = raw }
    if accepted == nil { result["reason"] = samples < 4 ? "insufficient" : "unstable" }
    return result
  }
}

struct ScanReview {
  enum Issue: String {
    case arm = "Arm near the measurement line"
    case missing = "Too few samples"
    case unstable = "Unstable width"
    case mismatch = "Opposite widths disagree"
  }

  static func issue(_ reading: ScanReading, opposite: Double?, armFrames: Int) -> Issue? {
    guard let value = reading.accepted else {
      if armFrames >= 2 { return .arm }
      return reading.samples < 4 ? .missing : .unstable
    }
    if let other = opposite, 200 * abs(value - other) / (value + other) > 10 + 1e-10 {
      return .mismatch
    }
    return nil
  }

  private(set) var retries: [String] = []
  private(set) var waist: ScanReading?
  private(set) var hip: ScanReading?

  // Keep the first passing reading per site across attempts at this
  // same pose. Do not replace a good hip when retrying just the waist.
  mutating func check(waist w: ScanReading, hip h: ScanReading, opposite: ScanPose.Widths?,
                      waistBlocked: Int = 0, hipBlocked: Int = 0) -> Issue? {
    let wIssue = Self.issue(w, opposite: opposite?.waist, armFrames: waistBlocked)
    let hIssue = Self.issue(h, opposite: opposite?.hip, armFrames: hipBlocked)
    if waist == nil && wIssue == nil { waist = w }
    if hip == nil && hIssue == nil { hip = h }
    guard retries.count < 2, waist == nil || hip == nil else { return nil }
    let issue = waist == nil ? wIssue : hIssue
    if let issue = issue {
      let site = waist == nil ? "Waist" : "Hips"
      let raw = (waist == nil ? w : h).median
      let width = raw.map { " (\(Int(($0 * 1000).rounded())) mm)" } ?? ""
      retries.append("\(site) · \(issue.rawValue)\(width)")
    }
    return issue
  }
}
