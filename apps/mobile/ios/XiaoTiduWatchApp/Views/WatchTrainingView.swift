import Accessibility
import SwiftUI
import WatchKit

private let trainingDiscomfortGuidance = "先停止练习，充分放松。如果练习时出现疼痛，或不适持续、反复出现，请在再次练习前咨询医生或盆底康复专业人员。"

struct WatchTrainingView: View {
  @EnvironmentObject private var session: WatchSessionManager
  @State private var selectedModeId = "beginner"
  @State private var trainingSession: WatchTrainingSession?
  @State private var completedRecord: WatchTrainingRecord?
  @State private var completedEventId: String?
  @State private var showingCancelConfirmation = false
  @State private var phaseBoundaryTask: Task<Void, Never>?
  @State private var saving = false
  @State private var error: String?

  var body: some View {
    Group {
      if let record = completedRecord {
        ScrollView {
          VStack(spacing: 12) {
            Text("记录已结束").font(.headline)
            Text(
              "\(record.completedRepetitions)/\(record.plan.repetitions) 次 · \(record.durationSeconds) 秒"
            )
            if record.feedback == "reported" || record.endReason == "discomfort" {
              Text(trainingDiscomfortGuidance).font(.caption2)
              Text("可在手机暂停训练提醒。").font(.caption2)
            } else {
              Text("计时只能记录节奏和次数，无法判断动作质量。").font(.caption2)
            }
            Text(deliveryText).font(.caption2)
            Button("返回选择") {
              completedRecord = nil
              completedEventId = nil
            }
          }.padding()
        }
      } else if let current = trainingSession {
        if let record = current.record {
          ScrollView {
            VStack(spacing: 10) {
              Text("已结束，请充分放松").font(.headline)
              Text(
                "\(record.completedRepetitions)/\(record.plan.repetitions) 次 · \(record.durationSeconds) 秒"
              ).font(.caption)
              if record.endReason == "discomfort" || record.feedback == "reported" {
                Text(trainingDiscomfortGuidance).font(.caption2)
              } else {
                Text("本次练习有没有不适？可以跳过。离开时会保存已有记录。").font(.caption2)
              }
              if !current.submissionLocked && record.endReason != "discomfort" {
                Button("无不适，保存") { Task { await saveRecord(feedback: "none") } }
                Button("有不适，保存") { Task { await saveRecord(feedback: "reported") } }
              }
              Button(record.feedback == "reported" ? "保留不适反馈并保存" : "跳过并保存") {
                Task { await saveRecord() }
              }
              if let error {
                Text(error).font(.caption2).foregroundStyle(.orange)
                Button("放弃草稿", role: .destructive) { showingCancelConfirmation = true }
              }
              if !session.todayState.canUseActions { Text("请在手机恢复原账号权限后保存。草稿已保留。").font(.caption2) }
            }.disabled(saving).padding()
          }
        } else {
          TrainingSessionContent(
            session: current, canResume: session.todayState.canUseActions && !isStale(current),
            onCancel: {
              pauseTraining()
              showingCancelConfirmation = true
            }, onTogglePause: togglePause,
            onDiscomfort: { finishTraining(reason: "discomfort") })
        }
      } else if !session.todayState.canUseActions {
        WatchActionLockedContent()
      } else {
        TrainingModePicker(
          modes: trainingModes, selectedModeId: $selectedModeId, onStart: startTraining)
      }
    }
    .navigationTitle("菊花抬")
    .navigationBarBackButtonHidden(trainingSession?.record == nil && trainingSession != nil)
    .confirmationDialog(
      trainingSession?.record == nil ? "结束这次练习？" : "放弃这份未同步的草稿？",
      isPresented: $showingCancelConfirmation, titleVisibility: .visible
    ) {
      if trainingSession?.record == nil {
        Button("结束并记录") {
          finishTraining(
            reason: trainingSession.map(isStale) == true ? "interrupted" : "user_stopped")
        }
      }
      Button(trainingSession?.record == nil ? "放弃记录" : "放弃草稿", role: .destructive) {
        guard let current = trainingSession, current.owner == session.todayState.account.owner else { return }
        WatchTrainingDraftStore.clear(current.owner)
        trainingSession = nil
        error = nil
      }
      Button(trainingSession?.record == nil ? "保持暂停" : "保留草稿", role: .cancel) {}
    } message: {
      Text(trainingSession?.record == nil ? "已停止计时，请充分放松。可以保留已完成记录。" : "放弃后无法恢复这份训练记录。")
    }
    .onAppear { restoreTraining() }
    .onDisappear {
      pauseTraining(automatic: true)
      if trainingSession?.record != nil { Task { await saveRecord() } }
    }
    .onChange(of: session.isApplicationActive) { _, active in
      if !active { pauseTraining(automatic: true) }
    }
    .onChange(of: session.todayState.canUseActions) { _, allowed in
      if !allowed { pauseTraining(automatic: true) }
    }
    .onChange(of: session.todayState.account.owner) { _, _ in
      pauseTraining(automatic: true)
      showingCancelConfirmation = false
      error = nil
      trainingSession = nil
      completedRecord = nil
      restoreTraining()
    }
  }
  private var trainingModes: [WatchTrainingMode] {
    WatchTrainingMode.modes(from: session.todayState.trainingModes)
  }
  private func isStale(_ current: WatchTrainingSession) -> Bool {
    !Calendar.current.isDateInToday(current.updatedAt)
  }
  private func restoreTraining() {
    guard trainingSession == nil, let owner = session.todayState.account.owner else { return }
    trainingSession = WatchTrainingDraftStore.load(owner)
  }
  private func startTraining() {
    guard session.isApplicationActive, session.todayState.canUseActions,
      let owner = session.todayState.account.owner,
      let mode = trainingModes.first(where: { $0.id == selectedModeId }) ?? trainingModes.first
    else { return }
    trainingSession = WatchTrainingSession(owner: owner, mode: mode)
    persist()
    startPromptedPhase()
  }
  private func persist() {
    if let current = trainingSession { WatchTrainingDraftStore.save(current) }
  }
  private func announceRelease() {
    WKInterfaceDevice.current().play(.click)
    AccessibilityNotification.Announcement("练习已暂停，请充分放松。").post()
  }
  private func pauseTraining(automatic: Bool = false) {
    phaseBoundaryTask?.cancel()
    phaseBoundaryTask = nil
    guard var current = trainingSession, !current.isFinished else { return }
    // 保持已过期检查点的日期，不能通过浏览页面重新使其可继续。
    if !current.isPaused { current.pause { if automatic { announceRelease() } } }
    trainingSession = current
    persist()
  }
  private func togglePause() {
    guard var current = trainingSession, !current.isFinished else { return }
    if current.isPaused {
      guard session.isApplicationActive, session.todayState.canUseActions, !isStale(current),
        current.owner == session.todayState.account.owner
      else { return }
      current.resume()
      trainingSession = current
      persist()
      startPromptedPhase()
    } else {
      pauseTraining()
    }
  }
  private func startPromptedPhase() {
    guard var current = trainingSession, !current.isPaused, !current.isFinished else {
      scheduleBoundary()
      return
    }
    WKInterfaceDevice.current().play(current.phase == .hold ? .directionUp : .click)
    current.confirmPrompt()
    trainingSession = current
    scheduleBoundary()
  }
  private func scheduleBoundary() {
    phaseBoundaryTask?.cancel()
    phaseBoundaryTask = nil
    guard session.isApplicationActive, session.todayState.canUseActions,
      let current = trainingSession,
      let boundary = current.nextBoundary()
    else { return }
    let id = current.id
    phaseBoundaryTask = Task { @MainActor in
      do { try await Task.sleep(for: .seconds(boundary.delay)) } catch { return }
      guard session.isApplicationActive, session.todayState.canUseActions,
        var active = trainingSession, active.id == id, !active.isPaused,
        active.owner == session.todayState.account.owner
      else {
        pauseTraining(automatic: true)
        return
      }
      active.sample(onInterruptedContraction: announceRelease)
      trainingSession = active
      persist()
      startPromptedPhase()
    }
  }
  private func finishTraining(reason: String) {
    phaseBoundaryTask?.cancel()
    phaseBoundaryTask = nil
    guard var current = trainingSession else { return }
    current.finish(reason: reason)
    trainingSession = current
    persist()
  }
  private func saveRecord(feedback: String? = nil) async {
    guard !saving, var current = trainingSession, var record = current.record else { return }
    saving = true
    defer { saving = false }
    if let feedback, !current.submissionLocked, record.endReason != "discomfort" { record.feedback = feedback }
    current.record = record
    current.submissionLocked = true
    trainingSession = current
    persist()
    guard
      let eventId = await session.sendTrainingFinished(
        owner: current.owner, record: record, finalizedAt: current.finalizedAt)
    else {
      guard current.owner == session.todayState.account.owner else { return }
      error = session.lastError ?? "草稿还在手表上，请稍后重试。"
      return
    }
    WatchTrainingDraftStore.clear(current.owner)
    // 异步入队期间账号可能变化，禁止把旧账号结果显示到新账号。
    guard current.owner == session.todayState.account.owner else { return }
    trainingSession = nil
    completedRecord = record
    completedEventId = eventId
    error = nil
  }
  private var deliveryText: String {
    guard let delivery = session.trainingDelivery, delivery.eventId == completedEventId else {
      return "还在等 iPhone 确认。"
    }
    switch delivery.disposition {
    case .accepted, .duplicate: return "iPhone 已确认保存。"
    case .rejected: return "iPhone 未接受记录，请查看首页原因。"
    case .retry: return "这条先存在手表上。连上 iPhone 后会接着同步。"
    }
  }
}
private struct TrainingModePicker: View {
  var modes: [WatchTrainingMode]
  @Binding var selectedModeId: String
  var onStart: () -> Void

