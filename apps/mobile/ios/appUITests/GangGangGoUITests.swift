import XCTest

final class GangGangGoUITests: XCTestCase {
  private let metroURL = ProcessInfo.processInfo.environment["METRO_URL"] ?? "http://localhost:8081/?disableOnboarding=1"

  override func setUpWithError() throws {
    continueAfterFailure = false
  }

  func testDevelopmentClientLoadsHomeScreen() {
    let app = launchApp()

    XCTAssertTrue(
      app.staticTexts["今天轻轻安排一下"].waitForExistence(timeout: 30),
      "The development client did not load the application home screen.\n\(app.debugDescription)"
    )
  }

  func testBottomTabsOpenAllPrimaryScreens() {
    let app = launchApp()
    waitForHome(in: app)

    tapWhenHittable(tabButton("tab-trends", in: app), in: app)
    XCTAssertTrue(app.staticTexts["数据回看"].waitForExistence(timeout: 10))

    tapWhenHittable(tabButton("tab-friends", in: app), in: app)
    XCTAssertTrue(app.staticTexts["好友"].waitForExistence(timeout: 10))

    tapWhenHittable(tabButton("tab-me", in: app), in: app)
    XCTAssertTrue(app.staticTexts["我的"].waitForExistence(timeout: 10))
    XCTAssertTrue(app.buttons["设置"].waitForExistence(timeout: 10))

    tapWhenHittable(tabButton("tab-home", in: app), in: app)
    waitForHome(in: app)
  }

  func testHistoryCalendarVisitsEarliestMonthAndReturns() throws {
    let app = launchApp()
    waitForHome(in: app)
    tapWhenHittable(tabButton("tab-trends", in: app), in: app)
    let calendar = Calendar(identifier: .gregorian)
    let today = calendar.startOfDay(for: Date())
    let earliest = try XCTUnwrap(calendar.date(byAdding: .day, value: -89, to: today))
    let firstMonth = try XCTUnwrap(calendar.dateInterval(of: .month, for: earliest)?.start)
    var month = try XCTUnwrap(calendar.dateInterval(of: .month, for: today)?.start)

    func dateKey(_ date: Date) -> String {
      let parts = calendar.dateComponents([.year, .month, .day], from: date)
      return String(format: "%04d-%02d-%02d", parts.year!, parts.month!, parts.day!)
    }
    func visibleHeader(_ month: Date) -> XCUIElement {
      let id = "daily-data-calendar.\(dateKey(month).prefix(7)).header"
      let header = app.descendants(matching: .any).matching(identifier: id).firstMatch
      XCTAssertTrue(header.waitForExistence(timeout: 8))
      if !header.isHittable && header.frame.midY > app.frame.maxY { app.swipeUp() }
      let centered = XCTNSPredicateExpectation(predicate: NSPredicate { _, _ in
        header.isHittable && abs(header.frame.midX - app.frame.midX) < 10
      }, object: header)
      XCTAssertEqual(XCTWaiter.wait(for: [centered], timeout: 5), .completed, header.debugDescription)
      return header
    }

    while month > firstMonth {
      visibleHeader(month).coordinate(withNormalizedOffset: CGVector(dx: 0.08, dy: 0.27)).tap()
      month = try XCTUnwrap(calendar.date(byAdding: .month, value: -1, to: month))
    }
    _ = visibleHeader(firstMonth)
    let date = dateKey(earliest)
    let id = "daily-data-calendar.\(date.prefix(7)).day_\(date)"
    tapWhenHittable(app.descendants(matching: .any).matching(identifier: id).firstMatch, in: app)
    XCTAssertTrue(app.staticTexts["蹲会儿明细"].waitForExistence(timeout: 8))
    tapWhenHittable(app.buttons["关闭"], in: app)
    visibleHeader(firstMonth).coordinate(withNormalizedOffset: CGVector(dx: 0.92, dy: 0.27)).tap()
    _ = visibleHeader(try XCTUnwrap(calendar.date(byAdding: .month, value: 1, to: firstMonth)))
  }

  func testHomeShowsToiletAndTrainingPriorityActions() {
    let app = launchApp()
    waitForHome(in: app)

    XCTAssertTrue(app.buttons["蹲会儿，开始计时"].waitForExistence(timeout: 10))
    XCTAssertTrue(
      app.buttons.matching(
        NSPredicate(format: "label BEGINSWITH %@", "菊花抬，今日")
      ).firstMatch.waitForExistence(timeout: 10)
    )
  }

