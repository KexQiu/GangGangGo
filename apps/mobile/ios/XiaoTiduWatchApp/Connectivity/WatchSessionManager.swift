import Combine
import Foundation

@MainActor
final class WatchSessionManager: ObservableObject {
  @Published private(set) var isApplicationActive = true
  @Published private(set) var isReachable = false
  @Published private(set) var lastAckMessage: String?
  @Published private(set) var lastError: String?
  @Published private(set) var lastSyncedAt: Date?
  @Published private(set) var pendingEventCount = 0
  @Published private(set) var pendingHabitTargets: [WatchHabitTarget] = []
  @Published private(set) var pendingEventSummaries: [String] = []
  @Published private(set) var trainingDelivery:
    (eventId: String, disposition: WatchDeliveryDisposition)?
  @Published private(set) var todayState: WatchTodayState

  private let connectivityClient: WatchConnectivityClient
  private let eventQueue: WatchOfflineEventQueue
  private let stateStore: WatchStateStore
  private var pendingSnapshot = WatchPendingQueueSnapshot()
  private var ownerConfirmed = false
  private var refreshTimeout: Task<Void, Never>?
  private var refreshRequest: UUID?
  private var refreshBackoff = WatchRefreshBackoff()
  private var stateRefreshTask: Task<Void, Never>?
  private var isResolvingDelivery = false
  private var deliveryBackoff = WatchRefreshBackoff()
  private var deliveryRetryTask: Task<Void, Never>?
  private var deliveryAttempts: [String: UUID] = [:]
  private var deliveryTimeouts: [String: Task<Void, Never>] = [:]

  init(
    connectivityClient: WatchConnectivityClient = WatchConnectivityClient(),
    eventQueue: WatchOfflineEventQueue = WatchOfflineEventQueue(),
    stateStore: WatchStateStore = WatchStateStore()
  ) {
    self.connectivityClient = connectivityClient
    self.eventQueue = eventQueue
    self.stateStore = stateStore
    todayState = stateStore.load()

    bindConnectivityClient()
    activate()
    refreshPendingEventState()
  }

  func activate() {
    guard connectivityClient.isSupported else {
      lastError = "这块手表暂时没法和 iPhone 同步。"
      return
    }

    connectivityClient.activate()
    isReachable = connectivityClient.isReachable
    requestLatestStateIfPossible()
  }

  func setApplicationActive(_ isActive: Bool) {
    isApplicationActive = isActive
    cancelStateRefreshRetry()
    deliveryRetryTask?.cancel()
    deliveryRetryTask = nil

    guard isActive else {
      ownerConfirmed = false
      cancelRefreshRequest()
      return
    }

    refreshBackoff.reset()
    requestLatestStateIfPossible()
    flushPendingEventsIfPossible()
  }

  func sendTrainingFinished(
    owner: WatchEventOwner, record: WatchTrainingRecord, finalizedAt: String? = nil
  ) async -> String? {
    guard ensureActionAllowed(), owner == todayState.account.owner else {
      lastError = "草稿还在手表上。切回原来的账号，恢复手表操作后再保存。"
      return nil
    }
    let event = WatchOutboundEvent.trainingFinished(
      owner: owner, session: record, finalizedAt: finalizedAt)
    // 调用方只有在入队完成后才清除草稿。
    guard await enqueueForDelivery(event) else { return nil }
    trainingDelivery = (event.id, .retry)
    flushPendingEventsIfPossible()
    return event.id
  }

  func sendHabitSelection(target: WatchHabitTarget, recordVersion: String, level: String?, fieldVersion: String? = nil) {
    guard ensureActionAllowed(), !pendingHabitTargets.contains(target) else { return }
    guard target.owner == todayState.account.owner, target.date == todayState.date,
      target.date == WatchDateParser.localDay(),
      (level != nil && fieldVersion != nil ? todayState.habits.fieldVersion(target.key) == fieldVersion : todayState.habits.recordVersion == recordVersion)
    else {
      lastError = "小账本已变化。请同步后重新查看。"
      requestLatestStateIfPossible()
      return
    }
    pendingHabitTargets.append(target)
    sendOrQueue(.habitSelected(target: target, recordVersion: recordVersion, level: level, fieldVersion: fieldVersion))
  }

