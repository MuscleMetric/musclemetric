import ActivityKit
import SwiftUI
import WidgetKit

struct LiveActivityAttributes: ActivityAttributes {
  struct ContentState: Codable, Hashable {
    var title: String
    var subtitle: String?
    var timerEndDateInMilliseconds: Double?
    var progress: Double?
    var imageName: String?
    var dynamicIslandImageName: String?
  }

  var name: String
  var backgroundColor: String?
  var titleColor: String?
  var subtitleColor: String?
  var progressViewTint: String?
  var progressViewLabelColor: String?
  var deepLinkUrl: String?
  var timerType: DynamicIslandTimerType?
  var padding: Int?
  var paddingDetails: PaddingDetails?
  var imagePosition: String?
  var imageWidth: Int?
  var imageHeight: Int?
  var imageWidthPercent: Double?
  var imageHeightPercent: Double?
  var imageAlign: String?
  var contentFit: String?

  enum DynamicIslandTimerType: String, Codable {
    case circular
    case digital
  }

  struct PaddingDetails: Codable, Hashable {
    var top: Int?
    var bottom: Int?
    var left: Int?
    var right: Int?
    var vertical: Int?
    var horizontal: Int?
  }
}

struct LiveActivityWidget: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: LiveActivityAttributes.self) { context in
      if context.attributes.deepLinkUrl == "coach" {
        CoachActivityView(state: context.state)
          .padding(.horizontal, 16)
          .padding(.vertical, 12)
          .activityBackgroundTint(Color(uiColor: .systemBackground))
          .activitySystemActionForegroundColor(Color(uiColor: .label))
          .widgetURL(URL(string: "musclemetric://coach"))
      } else if context.attributes.deepLinkUrl == "features/cardio/outdoor-run" || context.attributes.deepLinkUrl == "features/workouts/live?outdoor=1" {
        RunActivityView(state: context.state)
          .padding(.horizontal, 16)
          .padding(.vertical, 12)
          .activityBackgroundTint(Color(uiColor: .systemBackground))
          .activitySystemActionForegroundColor(Color(uiColor: .label))
          .foregroundStyle(Color(uiColor: .label))
          .widgetURL(URL(string: "musclemetric://" + (context.attributes.deepLinkUrl ?? "features/cardio/outdoor-run")))
      } else {
        LiveActivityView(contentState: context.state, attributes: context.attributes)
          .activityBackgroundTint(
            context.attributes.backgroundColor.map { Color(hex: $0) }
          )
          .activitySystemActionForegroundColor(Color.black)
          .applyWidgetURL(from: context.attributes.deepLinkUrl)
      }
    } dynamicIsland: { context in
      if context.attributes.deepLinkUrl == "coach" {
        return DynamicIsland {
          DynamicIslandExpandedRegion(.bottom) {
            CoachActivityView(state: context.state)
              .environment(\.colorScheme, .dark)
          }
        } compactLeading: {
          CoachSymbol()
        } compactTrailing: {
          CoachTimer(origin: context.state.timerEndDateInMilliseconds)
            .font(.caption.bold())
            .frame(maxWidth: 56)
        } minimal: {
          CoachSymbol()
        }.widgetURL(URL(string: "musclemetric://coach"))
      }
      if context.attributes.deepLinkUrl == "features/cardio/outdoor-run" || context.attributes.deepLinkUrl == "features/workouts/live?outdoor=1" {
        return DynamicIsland {
          DynamicIslandExpandedRegion(.bottom) {
            RunActivityView(state: context.state)
              .foregroundStyle(.white)
          }
        } compactLeading: {
          RunLogo(size: 20)
        } compactTrailing: {
          Text(context.state.runDistance).monospacedDigit()
        } minimal: {
          RunLogo(size: 20)
        }.widgetURL(URL(string: "musclemetric://" + (context.attributes.deepLinkUrl ?? "features/cardio/outdoor-run")))
      }
      return DynamicIsland {
        DynamicIslandExpandedRegion(.leading, priority: 1) {
          dynamicIslandExpandedLeading(title: context.state.title, subtitle: context.state.subtitle)
            .dynamicIsland(verticalPlacement: .belowIfTooWide)
            .padding(.leading, 5)
            .applyWidgetURL(from: context.attributes.deepLinkUrl)
        }
        DynamicIslandExpandedRegion(.trailing) {
          if let imageName = context.state.imageName {
            dynamicIslandExpandedTrailing(imageName: imageName)
              .padding(.trailing, 5)
              .applyWidgetURL(from: context.attributes.deepLinkUrl)
          }
        }
        DynamicIslandExpandedRegion(.bottom) {
          if let date = context.state.timerEndDateInMilliseconds {
            dynamicIslandExpandedBottom(
              endDate: date, progressViewTint: context.attributes.progressViewTint
            )
            .padding(.horizontal, 5)
            .applyWidgetURL(from: context.attributes.deepLinkUrl)
          }
        }
      } compactLeading: {
        if let dynamicIslandImageName = context.state.dynamicIslandImageName {
          resizableImage(imageName: dynamicIslandImageName)
            .frame(maxWidth: 23, maxHeight: 23)
            .applyWidgetURL(from: context.attributes.deepLinkUrl)
        }
      } compactTrailing: {
        if let date = context.state.timerEndDateInMilliseconds {
          compactTimer(
            endDate: date,
            timerType: context.attributes.timerType ?? .circular,
            progressViewTint: context.attributes.progressViewTint
          ).applyWidgetURL(from: context.attributes.deepLinkUrl)
        }
      } minimal: {
        if let date = context.state.timerEndDateInMilliseconds {
          compactTimer(
            endDate: date,
            timerType: context.attributes.timerType ?? .circular,
            progressViewTint: context.attributes.progressViewTint
          ).applyWidgetURL(from: context.attributes.deepLinkUrl)
        }
      }
    }
  }

  @ViewBuilder
  private func compactTimer(
    endDate: Double,
    timerType: LiveActivityAttributes.DynamicIslandTimerType,
    progressViewTint: String?
  ) -> some View {
    if timerType == .digital {
      Text(timerInterval: Date.toTimerInterval(miliseconds: endDate))
        .font(.system(size: 15))
        .minimumScaleFactor(0.8)
        .fontWeight(.semibold)
        .frame(maxWidth: 60)
        .multilineTextAlignment(.trailing)
    } else {
      circularTimer(endDate: endDate)
        .tint(progressViewTint.map { Color(hex: $0) })
    }
  }

  private func dynamicIslandExpandedLeading(title: String, subtitle: String?) -> some View {
    VStack(alignment: .leading) {
      Spacer()
      Text(title)
        .font(.title2)
        .foregroundStyle(.white)
        .fontWeight(.semibold)
      if let subtitle {
        Text(subtitle)
          .font(.title3)
          .minimumScaleFactor(0.8)
          .foregroundStyle(.white.opacity(0.75))
      }
      Spacer()
    }
  }

  private func dynamicIslandExpandedTrailing(imageName: String) -> some View {
    VStack {
      Spacer()
      resizableImage(imageName: imageName)
      Spacer()
    }
  }

  private func dynamicIslandExpandedBottom(endDate: Double, progressViewTint: String?) -> some View {
    ProgressView(timerInterval: Date.toTimerInterval(miliseconds: endDate))
      .foregroundStyle(.white)
      .tint(progressViewTint.map { Color(hex: $0) })
      .padding(.top, 5)
  }

  private func circularTimer(endDate: Double) -> some View {
    ProgressView(
      timerInterval: Date.toTimerInterval(miliseconds: endDate),
      countsDown: false,
      label: { EmptyView() },
      currentValueLabel: {
        EmptyView()
      }
    )
    .progressViewStyle(.circular)
  }
}

