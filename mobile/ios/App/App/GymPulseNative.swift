import Foundation
import UIKit
import Capacitor
import Vision
import HealthKit
import FoundationModels
import CloudKit

// The view controller that hosts GymPulse. It registers the app's own native features:
//   Max    - the AI coach, running on this iPhone with Apple Intelligence
//   Health - today's steps and active calories from Apple Health
//   Friends - friend connections kept in Apple's iCloud (no server needed)
class GymPulseViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(MaxPlugin())
        bridge?.registerPluginInstance(HealthPlugin())
        bridge?.registerPluginInstance(FriendsPlugin())
    }
}

// MARK: - Max (on-device AI coach)

/// Holds the workout Max drafts with the tool, so it can be handed back to the app for the person to review.
final class WorkoutDraft: @unchecked Sendable {
    private let lock = NSLock()
    private var value: [String: Any]?
    func set(_ v: [String: Any]) { lock.lock(); value = v; lock.unlock() }
    func get() -> [String: Any]? { lock.lock(); defer { lock.unlock() }; return value }
}

struct CreateWorkoutTool: Tool {
    let name = "create_workout"
    let description = "Build a workout plan for the person. Use exact exercise names from the list you were given. "
        + "The person reviews it and taps Save, so only call this when they ask for a workout or a plan."
    let draft: WorkoutDraft

    @Generable
    struct Exercise {
        @Guide(description: "Exact exercise name from the list")
        var name: String
        @Guide(description: "Number of sets. Use 0 for cardio or stretching.")
        var sets: Int
        @Guide(description: "Reps per set, like 10-12. Leave empty for cardio or stretching.")
        var reps: String
        @Guide(description: "Minutes, for cardio or stretching only. Use 0 for weights.")
        var minutes: Int
    }

    @Generable
    struct Arguments {
        @Guide(description: "A short name for the workout, like 30-Min Leg Machines")
        var name: String
        @Guide(description: "The exercises in the order to do them")
        var exercises: [Exercise]
    }

    func call(arguments: Arguments) async throws -> String {
        draft.set([
            "name": arguments.name,
            "exercises": arguments.exercises.map { e -> [String: Any] in
                ["name": e.name, "sets": e.sets, "reps": e.reps, "minutes": e.minutes]
            }
        ])
        return "The workout is ready for the person to review and save. Now tell them in one or two short sentences what you built."
    }
}

@objc(MaxPlugin)
public class MaxPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "MaxPlugin"
    public let jsName = "Max"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "chat", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "ask", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "readPhoto", returnType: CAPPluginReturnPromise)
    ]

    /// Whether Max can run on this iPhone, and if not, why (in plain words for the app to show).
    @objc func status(_ call: CAPPluginCall) {
        let model = SystemLanguageModel.default
        switch model.availability {
        case .available:
            call.resolve(["available": true])
        case .unavailable(let reason):
            var why = "unknown"
            switch reason {
            case .deviceNotEligible: why = "device"
            case .appleIntelligenceNotEnabled: why = "off"
            case .modelNotReady: why = "downloading"
            @unknown default: why = "unknown"
            }
            call.resolve(["available": false, "reason": why])
        }
    }

    /// One chat turn. Text streams back through "text" events; the promise resolves with the full reply
    /// and, if Max built one, the workout draft.
    @objc func chat(_ call: CAPPluginCall) {
        let instructions = call.getString("instructions") ?? ""
        let message = call.getString("message") ?? ""
        let id = call.getString("id") ?? ""
        let useTools = call.getBool("tools") ?? true
        guard SystemLanguageModel.default.isAvailable else {
            call.reject("Max isn't available on this iPhone right now.", "unavailable")
            return
        }
        Task {
            let draft = WorkoutDraft()
            let session = useTools
                ? LanguageModelSession(tools: [CreateWorkoutTool(draft: draft)], instructions: instructions)
                : LanguageModelSession(instructions: instructions)
            do {
                var sent = ""
                let stream = session.streamResponse(to: message)
                for try await snapshot in stream {
                    let text = snapshot.content
                    if text.hasPrefix(sent) {
                        let delta = String(text.dropFirst(sent.count))
                        if !delta.isEmpty { self.notifyListeners("text", data: ["id": id, "delta": delta]) }
                    }
                    sent = text
                }
                var out: [String: Any] = ["text": sent]
                if let w = draft.get() { out["workout"] = w }
                call.resolve(out)
            } catch {
                call.reject(Self.friendly(error), "failed")
            }
        }
    }

    /// A single question with no tools and no streaming, e.g. "which machine is this?". Returns plain text.
    @objc func ask(_ call: CAPPluginCall) {
        let instructions = call.getString("instructions") ?? ""
        let prompt = call.getString("prompt") ?? ""
        guard SystemLanguageModel.default.isAvailable else {
            call.reject("Max isn't available on this iPhone right now.", "unavailable")
            return
        }
        Task {
            do {
                let session = LanguageModelSession(instructions: instructions)
                let r = try await session.respond(to: prompt)
                call.resolve(["text": r.content])
            } catch {
                call.reject(Self.friendly(error), "failed")
            }
        }
    }

    /// Reads the words on a photo (the name sticker on a gym machine) and a few labels for what's in it.
    /// Works on every supported iPhone, with or without Apple Intelligence.
    @objc func readPhoto(_ call: CAPPluginCall) {
        guard var b64 = call.getString("image") else { call.reject("No photo."); return }
        if let comma = b64.firstIndex(of: ","), b64.hasPrefix("data:") { b64 = String(b64[b64.index(after: comma)...]) }
        guard let data = Data(base64Encoded: b64), let ui = UIImage(data: data), let cg = ui.cgImage else {
            call.reject("That doesn't look like a photo.")
            return
        }
        let orientation = CGImagePropertyOrientation(ui.imageOrientation)
        DispatchQueue.global(qos: .userInitiated).async {
            var lines: [String] = []
            var labels: [String] = []
            let text = VNRecognizeTextRequest { req, _ in
                for obs in (req.results as? [VNRecognizedTextObservation]) ?? [] {
                    if let top = obs.topCandidates(1).first, top.confidence > 0.3 { lines.append(top.string) }
                }
            }
            text.recognitionLevel = .accurate
            text.usesLanguageCorrection = true
            let classify = VNClassifyImageRequest { req, _ in
                let obs = (req.results as? [VNClassificationObservation]) ?? []
                labels = obs.filter { $0.confidence > 0.1 }.prefix(8).map { $0.identifier }
            }
            let handler = VNImageRequestHandler(cgImage: cg, orientation: orientation, options: [:])
            try? handler.perform([text, classify])
            call.resolve(["lines": lines, "labels": labels])
        }
    }

    static func friendly(_ error: Error) -> String {
        let d = String(describing: error).lowercased()
        if d.contains("context") { return "This conversation got too long for Max. Start a new one with the + button." }
        if d.contains("guardrail") || d.contains("unsafe") { return "Max can't help with that one. Try asking another way." }
        if d.contains("rate") { return "Max is busy for a moment. Try again in a few seconds." }
        if d.contains("language") || d.contains("locale") { return "Max only speaks the languages Apple Intelligence supports." }
        return "Max had a problem answering. Try again."
    }
}