  func sendToiletAction(_ action: String, elapsedSeconds: Int) {
    guard ensureActionAllowed(), let owner = todayState.account.owner else {
      return
    }

    guard let sessionId = todayState.toilet.sessionId else {
      lastError = "请先同步当前计时。"
      return
    }
    sendOrQueue(
      .toiletTimerAction(
        owner: owner, sessionId: sessionId, action: action, elapsedSeconds: elapsedSeconds))
  }

  private func bindConnectivityClient() {
    connectivityClient.onActivationCompleted = { [weak self] error in
      Task { @MainActor [weak self] in
        self?.handleActivationCompleted(error: error)
      }
    }

    connectivityClient.onReachabilityChanged = { [weak self] isReachable in
      Task { @MainActor [weak self] in
        self?.handleReachabilityChanged(isReachable)
      }
    }

    connectivityClient.onPayloadReceived = { [weak self] payload in
      Task { @MainActor [weak self] in
        self?.updateState(from: payload)
      }
    }
  }

  private func handleActivationCompleted(error: Error?) {
    isReachable = connectivityClient.isReachable
    lastError = error.map(friendlyConnectivityMessage)
    flushPendingEventsIfPossible()
    requestLatestStateIfPossible()
  }

  private func handleReachabilityChanged(_ reachable: Bool) {
    let didReconnect = reachable && !isReachable
    isReachable = reachable

    guard reachable else {
      ownerConfirmed = false
      cancelRefreshRequest()
      if isApplicationActive {
        scheduleStateRefreshRetry()
      }
      return
    }

    if didReconnect {
      ownerConfirmed = false
      cancelRefreshRequest()
      deliveryRetryTask?.cancel()
      deliveryRetryTask = nil
      deliveryBackoff.reset()
    }
    flushPendingEventsIfPossible()
    requestLatestStateIfPossible()
  }

  private func sendOrQueue(_ event: WatchOutboundEvent) {
    // 实时发送同样先持久化，ACK 丢失或进程退出后仍可重放。
    Task {
      guard await enqueueForDelivery(event) else { return }
      flushPendingEventsIfPossible()
    }
  }

  private func enqueueForDelivery(_ event: WatchOutboundEvent) async -> Bool {
    do {
      let snapshot = try await eventQueue.enqueue(event)
      applyPendingSnapshot(snapshot)
      lastError = nil
      return true
    } catch {
      applyPendingSnapshot(await eventQueue.snapshot())
      lastError = error.localizedDescription
      return false
    }
  }

  private func deliver(_ event: WatchOutboundEvent) {
    guard let message = event.messageDictionary else {
      finishDelivery(event, disposition: .retry, message: "这条操作没发出去，先留在手表上，等会儿再试。")
      return
    }
    lastError = nil
    let attempt = UUID()
    deliveryAttempts[event.id] = attempt
    deliveryTimeouts[event.id] = Task { @MainActor [weak self] in
      do { try await Task.sleep(for: .seconds(15)) } catch { return }
      self?.handleDeliveryResult(
        .failure(
          NSError(
            domain: "WatchDelivery", code: 1,
            userInfo: [NSLocalizedDescriptionKey: "同步超时了。这条先留在手表上，等会儿会再试。"])), event: event,
        attempt: attempt)
    }
    connectivityClient.sendMessage(message) { [weak self] result in
      Task { @MainActor [weak self] in
        self?.handleDeliveryResult(result, event: event, attempt: attempt)
      }
    }
  }

  private func handleDeliveryResult(
    _ result: Result<[String: Any], Error>, event: WatchOutboundEvent, attempt: UUID
  ) {
    guard deliveryAttempts[event.id] == attempt else { return }
    deliveryAttempts.removeValue(forKey: event.id)
    deliveryTimeouts.removeValue(forKey: event.id)?.cancel()
    switch result {
    case .success(let reply):
      var disposition = WatchDeliveryDisposition.classify(reply, eventId: event.id)
      if reply["eventId"] as? String == event.id && event.event.owner == todayState.account.owner {
        _ = updateStateIfPresent(in: reply, replay: false)
      }
      if disposition == .rejected && event.event.owner != todayState.account.owner { disposition = .retry }
      finishDelivery(event, disposition: disposition, message: reply["message"] as? String)
    case .failure(let error):
      finishDelivery(event, disposition: .retry, message: friendlyConnectivityMessage(for: error))
    }
  }