private extension LiveActivityAttributes.ContentState {
  var runMetrics: [String] { (subtitle ?? "").components(separatedBy: "\n") }
  var runDistance: String { runMetrics.first ?? "0.00 km" }
}

private struct RunLogo: View {
  let size: CGFloat

  var body: some View {
    Image("LiveLogo")
      .renderingMode(.original)
      .resizable()
      .scaledToFit()
      .frame(width: size, height: size)
      .clipShape(RoundedRectangle(cornerRadius: size * 0.2))
      .accessibilityHidden(true)
  }
}

private struct RunActivityView: View {
  let state: LiveActivityAttributes.ContentState

  var body: some View {
    VStack(alignment: .leading, spacing: 12) {
      HStack(spacing: 8) {
        RunLogo(size: 36)
        Text("MuscleMetric")
          .font(.headline.bold())
        Spacer(minLength: 2)
        Text(state.title)
          .font(.subheadline.weight(.semibold))
          .lineLimit(2)
          .multilineTextAlignment(.trailing)
      }
      HStack(alignment: .top, spacing: 6) {
        metric("Active time") {
          if let origin = state.timerEndDateInMilliseconds {
            Text(Date(timeIntervalSince1970: origin / 1000), style: .timer)
          } else {
            Text(state.runMetrics.last ?? "0:00")
          }
        }
        metric("Pace · min/km") {
          Text(state.runMetrics.dropFirst().first?.replacingOccurrences(of: " /km", with: "") ?? "—")
        }
        metric("Distance · km") {
          Text(state.runDistance.replacingOccurrences(of: " km", with: ""))
        }
      }
    }.frame(maxWidth: .infinity, alignment: .leading)
  }

