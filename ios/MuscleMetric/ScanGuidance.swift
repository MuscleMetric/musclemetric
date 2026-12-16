/// The apparent distance between left and right joints shrinks on a quarter
/// turn. Use fractions of body height so stepping closer cannot fake a turn.
struct ScanPose {
  enum View { case broad, profile, uncertain }
  let shoulders: Double?
  let hips: Double?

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

/// Keep the original acceptance rules and expose why a site was excluded.
/// Distances stay in metres until the Testing screen formats them.
struct ScanReading {
  let samples: Int
  let median: Double?
  let spread: Double?

  init(_ values: [Double]) {
    let sorted = values.sorted()
    samples = sorted.count
    median = sorted.isEmpty ? nil : sorted[sorted.count / 2]
    if let low = sorted.first, let high = sorted.last, sorted.count >= 2 {
      spread = high - low
    } else {
      spread = nil
    }
  }

  var accepted: Double? {
    guard samples >= 4, let range = spread, range <= 0.025 else { return nil }
    return median
  }

  var details: [String: Any] {
    var result: [String: Any] = ["samples": samples]
    if let value = median { result["median"] = value }
    if let range = spread { result["spread"] = range }
    if accepted == nil { result["reason"] = samples < 4 ? "insufficient" : "unstable" }
    return result
  }
}
