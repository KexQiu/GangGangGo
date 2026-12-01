import Foundation
import SwiftUI
import WatchKit

struct WatchToiletView: View {
  @EnvironmentObject private var session: WatchSessionManager
  @State private var lastNotifiedStage: WatchToiletStage?
  @State private var now = Date()
  @State private var showingFinishConfirmation = false
  @State private var stageHapticTask: Task<Void, Never>?

  private let tick = Timer.publish(every: 1, on: .main, in: .common).autoconnect()

  var body: some View {
    ScrollView(.vertical) {
      Group {
        if !session.todayState.canUseActions {
          VStack(spacing: 10) {
            Text("蹲会儿")
              .font(.headline)

            Text("\(session.todayState.toilet.sessionCount) 次")
              .font(.system(size: 38, weight: .bold, design: .rounded))
              .monospacedDigit()

            Text(session.todayState.actionLockedBody)
              .font(.caption)
              .foregroundStyle(.secondary)
              .multilineTextAlignment(.center)
          }
        } else {
          VStack(spacing: 8) {

            if let stage = session.todayState.currentToiletStage(now: now) {
              Text(stage.title)
                .font(.caption)
                .fontWeight(.semibold)
                .foregroundStyle(stageColor(stage))
            }

            Text(timeText)
              .font(.system(size: 38, weight: .bold, design: .rounded))
              .monospacedDigit()

            Text(statusText)
              .font(.caption2)
              .multilineTextAlignment(.center)
              .foregroundStyle(.secondary)

            if session.todayState.toilet.isRunning {
              Button(session.todayState.toilet.isPaused ? "继续" : "暂停") {
                WKInterfaceDevice.current().play(.click)
                session.sendToiletAction(
                  session.todayState.toilet.isPaused ? "resume" : "pause",
                  elapsedSeconds: elapsedSeconds
                )
              }
              .controlSize(.small)

              Button("收工") {
                showingFinishConfirmation = true
              }
              .buttonStyle(.borderedProminent)
              .controlSize(.small)
            } else {
              Text("需要从 iPhone 开始计时。")
                .font(.caption)
                .foregroundStyle(.secondary)
            }
          }
        }
      }
      .frame(maxWidth: .infinity)
      .padding(.horizontal)
      .padding(.vertical, 8)
    }
    .navigationTitle("蹲会儿")
    .confirmationDialog("确认收工？", isPresented: $showingFinishConfirmation, titleVisibility: .visible) {
      Button("收工并同步", role: .destructive) {
        WKInterfaceDevice.current().play(.success)
        session.sendToiletAction("finish", elapsedSeconds: elapsedSeconds)
      }
      Button("取消", role: .cancel) {}
    } message: {
      Text("只记录这次计时。排便情况可以在 iPhone 的「数据回看」里补充。")
    }
    .onReceive(tick) { date in
      now = date
    }
    .onAppear {
      scheduleNextStageHaptic()
    }
    .onDisappear {
      cancelStageHaptic()
    }
    .onChange(of: session.todayState) { _, _ in
      now = Date()
      scheduleNextStageHaptic()
    }
    .onChange(of: session.isApplicationActive) { _, isActive in
      if isActive {
        now = Date()
        scheduleNextStageHaptic()
      } else {
        cancelStageHaptic()
      }
    }
  }

  private var elapsedSeconds: Int {
    session.todayState.currentToiletElapsedSeconds(now: now)
  }

  private var statusText: String {
    guard session.todayState.toilet.isRunning else {
      return "还没开始计时。"
    }

    if session.todayState.toilet.isPaused {
      return "暂停了，想接着计时就点「继续」。"
    }

    switch session.todayState.currentToiletStage(now: now) {
    case .gentleWarning:
      return "办完就收工，没便意也不用等。"
    case .strongWarning:
      return "已经 10 分钟了，先收工吧，别一直坐着或用力。"
    case .overtime:
      return "这趟有点久了，先起来歇会儿吧。"
    case .severeWarning:
      return "已经 20 分钟了，先结束，别再用力。"
    case .normal, .none:
      return "排完就起身，没了便意也不用等提醒。"
    }
  }

  private var timeText: String {
    guard session.todayState.toilet.isRunning else {
      return "0:00"
    }

    let minutes = elapsedSeconds / 60
    let seconds = elapsedSeconds % 60

    return "\(minutes):\(String(format: "%02d", seconds))"
  }

  private func scheduleNextStageHaptic() {
    cancelStageHaptic()

    guard session.isApplicationActive, session.todayState.toilet.isRunning else {
      lastNotifiedStage = nil
      return
    }

    guard !session.todayState.toilet.isPaused else {
      return
    }

    let scheduleDate = Date()
    let elapsed = session.todayState.currentToiletElapsedSeconds(now: scheduleDate)
    if let currentStage = session.todayState.currentToiletStage(now: scheduleDate), currentStage != .normal {
      playStageHapticIfNeeded(currentStage)
    } else {
      lastNotifiedStage = nil
    }

    guard let boundary = WatchToiletHapticTimeline.nextBoundary(after: elapsed) else {
      return
    }

    let delay = TimeInterval(boundary.elapsedSeconds - elapsed)
    stageHapticTask = Task { @MainActor in
      do {
        try await Task.sleep(for: .seconds(delay))
      } catch {
        return
      }

      guard session.todayState.toilet.isRunning, !session.todayState.toilet.isPaused else {
        return
      }

      now = Date()
      playStageHapticIfNeeded(boundary.stage)
      scheduleNextStageHaptic()
    }
  }

  private func playStageHapticIfNeeded(_ stage: WatchToiletStage) {
    guard stage != .normal, stage != lastNotifiedStage else {
      return
    }

    lastNotifiedStage = stage
    switch stage {
    case .gentleWarning:
      WKInterfaceDevice.current().play(.click)
    case .strongWarning:
      WKInterfaceDevice.current().play(.notification)
    case .overtime:
      WKInterfaceDevice.current().play(.retry)
    case .severeWarning:
      WKInterfaceDevice.current().play(.failure)
    case .normal:
      break
    }
  }

  private func cancelStageHaptic() {
    stageHapticTask?.cancel()
    stageHapticTask = nil
  }

  private func stageColor(_ stage: WatchToiletStage) -> Color {
    switch stage {
    case .normal:
      return .green
    case .gentleWarning:
      return .blue
    case .strongWarning:
      return .yellow
    case .overtime:
      return .orange
    case .severeWarning:
      return .red
    }
  }
}