  func testHabitDetailRecordsTheChosenLevelOnFirstTap() {
    let app = launchApp()
    waitForHome(in: app)
    let emptyFiber = app.buttons["蔬果全谷，未记录"]
    tapWhenHittable(emptyFiber, in: app)
    for label in ["较少", "有一些", "较丰富"] {
      let option = app.buttons["蔬果与全谷：\(label)"]
      XCTAssertTrue(option.waitForExistence(timeout: 5) && !option.isSelected)
    }
    tapBack(in: app)
    tapWhenHittable(emptyFiber, in: app)
    tapWhenHittable(app.buttons["蔬果与全谷：有一些"], in: app)
    XCTAssertTrue(app.buttons["蔬果与全谷：有一些"].isSelected)
    tapWhenHittable(app.buttons["返回"], in: app)
    XCTAssertTrue(app.buttons["蔬果全谷，已记录，有一些"].waitForExistence(timeout: 10))
    tapWhenHittable(app.buttons["蔬果全谷，已记录，有一些"], in: app)
    XCTAssertTrue(app.buttons["蔬果与全谷：有一些"].waitForExistence(timeout: 5))
    XCTAssertFalse(app.buttons["今日饮水：4–7杯"].exists)
    tapWhenHittable(app.buttons["清除此项"], in: app)
    tapWhenHittable(app.buttons["返回"], in: app)
    XCTAssertTrue(app.buttons["蔬果全谷，未记录"].waitForExistence(timeout: 5))
  }

