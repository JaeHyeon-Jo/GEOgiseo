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
        CAPPluginMethod(name: "save", returnType: CAPPluginReturnPromise)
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

    private enum Operation { case lists, read, save }
    @objc func lists(_ call: CAPPluginCall) { perform(call, .lists) }
    @objc func read(_ call: CAPPluginCall) { perform(call, .read) }
    @objc func save(_ call: CAPPluginCall) { perform(call, .save) }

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
        let predicate = store.predicateForReminders(in: [list])
        store.fetchReminders(matching: predicate) { items in
            DispatchQueue.main.async {
                guard let items else {
                    self.busy = false
                    call.reject("미리 알림 목록을 읽지 못했어요.")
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

    private func snapshot(_ item: EKReminder) -> [String: Any] {
        let invalidMarker = (!noteMarkers(item).isEmpty && taskID(item) == nil) ||
            (item.url?.scheme?.lowercased() == "geogiseo" && legacyId(item) == nil)
        return ["id": taskID(item) ?? "", "itemId": item.calendarItemIdentifier,
                "externalId": item.calendarItemExternalIdentifier ?? "", "title": item.title ?? "",
                "due": dateString(item) ?? "", "completed": item.isCompleted, "url": userURL(item),
                "unsupported": item.hasRecurrenceRules || dateString(item) == nil || invalidMarker]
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
                      found.isCompleted == (expected["completed"] as? Bool) else {
                    call.reject("미리 알림이 변경됐어요. 다시 동기화해 주세요.")
                    return
                }
                if dateString(found) != due && (found.dueDateComponents?.hour != nil || found.hasAlarms) {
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
                reminder.startDateComponents = parts
                reminder.dueDateComponents = parts
            }
            if reminder.isCompleted != completed { reminder.isCompleted = completed }
            try store.save(reminder, commit: true)
            call.resolve(snapshot(reminder))
        } catch {
            store.reset()
            call.reject("미리 알림 저장 실패: \(error.localizedDescription)")
        }
    }
}
