import Foundation

// Deterministic synthetic ellipses with displaced measurement lines,
// view-dependent depth offsets, slight plane shifts and pixel quantisation.
// Tests the estimator in isolation. No participant data or camera images.
let extended = CommandLine.arguments.contains("--extended")
let trials = extended ? 1000 : 200
var state: UInt64 = extended ? 541871 : 542
func uniform() -> Double {
  state = state &* 6364136223846793005 &+ 1
  return Double(state >> 11) / Double(1 << 53)
}
func noise() -> Double { uniform() + uniform() + uniform() - 1.5 }
func simulate(_ site: ScanSite, _ amplitude: Double) {
  let direction: Double = site == .hip ? -1 : 1
  let axes = site == .hip ? [0.34, 0.25] : [0.30, 0.22]
  func perimeter(_ w: Double, _ d: Double) -> Double {
    Double.pi/2 * (3 * (w+d) - sqrt((3*w+d)*(w+3*d)))
  }
  let expected = perimeter(axes[0],axes[1])
  var changes = 0
  var before = 0.0, after = 0.0
  for _ in 0..<trials {
    let target = uniform() * 16 - 8
    var profiles = [TorsoSections.Profile]()
    for v in 0...3 {
      let stride = 0.0058 + noise() * 0.0004
      let shift = noise() * 0.004
      let plane = target + noise() * 1.8
      let frames: [[Double?]] = (0..<8).map { _ in
        let frameNoise = noise() * 0.001
        return TorsoSections.indices.map { i -> Double? in
          let distance = (Double(i) - Double(TorsoSections.centre) - plane) / 6
          let delta = direction * amplitude * min(distance * distance, 4.5)
          let val = axes[v%2] + delta + shift + frameNoise + noise() * 0.002
          return (val / stride).rounded() * stride
        }
      }
      profiles.append(TorsoSections.aggregate(frames))
    }
    func girth(_ i: Int) -> Double {
      let x = profiles.map { $0[i]!.accepted! }
      return perimeter((x[0]+x[2])/2, (x[1]+x[3])/2)
    }
    let choice = TorsoSections.choose(site, profiles: profiles)
    before += abs(girth(TorsoSections.centre) - expected) * 100
    after += abs(girth(choice.index) - expected) * 100
    if choice.index != TorsoSections.centre { changes += 1 }
  }
  print(site, amplitude, "changes", changes, "mean absolute error (cm)", before / Double(trials), after / Double(trials))
  // The original regression set should never move a flat contour.
  // In the larger independent set allow at most 1% false moves.
  if amplitude == 0 { precondition(changes <= (extended ? trials / 100 : 0)) }
  if amplitude >= 0.004 { precondition(after < before) }
}
for amplitude in [0, 0.0015, 0.004, 0.008] {
  simulate(.waist,amplitude)
  simulate(.hip,amplitude)
}
