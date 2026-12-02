import Foundation

// 以可控传输替代 WCSession，编译并运行真实 WatchSessionManager。
// 不替代 watchOS scheme 构建或配对设备验收。
final class WatchConnectivityClient {
  var onActivationCompleted: ((Error?) -> Void)?
  var onPayloadReceived: (([String: Any]) -> Void)?
  var onReachabilityChanged: ((Bool) -> Void)?
  var isReadyToSend = false
  var isSupported = true
  var isReachable: Bool { isReadyToSend }
  var stateJSON = ""
  var holdRefresh = false
  var pendingRefresh: ((Result<[String: Any], Error>) -> Void)?
  var sentEvents: [([String: Any], (Result<[String: Any], Error>) -> Void)] = []
  func activate() {}
  func sendMessage(
    _ message: [String: Any], completion: @escaping (Result<[String: Any], Error>) -> Void
  ) {
    if message["type"] as? String == "request_today_state" {
      if holdRefresh { pendingRefresh = completion } else { completion(.success(["stateJson": stateJSON])) }
    } else {
      sentEvents.append((message, completion))
    }
  }
}

final class WatchStateStore {
  var state: WatchTodayState = .placeholder
  init(state: WatchTodayState = .placeholder) { self.state = state }
  func load() -> WatchTodayState { state }
  func save(_ state: WatchTodayState) { self.state = state }
}

