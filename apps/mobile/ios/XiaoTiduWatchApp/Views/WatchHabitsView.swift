import SwiftUI
import WatchKit

struct WatchHabitsView: View {
  @EnvironmentObject private var session: WatchSessionManager
  @State private var selection: HabitSelection?

  private let items = [
    WatchHabitItem(key: "water", title: "饮水", levels: ["0–3杯", "4–7杯", "8杯及以上"]),
    WatchHabitItem(key: "fiber", title: "蔬果全谷", levels: ["较少", "有一些", "较丰富"]),
    WatchHabitItem(key: "movement", title: "活动", levels: ["少于10分钟", "10–29分钟", "30分钟及以上"]),
    WatchHabitItem(key: "bowel", title: "排便", levels: ["困难", "一般", "顺畅"]),
  ]

  var body: some View {
    Group {
      if session.todayState.canUseActions, let owner = session.todayState.account.owner {
        List {
          ForEach(items) { item in
            let target = WatchHabitTarget(owner: owner, date: session.todayState.date, key: item.key)
            let recorded = item.isDone(in: session.todayState)
            let pending = session.pendingHabitTargets.contains(target)
            Button {
              selection = HabitSelection(item: item, target: target, recorded: recorded,
                recordVersion: session.todayState.habits.recordVersion, fieldVersion: session.todayState.habits.fieldVersion(item.key))
            } label: {
              VStack(alignment: .leading, spacing: 3) {
                Text(item.title).fontWeight(.semibold)
                Text(pending ? "待同步" : (recorded ? "已记录，查看" : "选择分档"))
                  .font(.caption2).foregroundStyle(.secondary)
              }
            }.disabled(pending)
          }
          if let message = session.lastError {
            Text(message).font(.footnote)
          }
        }
      } else {
        WatchActionLockedContent()
      }
    }
    .navigationTitle("小账本")
    .sheet(item: $selection) { selected in
      List {
        Text(selected.item.title).font(.headline)
        if let version = selected.recordVersion {
          if selected.recorded {
            Text("此项已记录。在 iPhone 首页的「今日小账本」点「\(selected.item.title)」查看具体分档。").font(.footnote)
            Button("清除此项", role: .destructive) { save(nil, selected, version) }
          } else {
            if selected.item.key == "water" { Text("每杯约 200 mL").font(.footnote) }
            ForEach(Array(zip(["low", "medium", "good"], selected.item.levels)), id: \.0) { level, label in
              Button(label) { save(level, selected, version) }
            }
            if selected.item.key == "bowel" {
              Button("截至目前未排便") { save("not_today", selected, version) }
            }
          }
        } else {
          Text("请先打开 iPhone 上的小提督并同步小账本。").font(.footnote)
        }
        Button("返回") { selection = nil }
      }
    }
  }

  private func save(_ level: String?, _ selection: HabitSelection, _ version: String) {
    WKInterfaceDevice.current().play(.click)
    session.sendHabitSelection(target: selection.target, recordVersion: version, level: level, fieldVersion: selection.fieldVersion)
    self.selection = nil
  }
}

private struct HabitSelection: Identifiable {
  var id: String { item.key }
  var item: WatchHabitItem
  var target: WatchHabitTarget
  var recorded: Bool
  var recordVersion: String?
  var fieldVersion: String?
}

private struct WatchHabitItem: Identifiable {
  var id: String { key }
  var key: String
  var title: String
  var levels: [String]

  func isDone(in state: WatchTodayState) -> Bool {
    switch key {
    case "water": return state.habits.waterDone
    case "fiber": return state.habits.fiberDone
    case "movement": return state.habits.movementDone
    case "bowel": return state.habits.bowelDone
    default: return false
    }
  }
}