  func testHistoricalBowelHabitCanBeCorrectedWithoutChangingToday() throws {
    let app = launchApp()
    waitForHome(in: app)
    let current = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "排便，")).firstMatch
    XCTAssertTrue(current.waitForExistence(timeout: 8))
    let todayLabel = current.label
    tapWhenHittable(tabButton("tab-trends", in: app), in: app)

    let calendar = Calendar(identifier: .gregorian)
    let today = calendar.startOfDay(for: Date())
    let yesterday = try XCTUnwrap(calendar.date(byAdding: .day, value: -1, to: today))
    let formatter = DateFormatter()
    formatter.calendar = calendar
    formatter.locale = Locale(identifier: "en_US_POSIX")
    formatter.dateFormat = "yyyy-MM-dd"
    let date = formatter.string(from: yesterday)
    let month = formatter.string(from: today).prefix(7)
    if date.prefix(7) != month {
      let header = app.descendants(matching: .any).matching(identifier: "daily-data-calendar.\(month).header").firstMatch
      XCTAssertTrue(header.waitForExistence(timeout: 8))
      if !header.isHittable { app.swipeUp() }
      header.coordinate(withNormalizedOffset: CGVector(dx: 0.08, dy: 0.27)).tap()
    }
    let day = app.descendants(matching: .any).matching(identifier: "daily-data-calendar.\(date.prefix(7)).day_\(date)").firstMatch
    tapWhenHittable(day, in: app)
    tapWhenHittable(app.buttons["编辑这天的小账本"], in: app)
    XCTAssertTrue(app.staticTexts["\(date) 的小账本"].waitForExistence(timeout: 8))
    tapWhenHittable(app.buttons["排便情况：一般"], in: app)
    tapWhenHittable(app.buttons["记录时尚未排便"], in: app)
    tapBack(in: app)
    XCTAssertTrue(app.staticTexts["记录时尚未排便"].firstMatch.waitForExistence(timeout: 8))
    tapWhenHittable(app.buttons["关闭"], in: app)
    tapWhenHittable(tabButton("tab-home", in: app), in: app)
    XCTAssertTrue(app.buttons[todayLabel].waitForExistence(timeout: 8))
  }

  func testTimerStartsOnceAndResumesThePausedSession() {
    let app = launchApp()
    waitForHome(in: app)
    tapWhenHittable(app.buttons["蹲会儿，开始计时"], in: app)
    declineNotificationPromptIfShown()
    tapWhenHittable(app.buttons["暂停"], in: app)
    XCTAssertTrue(app.staticTexts["计时已暂停"].waitForExistence(timeout: 5))
    app.terminate()
    let reopened = launchApp()
    waitForHome(in: reopened)
    tapWhenHittable(reopened.buttons["蹲会儿，查看已暂停的计时"], in: reopened)
    tapWhenHittable(reopened.buttons["继续"], in: reopened)
    tapWhenHittable(reopened.buttons["收工"], in: reopened)
    tapWhenHittable(reopened.buttons["忘记收工？更正结束时间"], in: reopened)
    XCTAssertTrue(reopened.textFields["实际结束时间"].waitForExistence(timeout: 5))
    XCTAssertTrue(reopened.textFields["实际计时秒"].exists, reopened.debugDescription)
    tapWhenHittable(reopened.buttons["确认结束时间和时长"], in: reopened)
    tapWhenHittable(reopened.buttons["修改时长"], in: reopened)
    XCTAssertTrue(reopened.staticTexts["调整时长"].waitForExistence(timeout: 5))
    let minutes = reopened.descendants(matching: .any).matching(
      NSPredicate(format: "label BEGINSWITH %@", "分钟滚轮，")
    ).firstMatch
    XCTAssertTrue(minutes.waitForExistence(timeout: 5))
    let original = minutes.label
    minutes.swipeUp()
    let changed = XCTNSPredicateExpectation(predicate: NSPredicate(format: "label != %@", original), object: minutes)
    XCTAssertEqual(XCTWaiter.wait(for: [changed], timeout: 5), .completed)
    tapWhenHittable(reopened.buttons["取消"], in: reopened)
    tapWhenHittable(reopened.buttons["修改时长"], in: reopened)
    XCTAssertTrue(reopened.descendants(matching: .any).matching(NSPredicate(format: "label == %@", original)).firstMatch.waitForExistence(timeout: 5))
    tapWhenHittable(reopened.buttons["确认时长"], in: reopened)
    tapWhenHittable(reopened.buttons["补充记录，可选"], in: reopened)
    for _ in 0..<2 {
      tapWhenHittable(reopened.buttons["自定义小信号"], in: reopened)
      let input = reopened.textFields["自定义小信号名称"]
      XCTAssertTrue(input.waitForExistence(timeout: 5))
      input.tap()
      let keyboardIntro = reopened.buttons.matching(NSPredicate(format: "label IN %@", ["Continue", "继续"])).firstMatch
      if keyboardIntro.waitForExistence(timeout: 2), keyboardIntro.isHittable { keyboardIntro.tap() }
      let name = "test-note"
      input.typeText(name)
      XCTAssertEqual(input.value as? String, name, input.debugDescription)
      tapWhenHittable(reopened.buttons["添加并选中自定义小信号"], in: reopened)
      let chip = reopened.buttons[name]
      XCTAssertTrue(chip.waitForExistence(timeout: 5) && chip.isSelected)
    }
    tapWhenHittable(reopened.buttons["完成补充"], in: reopened)
    tapWhenHittable(reopened.buttons["记好了"], in: reopened)
    waitForHome(in: reopened)
    XCTAssertTrue(reopened.buttons["蹲会儿，开始计时"].waitForExistence(timeout: 10))
  }

  func testToiletObservationResolvesPainAndRestoresPassageChoices() {
    let app = launchApp()
    waitForHome(in: app)
    tapWhenHittable(app.buttons["补记排便观察"], in: app)
    tapWhenHittable(app.buttons["这次是否排出（选填）已排出"], in: app)
    tapWhenHittable(app.buttons["一般"], in: app)
    tapWhenHittable(app.buttons["疼痛或不适没有"], in: app)
    tapWhenHittable(app.buttons["补充记录，可选"], in: app)
    tapWhenHittable(app.buttons["形状成形"], in: app)
    tapWhenHittable(app.buttons["颜色棕色"], in: app)
    tapWhenHittable(app.buttons["腹痛"], in: app)
    tapWhenHittable(app.buttons["完成补充"], in: app)
    tapWhenHittable(app.buttons["有不适，保留腹痛"], in: app)
    XCTAssertTrue(app.buttons["疼痛或不适有"].isSelected)
    tapWhenHittable(app.buttons["疼痛或不适没有"], in: app)
    tapWhenHittable(app.buttons["没有不适，移除腹痛"], in: app)
    XCTAssertTrue(app.buttons["疼痛或不适没有"].isSelected)
    tapWhenHittable(app.buttons["这次是否排出（选填）未排出"], in: app)
    XCTAssertFalse(app.buttons["一般"].exists)
    tapWhenHittable(app.buttons["这次是否排出（选填）已排出"], in: app)
    XCTAssertTrue(app.buttons["一般"].isSelected)
    tapWhenHittable(app.buttons["补充记录，可选"], in: app)
    XCTAssertTrue(app.buttons["颜色棕色"].isSelected)
    XCTAssertTrue(app.buttons["形状成形"].isSelected)
    XCTAssertFalse(app.buttons["腹痛"].isSelected)
    tapWhenHittable(app.buttons["完成补充"], in: app)
    tapBack(in: app)
    tapWhenHittable(app.alerts.buttons["放弃"], in: app)
    waitForHome(in: app)
  }

  func testTimedDraftKeepsBleedingWhileReadingCare() {
    let app = launchApp()
    waitForHome(in: app)
    tapWhenHittable(app.buttons["蹲会儿，开始计时"], in: app)
    declineNotificationPromptIfShown()
    tapWhenHittable(app.buttons["收工"], in: app)
    let bleeding = app.buttons["便血或血迹有"]
    tapWhenHittable(bleeding, in: app)
    let retry = app.buttons["重试保存草稿"]
    let failed = retry.waitForExistence(timeout: 2)
    tapWhenHittable(app.buttons["安全与就医说明"], in: app)
    XCTAssertTrue(app.staticTexts["安全与就医说明"].firstMatch.waitForExistence(timeout: 8))
    tapBack(in: app)
    XCTAssertTrue(bleeding.waitForExistence(timeout: 8) && bleeding.isSelected, app.debugDescription)
    if failed {
      XCTAssertTrue(retry.exists)
      tapWhenHittable(retry, in: app)
      XCTAssertTrue(retry.waitForNonExistence(timeout: 5))
    }
    tapWhenHittable(app.buttons["记好了"], in: app)
    waitForHome(in: app)
  }

  func testManualObservationOpensCareBeforeSavingWithoutATimerOrTime() {
    let app = launchApp()
    waitForHome(in: app)
    tapWhenHittable(app.buttons["补记排便观察"], in: app)
    tapWhenHittable(app.buttons["这次是否排出（选填）未排出"], in: app)
    tapWhenHittable(app.buttons["便血或血迹有"], in: app)
    XCTAssertFalse(app.buttons["一般"].exists)
    tapWhenHittable(app.buttons["安全与就医说明"], in: app)
    XCTAssertTrue(app.staticTexts["安全与就医说明"].firstMatch.waitForExistence(timeout: 8))
    tapBack(in: app)
    XCTAssertTrue(app.buttons["便血或血迹有"].waitForExistence(timeout: 8))
    XCTAssertTrue(app.buttons["便血或血迹有"].isSelected)
    tapWhenHittable(app.buttons["保存补记"], in: app)
    waitForHome(in: app)
    XCTAssertTrue(app.buttons["蹲会儿，开始计时"].exists)
    tapWhenHittable(tabButton("tab-trends", in: app), in: app)
    let metric = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@ AND label ENDSWITH %@", "蹲会儿，", " 次")).firstMatch
    tapWhenHittable(metric, in: app)
    let edit = app.buttons.matching(NSPredicate(format: "label CONTAINS %@ AND label ENDSWITH %@", "仅记日期", "编辑或删除")).firstMatch
    tapWhenHittable(edit, in: app)
    XCTAssertTrue(app.buttons["便血或血迹有"].waitForExistence(timeout: 8) && app.buttons["便血或血迹有"].isSelected)
    tapWhenHittable(app.buttons["删除本次记录"], in: app)
    tapWhenHittable(app.alerts.buttons["删除"], in: app)
    XCTAssertTrue(app.staticTexts["蹲会儿明细"].waitForExistence(timeout: 8))
  }

  func testPassedObservationOffersToUpdateTheSameDaysCheckIn() {
    let app = launchApp()
    waitForHome(in: app)
    let bowel = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "排便，")).firstMatch
    tapWhenHittable(bowel, in: app)
    tapWhenHittable(app.buttons["截至目前未排便"], in: app)
    tapBack(in: app)
    tapWhenHittable(app.buttons["补记排便观察"], in: app)
    tapWhenHittable(app.buttons["这次是否排出（选填）已排出"], in: app)
    tapWhenHittable(app.buttons["保存补记"], in: app)
    tapWhenHittable(app.alerts.buttons["更新当天打卡"], in: app)

    let level = app.buttons["排便情况：一般"]
    tapWhenHittable(level, in: app)
    XCTAssertTrue(level.isSelected)
    tapBack(in: app)
    XCTAssertTrue(app.buttons["排便，已记录，一般"].waitForExistence(timeout: 8))
  }

  func testHistoryKeepsChangesWhileReadingGuidanceAndReturnsToTheUpdatedDay() throws {
    let app = launchApp()
    waitForHome(in: app)
    tapWhenHittable(app.buttons["蹲会儿，开始计时"], in: app)
    declineNotificationPromptIfShown()
    tapWhenHittable(app.buttons["收工"], in: app)
    tapWhenHittable(app.buttons["一般"], in: app)
    tapWhenHittable(app.buttons["记好了"], in: app)
    waitForHome(in: app)
    tapWhenHittable(tabButton("tab-trends", in: app), in: app)
    let metric = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@ AND label ENDSWITH %@", "蹲会儿，", " 次")).firstMatch
    XCTAssertTrue(metric.waitForExistence(timeout: 10))
    let count = try XCTUnwrap(metric.label.components(separatedBy: CharacterSet.decimalDigits.inverted).compactMap(Int.init).first)
    tapWhenHittable(metric, in: app)
    let edit = app.buttons.matching(NSPredicate(format: "label ENDSWITH %@", "的记录，编辑或删除")).firstMatch
    tapWhenHittable(edit, in: app)
    tapWhenHittable(app.buttons["困难"], in: app)
    tapWhenHittable(app.buttons["补充记录，可选"], in: app)
    tapWhenHittable(app.buttons["颜色其他或不确定"], in: app)
    tapWhenHittable(app.buttons["完成补充"], in: app)
    tapWhenHittable(app.buttons["安全与就医说明"], in: app)
    XCTAssertTrue(app.staticTexts["安全与就医说明"].firstMatch.waitForExistence(timeout: 8))
    tapBack(in: app)
    XCTAssertTrue(app.buttons["困难"].waitForExistence(timeout: 8) && app.buttons["困难"].isSelected)
    tapBack(in: app)
    tapWhenHittable(app.alerts.buttons["接着改"], in: app)
    tapWhenHittable(app.buttons["保存修改"], in: app)
    XCTAssertTrue(app.staticTexts["蹲会儿明细"].waitForExistence(timeout: 8), app.debugDescription)
    tapWhenHittable(edit, in: app)
    XCTAssertTrue(app.buttons["困难"].waitForExistence(timeout: 8) && app.buttons["困难"].isSelected)
    tapWhenHittable(app.buttons["顺畅"], in: app)
    XCTAssertTrue(app.buttons["顺畅"].isSelected)
    tapBack(in: app)
    tapWhenHittable(app.alerts.buttons["放弃修改"], in: app)
    tapWhenHittable(edit, in: app)
    XCTAssertTrue(app.buttons["困难"].waitForExistence(timeout: 8) && app.buttons["困难"].isSelected)
    tapWhenHittable(app.buttons["删除本次记录"], in: app)
    tapWhenHittable(app.alerts.buttons["删除"], in: app)
    XCTAssertTrue(app.staticTexts["蹲会儿明细"].waitForExistence(timeout: 8))
    tapWhenHittable(app.buttons["关闭"], in: app)
    XCTAssertTrue(app.buttons["蹲会儿，\(count - 1) 次"].waitForExistence(timeout: 8))
  }

  func testReminderQuietTimesAndNotificationSettingsSurviveRelaunch() {
    let app = launchApp()
    func openReminders(_ app: XCUIApplication) {
      waitForHome(in: app)
      tapWhenHittable(tabButton("tab-me", in: app), in: app)
      tapWhenHittable(app.buttons["设置"], in: app)
      tapWhenHittable(app.buttons["管理暗号"], in: app)
    }
    openReminders(app)
    let toggle = app.switches["到点小暗号"]
    XCTAssertTrue(toggle.waitForExistence(timeout: 8))
    if toggle.value as? String == "0" { toggle.tap() }
    declineNotificationPromptIfShown()
    let settings = app.buttons["去系统设置"]
    if settings.waitForExistence(timeout: 4) {
      tapWhenHittable(settings, in: app)
      let systemSettings = XCUIApplication(bundleIdentifier: "com.apple.Preferences")
      XCTAssertTrue(systemSettings.wait(for: .runningForeground, timeout: 8))
      let allow = systemSettings.switches.matching(
        NSPredicate(format: "label IN %@", ["Allow Notifications", "允许通知"])
      ).firstMatch
      if !allow.waitForExistence(timeout: 3) {
        func findSetting(_ labels: [String]) -> XCUIElement {
          let item = systemSettings.descendants(matching: .any).matching(NSPredicate(format: "label IN %@", labels)).firstMatch
          for _ in 0..<7 where !item.exists { systemSettings.swipeUp() }
          return item
        }
        let notifications = findSetting(["Notifications", "通知"])
        if notifications.exists {
          tapWhenHittable(notifications, in: systemSettings)
          if !allow.waitForExistence(timeout: 2) {
            tapWhenHittable(findSetting(["小提督"]), in: systemSettings)
          }
        } else {
          tapWhenHittable(findSetting(["App", "Apps", "应用"]), in: systemSettings)
          tapWhenHittable(findSetting(["小提督"]), in: systemSettings)
          tapWhenHittable(findSetting(["Notifications", "通知"]), in: systemSettings)
        }
      }
      XCTAssertTrue(allow.waitForExistence(timeout: 6))
      if allow.value as? String == "0" {
        allow.coordinate(withNormalizedOffset: CGVector(dx: 0.90, dy: 0.5)).tap()
      }
      let enabled = XCTNSPredicateExpectation(predicate: NSPredicate(format: "value == '1'"), object: allow)
      XCTAssertEqual(XCTWaiter.wait(for: [enabled], timeout: 5), .completed, systemSettings.debugDescription)
      app.activate()
    }
    XCTAssertTrue(app.staticTexts["每日提醒已安排"].waitForExistence(timeout: 10), app.debugDescription)
    let noQuiet = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "关闭勿扰")).firstMatch
    tapWhenHittable(noQuiet, in: app)
    tapWhenHittable(app.buttons["加一段"], in: app)
    let later = app.buttons["勿扰时段 1，开始时间推后 15 分钟"]
    tapWhenHittable(later, in: app)
    tapWhenHittable(later, in: app)
    XCTAssertTrue(app.staticTexts["21:30 到 22:00"].waitForExistence(timeout: 8))
    app.terminate()
    let reopened = launchApp()
    openReminders(reopened)
    XCTAssertTrue(reopened.staticTexts["21:30 到 22:00"].waitForExistence(timeout: 8))
  }

  func testTrainingSettingsKeepTwoQuickEditsAndRestoreOnePlan() {
    let app = launchApp()
    waitForHome(in: app)
    tapWhenHittable(app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "菊花抬，")).firstMatch, in: app)
    tapWhenHittable(app.buttons["调整节奏与记录目标"], in: app)
    tapWhenHittable(app.buttons["2 组"], in: app)
    let moreRest = app.buttons["增加3 秒节奏放松秒数"]
    tapWhenHittable(moreRest, in: app)
    tapWhenHittable(moreRest, in: app)
    XCTAssertTrue(app.staticTexts["3 秒节奏 · 已调整"].waitForExistence(timeout: 8))
    tapBack(in: app)
    tapWhenHittable(app.buttons["调整节奏与记录目标"], in: app)
    XCTAssertTrue(app.buttons["2 组"].waitForExistence(timeout: 6) && app.buttons["2 组"].isSelected)
    XCTAssertTrue(app.staticTexts["3 秒节奏放松秒数，5"].waitForExistence(timeout: 8))
    tapWhenHittable(app.buttons["恢复此预设"].firstMatch, in: app)
    XCTAssertTrue(app.staticTexts["3 秒节奏放松秒数，3"].waitForExistence(timeout: 8))
    XCTAssertTrue(app.buttons["2 组"].isSelected)
    tapWhenHittable(app.buttons["不设目标"], in: app)
  }

  func testTrainingRecoveryStartsTheSelectedPlanAfterSavingTheOldOne() {
    let app = launchApp()
    waitForHome(in: app)
    func openTraining(in app: XCUIApplication) {
      let card = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "菊花抬，")).firstMatch
      tapWhenHittable(card, in: app)
    }
    openTraining(in: app)
    tapWhenHittable(app.buttons["开始 1:00"], in: app)
    let confirm = app.buttons["已了解，开始准备"]
    if confirm.waitForExistence(timeout: 2) { confirm.tap() }
    tapWhenHittable(app.buttons["暂停"], in: app)
    app.terminate()

    let reopened = launchApp()
    waitForHome(in: reopened)
    openTraining(in: reopened)
    tapWhenHittable(reopened.buttons["开始 2:00"], in: reopened)
    XCTAssertTrue(reopened.buttons["继续上次练习"].waitForExistence(timeout: 8))
    XCTAssertTrue(reopened.staticTexts["5 秒节奏 · 收缩 5 秒 · 放松 5 秒 · 12 次"].exists, reopened.debugDescription)
    tapWhenHittable(reopened.buttons["保存上次进度，按所选节奏新开"], in: reopened)
    XCTAssertTrue(reopened.staticTexts["收缩 5 秒 · 放松 5 秒"].waitForExistence(timeout: 8), reopened.debugDescription)
    tapWhenHittable(reopened.buttons["结束并记录"], in: reopened)
    tapWhenHittable(reopened.buttons["跳过并保存"], in: reopened)
    XCTAssertTrue(reopened.staticTexts["记录已保存"].waitForExistence(timeout: 8))
    tapWhenHittable(reopened.buttons["回到首页"], in: reopened)
  }

  func testTrainingStopControlsStayVisibleAndSaveTheRecord() {
    let app = launchApp()
    waitForHome(in: app)
    let training = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "菊花抬，")).firstMatch
    tapWhenHittable(training, in: app)
    let firstPlan = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "开始 ")).firstMatch
    tapWhenHittable(firstPlan, in: app)
    let confirm = app.buttons["已了解，开始准备"]
    if confirm.waitForExistence(timeout: 3) { tapWhenHittable(confirm, in: app) }
    let stop = app.buttons["因不适停止"]
    XCTAssertTrue(stop.waitForExistence(timeout: 8) && stop.isHittable, app.debugDescription)
    XCTAssertTrue(app.buttons["结束并记录"].isHittable)
    XCUIDevice.shared.press(.home)
    app.activate()
    XCTAssertTrue(app.staticTexts["已暂停，请充分放松"].waitForExistence(timeout: 8))
    tapWhenHittable(app.buttons["继续"], in: app)
    XCTAssertTrue(app.buttons["暂停"].waitForExistence(timeout: 5))
    stop.tap()
    XCTAssertTrue(app.staticTexts["已因不适停止练习"].waitForExistence(timeout: 5))
    XCTAssertFalse(app.buttons["无不适，保存"].exists)
    tapWhenHittable(app.buttons["保留不适反馈并保存"], in: app)
    XCTAssertTrue(app.staticTexts["记录已保存"].waitForExistence(timeout: 10), app.debugDescription)
    XCTAssertTrue(app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", "再次练习前咨询")).firstMatch.exists)
    tapWhenHittable(app.buttons["查看安全与就医说明"], in: app)
    XCTAssertTrue(app.staticTexts["立即寻求急诊帮助"].waitForExistence(timeout: 8))
    tapBack(in: app)
    tapWhenHittable(app.buttons["回到首页"], in: app)
    waitForHome(in: app)
  }

  func testFriendInviteAndAccountIsolationAcrossRelaunch() throws {
    let app = launchApp()
    waitForHome(in: app)

    signIn("A", in: app)
    tapWhenHittable(tabButton("tab-home", in: app), in: app)
    let emptyWater = app.buttons["饮水，未记录"]
    XCTAssertTrue(emptyWater.waitForExistence(timeout: 10), app.debugDescription)
    tapWhenHittable(emptyWater, in: app)
    let waterLevel = app.buttons["今日饮水：0–3杯"]
    XCTAssertTrue(waterLevel.waitForExistence(timeout: 8))
    XCTAssertFalse(waterLevel.isSelected)
    tapWhenHittable(waterLevel, in: app)
    tapBack(in: app)
    let recordedWater = app.buttons.matching(
      NSPredicate(format: "label BEGINSWITH %@", "饮水，已记录")
    ).firstMatch
    XCTAssertTrue(recordedWater.waitForExistence(timeout: 10), app.debugDescription)
    let waterLabelForA = recordedWater.label

    tapWhenHittable(tabButton("tab-friends", in: app), in: app)
    XCTAssertTrue(app.staticTexts["0/20 位好友"].waitForExistence(timeout: 10), app.debugDescription)
    tapWhenHittable(app.buttons["添加好友"].firstMatch, in: app)
    XCTAssertTrue(app.staticTexts["好友邀请已准备好"].waitForExistence(timeout: 15), app.debugDescription)
    let inviteLink = app.staticTexts.matching(
      NSPredicate(format: "label BEGINSWITH %@", "xiaotidu://friend/join/")
    ).firstMatch
    XCTAssertTrue(inviteLink.waitForExistence(timeout: 10), app.debugDescription)
    let inviteURL = try XCTUnwrap(URL(string: inviteLink.label))
    tapWhenHittable(app.buttons["复制链接"], in: app)
    XCTAssertTrue(app.staticTexts["邀请链接已复制。"].waitForExistence(timeout: 5))
    tapWhenHittable(app.buttons["返回"], in: app)

    signIn("B", in: app, previousAccount: "A")
    tapWhenHittable(tabButton("tab-home", in: app), in: app)
    XCTAssertTrue(emptyWater.waitForExistence(timeout: 10), "B must not see A's water record.")
    tapWhenHittable(tabButton("tab-friends", in: app), in: app)
    XCTAssertTrue(app.staticTexts["0/20 位好友"].waitForExistence(timeout: 10), app.debugDescription)

    openDeepLink(inviteURL, returningTo: app)
    XCTAssertTrue(app.staticTexts["确认好友邀请"].waitForExistence(timeout: 15), app.debugDescription)
    XCTAssertTrue(app.staticTexts["模拟用户 A"].waitForExistence(timeout: 10), app.debugDescription)
    tapWhenHittable(app.buttons["确认添加好友"], in: app)
    assertOnlyFriend("A", in: app)

    app.terminate()
    let relaunched = launchApp()
    waitForHome(in: relaunched)
    XCTAssertTrue(relaunched.buttons["饮水，未记录"].waitForExistence(timeout: 10))
    tapWhenHittable(tabButton("tab-me", in: relaunched), in: relaunched)
    XCTAssertTrue(relaunched.staticTexts["模拟用户 B"].waitForExistence(timeout: 10))
    XCTAssertFalse(relaunched.staticTexts["模拟用户 A"].exists)
    tapWhenHittable(tabButton("tab-friends", in: relaunched), in: relaunched)
    assertOnlyFriend("A", in: relaunched)

    signIn("A", in: relaunched, previousAccount: "B")
    tapWhenHittable(tabButton("tab-home", in: relaunched), in: relaunched)
    XCTAssertTrue(relaunched.buttons[waterLabelForA].waitForExistence(timeout: 10))
    tapWhenHittable(tabButton("tab-friends", in: relaunched), in: relaunched)
    assertOnlyFriend("B", in: relaunched)
  }

  private func signIn(_ account: String, in app: XCUIApplication, previousAccount: String? = nil) {
    tapWhenHittable(tabButton("tab-me", in: app), in: app)
    tapWhenHittable(app.buttons[account], in: app)
    XCTAssertTrue(app.staticTexts["登录与同步"].waitForExistence(timeout: 10), app.debugDescription)
    if previousAccount == nil {
      tapWhenHittable(app.buttons["查看每项同步的内容"], in: app)
      let toiletFields = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", "蹲会儿 · ")).firstMatch
      XCTAssertTrue(toiletFields.waitForExistence(timeout: 5))
      tapWhenHittable(app.buttons["收起同步明细"], in: app)
    }
    tapWhenHittable(app.buttons["使用开发账号登录并同步"], in: app)
    XCTAssertTrue(app.staticTexts["模拟用户 " + account].waitForExistence(timeout: 15), app.debugDescription)
    if let previousAccount {
      XCTAssertFalse(app.staticTexts["模拟用户 " + previousAccount].exists)
    }
  }

  private func assertOnlyFriend(_ account: String, in app: XCUIApplication) {
    XCTAssertTrue(app.staticTexts["1/20 位好友"].waitForExistence(timeout: 15), app.debugDescription)
    let row = app.buttons.matching(
      NSPredicate(format: "label BEGINSWITH %@", "模拟用户 " + account + "，")
    ).firstMatch
    XCTAssertTrue(row.waitForExistence(timeout: 10), app.debugDescription)
  }

  private func launchApp() -> XCUIApplication {
    let app = XCUIApplication()
    app.launchArguments = ["--initialUrl", metroURL]
    app.launch()
    return app
  }

  private func waitForHome(in app: XCUIApplication) {
    XCTAssertTrue(
      app.staticTexts["今天轻轻安排一下"].waitForExistence(timeout: 30),
      app.debugDescription
    )
  }

  private func tapBack(in app: XCUIApplication) {
    tapWhenHittable(app.buttons["返回"], in: app)
  }

  private func declineNotificationPromptIfShown() {
    let alert = XCUIApplication(bundleIdentifier: "com.apple.springboard").alerts.firstMatch
    if alert.waitForExistence(timeout: 3) {
      let decline = alert.buttons.matching(NSPredicate(format: "label IN %@", ["Don’t Allow", "Don't Allow", "不允许"])).firstMatch
      if decline.exists { decline.tap() }
    }
  }

  private func tabButton(_ identifier: String, in app: XCUIApplication) -> XCUIElement {
    app.buttons[identifier]
  }

  private func tapWhenHittable(
    _ element: XCUIElement,
    in app: XCUIApplication,
    file: StaticString = #filePath,
    line: UInt = #line
  ) {
    XCTAssertTrue(element.waitForExistence(timeout: 10), file: file, line: line)

    for _ in 0..<6 where !element.isHittable {
      if element.frame.midY < app.frame.midY {
        app.swipeDown()
      } else {
        app.swipeUp()
      }
    }

    XCTAssertTrue(element.isHittable, element.debugDescription, file: file, line: line)
    element.tap()
  }

  private func openDeepLink(_ url: URL, returningTo app: XCUIApplication) {
    if #available(iOS 16.4, *) {
      XCUIDevice.shared.system.open(url)
      XCTAssertTrue(app.wait(for: .runningForeground, timeout: 15))
      return
    }

    let safari = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
    safari.launch()

    let addressField = safari.textFields.firstMatch
    XCTAssertTrue(addressField.waitForExistence(timeout: 10), safari.debugDescription)
    addressField.tap()
    addressField.typeText(url.absoluteString)
    addressField.typeText("\n")

    let localizedOpenButton = safari.buttons["打开"]
    let englishOpenButton = safari.buttons["Open"]
    let openButton = localizedOpenButton.waitForExistence(timeout: 10) ? localizedOpenButton : englishOpenButton
    XCTAssertTrue(openButton.waitForExistence(timeout: 3), safari.debugDescription)
    openButton.tap()

    if !app.wait(for: .runningForeground, timeout: 3) {
      let confirmationOpenButton = safari.buttons["打开"]
      let confirmationOpenButtonEnglish = safari.buttons["Open"]
      let confirmationButton = confirmationOpenButton.waitForExistence(timeout: 3)
        ? confirmationOpenButton
        : confirmationOpenButtonEnglish

      XCTAssertTrue(confirmationButton.waitForExistence(timeout: 3), safari.debugDescription)
      confirmationButton.tap()
    }

    XCTAssertTrue(app.wait(for: .runningForeground, timeout: 15))
  }
}