  private func finishDelivery(
    _ event: WatchOutboundEvent, disposition: WatchDeliveryDisposition, message: String?
  ) {
    isResolvingDelivery = true
    Task { [weak self, eventQueue] in
      let snapshot = await eventQueue.resolve(eventId: event.id, disposition: disposition)
      guard let self else { return }
      applyPendingSnapshot(snapshot)
      guard event.event.owner == todayState.account.owner else {
        isResolvingDelivery = false
        flushPendingEventsIfPossible()
        return
      }
      if trainingDelivery?.eventId == event.id { trainingDelivery = (event.id, disposition) }
      switch disposition {
      case .accepted, .duplicate:
        lastAckMessage = disposition == .accepted ? "iPhone 上已经记好了。" : "iPhone 上已经有这条记录了。"
        lastError = nil
        deliveryBackoff.reset()
      case .rejected:
        lastAckMessage = nil
        lastError = message ?? "这条没存上，手表也不会继续重试了。"
        deliveryBackoff.reset()
      case .retry:
        lastAckMessage = nil
        lastError = message ?? "这条先存在手表上。连上 iPhone 后会接着同步。"
        scheduleDeliveryRetry()
      }
      isResolvingDelivery = false
      if disposition != .retry { flushPendingEventsIfPossible() }
    }
  }

  private func scheduleDeliveryRetry() {
    guard deliveryRetryTask == nil,
      let delay = deliveryBackoff.takeNextDelay(isApplicationActive: isApplicationActive)
    else { return }
    deliveryRetryTask = Task { @MainActor [weak self] in
      do { try await Task.sleep(for: .seconds(delay)) } catch { return }
      guard let self else { return }
      deliveryRetryTask = nil
      flushPendingEventsIfPossible()
    }
  }

  private func flushPendingEventsIfPossible() {
    guard connectivityClient.isReadyToSend, deliveryRetryTask == nil, !isResolvingDelivery,
      deliveryAttempts.isEmpty
    else { return }
    guard ownerConfirmed else { requestLatestStateIfPossible(); return }
    let owner = todayState.account.owner
    let allowDelivery = todayState.account.isLoggedIn && todayState.canUseActions
    Task { [weak self, eventQueue] in
      guard let self, !isResolvingDelivery, deliveryRetryTask == nil, deliveryAttempts.isEmpty
      else { return }
      let batch = await eventQueue.beginReplay(allowDelivery: allowDelivery, owner: owner)
      applyPendingSnapshot(batch.snapshot)
      for event in batch.events {
        if ownerConfirmed && connectivityClient.isReadyToSend && todayState.canUseActions
          && todayState.account.owner == event.event.owner {
          deliver(event)
        } else {
          applyPendingSnapshot(await eventQueue.deliveryFailed(eventId: event.id))
          if ownerConfirmed && todayState.account.owner != event.event.owner { flushPendingEventsIfPossible() }
        }
      }
    }
  }

  private func refreshPendingEventState() {
    Task { [weak self, eventQueue] in
      let snapshot = await eventQueue.snapshot()
      self?.applyPendingSnapshot(snapshot)
    }
  }

  private func applyPendingSnapshot(_ snapshot: WatchPendingQueueSnapshot) {
    pendingSnapshot = snapshot
    let visible = snapshot.visible(to: todayState.account.isLoggedIn ? todayState.account.owner : nil)
    pendingHabitTargets = visible.habitTargets
    pendingEventCount = visible.count
    pendingEventSummaries = visible.summaries
  }

  @discardableResult
  private func updateState(from payload: [String: Any], replay: Bool = true) -> Bool {
    let decodedState: WatchTodayState?

    if let stateJson = payload["stateJson"] as? String,
      let data = stateJson.data(using: .utf8)
    {
      decodedState = try? JSONDecoder().decode(WatchTodayState.self, from: data)
    } else {
      let rawState = dictionaryValue(payload["state"]) ?? payload
      if JSONSerialization.isValidJSONObject(rawState),
        let data = try? JSONSerialization.data(withJSONObject: rawState)
      {
        decodedState = try? JSONDecoder().decode(WatchTodayState.self, from: data)
      } else {
        decodedState = nil
      }
    }

    guard let decodedState else {
      lastError = "手表没能读懂这次同步的内容。可以在 iPhone 上再同步一次。"
      return false
    }

    // Applies to unsolicited state, refresh replies and ACK snapshots alike.
    guard decodedState.revision > todayState.revision else { return decodedState == todayState }
    if decodedState.account.owner != todayState.account.owner {
      deliveryRetryTask?.cancel()
      deliveryRetryTask = nil
      deliveryBackoff.reset()
      lastAckMessage = nil
      trainingDelivery = nil
    }

    todayState = decodedState
    applyPendingSnapshot(pendingSnapshot)
    refreshBackoff.reset()
    cancelStateRefreshRetry()
    lastError = nil
    lastSyncedAt = Date()
    stateStore.save(todayState)
    if replay { flushPendingEventsIfPossible() }
    return true
  }

