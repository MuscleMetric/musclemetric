import ARKit
import Vision

struct ScanLine {
  let width: Double
  let start: CGPoint
  let end: CGPoint
}

struct BodySlice {
  let timestamp: Double
  let maskSpan: Int
  let profiles: [ScanSite: [Double?]]
  let waist: ScanLine?
  let hip: ScanLine?
  let waistBlocked: Bool
  let hipBlocked: Bool
  let levels: ScanLevels
  let centre: CGPoint
  let distance: Float
  let pose: ScanPose
}

enum BodySample {
  case adjust(String)
  case measured(BodySlice)
}

// Work in raw camera coordinates. In portrait the sensor x axis runs
// down the standing person's body and its y axis runs across the person.
final class BodySliceSampler {
  private let maskRequest: VNGeneratePersonSegmentationRequest = {
    let request = VNGeneratePersonSegmentationRequest()
    request.qualityLevel = .balanced
    request.outputPixelFormat = kCVPixelFormatType_OneComponent8
    return request
  }()

  private let peopleRequest = VNDetectHumanRectanglesRequest()

  private let poseRequest = VNDetectHumanBodyPoseRequest()

  private struct Skeleton {
    var pose = ScanPose(shoulders: nil, hips: nil)
    var levels: ScanLevels?
    var centre: Double?
    var arms: [ScanArm] = []
  }

  private func skeleton(in handler: VNImageRequestHandler, box: CGRect, aspect: Double) -> Skeleton {
    var result = Skeleton()
    guard (try? handler.perform([poseRequest])) != nil, let person = poseRequest.results?.first,
          let joints = try? person.recognizedPoints(.all) else { return result }
    typealias Joint = VNHumanBodyPoseObservation.JointName
    // Vision uses an upright image with bottom-left origin. In portrait
    // raw x increases downwards and raw y increases towards screen left.
    func point(_ name: Joint) -> ScanArm.Point? {
      guard let joint = joints[name], joint.confidence >= 0.4 else { return nil }
      let down = (1.0 - Double(joint.location.y) - Double(box.minX)) / Double(box.width)
      let across = (1.0 - Double(joint.location.x)) * aspect / Double(box.width)
      guard (0...1).contains(down), across.isFinite else { return nil }
      return ScanArm.Point(down: down, across: across)
    }
    let ls = point(.leftShoulder), rs = point(.rightShoulder)
    let lh = point(.leftHip), rh = point(.rightHip)
    func span(_ a: ScanArm.Point?, _ b: ScanArm.Point?) -> Double? {
      guard let a = a, let b = b else { return nil }
      return abs(a.across - b.across)
    }
    result.pose = ScanPose(shoulders: span(ls, rs), hips: span(lh, rh))
    if let a = lh, let b = rh {
      result.centre = (a.across + b.across) / 2
      if let l = ls, let r = rs {
        result.levels = ScanLevels.anchored(shoulder: (l.down + r.down) / 2, pelvis: (a.down + b.down) / 2)
      }
    }
    func addArm(_ shoulder: ScanArm.Point?, _ elbow: ScanArm.Point?, _ wrist: ScanArm.Point?) {
      guard let elbow = elbow else { return }
      if let a = shoulder { result.arms.append(ScanArm(start: a, end: elbow)) }
      if let b = wrist { result.arms.append(ScanArm(start: elbow, end: b)) }
    }
    addArm(ls, point(.leftElbow), point(.leftWrist))
    addArm(rs, point(.rightElbow), point(.rightWrist))
    return result
  }