  var body: some View {
    ScrollView(.vertical) {
      VStack(alignment: .leading, spacing: 8) {
        Text("选择节奏")
          .font(.headline)
          .padding(.horizontal, 2)

        Text("有盆底疼痛、排尿或排便困难，或已知盆底肌过紧，先咨询医生或盆底康复专业人员。术后或孕产期按专业建议安排。")
          .font(.caption2)
          .foregroundStyle(.secondary)
        Text("想象要忍住排气，轻轻向内、向上提，腹部、臀部和大腿保持放松，自然呼吸。排尿时不要练。")
          .font(.caption2)
          .foregroundStyle(.secondary)
        Text("每次完全松开后再收缩。提示太快可以暂停，也可在手机延长放松时间。出现疼痛或其他不适就停下。")
          .font(.caption2)
          .foregroundStyle(.secondary)
        Text("来电、息屏或节奏提示中断时，先放松再看手表。")
          .font(.caption2)
          .foregroundStyle(.secondary)

        ForEach(modes) { mode in
          Button {
            selectedModeId = mode.id
          } label: {
            TrainingModeOption(mode: mode, isSelected: selectedModeId == mode.id)
          }
          .buttonStyle(.plain)
        }

        Button {
          onStart()
        } label: {
          Label("已了解，开始准备", systemImage: "play.fill")
            .font(.headline)
            .frame(maxWidth: .infinity)
        }
        .buttonStyle(.borderedProminent)
        .controlSize(.large)

        Text("手表记录本组节奏、时间和完成次数，并发送到 iPhone。")
          .font(.caption2)
          .foregroundStyle(.secondary)
          .multilineTextAlignment(.center)
          .frame(maxWidth: .infinity)
      }
      .padding(.horizontal)
      .padding(.vertical, 8)
    }
  }
}

