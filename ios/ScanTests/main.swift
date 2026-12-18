// Run on macOS with swiftc ios/MuscleMetric/ScanGuidance.swift ios/ScanTests/main.swift -o /tmp/scan-tests && /tmp/scan-tests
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
