import Capacitor
import EventKit
import Foundation
import UIKit

/// Only the explicitly paired calendar is read.
@objc(TaskRemindersPlugin)
public class TaskRemindersPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "TaskRemindersPlugin"
    public let jsName = "TaskReminders"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "lists", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "read", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "save", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "adoptDPlusDay", returnType: CAPPluginReturnPromise)
    ]

    private lazy var store = EKEventStore()
    private let prefix = "geogiseo://task/"
    private let notePrefix = "거기서 작업 ID: "
    private var busy = false

    override public func load() {
        NotificationCenter.default.addObserver(self, selector: #selector(foreground),
            name: UIScene.willEnterForegroundNotification, object: nil)
    }

    @objc private func foreground() {
        notifyListeners("foreground", data: [:])
    }

    private enum Operation { case lists, read, save, adopt }
    @objc func lists(_ call: CAPPluginCall) { perform(call, .lists) }
    @objc func read(_ call: CAPPluginCall) { perform(call, .read) }
    @objc func save(_ call: CAPPluginCall) { perform(call, .save) }
    @objc func adoptDPlusDay(_ call: CAPPluginCall) { perform(call, .adopt) }

    private func perform(_ call: CAPPluginCall, _ operation: Operation) {
        DispatchQueue.main.async {
            guard !self.busy else { call.reject("미리 알림 동기화 중이에요."); return }
            self.busy = true
            let authorized: @Sendable (Bool, Error?) -> Void = { granted, error in
                DispatchQueue.main.async {
                    guard granted else {
                        self.busy = false
                        call.reject(error?.localizedDescription ?? "설정에서 거기서의 미리 알림 접근을 허용해 주세요.")
                        return
                    }
                    self.load(call, operation)
                }
            }
            // An automatic foreground refresh must never open a permission prompt.
            if operation != .lists {
                let status = EKEventStore.authorizationStatus(for: .reminder)
                if #available(iOS 17.0, *) { authorized(status == .fullAccess, nil) }
                else { authorized(status == .authorized, nil) }
            } else if #available(iOS 17.0, *) {
                self.store.requestFullAccessToReminders(completion: authorized)
            } else {
                self.store.requestAccess(to: .reminder, completion: authorized)
            }
        }
    }

    private func load(_ call: CAPPluginCall, _ operation: Operation) {
        let choices = store.calendars(for: .reminder).filter { list in
            guard let source = list.source else { return false }
            let name = list.title.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
            return list.allowsContentModifications && (source.sourceType == .calDAV || source.sourceType == .local)
                && name != "d+day" && name != "dplusday"
        }
        if operation == .lists {
            let primary = store.defaultCalendarForNewReminders()?.calendarIdentifier
            let result: [[String: Any]] = choices.map { list in
                ["listId": list.calendarIdentifier, "sourceId": list.source.sourceIdentifier,
                 "title": list.title ?? "", "account": list.source.title ?? "",
                 "primary": list.calendarIdentifier == primary]
            }
            busy = false
            call.resolve(["lists": result])
            return
        }
        guard let list = choices.first(where: {
            $0.calendarIdentifier == call.getString("listId") && $0.source.sourceIdentifier == call.getString("sourceId")
        }) else {
            busy = false
            call.reject("연결한 개인 목록을 찾을 수 없어요. 미리 알림 계정과 목록을 확인해 주세요.")
            return
        }
        // Only explicit transfer looks across calendars of the chosen personal account.
        let readLists = operation == .adopt
            ? store.calendars(for: .reminder).filter { $0.source?.sourceIdentifier == list.source.sourceIdentifier }
            : [list]
        let predicate = store.predicateForReminders(in: readLists)
        store.fetchReminders(matching: predicate) { items in
            DispatchQueue.main.async {
                guard let items else {
                    self.busy = false
                    call.reject("미리 알림 목록을 읽지 못했어요.")
                    return
                }
                if operation == .adopt {
                    self.adopt(call, list: list, items: items)
                    return
                }
                let personal = items.filter { item in
                    guard item.calendar?.calendarIdentifier == list.calendarIdentifier else { return false }
                    return item.url?.scheme?.lowercased() != "dplusday"
                }
                self.process(call, writing: operation == .save, list: list, items: personal)
            }
        }
    }

    private func legacyId(_ item: EKReminder) -> String? {
        guard let url = item.url?.absoluteString, url.hasPrefix(prefix) else { return nil }
        return UUID(uuidString: String(url.dropFirst(prefix.count)))?.uuidString.lowercased()
    }

    private func noteMarkers(_ item: EKReminder) -> [String] {
        (item.notes ?? "").components(separatedBy: .newlines).filter { $0.hasPrefix(notePrefix) }
    }

    private func taskID(_ item: EKReminder) -> String? {
        let markers = noteMarkers(item)
        if markers.isEmpty { return legacyId(item) }
        guard markers.count == 1, let marker = markers.first,
              let uuid = UUID(uuidString: String(marker.dropFirst(notePrefix.count))) else { return nil }
        let id = uuid.uuidString.lowercased()
        if let legacy = legacyId(item), legacy != id { return nil }
        return id
    }

    private func userURL(_ item: EKReminder) -> String {
        legacyId(item) == nil ? (item.url?.absoluteString ?? "") : ""
    }

    private func appendMarker(_ id: String, to item: EKReminder) {
        guard noteMarkers(item).isEmpty else { return }
        let notes = item.notes ?? ""
        let separator = notes.isEmpty || notes.last?.isNewline == true ? "" : "\n"
        item.notes = notes + separator + notePrefix + id
    }

    private func dateString(_ item: EKReminder) -> String? {
        guard let parts = item.dueDateComponents else { return "" }
        return dateString(parts)
    }

    private func dateString(_ parts: DateComponents) -> String? {
        guard let year = parts.year, let month = parts.month, let day = parts.day else { return nil }
        return String(format: "%04d-%02d-%02d", year, month, day)
    }

    private func dateParts(_ day: String) -> DateComponents? {
        let values = day.split(separator: "-").compactMap { Int($0) }
        guard values.count == 3 else { return nil }
        let parts = DateComponents(calendar: Calendar(identifier: .gregorian),
                                   year: values[0], month: values[1], day: values[2])
        return parts.isValidDate ? parts : nil
    }

    private func completionFields(_ item: EKReminder) -> (String, String) {
        guard item.isCompleted, let date = item.completionDate else { return ("", "") }
        let parts = Calendar(identifier: .gregorian).dateComponents([.year, .month, .day], from: date)
        guard let y = parts.year, let m = parts.month, let d = parts.day else { return ("", "") }
        return (ISO8601DateFormatter().string(from: date), String(format: "%04d-%02d-%02d", y, m, d))
    }

    private func snapshot(_ item: EKReminder) -> [String: Any] {
        let invalidMarker = (!noteMarkers(item).isEmpty && taskID(item) == nil) ||
            (item.url?.scheme?.lowercased() == "geogiseo" && legacyId(item) == nil)
        let (completedAt, completedDay) = completionFields(item)
        return ["id": taskID(item) ?? "", "itemId": item.calendarItemIdentifier,
                "externalId": item.calendarItemExternalIdentifier ?? "", "title": item.title ?? "",
                "due": dateString(item) ?? "", "completed": item.isCompleted, "url": userURL(item),
                "completionAt": completedAt, "completionDay": completedDay,
                "unsupported": item.hasRecurrenceRules || dateString(item) == nil || invalidMarker]
    }

    private struct DPlusDayMarker {
        let activity: UUID
        let occurrence: UUID
        let protectedOriginal: Bool
    }

    private func dplusDayMarker(_ item: EKReminder) -> DPlusDayMarker? {
        guard let url = item.url, let parts = URLComponents(url: url, resolvingAgainstBaseURL: false),
              parts.scheme?.lowercased() == "dplusday", parts.host == "occurrence", parts.path.hasPrefix("/"),
              let occurrence = UUID(uuidString: String(parts.path.dropFirst())),
              let activityText = parts.queryItems?.first(where: { $0.name == "activity" })?.value,
              let activity = UUID(uuidString: activityText) else { return nil }
        let protectedOriginal = parts.queryItems?.contains { ["original", "preserve"].contains($0.name) && $0.value == "1" } == true
        return DPlusDayMarker(activity: activity, occurrence: occurrence, protectedOriginal: protectedOriginal)
    }

    private func adopt(_ call: CAPPluginCall, list: EKCalendar, items: [EKReminder]) {
        defer { busy = false }
        guard let id = call.getString("id"), UUID(uuidString: id)?.uuidString.lowercased() == id,
              let origin = call.getObject("origin"), let activityText = origin["activityId"] as? String,
              let activity = UUID(uuidString: activityText) else {
            call.reject("D+Day 이관 식별자를 확인해 주세요.")
            return
        }
        let occurrence = (origin["occurrenceId"] as? String).flatMap(UUID.init(uuidString:))
        let oldID = origin["itemId"] as? String
        let owned = items.filter { taskID($0) == id }
        let marked = items.compactMap { reminder -> (EKReminder, DPlusDayMarker)? in
            guard let marker = dplusDayMarker(reminder), marker.activity == activity else { return nil }
            return (reminder, marker)
        }
        let pending = marked.filter { !$0.0.isCompleted }
        if !owned.isEmpty {
            guard owned.count == 1, let item = owned.first, item.calendar?.calendarIdentifier == list.calendarIdentifier,
                  pending.isEmpty else {
                call.reject("D+Day와 거기서에 연결된 항목이 겹쳐요. 기존 목록을 확인해 주세요.")
                return
            }
            call.resolve(["item": snapshot(item)])
            return
        }

        let expected = marked.filter { item, marker in
            if let occurrence { return marker.occurrence == occurrence }
            if let oldID { return item.calendarItemIdentifier == oldID }
            return !item.isCompleted
        }
        if expected.isEmpty && occurrence == nil && oldID == nil && pending.isEmpty {
            call.resolve(["item": NSNull()])
            return
        }
        guard expected.count == 1, let (item, marker) = expected.first,
              pending.allSatisfy({ $0.0.calendarItemIdentifier == item.calendarItemIdentifier }),
              !marker.protectedOriginal, item.calendar?.allowsContentModifications == true, !item.hasRecurrenceRules,
              dateString(item) != nil, noteMarkers(item).isEmpty else {
            call.reject("이관할 미리 알림을 한 건으로 확인하지 못했어요. D+Day의 최신 파일과 기존 목록을 확인해 주세요.")
            return
        }
        do {
            appendMarker(id, to: item)
            item.url = nil
            item.calendar = list
            try store.save(item, commit: true)
            call.resolve(["item": snapshot(item)])
        } catch {
            store.reset()
            call.reject("기존 미리 알림 연결 실패: \(error.localizedDescription)")
        }
    }

    private func process(_ call: CAPPluginCall, writing: Bool, list: EKCalendar, items: [EKReminder]) {
        defer { busy = false }
        if !writing {
            call.resolve(["items": items.map { snapshot($0) }])
            return
        }

        guard let id = call.getString("id"), UUID(uuidString: id)?.uuidString.lowercased() == id,
              let value = call.getObject("value"), let title = value["title"] as? String, !title.isEmpty,
              let due = value["due"] as? String, due.isEmpty || dateParts(due) != nil,
              let completed = value["completed"] as? Bool, let url = value["url"] as? String else {
            call.reject("카드 제목이나 기한을 확인해 주세요.")
            return
        }
        let link = url.isEmpty ? nil : URL(string: url)
        if !url.isEmpty {
            guard let link, let scheme = link.scheme?.lowercased(), scheme != "geogiseo", scheme != "dplusday",
                  link.absoluteString == url else {
                call.reject("미리 알림 URL을 확인해 주세요.")
                return
            }
        }

        // Fetch again before each write. Never recreate a missing linked reminder.
        let expected = call.getObject("expected")
        let recurring = call.getBool("recurring", false)
        let localID = expected?["itemId"] as? String
        let externalID = expected?["externalId"] as? String ?? ""
        let matches = items.filter {
            taskID($0) == id || $0.calendarItemIdentifier == localID ||
                (!externalID.isEmpty && $0.calendarItemExternalIdentifier == externalID)
        }
        let reminder: EKReminder
        do {
            if let expected {
                guard matches.count == 1, let found = matches.first, list.allowsContentModifications,
                      found.calendarItemIdentifier == localID,
                      (taskID(found) ?? "") == (expected["id"] as? String),
                      (taskID(found) == nil || taskID(found) == id),
                      (snapshot(found)["unsupported"] as? Bool) == false,
                      !found.hasRecurrenceRules, found.title == (expected["title"] as? String),
                      dateString(found) == (expected["due"] as? String),
                      userURL(found) == (expected["url"] as? String),
                      (expected["completionAt"] as? String).map({ completionFields(found).0 == $0 }) ?? true,
                      found.isCompleted == (expected["completed"] as? Bool) else {
                    call.reject("미리 알림이 변경됐어요. 다시 동기화해 주세요.")
                    return
                }
                if dateString(found) != due && (!recurring && (found.dueDateComponents?.hour != nil || found.hasAlarms) ||
                    recurring && found.alarms?.contains(where: { $0.absoluteDate != nil }) == true) {
                    call.reject("시간이나 알람이 있는 항목의 기한은 미리 알림에서 변경해 주세요.")
                    return
                }
                reminder = found
            } else {
                guard matches.isEmpty else { call.reject("이미 연결된 항목이 있어요. 다시 동기화해 주세요."); return }
                reminder = EKReminder(eventStore: store)
                reminder.calendar = list
                appendMarker(id, to: reminder)
            }
            reminder.title = title
            if userURL(reminder) != url {
                if legacyId(reminder) != nil { appendMarker(id, to: reminder) }
                reminder.url = link
            }
            if dateString(reminder) != due {
                let parts = dateParts(due)
                if recurring, let parts, let previous = reminder.dueDateComponents {
                    reminder.dueDateComponents = replacingDate(previous, with: parts)
                    if let start = reminder.startDateComponents {
                        var calendar = Calendar(identifier: .gregorian)
                        calendar.timeZone = TimeZone(secondsFromGMT: 0)!
                        if let oldDay = dateParts(dateString(previous) ?? ""), let begin = dateParts(dateString(start) ?? ""),
                           let from = calendar.date(from: oldDay), let to = calendar.date(from: parts),
                           let startDate = calendar.date(from: begin),
                           let shifted = calendar.date(byAdding: .day, value: calendar.dateComponents([.day], from: from, to: to).day ?? 0, to: startDate) {
                            let day = calendar.dateComponents([.year, .month, .day], from: shifted)
                            reminder.startDateComponents = replacingDate(start, with: day)
                        }
                    }
                } else {
                    reminder.startDateComponents = parts
                    reminder.dueDateComponents = parts
                }
            }
            if reminder.isCompleted != completed { reminder.isCompleted = completed }
            try store.save(reminder, commit: true)
            call.resolve(snapshot(reminder))
        } catch {
            store.reset()
            call.reject("미리 알림 저장 실패: \(error.localizedDescription)")
        }
    }

    private func replacingDate(_ original: DateComponents, with day: DateComponents) -> DateComponents {
        var parts = original
        parts.year = day.year
        parts.month = day.month
        parts.day = day.day
        return parts
    }
}
