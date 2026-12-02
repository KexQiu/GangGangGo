import Foundation

struct WatchOutboundEvent: Codable, Equatable, Sendable {
  struct Event: Codable, Equatable, Sendable {
    var owner: WatchEventOwner
    var createdAt: String
    var id: String
    var payload: Payload
    var schemaVersion: Int
    var type: String
  }

  struct Payload: Codable, Equatable, Sendable {
    var action: String?
    var session: WatchTrainingRecord?
    var elapsedSeconds: Int?
    var recordDate: String?
    var recordVersion: String?
    var fieldVersion: String?
    var habitKey: String?
    var level: String?
    var sessionId: String?

    init(
      action: String? = nil,
      session: WatchTrainingRecord? = nil,
      elapsedSeconds: Int? = nil,
      habitKey: String? = nil,
      level: String? = nil,
      sessionId: String? = nil
    ) {
      self.action = action
      self.session = session
      self.elapsedSeconds = elapsedSeconds
      self.habitKey = habitKey
      self.level = level
      self.sessionId = sessionId
    }
  }

  var event: Event
  var schemaVersion: Int
  var type: String

  var id: String {
    event.id
  }

  var messageDictionary: [String: Any]? {
    guard let data = try? JSONEncoder().encode(self),
      let object = try? JSONSerialization.jsonObject(with: data)
    else {
      return nil
    }

    return object as? [String: Any]
  }

  var summary: String {
    switch event.type {
    case "training_finished":
      return "菊花抬记录待同步"
    case "habit_toggled", "habit_selected":
      return "\(habitTitle(for: event.payload.habitKey))待同步"
    case "toilet_timer_action":
      return "\(toiletActionTitle(for: event.payload.action))待同步"
    default:
      return "待同步事件"
    }
  }

  static func trainingFinished(
    owner: WatchEventOwner, session: WatchTrainingRecord, finalizedAt: String? = nil
  )
    -> WatchOutboundEvent
  {
    var event = make(owner: owner, type: "training_finished", payload: Payload(session: session))
    event.event.id = session.id
    event.event.createdAt = finalizedAt ?? session.endedAt
    return event
  }

  static func habitSelected(target: WatchHabitTarget, recordVersion: String, level: String?, fieldVersion: String? = nil) -> WatchOutboundEvent {
    var payload = Payload(habitKey: target.key, level: level)
    payload.recordDate = target.date
    payload.recordVersion = recordVersion
    payload.fieldVersion = fieldVersion
    return make(owner: target.owner, type: "habit_selected", payload: payload)
  }

  static func toiletTimerAction(
    owner: WatchEventOwner, sessionId: String, action: String, elapsedSeconds: Int
  ) -> WatchOutboundEvent {
    make(
      owner: owner,
      type: "toilet_timer_action",
      payload: Payload(action: action, elapsedSeconds: elapsedSeconds, sessionId: sessionId)
    )
  }

  private static func make(owner: WatchEventOwner, type: String, payload: Payload)
    -> WatchOutboundEvent
  {
    WatchOutboundEvent(
      event: Event(
        owner: owner,
        createdAt: ISO8601DateFormatter().string(from: Date()),
        id: UUID().uuidString,
        payload: payload,
        schemaVersion: 4,
        type: type
      ),
      schemaVersion: 4,
      type: "watch_event"
    )
  }

  private func habitTitle(for key: String?) -> String {
    switch key {
    case "water":
      return "喝水"
    case "fiber":
      return "蔬果全谷"
    case "movement":
      return "活动"
    case "bowel":
      return "排便"
    default:
      return "小账本"
    }
  }

  private func toiletActionTitle(for action: String?) -> String {
    switch action {
    case "pause":
      return "蹲会儿暂停"
    case "resume":
      return "蹲会儿继续"
    case "finish":
      return "蹲会儿收工"
    default:
      return "蹲会儿"
    }
  }
}

struct WatchHabitTarget: Equatable, Sendable {
  var owner: WatchEventOwner
  var date: String
  var key: String
}

struct WatchPendingQueueSnapshot: Equatable, Sendable {
  struct Item: Equatable, Sendable {
    let owner: WatchEventOwner
    let summary: String
    let habitTarget: WatchHabitTarget?
  }
  var items: [Item] = []
  var habitTargets: [WatchHabitTarget] { items.compactMap(\.habitTarget) }
  var count: Int { items.count }
  var summaries: [String] { items.map(\.summary) }
  func visible(to owner: WatchEventOwner?) -> Self {
    Self(items: items.filter { $0.owner == owner })
  }
}

