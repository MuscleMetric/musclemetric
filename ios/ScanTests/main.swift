// Run on macOS with swiftc ios/MuscleMetric/ScanGuidance.swift ios/MuscleMetric/ScanExperiment.swift ios/ScanTests/main.swift -o /tmp/scan-tests && /tmp/scan-tests
import Foundation
let square = ScanPose(shoulders: 0.21, hips: 0.12)
let side = ScanPose(shoulders: 0.03, hips: 0.02)
let partial = ScanPose(shoulders: 0.14, hips: 0.09)
let hidden = ScanPose(shoulders: nil, hips: nil)
let front = ScanPose.Widths(waist: 0.32, hip: 0.37)
let narrow = ScanPose.Widths(waist: 0.25, hip: 0.29)
let noJoints = Array(repeating: hidden, count: 5)
let samePose = Array(repeating: square, count: 5)

// A wide outline with raised arms must not veto the joint evidence.
precondition(ScanPose.classify([side, side, square, side, hidden], widths: front, front: front) == .profile)
precondition(ScanPose.classify(samePose, widths: narrow, front: front) == .broad)
precondition(ScanPose(shoulders: nil, hips: 0.03).view == .profile)
precondition(ScanPose.classify(noJoints, widths: narrow, front: front) == .profile)
precondition(ScanPose.classify(noJoints, widths: front, front: front) == .broad)
precondition(ScanPose.classify([partial, partial, side, square, hidden], widths: narrow, front: front) == .uncertain)
precondition(ScanPose.classify(noJoints, widths: .init(waist: nil, hip: 0.24),
                               front: .init(waist: 0.31, hip: nil)) == .uncertain)

var cues = ScanCorrections()
precondition(!cues.shouldSpeak("turn", at: 0, busy: false))
precondition(!cues.shouldSpeak("turn", at: 1, busy: true))
precondition(cues.shouldSpeak("turn", at: 2, busy: false))
for second in [9.0, 16.0, 23.0, 30.0] {
  cues.clearPending()
  precondition(!cues.shouldSpeak("turn", at: second, busy: false, sustained: true))
}
precondition(cues.shouldSpeak("depth", at: 31, busy: false, sustained: true))
precondition(!cues.shouldSpeak("still", at: 32, busy: false, sustained: true))
cues = ScanCorrections()
precondition(cues.shouldSpeak("turn", at: 33, busy: false, sustained: true))
print("Scan guidance checks passed")

let stable = ScanReading([0.32, 0.31, 0.30, 0.31])
precondition(stable.accepted == 0.31 && stable.details["reason"] == nil)
let variable = ScanReading([0.32, 0.31, 0.28, 0.32])
precondition(variable.accepted == nil && variable.details["reason"] as? String == "unstable")
precondition(variable.details["median"] as? Double == 0.32)
precondition(abs((variable.spread ?? 0) - 0.04) < 0.000001)
let few = ScanReading([0.25, 0.26, 0.25])
precondition(few.accepted == nil && few.details["reason"] as? String == "insufficient")
let absent = ScanReading([])
precondition(absent.accepted == nil && absent.details["median"] == nil && absent.spread == nil)
print("Scan reading checks passed")

// Front calibration is required. Far-side joints need not be visible
// once the levels have been locked to the person's proportions.
precondition(square.canCalibrate && !side.canCalibrate && !hidden.canCalibrate)
precondition(ScanLevels.anchored(shoulder: 0.40, pelvis: 0.20) == nil)
let levels = ScanLevels.anchored(shoulder: 0.18, pelvis: 0.46)!
let shifted = ScanLevels.anchored(shoulder: 0.20, pelvis: 0.50)!
precondition(levels.waist < levels.hip && levels.hip < shifted.hip)
precondition(ScanLevels.consensus([levels, levels]) == nil)
precondition(ScanLevels.consensus([levels, shifted, levels]) == nil)
precondition(ScanLevels.consensus([levels, levels, levels])?.waist == levels.waist)

let forearm = ScanArm(start: .init(down: 0.34, across: 0.2), end: .init(down: 0.49, across: 0.25))
precondition(forearm.crosses(0.40, run: 0.19...0.43))
precondition(!forearm.crosses(0.40, run: 0.27...0.43))
precondition(!forearm.crosses(0.53, run: 0.19...0.43))
let horizontal = ScanArm(start: .init(down: 0.25, across: 0.2), end: .init(down: 0.25, across: 0.35))
precondition(horizontal.crosses(0.25, run: 0.25...0.3))
precondition(!horizontal.crosses(0.40, run: 0.25...0.3))

for spike in [0.22, 0.38] {
  let cleaned = ScanReading([0.30, 0.301, 0.30, 0.299, 0.30, spike])
  precondition(cleaned.accepted == 0.30 && cleaned.discarded == 1)
  precondition((cleaned.rawSpread ?? 0) > 0.07 && (cleaned.spread ?? 1) < 0.003)
}
precondition(ScanReading([0.30, 0.30, 0.30, 0.30, 0.38]).accepted == nil)
precondition(ScanReading([0.30, 0.30, 0.30, 0.30, 0.38, 0.38]).accepted == nil)
precondition(ScanReading([0.30, 0.31, 0.32, 0.33, 0.34, 0.35]).accepted == nil)