@main
struct WatchSessionManagerTestMain {
  @MainActor
  static func main() async throws {
    let data = try Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[1]))
    let state = try JSONDecoder().decode(WatchTodayState.self, from: data)
    let suite = "com.kex.xiaotidu.manager-tests.\(UUID().uuidString)"
    let defaults = UserDefaults(suiteName: suite)!
    defer { defaults.removePersistentDomain(forName: suite) }
    let queue = WatchOfflineEventQueue(defaults: defaults)
    let client = WatchConnectivityClient()
    client.stateJSON = String(decoding: data, as: UTF8.self)
    let manager = WatchSessionManager(
      connectivityClient: client, eventQueue: queue, stateStore: WatchStateStore(state: state))
    client.isReadyToSend = true
    var expiredRecord = makeRecord()
    expiredRecord.endedAt = "2000-01-01T00:00:00.000Z"
    let expiredId = await manager.sendTrainingFinished(owner: state.account.owner!, record: expiredRecord)
    try expect(expiredId == nil && manager.lastError?.contains("24 小时") == true,
      "the caller must retain its draft and see the reason when the queue cannot accept it")
    try expect(client.sentEvents.isEmpty, "a failed enqueue must not start a delivery")
    let id = await manager.sendTrainingFinished(owner: state.account.owner!, record: makeRecord())!
    try await waitFor { client.sentEvents.count == 1 }
    try expect(await queue.snapshot().count == 1, "live delivery must persist before sending")
    let firstReply = client.sentEvents[0].1
    firstReply(.success(["eventId": id, "status": "retryable", "stateJson": client.stateJSON]))
    try await waitFor { manager.lastError != nil }
    try expect(await queue.snapshot().count == 1, "retryable ACK must retain event")
    try expect(client.sentEvents.count == 1, "ACK state refresh must not bypass retry backoff")
    try expect(manager.trainingDelivery?.disposition == .retry, "training must not claim saved")

    manager.setApplicationActive(true)
    try await waitFor { client.sentEvents.count == 2 }
    firstReply(.success(["eventId": id, "status": "accepted"]))
    // 旧尝试的迟到回执不能移除仍由新尝试处理的事件。
    try await Task.sleep(for: .milliseconds(20))
    try expect(await queue.snapshot().count == 1, "late ACK must not resolve a new attempt")
    client.sentEvents[1].1(.success(["eventId": "wrong", "status": "accepted"]))
    try await waitFor { manager.lastError != nil }
    try expect(await queue.snapshot().count == 1, "wrong event ID must not acknowledge")

    manager.setApplicationActive(true)
    try await waitFor { client.sentEvents.count == 3 }
    client.sentEvents[2].1(.success(["eventId": id, "status": "duplicate"]))
    try await waitFor { manager.pendingEventCount == 0 }
    try expect(await queue.snapshot().count == 0, "confirmed duplicate must leave queue")
    try expect(
      manager.trainingDelivery?.disposition == .duplicate, "training must show confirmed save")

    let rejectedId = await manager.sendTrainingFinished(
      owner: state.account.owner!, record: makeRecord())!
    try await waitFor { client.sentEvents.count == 4 }
    client.sentEvents[3].1(
      .success(["eventId": rejectedId, "status": "rejected", "message": "account changed"]))
    try await waitFor { manager.trainingDelivery?.disposition == .rejected }
    try expect(await queue.snapshot().count == 0, "permanent refusal must stop retrying")
    try expect(manager.lastError == "account changed", "permanent refusal must be visible")

    let unansweredId = await manager.sendTrainingFinished(
      owner: state.account.owner!, record: makeRecord())!
    try await waitFor { client.sentEvents.count == 5 }
    try await waitFor(attempts: 2_000) { manager.lastError?.contains("超时") == true }
    try expect(
      await queue.snapshot().count == 1, "missing callback must time out without losing the event")
    manager.setApplicationActive(true)
    try await waitFor { client.sentEvents.count == 6 }
    client.sentEvents[5].1(.success(["eventId": unansweredId, "status": "accepted"]))
    try await waitFor { manager.trainingDelivery?.disposition == .accepted }
    try expect(await queue.snapshot().count == 0, "timeout retry must remain acknowledgeable")
    manager.setApplicationActive(false)

    var newer = state
    newer.revision += 1
    newer.account.owner = WatchEventOwner(userId: "B", profileId: "profile-B")
    let newerJSON = String(decoding: try JSONEncoder().encode(newer), as: UTF8.self)
    client.onPayloadReceived?(["stateJson": newerJSON])
    try await waitFor { manager.todayState.account.owner == newer.account.owner }
    let changedOwnerResult = await manager.sendTrainingFinished(
      owner: state.account.owner!, record: makeRecord())
    try expect(
      changedOwnerResult == nil, "training must keep its start owner after an account switch")
    try expect(
      await queue.snapshot().count == 0, "old training must not enter the new owner's queue")
    client.onPayloadReceived?(["stateJson": String(decoding: data, as: UTF8.self)])
    try await Task.sleep(for: .milliseconds(20))
    try expect(manager.todayState == newer, "late snapshots must not restore the old account")

    let persisted = WatchStateStore(state: newer)
    let restoredClient = WatchConnectivityClient()
    let restored = WatchSessionManager(connectivityClient: restoredClient, stateStore: persisted)
    restored.setApplicationActive(false)
    restoredClient.onPayloadReceived?(["stateJson": String(decoding: data, as: UTF8.self)])
    try await Task.sleep(for: .milliseconds(20))
    try expect(restored.todayState == newer, "snapshot ordering must survive restart")
    try await testOfflineAccountSwitch(state)
    try await testHabitSelections(state)
    try await testReconnect(state, stateJSON: String(decoding: data, as: UTF8.self))
    print("Watch session manager tests passed (mock transport)")
  }

  @MainActor
  private static func testOfflineAccountSwitch(_ a: WatchTodayState) async throws {
    let suite = "com.kex.xiaotidu.offline-owner.\(UUID().uuidString)"
    let defaults = UserDefaults(suiteName: suite)!
    defer { defaults.removePersistentDomain(forName: suite) }
    let queue = WatchOfflineEventQueue(defaults: defaults)
    let client = WatchConnectivityClient()
    let manager = WatchSessionManager(connectivityClient: client, eventQueue: queue,
      stateStore: WatchStateStore(state: a))
    let event = await manager.sendTrainingFinished(owner: a.account.owner!, record: makeRecord())
    try expect(event != nil && manager.pendingEventCount == 1, "A can queue offline")
    client.holdRefresh = true
    client.isReadyToSend = true
    client.onReachabilityChanged?(true)
    try await waitFor { client.pendingRefresh != nil }
    try expect(client.sentEvents.isEmpty, "wait for phone owner before replay")
    var b = a
    b.revision += 1
    b.account.owner = WatchEventOwner(userId: "B", profileId: "profile-B")
    let bJSON = String(decoding: try JSONEncoder().encode(b), as: UTF8.self)
    client.pendingRefresh?(.success(["stateJson": bJSON]))
    try await waitFor { manager.todayState.account.owner == b.account.owner }
    try expect(client.sentEvents.isEmpty && manager.pendingEventCount == 0 &&
      manager.pendingEventSummaries.isEmpty, "B must not see A's activity")
    try expect(await queue.snapshot().count == 1, "A's pending work stays on disk")
    var returned = a
    returned.revision = b.revision + 1
    client.onPayloadReceived?(["stateJson": String(decoding: try JSONEncoder().encode(returned), as: UTF8.self)])
    try await waitFor { client.sentEvents.count == 1 }
    try expect(manager.pendingEventCount == 1, "A's queue becomes visible again")
    client.sentEvents[0].1(.success(["eventId": event!, "status": "accepted"]))
    try await waitFor { manager.pendingEventCount == 0 }
  }

  @MainActor
  private static func testHabitSelections(_ base: WatchTodayState) async throws {
    var state = base
    let version = "2026-12-01T01:23:45.678Z"
    state.date = WatchDateParser.localDay()
    state.generatedAt = ISO8601DateFormatter().string(from: Date())
    state.habits.recordVersion = version
    state.habits.fieldVersions = [:]
    let suite = "com.kex.xiaotidu.habit-tests.\(UUID().uuidString)"
    let defaults = UserDefaults(suiteName: suite)!
    defer { defaults.removePersistentDomain(forName: suite) }
    let queue = WatchOfflineEventQueue(defaults: defaults)
    let client = WatchConnectivityClient()
    let manager = WatchSessionManager(connectivityClient: client, eventQueue: queue, stateStore: WatchStateStore(state: state))
    let target = WatchHabitTarget(owner: state.account.owner!, date: state.date, key: "bowel")
    manager.sendHabitSelection(target: target, recordVersion: "older", level: nil)
    try expect(await queue.snapshot().count == 0, "a changed confirmation must not enqueue an old clear")
    manager.sendHabitSelection(target: target, recordVersion: version, level: nil)
    manager.sendHabitSelection(target: target, recordVersion: version, level: nil)
    try await waitFor { manager.pendingEventCount == 1 }
    try expect(await queue.snapshot().habitTargets == [target], "double tap must leave one pending choice")
    try expect(manager.todayState.habits.bowelDone, "pending clear must not erase confirmed phone state")
    try expect(manager.pendingHabitTargets.contains(target), "mark the edited item as pending")

    let water = WatchHabitTarget(owner: target.owner, date: state.date, key: "water")
    manager.sendHabitSelection(target: water, recordVersion: "earlier", level: "low", fieldVersion: "empty")
    try await waitFor { manager.pendingEventCount == 2 }
    let first = await queue.beginReplay(allowDelivery: true, owner: target.owner)
    _ = await queue.acknowledge(eventId: first.events[0].id)
    let second = await queue.beginReplay(allowDelivery: true, owner: target.owner)
    try expect(second.events.first?.event.payload.fieldVersion == "empty",
      "persist an independent field version when the displayed item is still unchanged")
  }

  @MainActor
  private static func testReconnect(_ state: WatchTodayState, stateJSON: String) async throws {
    let suite = "com.kex.xiaotidu.reconnect-tests.\(UUID().uuidString)"
    let defaults = UserDefaults(suiteName: suite)!
    defer { defaults.removePersistentDomain(forName: suite) }
    let queue = WatchOfflineEventQueue(defaults: defaults)
    let client = WatchConnectivityClient()
    client.stateJSON = stateJSON
    client.isReadyToSend = true
    let manager = WatchSessionManager(
      connectivityClient: client, eventQueue: queue, stateStore: WatchStateStore(state: state))
    let id = await manager.sendTrainingFinished(owner: state.account.owner!, record: makeRecord())!
    try await waitFor { client.sentEvents.count == 1 }

    client.isReadyToSend = false
    client.onReachabilityChanged?(false)
    try await waitFor { !manager.isReachable }
    client.sentEvents[0].1(.failure(NSError(domain: "test", code: 1)))
    try await waitFor { manager.lastError != nil }
    try expect(await queue.snapshot().count == 1, "a connection loss must retain the event")

    client.isReadyToSend = true
    client.onReachabilityChanged?(true)
    try await waitFor { client.sentEvents.count == 2 }
    let replayed = client.sentEvents[1].0["event"] as? [String: Any]
    try expect(replayed?["id"] as? String == id, "reconnect must replay the same event ID")
    client.sentEvents[1].1(.success(["eventId": id, "status": "duplicate"]))
    try await waitFor { manager.pendingEventCount == 0 }
    try expect(await queue.snapshot().count == 0, "duplicate ACK must retire the reconnected event")
  }

  private static func makeRecord() -> WatchTrainingRecord {
    let end = Date()
    let formatter = ISO8601DateFormatter()
    return WatchTrainingRecord(
      id: "watch-" + UUID().uuidString, presetId: "standard",
      plan: .init(contractSeconds: 5, relaxSeconds: 5, repetitions: 12),
      startedAt: formatter.string(from: end.addingTimeInterval(-120)),
      endedAt: formatter.string(from: end),
      durationSeconds: 120, completedRepetitions: 12, isCompleted: true, feedback: "unanswered",
      endReason: "completed")
  }

  @MainActor
  private static func waitFor(attempts: Int = 100, line: Int = #line, _ condition: () -> Bool) async throws {
    for _ in 0..<attempts {
      if condition() { return }
      try await Task.sleep(for: .milliseconds(10))
    }
    throw Failure(message: "timed out waiting for manager at line \(line)")
  }
  private static func expect(_ condition: Bool, _ message: String) throws {
    if !condition { throw Failure(message: message) }
  }
  private struct Failure: Error { let message: String }
}
