// Reads events from the macOS Calendar store (which includes any Google,
// iCloud or Exchange account added to the Mac) and writes them as JSON.
// Usage: CalBridge <output-file>
import EventKit
import Foundation

guard CommandLine.arguments.count > 1 else {
    FileHandle.standardError.write("usage: CalBridge <output-file>\n".data(using: .utf8)!)
    exit(2)
}
let output = URL(fileURLWithPath: CommandLine.arguments[1])

func finish(_ payload: [String: Any]) -> Never {
    let data = try! JSONSerialization.data(withJSONObject: payload)
    try? data.write(to: output, options: .atomic)
    exit(0)
}

let store = EKEventStore()
var answer: Bool?
store.requestFullAccessToEvents { granted, _ in
    DispatchQueue.main.async { answer = granted }
}

// Leave time for the person to answer the permission dialog.
let deadline = Date().addingTimeInterval(100)
while answer == nil && Date() < deadline {
    RunLoop.main.run(until: Date().addingTimeInterval(0.1))
}
guard answer == true else {
    finish(["error": answer == nil ? "permission-pending" : "permission-denied"])
}

store.refreshSourcesIfNecessary()

let now = Date()
let from = Calendar.current.startOfDay(for: now)
let to = now.addingTimeInterval(36 * 3600)
let predicate = store.predicateForEvents(withStart: from, end: to, calendars: nil)

var events: [[String: Any]] = []
for event in store.events(matching: predicate) {
    if event.isAllDay || event.status == .canceled { continue }
    if event.attendees?.contains(where: { $0.isCurrentUser && $0.participantStatus == .declined }) == true {
        continue
    }
    // A repeating event shares one identifier across occurrences; the original
    // occurrence date tells them apart even after one has been moved.
    var id: String = event.eventIdentifier ?? event.calendarItemIdentifier
    if event.hasRecurrenceRules || event.isDetached, let original = event.occurrenceDate {
        id += "@\(Int(original.timeIntervalSince1970))"
    }
    events.append([
        "id": id,
        "title": event.title ?? "Untitled",
        "start": event.startDate.timeIntervalSince1970,
        "end": event.endDate.timeIntervalSince1970,
        "calendar": event.calendar.title,
        "location": event.location ?? "",
        "url": event.url?.absoluteString ?? "",
        "notes": String((event.notes ?? "").prefix(4000)),
    ])
}
// Account names let the board say what is actually connected.
let accounts = Set(store.calendars(for: .event).map { $0.source.title }).sorted()
finish(["events": events, "accounts": accounts])