func constantWidth(_ metres: Double) -> ScanReading {
  ScanReading(Array(repeating: metres, count: 7))
}

// Synthetic holds for a matched pair, an unstable back and a stable but over-wide back.
let passingHip = constantWidth(0.35)
let opposite = ScanPose.Widths(waist: 0.308, hip: 0.33)
var first = ScanReview()
precondition(first.check(waist: constantWidth(0.31), hip: constantWidth(0.37),
                         opposite: .init(waist: 0.312, hip: 0.34)) == nil)
var second = ScanReview()
let drifting = ScanReading([0.347, 0.354, 0.355, 0.357, 0.361, 0.363, 0.370, 0.374])
precondition(second.check(waist: drifting, hip: constantWidth(0.34),
                          opposite: .init(waist: 0.308, hip: 0.33)) == .unstable)
precondition(second.check(waist: constantWidth(0.304), hip: absent, opposite: opposite) == nil)
precondition(second.hip?.accepted == 0.34 && second.waist?.accepted == 0.304)
var third = ScanReview()
for _ in 0..<2 {
  precondition(third.check(waist: constantWidth(0.384), hip: passingHip, opposite: opposite) == .mismatch)
}
precondition(third.check(waist: constantWidth(0.384), hip: passingHip, opposite: opposite) == nil)
precondition(third.retries.count == 2 && third.waist == nil && third.hip?.accepted == 0.35)
var blocked = ScanReview()
precondition(blocked.check(waist: absent, hip: passingHip, opposite: nil, waistBlocked: 4) == .arm)
precondition(blocked.check(waist: constantWidth(0.30), hip: absent, opposite: nil) == nil)
var right = ScanReview()
precondition(right.check(waist: constantWidth(0.24), hip: constantWidth(0.35), opposite: narrow) == .mismatch)
precondition(right.check(waist: absent, hip: constantWidth(0.29), opposite: narrow) == nil)
precondition(right.waist?.accepted == 0.24 && right.hip?.accepted == 0.29)
precondition(ScanReview.issue(constantWidth(0.315), opposite: 0.285, armFrames: 0) == nil)
precondition(ScanReview.issue(constantWidth(0.315001), opposite: 0.285, armFrames: 0) == .mismatch)
print("Scan calibration, arm overlap, outlier and retry checks passed")

precondition(!ScanMode.baseline.usesBreath && !ScanMode.baseline.usesSections)
precondition(ScanMode.combined.usesBreath && ScanMode.combined.usesSections)
precondition(!ScanMode.sections.usesBreath && ScanMode.sections.usesSections)
precondition(ScanMode.breathing.usesBreath && !ScanMode.breathing.usesSections)
precondition(ScanLevels.stableAnchors([levels, levels, shifted, levels, levels, shifted, levels])?.hip == levels.hip)
precondition(ScanLevels.stableAnchors([levels, levels, shifted, levels, levels, shifted, shifted]) == nil)

func simulateBreath(hz: Int, side: Bool = true, width: (Double) -> Double?) -> BreathCycle.Window? {
  var cycle = BreathCycle(side: side, started: 0)
  var cues = 0
  for tick in 1...(10 * hz) {
    let time = Double(tick) / Double(hz)
    let speaking = time < 1.4 || (time > 2 && time < 3.6)
    switch cycle.add(time: time, width: width(time), speaking: speaking) {
    case .waiting: continue
    case .breatheOut:
      precondition(!speaking && time >= 1.9)
      cues += 1
    case .capture(let window):
      precondition(!speaking && cues == 1 && window.count >= 4 && window.duration >= 0.75)
      precondition(window.start >= cycle.exhale! + 0.85)
      return window
    case .retry: return nil
    }
  }
  preconditionFailure("Breathing gate must finish or retry")
}

for hz in [4, 5, 8, 10] {
  let normal = simulateBreath(hz: hz) { time in
    0.22 + 0.012 * min(1, max(0, 3.35 - time)) + 0.0005 * sin(4 * time)
  }
  precondition(normal?.observedFall == true && normal!.start >= 2.9)
  let quiet = simulateBreath(hz: hz) { _ in 0.225 }
  precondition(quiet?.observedFall == false && quiet!.exhaleSeconds >= 2.7)
  let broad = simulateBreath(hz: hz, side: false) { $0 < 2.2 ? 0.31 : 0.30 }
  precondition(broad?.observedFall == false)
  let growing = simulateBreath(hz: hz) { $0 < 2.5 ? 0.21 : 0.23 }
  precondition(growing == nil)
  precondition(simulateBreath(hz: hz) { t in t <= 2.5 ? 0.225 : 0.225 + (t - 2.5) * 0.011 } == nil)
}
let spike = simulateBreath(hz: 10) { $0 == 1.8 ? 0.24 : 0.22 }
precondition(spike?.observedFall == false)
let invalid = simulateBreath(hz: 10) { $0 >= 2 ? nil : 0.22 }
precondition(invalid == nil)
let missingFrame = simulateBreath(hz: 10) { t in
  if t > 3 && t < 3.6 { return nil }
  return t < 2.4 ? 0.24 : 0.225
}
precondition(missingFrame == nil || missingFrame!.start >= 3.6)
var duplicate = BreathCycle(side: true, started: 3)
for _ in 1...20 { _ = duplicate.add(time: 3.5, width: 0.25, speaking: false) }
precondition(duplicate.points.count == 1)
print("Breathing windows, timing, retries and calibration passed")