private struct TrainingModeOption: View {
  var mode: WatchTrainingMode
  var isSelected: Bool

  var body: some View {
    HStack(spacing: 8) {
      VStack(alignment: .leading, spacing: 3) {
        Text(mode.title + (mode.isAdjusted ? " · 已调整" : ""))
          .fontWeight(.semibold)
        Text(mode.subtitle)
          .font(.caption2)
          .foregroundStyle(.secondary)
      }

      Spacer(minLength: 4)

      VStack(alignment: .trailing, spacing: 2) {
        Text("\(mode.totalDurationSeconds) 秒")
          .font(.caption2)
          .foregroundStyle(.secondary)

        Image(systemName: isSelected ? "checkmark.circle.fill" : "circle")
          .foregroundStyle(isSelected ? .green : .secondary)
          .imageScale(.medium)
      }
    }
    .padding(.horizontal, 10)
    .padding(.vertical, 9)
    .frame(maxWidth: .infinity)
    .background {
      RoundedRectangle(cornerRadius: 8, style: .continuous)
        .fill(isSelected ? Color.green.opacity(0.18) : Color.secondary.opacity(0.12))
    }
  }
}

private struct TrainingSessionContent: View {
  var session: WatchTrainingSession
  var canResume: Bool
  var onCancel: () -> Void
  var onTogglePause: () -> Void
  var onDiscomfort: () -> Void
  var body: some View {
    TimelineView(.periodic(from: session.startedAt, by: 0.2)) { _ in
      let snapshot = session.snapshot()
      ScrollView {
        VStack(spacing: 10) {
          Text(session.isPaused ? "已暂停，请充分放松" : snapshot.phase.title).font(.headline)
          Text(
            session.isPaused || snapshot.remainingSeconds == 0
              ? "—" : "\(snapshot.remainingSeconds)"
          )
          .font(.system(size: 44, weight: .bold, design: .rounded)).monospacedDigit()
          ProgressView(value: snapshot.progress).tint(.green)
          Text("已完成 \(session.completedRepetitions)/\(session.mode.rounds) 次").font(.caption)
          Text(session.isPaused ? "停止收缩，充分放松，正常呼吸。" : "正常呼吸。提示中断时先放松，出现疼痛或其他不适就停下。").font(.caption2)
          if session.interrupted { Text("节奏已中断，不会补记次数。").font(.caption2) }
          if !canResume { Text("旧日期进度或当前权限不可继续，可结束并保留记录。").font(.caption2) }
          Button(session.isPaused ? "继续，先放松" : "暂停") { onTogglePause() }.disabled(
            session.isPaused && !canResume)
          Button("结束本组") { onCancel() }
          Button("因不适停止", role: .destructive) { onDiscomfort() }
        }.padding()
      }
    }
  }
}
