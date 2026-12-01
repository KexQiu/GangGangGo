import Foundation
import SwiftUI

private enum WatchRoute: Hashable {
  case training
  case habits
  case toilet
}

private enum WatchDeepLink {
  static let scheme = "xiaotidu-watch"

  static func route(from url: URL) -> WatchRoute? {
    guard url.scheme == scheme else {
      return nil
    }

    let routeName = url.host ?? url.pathComponents.dropFirst().first ?? ""

    switch routeName {
    case "training":
      return .training
    case "habits":
      return .habits
    case "toilet":
      return .toilet
    default:
      return nil
    }
  }

  static func isHome(_ url: URL) -> Bool {
    guard url.scheme == scheme else {
      return false
    }

    return url.host == "home" || url.pathComponents.dropFirst().first == "home"
  }
}

struct WatchHomeView: View {
  @EnvironmentObject private var session: WatchSessionManager
  @State private var path: [WatchRoute] = []

  var body: some View {
    NavigationStack(path: $path) {
      List {
        Section {
          statusRows
        }

        if !session.todayState.canUseActions {
          Section {
            VStack(alignment: .leading, spacing: 5) {
              Text(session.todayState.actionLockedTitle)
                .fontWeight(.semibold)
              Text(session.todayState.actionLockedBody)
                .font(.caption2)
                .foregroundStyle(.secondary)
            }
          }
        }

        Section {
          Text(connectivityText)
            .font(.footnote)
            .foregroundStyle(.secondary)

          if let lastAckMessage = session.lastAckMessage {
            Text(lastAckMessage)
              .font(.footnote)
              .foregroundStyle(.green)
          }

          if let lastError = session.lastError {
            Text(lastError)
              .font(.footnote)
              .foregroundStyle(.orange)
          }

          if let lastSyncedAt = session.lastSyncedAt {
            Text("上次同步 \(lastSyncedAt.formatted(date: .omitted, time: .standard))")
              .font(.caption2)
              .foregroundStyle(.secondary)
          }
        } header: {
          Text("同步")
        }

        if session.pendingEventCount > 0 {
          Section {
            ForEach(Array(session.pendingEventSummaries.enumerated()), id: \.offset) { _, summary in
              Label(summary, systemImage: "clock.arrow.circlepath")
                .font(.caption)
            }
          } header: {
            Text("还等着同步")
          } footer: {
            Text("打开 iPhone 上的小提督，连上后会接着同步。")
          }
        }
      }
      .navigationTitle("小提督")
      .navigationDestination(for: WatchRoute.self) { route in
        destination(for: route)
      }
      .onOpenURL { url in
        handleDeepLink(url)
      }
    }
  }

  @ViewBuilder
  private var statusRows: some View {
    if session.todayState.canUseActions {
      NavigationLink(value: WatchRoute.training) {
        StatusTile(route: .training, title: "菊花抬", value: trainingValue)
      }

      NavigationLink(value: WatchRoute.habits) {
        StatusTile(route: .habits, title: "小账本", value: "\(session.todayState.habits.completion)/4")
      }

      NavigationLink(value: WatchRoute.toilet) {
        StatusTile(route: .toilet, title: "蹲会儿", value: toiletValue)
      }
    } else {
      StatusTile(route: .training, title: "菊花抬", value: trainingValue)
      StatusTile(route: .habits, title: "小账本", value: "\(session.todayState.habits.completion)/4")
      StatusTile(route: .toilet, title: "蹲会儿", value: toiletValue)
    }
  }

  @ViewBuilder
  private func destination(for route: WatchRoute) -> some View {
    switch route {
    case .training:
      WatchTrainingView()
    case .habits:
      WatchHabitsView()
    case .toilet:
      WatchToiletView()
    }
  }

  private func handleDeepLink(_ url: URL) {
    if WatchDeepLink.isHome(url) {
      path.removeAll()
      return
    }

    guard let route = WatchDeepLink.route(from: url), canOpen(route) else {
      return
    }

    path = [route]
  }

  private func canOpen(_ route: WatchRoute) -> Bool {
    guard session.todayState.canUseActions else {
      return false
    }

    if route == .toilet {
      return session.todayState.toilet.isRunning
    }

    return true
  }

  private var connectivityText: String {
    if session.isReachable {
      return "连上 iPhone 了"
    }

    return session.pendingEventCount > 0 ? "还有 \(session.pendingEventCount) 条等着同步" : "还没连上 iPhone"
  }

  private var toiletValue: String {
    "\(session.todayState.toilet.sessionCount) 次"
  }

  private var trainingValue: String {
    session.todayState.training.done
      ? "记录目标完成"
      : "\(session.todayState.training.completedSets) 组"
  }
}

private struct StatusTile: View {
  var route: WatchRoute
  var title: String
  var value: String

  var body: some View {
    HStack(spacing: 8) {
      Group {
        switch route {
        case .training:
          FlowerLiftIcon(size: 22)
        case .toilet:
          SquatIcon(size: 22)
        case .habits:
          Image(systemName: "list.bullet")
            .font(.system(size: 18, weight: .semibold))
        }
      }
      .foregroundStyle(.mint)
      .frame(width: 24, height: 24)
      .accessibilityHidden(true)
      Text(title)
      Spacer()
      Text(value)
        .fontWeight(.semibold)
        .foregroundStyle(.green)
    }
  }
}

struct WatchActionLockedContent: View {
  @EnvironmentObject private var session: WatchSessionManager

  var body: some View {
    VStack(spacing: 10) {
      Image(systemName: "lock.circle.fill")
        .font(.system(size: 34, weight: .bold))
        .foregroundStyle(.yellow)

      Text(session.todayState.actionLockedTitle)
        .font(.headline)

      Text(session.todayState.actionLockedBody)
        .font(.caption)
        .foregroundStyle(.secondary)
        .multilineTextAlignment(.center)
    }
    .padding()
  }
}