extension CGImagePropertyOrientation {
    init(_ o: UIImage.Orientation) {
        switch o {
        case .up: self = .up
        case .upMirrored: self = .upMirrored
        case .down: self = .down
        case .downMirrored: self = .downMirrored
        case .left: self = .left
        case .leftMirrored: self = .leftMirrored
        case .right: self = .right
        case .rightMirrored: self = .rightMirrored
        @unknown default: self = .up
        }
    }
}

// MARK: - Apple Health (steps and active calories)

@objc(HealthPlugin)
public class HealthPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "HealthPlugin"
    public let jsName = "Health"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "available", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestAccess", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "day", returnType: CAPPluginReturnPromise)
    ]
    private let store = HKHealthStore()
    private var readTypes: Set<HKObjectType> {
        [HKQuantityType(.stepCount), HKQuantityType(.activeEnergyBurned), HKQuantityType(.distanceWalkingRunning)]
    }

    @objc func available(_ call: CAPPluginCall) {
        call.resolve(["available": HKHealthStore.isHealthDataAvailable()])
    }

    @objc func requestAccess(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else { call.resolve(["ok": false]); return }
        store.requestAuthorization(toShare: [], read: readTypes) { ok, _ in call.resolve(["ok": ok]) }
    }

    /// Totals for one day ("daysAgo": 0 = today). Apple Health merges iPhone and Apple Watch so steps aren't counted twice.
    @objc func day(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else { call.resolve([:]); return }
        let back = call.getInt("daysAgo") ?? 0
        let cal = Calendar.current
        let start = cal.date(byAdding: .day, value: -back, to: cal.startOfDay(for: Date()))!
        let end = cal.date(byAdding: .day, value: 1, to: start)!
        let pred = HKQuery.predicateForSamples(withStart: start, end: end, options: .strictStartDate)
        let group = DispatchGroup()
        var out: [String: Any] = ["date": ISO8601DateFormatter.dayString(start)]
        let lock = NSLock()
        func sum(_ id: HKQuantityTypeIdentifier, _ unit: HKUnit, _ key: String) {
            group.enter()
            let q = HKStatisticsQuery(quantityType: HKQuantityType(id), quantitySamplePredicate: pred, options: .cumulativeSum) { _, stats, _ in
                if let v = stats?.sumQuantity()?.doubleValue(for: unit) { lock.lock(); out[key] = v; lock.unlock() }
                group.leave()
            }
            store.execute(q)
        }
        sum(.stepCount, .count(), "steps")
        sum(.activeEnergyBurned, .kilocalorie(), "active_calories")
        sum(.distanceWalkingRunning, .mile(), "distance_mi")
        group.notify(queue: .main) { call.resolve(out) }
    }
}