func profile(_ width: (Int) -> Double?) -> TorsoSections.Profile {
  TorsoSections.aggregate(Array(repeating: TorsoSections.indices.map(width), count: 7))
}
func sections(_ values: TorsoSections.Profile) -> [TorsoSections.Profile] {
  Array(repeating: values, count: 4)
}
let flat = profile { _ in 0.3 }
precondition(TorsoSections.choose(.hip, profiles: sections(flat)).reason == "flat")
let spikeProfile = profile { $0 == 5 ? 0.40 : 0.30 }
precondition(TorsoSections.choose(.hip, profiles: sections(spikeProfile)).index == TorsoSections.centre)
let slope = profile { 0.30 + Double($0) * 0.001 }
precondition(TorsoSections.choose(.waist, profiles: sections(slope)).reason == "boundary")
let sparse = profile { $0 > 14 ? 0.28 : nil }
precondition(TorsoSections.choose(.waist, profiles: sections(sparse)).reason == "limitedCoverage")
let occluded = profile { $0 < 9 ? 0.41 : 0.30 }
precondition(TorsoSections.choose(.hip, profiles: [flat, flat, occluded, flat]).index == TorsoSections.centre)
precondition(TorsoSections.choose(.waist, profiles: [flat, flat, flat, []]).index == TorsoSections.centre)
let manyMissing = Array(repeating: [Double?](repeating: nil, count: 25), count: 6)
let minority = Array(repeating: [Double?](repeating: 0.3, count: 25), count: 4)
precondition(TorsoSections.aggregate(minority + manyMissing).allSatisfy { $0 == nil })

func curve(_ i: Int, target: Int) -> Double {
  let d = Double(i - target)
  return 0.00015 * d * d
}
var holds: [SectionHold] = []
var rows: [[String: Any]] = []
for view in 0...3 {
  let wide = view % 2 == 0
  let waist: [Double?] = TorsoSections.indices.map { (wide ? 0.30 : 0.22) + curve($0, target: 6) }
  let hip: [Double?] = TorsoSections.indices.map { (wide ? 0.34 : 0.25) - curve($0, target: 17) }
  var held = SectionHold()
  held.retain(.waist, frames: Array(repeating: waist, count: 6))
  held.retain(.waist, frames: Array(repeating: hip, count: 7)) // Must retain the first successful waist.
  held.retain(.hip, frames: Array(repeating: hip, count: 7))
  holds.append(held)
  rows.append(["levels": ["waist": levels.waist, "hip": levels.hip],
               "waist": waist[12]!, "hip": hip[12]!, "readings": ["waist": stable.details, "hip": stable.details]])
}
SectionHold.resolve(holds: holds, anchors: levels, rows: &rows)
precondition(JSONSerialization.isValidJSONObject(rows))
for row in rows {
  let locations = row["levels"] as! [String: Double]
  let samples = row["readings"] as! [String: [String: Any]]
  let metadata = row["sections"] as! [String: [String: Any]]
  precondition(locations == rows[0]["levels"] as! [String: Double])
  precondition(locations["waist"]! < levels.waist && locations["hip"]! > levels.hip)
  precondition(samples["waist"]!["samples"] as! Int == 6 && samples["hip"]!["samples"] as! Int == 7)
  precondition((row["waist"] as! Double) < metadata["waist"]!["anchorMetres"] as! Double)
  precondition((row["hip"] as! Double) > metadata["hip"]!["anchorMetres"] as! Double)
}
print("Shared four-view sections, centre comparisons and missing-data safeguards passed")

let grid = TorsoSections.grid(site: .waist, levels: levels, maskSpan: 260)
precondition(grid.count == 25 && grid[12] == levels.waist)
precondition(TorsoSections.grid(site: .hip, levels: levels, maskSpan: 55).isEmpty)
var interrupted = BreathCycle(side: true, started: 0)
if case .breatheOut = interrupted.add(time: 2, width: nil, speaking: false) {
  precondition(interrupted.exhale == 2)
} else { preconditionFailure("Missing depth must not delay the exhale cue") }
if case .retry = interrupted.add(time: 7.1, width: nil, speaking: false) {} else {
  preconditionFailure("A missing waist must time out")
}
print("Grid resolution and interrupted cue checks passed")