  private func metric<Value: View>(_ label: String, @ViewBuilder value: () -> Value) -> some View {
    VStack(alignment: .leading, spacing: 3) {
      Text(label)
        .font(.subheadline.weight(.semibold))
        .lineLimit(1)
        .minimumScaleFactor(0.8)
      value()
        .font(.system(size: 34, weight: .bold, design: .rounded))
        .monospacedDigit()
        .lineLimit(1)
        .minimumScaleFactor(0.72)
        .frame(maxWidth: .infinity, alignment: .leading)
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .accessibilityElement(children: .combine)
  }
}

private struct CoachSymbol: View {
  var body: some View {
    Image(systemName: "figure.strengthtraining.traditional")
      .foregroundStyle(Color(hex: "#66EBA8"))
      .accessibilityLabel("Coach")
  }
}

private struct CoachTimer: View {
  let origin: Double?

  var body: some View {
    if let origin {
      Text(Date(timeIntervalSince1970: origin / 1000), style: .timer)
        .monospacedDigit()
        .lineLimit(1)
        .minimumScaleFactor(0.7)
        .multilineTextAlignment(.trailing)
        .accessibilityLabel("Session time")
    }
  }
}

private struct CoachActivityView: View {
  let state: LiveActivityAttributes.ContentState
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let lines = (state.subtitle ?? "").components(separatedBy: "\n")
    let green = Color(hex: scheme == .dark ? "#66EBA8" : "#006E43")
    VStack(alignment: .leading, spacing: 5) {
      HStack(spacing: 8) {
        Label(state.title, systemImage: "figure.strengthtraining.traditional")
          .font(.headline)
          .lineLimit(1)
          .foregroundStyle(green)
          .privacySensitive()
        Spacer(minLength: 0)
        CoachTimer(origin: state.timerEndDateInMilliseconds)
          .font(.title2.bold())
          .frame(width: 102)
      }
      if let exercise = lines.first {
        Text(exercise)
          .font(.title3.weight(.semibold))
          .lineLimit(2)
          .privacySensitive()
      }
      if lines.count > 1 {
        Text(lines[1])
          .font(.subheadline)
          .foregroundStyle(.secondary)
          .lineLimit(1)
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }
}
