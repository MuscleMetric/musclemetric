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
