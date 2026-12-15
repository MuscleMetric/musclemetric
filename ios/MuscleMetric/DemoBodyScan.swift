import ARKit
import AVFoundation
import React
import UIKit

@objc(DemoBodyScan)
final class DemoBodyScan: NSObject {
  private var active = false
  @objc static func requiresMainQueueSetup() -> Bool { false }

  @objc(scan:rejecter:)
  func scan(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      guard !self.active else { reject("busy", "A scan is already open.", nil); return }
      guard ARWorldTrackingConfiguration.supportsFrameSemantics(.sceneDepth) else {
        reject("unsupported", "This device needs a rear LiDAR camera to run this demo.", nil); return
      }
      self.active = true
      AVCaptureDevice.requestAccess(for: .video) { allowed in
        DispatchQueue.main.async {
          guard allowed else {
            self.active = false
            reject("camera_denied", "Allow camera access in Settings to start scanning.", nil); return
          }
          guard UIApplication.shared.applicationState == .active,
                let parent = RCTPresentedViewController(), parent.view.window != nil else {
            self.active = false
            reject("unavailable", "Return to Testing and start the scan again.", nil); return
          }
          let screen = ScanController()
          screen.onClose = { rows, error in
            self.active = false
            if let error = error { reject("scan_stopped", error, nil) } else { resolve(rows) }
          }
          screen.modalPresentationStyle = .fullScreen
          parent.present(screen, animated: true)
        }
      }
    }
  }
}

private final class ScanController: UIViewController, ARSCNViewDelegate {
  var onClose: (([[String: Any]]?, String?) -> Void)?
  private let camera = ARSCNView()
  private let outline = CAShapeLayer()
  private let status = UILabel()
  private let button = UIButton(type: .system)
  private let speech = AVSpeechSynthesizer()
  private let worker = DispatchQueue(label: "musclemetric.demo.depth", qos: .userInitiated)
  private let sampler = BodySliceSampler()
  private var timer: Timer?
  private var previousIdleTimerSetting: Bool?
  private var reading = false
  private var finished = false
  private var closing = false
  private var stageStart = 0.0
  private var readyAfter = 0.0
  private var lastFrame = -1.0
  private var lastCue = 0.0
  private var holdStart = 0.0
  private var hold: [BodySlice] = []
  private var frontWidth = 0.0
  private var rows: [[String: Any]] = []
  private var audioSettings: (AVAudioSession.Category, AVAudioSession.Mode, AVAudioSession.CategoryOptions)?
  private let names = ["Front", "Left side", "Back", "Right side"]
  private let instructions = [
    "Step back and face the rear camera. Leave a hand's width between your hands and hips.",
    "Turn a quarter turn to your right. Left shoulder towards the phone. Hands on opposite shoulders. Elbows up to chest height. Hold still.",
    "Turn right another quarter turn. Back to the phone. Lower your arms, a hand's width from your hips. Hold still.",
    "Turn right one last quarter turn. Right shoulder towards the phone. Hands on opposite shoulders. Elbows up to chest height. Hold still."
  ]
  private var isSide: Bool { rows.count == 1 || rows.count == 3 }

  override var supportedInterfaceOrientations: UIInterfaceOrientationMask { .portrait }
  override var preferredInterfaceOrientationForPresentation: UIInterfaceOrientation { .portrait }

