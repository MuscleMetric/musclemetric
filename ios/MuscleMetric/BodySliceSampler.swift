import ARKit
import Vision

struct BodySlice {
  let waist: Double?
  let hip: Double?
  let centre: CGPoint
  let distance: Float
  let poseWidth: Double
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

  func sample(_ frame: ARFrame, viewport: CGSize) -> BodySample {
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
    guard maxX > minX, maxY > minY else { return .adjust("Face the rear camera and step into view.") }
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
    let centreY = (minY + maxY) / 2
    let midX = (minX + maxX) / 2
    guard let z = distance(x: midX, y: centreY) else {
      return .adjust("Keep one person centred with clear space around you.")
    }
    // Contiguous centre run excludes detached arms. Reject mixed foreground
    // and background depth at the edges. Width is a projected metric chord.
    let fy = Double(camera.intrinsics.columns.1.y) * Double(h) / Double(camera.imageResolution.height)
    func width(at fraction: Double) -> Double? {
      let x0 = minX + Int(Double(maxX - minX) * fraction)
      var widths: [Double] = []
      for x in max(0, x0 - 1)...min(w - 1, x0 + 1) {
        guard foreground(x, centreY) else { continue }
        var left = centreY, right = centreY
        while left > 0 && foreground(x, left - 1) { left -= 1 }
        while right < h - 1 && foreground(x, right + 1) { right += 1 }
        guard right - left >= 8, let z1 = distance(x: x, y: left + 2),
              let z2 = distance(x: x, y: right - 2),
              abs(z1 - z2) < 0.18, abs(z1 - z) < 0.35, abs(z2 - z) < 0.35 else { continue }
        let chord = Double(right - left + 1) * Double((z1 + z2) / 2) / fy
        if chord > 0.09 && chord < 0.85 { widths.append(chord) }
      }
      return widths.count >= 2 ? widths.sorted()[widths.count / 2] : nil
    }
    let waist = width(at: 0.40), hip = width(at: 0.48)
    guard waist != nil || hip != nil, let poseWidth = width(at: 0.24) else {
      return .adjust("Hold still, with your arms slightly clear of your torso.")
    }
    return .measured(BodySlice(waist: waist, hip: hip, centre: CGPoint(x: box.midX, y: box.midY),
                               distance: z, poseWidth: poseWidth))
  }
}