extension ISO8601DateFormatter {
    static func dayString(_ d: Date) -> String {
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian)
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "yyyy-MM-dd"
        return f.string(from: d)
    }
}

// MARK: - Friends (Apple iCloud)

/// A tiny store in the app's public iCloud database. Each item is one record of type "GPItem" with one text
/// field, "data". Items are only ever fetched by their exact name (never searched), so nobody can list them,
/// and iCloud only lets the person who created an item change or delete it.
@objc(FriendsPlugin)
public class FriendsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "FriendsPlugin"
    public let jsName = "Friends"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "save", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "fetch", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "remove", returnType: CAPPluginReturnPromise)
    ]
    private static let type = "GPItem"
    private lazy var container = CKContainer(identifier: "iCloud.com.pixlpiratestudio.gympulse")
    private var db: CKDatabase { container.publicCloudDatabase }

    /// "available", "noAccount" (not signed in to iCloud), "restricted" or "unknown"
    @objc func status(_ call: CAPPluginCall) {
        Task {
            do {
                let s = try await container.accountStatus()
                switch s {
                case .available: call.resolve(["status": "available"])
                case .noAccount: call.resolve(["status": "noAccount"])
                case .restricted: call.resolve(["status": "restricted"])
                case .temporarilyUnavailable: call.resolve(["status": "unknown"])
                default: call.resolve(["status": "unknown"])
                }
            } catch {
                call.resolve(["status": "unknown", "error": error.localizedDescription])
            }
        }
    }

    /// Save one item. With "create": true it only succeeds if no item with that name exists yet.
    @objc func save(_ call: CAPPluginCall) {
        guard let name = call.getString("name"), let data = call.getString("data") else { call.reject("Missing name"); return }
        let create = call.getBool("create") ?? false
        let rec = CKRecord(recordType: Self.type, recordID: CKRecord.ID(recordName: name))
        rec["data"] = data as CKRecordValue
        Task {
            do {
                let (saved, _) = try await db.modifyRecords(saving: [rec], deleting: [],
                                                            savePolicy: create ? .ifServerRecordUnchanged : .allKeys,
                                                            atomically: false)
                if let r = saved[rec.recordID], case .failure(let e) = r { throw e }
                call.resolve(["ok": true])
            } catch {
                call.reject(Self.friendly(error), Self.code(error))
            }
        }
    }

    /// Fetch items by name. Returns {"items": {name: data}}; names that don't exist are left out.
    @objc func fetch(_ call: CAPPluginCall) {
        let names = (call.getArray("names") as? [String]) ?? []
        if names.isEmpty { call.resolve(["items": [String: Any]()]); return }
        Task {
            do {
                var out: [String: Any] = [:]
                for chunk in stride(from: 0, to: names.count, by: 200).map({ Array(names[$0..<min($0 + 200, names.count)]) }) {
                    let ids = chunk.map { CKRecord.ID(recordName: $0) }
                    let res = try await db.records(for: ids, desiredKeys: ["data"])
                    for (id, r) in res {
                        if case .success(let rec) = r, let d = rec["data"] as? String { out[id.recordName] = d }
                    }
                }
                call.resolve(["items": out])
            } catch {
                call.reject(Self.friendly(error), Self.code(error))
            }
        }
    }

    @objc func remove(_ call: CAPPluginCall) {
        let names = (call.getArray("names") as? [String]) ?? []
        Task {
            do {
                _ = try await db.modifyRecords(saving: [], deleting: names.map { CKRecord.ID(recordName: $0) },
                                               savePolicy: .allKeys, atomically: false)
                call.resolve(["ok": true])
            } catch {
                call.reject(Self.friendly(error), Self.code(error))
            }
        }
    }

    static func code(_ error: Error) -> String {
        guard let e = error as? CKError else { return "other" }
        switch e.code {
        case .serverRecordChanged: return "exists"
        case .notAuthenticated: return "noAccount"
        case .networkUnavailable, .networkFailure, .serviceUnavailable, .requestRateLimited, .zoneBusy: return "offline"
        case .permissionFailure: return "denied"
        default: return "other"
        }
    }

    static func friendly(_ error: Error) -> String {
        switch code(error) {
        case "exists": return "That code was already used."
        case "noAccount": return "Sign in to iCloud in the Settings app to use Friends."
        case "offline": return "Couldn't reach iCloud. Check your internet and try again."
        case "denied": return "iCloud didn't allow that."
        default: return "iCloud had a problem: " + error.localizedDescription
        }
    }
}