  override func viewDidLoad() {
    super.viewDidLoad()
    view.backgroundColor = .black
    camera.frame = view.bounds
    camera.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    camera.delegate = self
    view.addSubview(camera)
    outline.fillColor = UIColor.clear.cgColor
    outline.strokeColor = UIColor.white.cgColor
    outline.lineWidth = 3
    outline.lineDashPattern = [8, 5]
    view.layer.addSublayer(outline)

    status.numberOfLines = 0
    status.textColor = .white
    status.backgroundColor = UIColor.black.withAlphaComponent(0.78)
    status.textAlignment = .center
    status.font = .preferredFont(forTextStyle: .headline)
    status.adjustsFontForContentSizeCategory = true
    button.setTitle("Cancel scan", for: .normal)
    button.setTitleColor(.white, for: .normal)
    button.backgroundColor = .black
    button.layer.cornerRadius = 10
    button.addTarget(self, action: #selector(closeTapped), for: .touchUpInside)
    [status, button].forEach { $0.translatesAutoresizingMaskIntoConstraints = false; view.addSubview($0) }
    let safe = view.safeAreaLayoutGuide
    NSLayoutConstraint.activate([
      status.leadingAnchor.constraint(equalTo: safe.leadingAnchor, constant: 12),
      status.trailingAnchor.constraint(equalTo: safe.trailingAnchor, constant: -12),
      status.topAnchor.constraint(equalTo: safe.topAnchor, constant: 8),
      status.heightAnchor.constraint(greaterThanOrEqualToConstant: 55),
      button.leadingAnchor.constraint(equalTo: safe.leadingAnchor, constant: 24),
      button.trailingAnchor.constraint(equalTo: safe.trailingAnchor, constant: -24),
      button.bottomAnchor.constraint(equalTo: safe.bottomAnchor, constant: -10),
      button.heightAnchor.constraint(greaterThanOrEqualToConstant: 48)
    ])
    NotificationCenter.default.addObserver(self, selector: #selector(backgrounded),
      name: UIApplication.didEnterBackgroundNotification, object: nil)
  }

  override func viewDidLayoutSubviews() {
    super.viewDidLayoutSubviews()
    let path = UIBezierPath()
    let front: [(CGFloat, CGFloat)] = [(0,0.19),(0.06,0.19),(0.08,0.23),(0.06,0.28),
      (0.14,0.30),(0.18,0.48),(0.16,0.51),(0.11,0.37),(0.095,0.48),
      (0.12,0.55),(0.10,0.83),(0.04,0.83),(0,0.59),(-0.04,0.83),(-0.10,0.83),
      (-0.12,0.55),(-0.095,0.48),(-0.11,0.37),(-0.16,0.51),(-0.18,0.48),
      (-0.14,0.30),(-0.06,0.28),(-0.08,0.23),(-0.06,0.19)]
    // First turn faces screen left in the unmirrored rear camera preview.
    let profile: [(CGFloat, CGFloat)] = [
      (0,0.19), (0.06,0.20), (0.06,0.27), (0.09,0.31), (0.08,0.46),
      (0.11,0.53), (0.06,0.69), (0.05,0.83), (-0.09,0.83), (-0.09,0.81),
      (-0.025,0.79), (-0.055,0.66), (-0.08,0.50), (-0.08,0.40),
      (-0.15,0.38), (-0.15,0.34), (-0.04,0.29), (-0.04,0.27), (-0.08,0.26),
      (-0.08,0.24), (-0.10,0.24), (-0.06,0.20)
    ]
    let points = isSide ? profile : front
    let direction: CGFloat = rows.count == 3 ? -1 : 1
    for (i, point) in points.enumerated() {
      let p = CGPoint(x: view.bounds.width * (0.5 + point.0 * direction),
                      y: view.bounds.height * point.1)
      if i == 0 { path.move(to: p) } else { path.addLine(to: p) }
    }
    path.close()
    outline.path = path.cgPath
  }

  override func viewDidAppear(_ animated: Bool) {
    super.viewDidAppear(animated)
    guard timer == nil, !finished, !closing else { return }
    let audio = AVAudioSession.sharedInstance()
    audioSettings = (audio.category, audio.mode, audio.categoryOptions)
    do {
      try audio.setCategory(.playback, mode: .spokenAudio, options: .duckOthers)
      try audio.setActive(true)
    } catch {
      close(error: "Spoken guidance is unavailable. Check audio output and try again."); return
    }
    let config = ARWorldTrackingConfiguration()
    config.frameSemantics.insert(.sceneDepth)
    previousIdleTimerSetting = UIApplication.shared.isIdleTimerDisabled
    UIApplication.shared.isIdleTimerDisabled = true
    camera.session.run(config)
    beginStage()
    timer = Timer.scheduledTimer(withTimeInterval: 0.25, repeats: true) { [weak self] _ in self?.tick() }
  }

  private func speak(_ text: String) {
    speech.stopSpeaking(at: .immediate)
    let cue = AVSpeechUtterance(string: text)
    cue.voice = AVSpeechSynthesisVoice(language: "en-GB")
    speech.speak(cue)
    lastCue = CACurrentMediaTime()
  }

  private func beginStage() {
    stageStart = CACurrentMediaTime()
    readyAfter = stageStart + (rows.isEmpty ? 5 : 3)
    hold.removeAll()
    outline.strokeColor = UIColor.white.cgColor
    let text = instructions[rows.count]
    status.text = "\(rows.count + 1) of 4 · \(names[rows.count])\n\(text)"
    speak(text)
    view.setNeedsLayout()
  }

  private func tick() {
    let now = CACurrentMediaTime()
    guard !finished, !closing, now >= readyAfter else { return }
    if now - stageStart > 65 {
      stopWithMessage("This view could not be captured. Return to the phone and try again."); return
    }
    // Give the person time to hear the entire turn and arm instruction.
    guard !speech.isSpeaking, !reading, let frame = camera.session.currentFrame,
          frame.timestamp != lastFrame else { return }
    if lastFrame >= 0 && frame.timestamp - lastFrame > 1 { hold.removeAll() }
    lastFrame = frame.timestamp
    reading = true
    let size = camera.bounds.size
    worker.async { [weak self] in
      guard let self = self else { return }
      let result = autoreleasepool { self.sampler.sample(frame, viewport: size) }
      DispatchQueue.main.async {
        self.reading = false
        if !self.finished && !self.closing { self.consume(result) }
      }
    }
  }

  private func adjust(_ text: String) {
    hold.removeAll()
    outline.strokeColor = UIColor.white.cgColor
    status.text = "\(rows.count + 1) of 4 · \(names[rows.count])\n\(text)"
    if CACurrentMediaTime() - lastCue > 7 { speak(text) }
  }

  private func consume(_ sample: BodySample) {
    guard case let .measured(measure) = sample else {
      if case let .adjust(text) = sample { adjust(text) }
      return
    }
    // A broad/narrow silhouette check helps avoid accepting four identical
    // views. Facing direction still relies on following the spoken sequence.
    if !rows.isEmpty {
      let ratio = measure.poseWidth / frontWidth
      if isSide && ratio > 0.88 {
        let shoulder = rows.count == 1 ? "left" : "right"
        adjust("Point your \(shoulder) shoulder at the phone. Keep your hands on opposite shoulders and your elbows at chest height.")
        return
      }
      if !isSide && !(0.85...1.16).contains(ratio) {
        adjust("Face directly away from the phone. Let both arms hang slightly out from your hips.")
        return
      }
    }
    let now = CACurrentMediaTime()
    if let first = hold.first, abs(first.distance - measure.distance) > 0.06 ||
        abs(first.centre.x - measure.centre.x) > 0.025 ||
        abs(first.centre.y - measure.centre.y) > 0.025 ||
        abs(first.poseWidth - measure.poseWidth) > 0.035 {
      adjust("Keep your feet in place and hold still."); return
    }
    if hold.isEmpty { holdStart = now }
    hold.append(measure)
    outline.strokeColor = UIColor.systemGreen.cgColor
    status.text = "\(rows.count + 1) of 4 · \(names[rows.count])\nHold still…"
    guard hold.count >= 5, now - holdStart >= 1.5 else { return }
    func median(_ values: [Double]) -> Double { values.sorted()[values.count / 2] }
    func accepted(_ values: [Double]) -> Double? {
      guard values.count >= 4, let lo = values.min(), let hi = values.max(),
            hi - lo <= 0.025 else { return nil }
      return median(values)
    }
    let waist = accepted(hold.compactMap { $0.waist }), hip = accepted(hold.compactMap { $0.hip })
    guard waist != nil || hip != nil else {
      adjust(isSide ? "Keep your elbows up at chest height and hold still."
                    : "Keep your hands a hand's width from your hips and hold still.")
      return
    }
    if rows.isEmpty { frontWidth = median(hold.map { $0.poseWidth }) }
    rows.append(["waist": waist.map { NSNumber(value: $0) } as Any? ?? NSNull(),
                 "hip": hip.map { NSNumber(value: $0) } as Any? ?? NSNull()])
    if rows.count < 4 { beginStage(); return }
    finishCapture()
    let text = "Scan complete. You can turn back and see your results."
    status.text = text
    button.setTitle("See results", for: .normal)
    speak(text)
  }

  private func finishCapture() {
    finished = true
    if let previous = previousIdleTimerSetting {
      UIApplication.shared.isIdleTimerDisabled = previous
      previousIdleTimerSetting = nil
    }
    timer?.invalidate()
    timer = nil
    camera.session.pause()
    camera.isHidden = true
    outline.isHidden = true
    hold.removeAll()
  }

  private var stoppedReason: String?
  private func stopWithMessage(_ message: String) {
    guard !finished, !closing else { return }
    stoppedReason = message
    finishCapture()
    status.text = message
    button.setTitle("Return to Testing", for: .normal)
    speak(message)
  }

  func session(_ session: ARSession, didFailWithError error: Error) {
    DispatchQueue.main.async { self.stopWithMessage("Camera tracking stopped. Return to Testing and try again.") }
  }
  func sessionWasInterrupted(_ session: ARSession) {
    DispatchQueue.main.async { self.stopWithMessage("Scan interrupted. Return to Testing and start a fresh scan.") }
  }

  @objc private func closeTapped() { close(error: stoppedReason) }
  @objc private func backgrounded() { close(error: "Scan closed when the app left the foreground.") }
  private func close(error: String?) {
    guard !closing else { return }
    closing = true
    let result = rows.count == 4 && error == nil ? rows : nil
    finishCapture()
    speech.stopSpeaking(at: .immediate)
    if let old = audioSettings {
      let audio = AVAudioSession.sharedInstance()
      try? audio.setActive(false, options: .notifyOthersOnDeactivation)
      try? audio.setCategory(old.0, mode: old.1, options: old.2)
    }
    dismiss(animated: UIApplication.shared.applicationState == .active) {
      self.onClose?(result, error)
      self.onClose = nil
    }
  }
}