struct WatchPendingReplayBatch: Sendable {
  var events: [WatchOutboundEvent]
  var snapshot: WatchPendingQueueSnapshot
}

enum WatchQueueWriteError: LocalizedError {
  case expired, storageUnavailable

  var errorDescription: String? {
    switch self {
    case .expired: return "这条记录不在 24 小时同步期限内。"
    case .storageUnavailable: return "手表未能保存待同步操作，请稍后重试。"
    }
  }
}

actor WatchOfflineEventQueue {
  private let maxPendingEvents = 25
  private static let pendingEventLifetime: TimeInterval = 24 * 60 * 60
  private let storageKey = "xiaotidu-watch-pending-events"
  private let defaults: UserDefaults
  private var events: [WatchOutboundEvent]
  private var inFlightEventIds = Set<String>()
  private var needsPersistence = false

  init(defaults: UserDefaults = .standard) {
    self.defaults = defaults
    let stored = Self.migratedEvents(defaults: defaults, storageKey: storageKey)
    let decoder = JSONDecoder()
    events = stored.compactMap { try? decoder.decode(WatchOutboundEvent.self, from: Data($0.utf8)) }
  }

  func snapshot(now: Date = Date()) -> WatchPendingQueueSnapshot {
    if purgeExpiredEvents(now: now) || needsPersistence { persistChanges() }
    return makeSnapshot()
  }

  func enqueue(_ event: WatchOutboundEvent, now: Date = Date()) throws -> WatchPendingQueueSnapshot {
    guard Self.isWithinLifetime(event, now: now) else { throw WatchQueueWriteError.expired }
    if purgeExpiredEvents(now: now) { needsPersistence = true }

    if !events.contains(where: { $0.id == event.id }) {
      var next = Array(events.suffix(maxPendingEvents - 1))
      next.append(event)
      guard write(next) else { throw WatchQueueWriteError.storageUnavailable }
      events = next
      inFlightEventIds.formIntersection(next.map(\.id))
      needsPersistence = false
    } else if needsPersistence {
      persistChanges()
      if needsPersistence { throw WatchQueueWriteError.storageUnavailable }
    }
    return makeSnapshot()
  }

  func beginReplay(allowDelivery: Bool, owner: WatchEventOwner?, now: Date = Date())
    -> WatchPendingReplayBatch
  {
    if purgeExpiredEvents(now: now) || needsPersistence { persistChanges() }

    guard allowDelivery, let owner, inFlightEventIds.isEmpty,
      let event = events.first(where: { $0.event.owner == owner })
    else {
      return WatchPendingReplayBatch(events: [], snapshot: makeSnapshot())
    }
    // 串行发送，失败的旧习惯更新不能晚于新操作写回。
    inFlightEventIds.insert(event.id)

    return WatchPendingReplayBatch(
      events: [event],
      snapshot: makeSnapshot()
    )
  }

  func acknowledge(eventId: String) -> WatchPendingQueueSnapshot {
    let originalCount = events.count
    events.removeAll { $0.id == eventId }
    inFlightEventIds.remove(eventId)
    if events.count != originalCount || needsPersistence { persistChanges() }
    return makeSnapshot()
  }

  func deliveryFailed(eventId: String) -> WatchPendingQueueSnapshot {
    inFlightEventIds.remove(eventId)
    return makeSnapshot()
  }

  func resolve(eventId: String, disposition: WatchDeliveryDisposition) -> WatchPendingQueueSnapshot
  {
    switch disposition {
    case .accepted, .duplicate, .rejected:
      return acknowledge(eventId: eventId)
    case .retry:
      return deliveryFailed(eventId: eventId)
    }
  }

  private static func isWithinLifetime(_ event: WatchOutboundEvent, now: Date) -> Bool {
    guard let createdAt = WatchDateParser.date(from: event.event.createdAt) else { return false }
    return now.timeIntervalSince(createdAt) <= pendingEventLifetime
  }

  private func purgeExpiredEvents(now: Date) -> Bool {
    let originalCount = events.count
    events.removeAll { !Self.isWithinLifetime($0, now: now) }

    if events.count > maxPendingEvents {
      events.removeFirst(events.count - maxPendingEvents)
    }
    guard events.count != originalCount else { return false }
    inFlightEventIds.formIntersection(events.map(\.id))
    return true
  }

  private func makeSnapshot() -> WatchPendingQueueSnapshot {
    WatchPendingQueueSnapshot(items: events.map { pending in
      let event = pending.event
      var target: WatchHabitTarget?
      if event.type == "habit_selected", let date = event.payload.recordDate, let key = event.payload.habitKey {
        target = WatchHabitTarget(owner: event.owner, date: date, key: key)
      }
      return .init(owner: event.owner, summary: pending.summary, habitTarget: target)
    })
  }

  private func persistChanges() {
    needsPersistence = !write(events)
  }

  private func write(_ pending: [WatchOutboundEvent]) -> Bool {
    let encoder = JSONEncoder()
    guard let encoded = try? pending.map({ String(decoding: try encoder.encode($0), as: UTF8.self) })
    else { return false }
    defaults.set(encoded, forKey: storageKey)
    return defaults.stringArray(forKey: storageKey) == encoded
  }

  // 单次升级本地队列；网络入口只接受 v4，不提供旧协议回退。
  private static func migratedEvents(defaults: UserDefaults, storageKey: String) -> [String] {
    let marker = storageKey + "-v4-migrated"
    let stored = defaults.stringArray(forKey: storageKey) ?? []
    guard !defaults.bool(forKey: marker) else { return stored }
    let precise = ISO8601DateFormatter()
    precise.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    let converted = stored.map { text -> String in
      guard let data = text.data(using: .utf8),
        var envelope = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
        var event = envelope["event"] as? [String: Any], event["schemaVersion"] as? Int == 3
      else { return text }
      if event["type"] as? String == "training_completed" {
        guard let payload = event["payload"] as? [String: Any],
          let mode = payload["mode"] as? String,
          let config = WatchTodayState.TrainingModeConfig.fallbackModes.first(where: {
            $0.id == mode
          }),
          let duration = payload["durationSeconds"] as? Int,
          let createdAt = event["createdAt"] as? String,
          let ended = WatchDateParser.date(from: createdAt),
          let originalId = event["id"] as? String
        else { return text }
        let exact = duration == (config.holdSeconds + config.restSeconds) * config.rounds
        let count =
          exact ? config.rounds : min(payload["completedSets"] as? Int ?? 0, config.rounds)
        let record = WatchTrainingRecord(
          id: "watch-" + originalId, presetId: mode,
          plan: .init(
            contractSeconds: config.holdSeconds, relaxSeconds: config.restSeconds,
            repetitions: config.rounds),
          // 仅保留旧协议原有的估算口径；新记录直接提供真实开始时间。
          startedAt: precise.string(from: ended.addingTimeInterval(-TimeInterval(duration))),
          endedAt: precise.string(from: ended),
          durationSeconds: duration, completedRepetitions: count, isCompleted: exact,
          feedback: "unanswered", endReason: exact ? "completed" : "interrupted")
        guard let recordData = try? JSONEncoder().encode(record),
          let recordJSON = try? JSONSerialization.jsonObject(with: recordData)
        else { return text }
        event["id"] = record.id
        event["type"] = "training_finished"
        event["payload"] = ["session": recordJSON]
      }
      event["schemaVersion"] = 4
      envelope["event"] = event
      envelope["schemaVersion"] = 4
      guard let data = try? JSONSerialization.data(withJSONObject: envelope) else { return text }
      return String(decoding: data, as: UTF8.self)
    }
    if converted != stored {
      defaults.set(converted, forKey: storageKey)
      guard defaults.stringArray(forKey: storageKey) == converted else { return converted }
    }
    defaults.set(true, forKey: marker)
    return converted
  }
}

enum WatchDeliveryDisposition: Equatable, Sendable {
  case accepted, duplicate, rejected, retry

  static func classify(_ reply: [String: Any], eventId: String) -> WatchDeliveryDisposition {
    guard reply["eventId"] as? String == eventId else { return .retry }
    switch reply["status"] as? String {
    case "accepted": return .accepted
    case "duplicate": return .duplicate
    case "rejected": return .rejected
    default: return .retry
    }
  }
}