  private func updateStateIfPresent(in payload: [String: Any], replay: Bool = true) -> Bool {
    guard payload["stateJson"] is String || dictionaryValue(payload["state"]) != nil else {
      return false
    }

    return updateState(from: payload, replay: replay)
  }

  private func dictionaryValue(_ value: Any?) -> [String: Any]? {
    if let dictionary = value as? [String: Any] {
      return dictionary
    }

    if let dictionary = value as? NSDictionary {
      var result: [String: Any] = [:]
      for (key, value) in dictionary {
        guard let key = key as? String else {
          continue
        }
        result[key] = value
      }
      return result
    }

    return nil
  }

  private func requestLatestStateIfPossible() {
    guard isApplicationActive else {
      return
    }

    guard connectivityClient.isReadyToSend else {
      scheduleStateRefreshRetry()
      return
    }

    guard refreshRequest == nil else { return }
    let request = UUID()
    refreshRequest = request
    refreshTimeout = Task { @MainActor [weak self] in
      do { try await Task.sleep(for: .seconds(15)) } catch { return }
      guard let self, refreshRequest == request else { return }
      cancelRefreshRequest()
      scheduleStateRefreshRetry()
    }
    connectivityClient.sendMessage(
      [
        "requestedAt": ISO8601DateFormatter().string(from: Date()),
        "type": "request_today_state",
      ]
    ) { [weak self] result in
      Task { @MainActor [weak self] in
        guard let self, refreshRequest == request else { return }
        cancelRefreshRequest()
        switch result {
        case .success(let reply):
          guard updateStateIfPresent(in: reply, replay: false) else {
            scheduleStateRefreshRetry()
            return
          }
          ownerConfirmed = true
          flushPendingEventsIfPossible()
          refreshBackoff.reset()
          cancelStateRefreshRetry()
        case .failure(let error):
          lastError = friendlyConnectivityMessage(for: error)
          scheduleStateRefreshRetry()
        }
      }
    }
  }

  private func scheduleStateRefreshRetry() {
    guard let delay = refreshBackoff.takeNextDelay(isApplicationActive: isApplicationActive) else {
      return
    }

    cancelStateRefreshRetry()

    stateRefreshTask = Task { @MainActor [weak self] in
      do {
        try await Task.sleep(for: .seconds(delay))
      } catch {
        return
      }

      guard let self, isApplicationActive else {
        return
      }

      stateRefreshTask = nil
      requestLatestStateIfPossible()
    }
  }

  private func cancelRefreshRequest() {
    refreshTimeout?.cancel()
    refreshTimeout = nil
    refreshRequest = nil
  }

  private func cancelStateRefreshRetry() {
    stateRefreshTask?.cancel()
    stateRefreshTask = nil
  }

  private func friendlyConnectivityMessage(for error: Error) -> String {
    let message = error.localizedDescription
    if (error as NSError).domain == "WatchDelivery" { return message }

    if message.localizedCaseInsensitiveContains("not reachable") {
      return "打开 iPhone 上的小提督，再到「我的」里的 Apple Watch 页面点同步。"
    }

    if message.localizedCaseInsensitiveContains("not paired") {
      return "还没有找到配对的 Apple Watch。"
    }

    #if DEBUG
    return message
    #else
    return "这次没同步上。打开 iPhone 上的小提督，再试一下。"
    #endif
  }

  private func ensureActionAllowed() -> Bool {
    guard todayState.account.isLoggedIn else {
      lastAckMessage = nil
      lastError = "先在 iPhone 上登录小提督。"
      return false
    }

    guard todayState.canUseActions else {
      lastAckMessage = nil
      lastError = todayState.actionLockedBody
      return false
    }

    return true
  }
}