  func sample(_ frame: ARFrame, viewport: CGSize, reference: ScanLevels?, side: Bool, sections: Bool) -> BodySample {
    guard case .normal = frame.camera.trackingState,
          let depth = frame.sceneDepth, let confidence = depth.confidenceMap else {
      return .adjust("Waiting for reliable depth. Keep the phone still.")
    }
    let camera = frame.camera
    guard abs(camera.transform.columns.2.y) < 0.18, camera.transform.columns.0.y < -0.95 else {
      return .adjust("Stand the phone upright in portrait, level and with the rear camera facing you.")
    }
    let handler = VNImageRequestHandler(cvPixelBuffer: frame.capturedImage, orientation: .right, options: [:])
    guard (try? handler.perform([maskRequest, peopleRequest])) != nil,
          let mask = maskRequest.results?.first?.pixelBuffer else {
      return .adjust("Step into view with your whole body visible.")
    }
    if (peopleRequest.results?.count ?? 0) > 1 {
      return .adjust("One person at a time. Ask anyone else to step out of view.")
    }
    let buffers = [mask, depth.depthMap, confidence]
    for buffer in buffers { CVPixelBufferLockBaseAddress(buffer, .readOnly) }
    defer { for buffer in buffers { CVPixelBufferUnlockBaseAddress(buffer, .readOnly) } }
    guard let maskBytes = CVPixelBufferGetBaseAddress(mask)?.assumingMemoryBound(to: UInt8.self),
          let zBytes = CVPixelBufferGetBaseAddress(depth.depthMap)?.assumingMemoryBound(to: Float32.self),
          let confidenceBytes = CVPixelBufferGetBaseAddress(confidence)?.assumingMemoryBound(to: UInt8.self) else {
      return .adjust("Depth is unavailable. Hold still.")
    }
    let maskWidth = CVPixelBufferGetWidth(mask), maskHeight = CVPixelBufferGetHeight(mask)
    let uprightMask = maskHeight > maskWidth
    let w = uprightMask ? maskHeight : maskWidth, h = uprightMask ? maskWidth : maskHeight
    let stride = CVPixelBufferGetBytesPerRow(mask)
    func foreground(_ x: Int, _ y: Int) -> Bool {
      let offset = uprightMask ? x * stride + h - 1 - y : y * stride + x
      return maskBytes[offset] >= 200
    }
    var minX = w, maxX = -1, minY = h, maxY = -1
    for y in 0..<h {
      for x in 0..<w where foreground(x, y) {
        minX = min(minX, x); maxX = max(maxX, x)
        minY = min(minY, y); maxY = max(maxY, y)
      }
    }
    guard maxX > minX, maxY > minY else { return .adjust("Step back into view of the rear camera.") }
    let transform = frame.displayTransform(for: .portrait, viewportSize: viewport)
    let raw = CGRect(x: CGFloat(minX) / CGFloat(w), y: CGFloat(minY) / CGFloat(h),
                     width: CGFloat(maxX - minX + 1) / CGFloat(w), height: CGFloat(maxY - minY + 1) / CGFloat(h))
    let box = raw.applying(transform).standardized
    guard box.minY > 0.02, box.maxY < 0.98, box.minX > 0.02, box.maxX < 0.98,
          box.height < 0.92 else { return .adjust("Step back until your head, feet and arms are in view.") }
    guard box.height > 0.55 else { return .adjust("Move a little closer to the phone.") }
    guard abs(box.midX - 0.5) < 0.11, abs(box.midY - 0.5) < 0.14 else {
      return .adjust("Centre yourself in front of the rear camera at waist height.")
    }

    let dw = CVPixelBufferGetWidth(depth.depthMap), dh = CVPixelBufferGetHeight(depth.depthMap)
    let zStride = CVPixelBufferGetBytesPerRow(depth.depthMap) / MemoryLayout<Float32>.stride
    let cStride = CVPixelBufferGetBytesPerRow(confidence)
    guard CVPixelBufferGetWidth(confidence) == dw, CVPixelBufferGetHeight(confidence) == dh else {
      return .adjust("Waiting for the depth camera.")
    }
    func distance(x: Int, y: Int) -> Float? {
      let dx = min(dw - 1, x * dw / w), dy = min(dh - 1, y * dh / h)
      let z = zBytes[dy * zStride + dx]
      guard confidenceBytes[dy * cStride + dx] >= 1, z.isFinite, z > 0.5, z < 4.5 else { return nil }
      return z
    }
    let aspect = Double(camera.imageResolution.height / camera.imageResolution.width)
    let joints = skeleton(in: handler, box: raw, aspect: aspect)
    guard let levels = reference ?? joints.levels else {
      return .adjust("Face the camera with your shoulders level and your arms clear of your waist.")
    }
    let acrossScale = Double(h) * Double(raw.width) / aspect
    let middle = (minY + maxY) / 2
    let pelvis = joints.centre.map { Int($0 * acrossScale) } ?? middle
    let anchor = (minY...maxY).contains(pelvis) ? pelvis : middle

    func row(_ fraction: Double) -> Int {
      minX + Int(Double(maxX - minX) * fraction)
    }
    func centralRun(_ x: Int) -> ClosedRange<Int>? {
      let centre = anchor
      guard foreground(x, centre) else { return nil }
      var left = centre, right = centre
      while left > minY && foreground(x, left - 1) { left -= 1 }
      while right < maxY && foreground(x, right + 1) { right += 1 }
      return right - left >= 8 ? left...right : nil
    }
    func centreDepth(at fraction: Double) -> Float? {
      let x = row(fraction)
      guard let run = centralRun(x) else { return nil }
      return distance(x: x, y: (run.lowerBound + run.upperBound) / 2)
    }
    let depthCue = "I can't get a steady depth reading. Stay in this pose and hold still."
    guard let z = centreDepth(at: levels.waist) ?? centreDepth(at: levels.hip) else {
      return .adjust(depthCue)
    }
    let fy = Double(camera.intrinsics.columns.1.y) * Double(h) / Double(camera.imageResolution.height)
    func screenPoint(_ x: Int, _ y: Int) -> CGPoint {
      let point = CGPoint(x: (CGFloat(x) + 0.5) / CGFloat(w), y: CGFloat(y) / CGFloat(h)).applying(transform)
      return CGPoint(x: point.x * viewport.width, y: point.y * viewport.height)
    }
    // The grid can have several levels in a single mask pixel. Cache by
    // physical row so a finer grid does not require extra Vision requests.
    enum Chord {
      case missing, blocked, line(ScanLine)
    }
    var chords: [Int: Chord] = [:]
    func chord(_ x: Int) -> Chord {
      guard x >= minX, x <= maxX, let run = centralRun(x) else { return .missing }
      let level = Double(x - minX) / Double(maxX - minX)
      let bounds = (Double(run.lowerBound) / acrossScale)...(Double(run.upperBound + 1) / acrossScale)
      if joints.arms.contains(where: { $0.crosses(level, run: bounds) }) { return .blocked }
      let inset = max(2, run.count / 8)
      guard let z1 = distance(x: x, y: run.lowerBound + inset),
            let z2 = distance(x: x, y: run.upperBound - inset),
            abs(z1 - z2) < 0.18, abs(z1 - z) < 0.35, abs(z2 - z) < 0.35 else { return .missing }
      let width = Double(run.count) * Double((z1 + z2) / 2) / fy
      guard width > 0.09 && width < 0.85 else { return .missing }
      return .line(ScanLine(width: width, start: screenPoint(x, run.upperBound + 1),
                            end: screenPoint(x, run.lowerBound)))
    }
    func slice(at fraction: Double) -> (line: ScanLine?, blocked: Bool) {
      let x0 = row(fraction)
      let step = max(1, Int((Double(maxX - minX) * 0.003).rounded()))
      var lines: [ScanLine] = []
      var blocked = 0
      for offset in -2...2 {
        let x = x0 + offset * step
        let result = chords[x] ?? chord(x)
        chords[x] = result
        switch result {
        case .line(let reading): lines.append(reading)
        case .blocked: blocked += 1
        case .missing: break
        }
      }
      guard lines.count >= 3 else { return (nil, blocked >= 2) }
      lines.sort { $0.width < $1.width }
      let median = lines[lines.count / 2]
      guard lines.filter({ abs($0.width - median.width) <= 0.0125 }).count >= 3 else {
        return (nil, false)
      }
      return (median, false)
    }
    let waist = slice(at: levels.waist), hip = slice(at: levels.hip)
    guard waist.line != nil || hip.line != nil else {
      if waist.blocked || hip.blocked {
        return .adjust(side
          ? "Lift your elbows to chest height to uncover your waist."
          : "Move both elbows and hands out sideways until there is a gap beside your waist.")
      }
      return .adjust(depthCue)
    }
    var profiles: [ScanSite: [Double?]] = [:]
    if sections && reference != nil {
      for site in ScanSite.allCases {
        var byRow: [Int: ScanLine] = [:]
        let grid = TorsoSections.grid(site: site, levels: levels, maskSpan: maxX - minX)
        profiles[site] = grid.map { level -> Double? in
          let x = row(level)
          if let cached = byRow[x] { return cached.width }
          guard let line = slice(at: level).line else { return nil }
          byRow[x] = line
          return line.width
        }
      }
    }
    return .measured(BodySlice(timestamp: frame.timestamp, maskSpan: maxX - minX, profiles: profiles, waist: waist.line, hip: hip.line,
      waistBlocked: waist.blocked, hipBlocked: hip.blocked, levels: levels,
      centre: CGPoint(x: box.midX, y: box.midY), distance: z, pose: joints.pose))
  }
}
