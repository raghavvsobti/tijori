import ExpoModulesCore
import PDFKit
import UIKit
import UserNotifications
import Vision

/// Tijori on iPhone. Apple lets no app read SMS, so this side reads documents and posts alerts:
/// PDF text with PDFKit, bill photos with Vision, alerts and reminders with local notifications.
public class SmsReaderModule: Module {
  public func definition() -> ModuleDefinition {
    Name("SmsReader")

    OnCreate {
      UNUserNotificationCenter.current().delegate = TapHandler.shared
    }

    // Text of a PDF, every page in order. Rejects with BAD_PASSWORD when the password does not open it.
    AsyncFunction("readPdfText") { (uri: String, password: String) -> String in
      guard let url = fileUrl(uri), let doc = PDFDocument(url: url) else {
        throw OpenFailed()
      }
      if doc.isLocked && !doc.unlock(withPassword: password) {
        throw BadPassword()
      }
      var pages: [String] = []
      for i in 0..<doc.pageCount {
        if let text = doc.page(at: i)?.string { pages.append(text) }
      }
      return pages.joined(separator: "\n")
    }

    // Text in a photo of a bill, row by row, top to bottom: lines at the same height join, left to right.
    AsyncFunction("readImageText") { (uri: String, promise: Promise) in
      guard let url = fileUrl(uri), let image = UIImage(contentsOfFile: url.path)?.cgImage else {
        promise.reject("OPEN_FAILED", "Cannot open this photo")
        return
      }
      let request = VNRecognizeTextRequest { req, error in
        if let error = error {
          promise.reject("READ_FAILED", error.localizedDescription)
          return
        }
        let lines = (req.results as? [VNRecognizedTextObservation] ?? []).compactMap { obs -> (top: CGFloat, bottom: CGFloat, left: CGFloat, text: String)? in
          guard let text = obs.topCandidates(1).first?.string else { return nil }
          // Vision measures from the bottom: turn it round so rows read top to bottom.
          let box = obs.boundingBox
          return (top: 1 - box.maxY, bottom: 1 - box.minY, left: box.minX, text: text)
        }.sorted { ($0.top, $0.left) < ($1.top, $1.left) }
        var rows: [[(top: CGFloat, bottom: CGFloat, left: CGFloat, text: String)]] = []
        for l in lines {
          let mid = (l.top + l.bottom) / 2
          if let first = rows.last?.first, mid >= first.top && mid <= first.bottom {
            rows[rows.count - 1].append(l)
          } else {
            rows.append([l])
          }
        }
        promise.resolve(rows.map { $0.sorted { $0.left < $1.left }.map { $0.text }.joined(separator: "  ") }.joined(separator: "\n"))
      }
      request.recognitionLevel = .accurate
      request.usesLanguageCorrection = false
      DispatchQueue.global(qos: .userInitiated).async {
        do {
          try VNImageRequestHandler(cgImage: image, options: [:]).perform([request])
        } catch {
          promise.reject("READ_FAILED", error.localizedDescription)
        }
      }
    }

    Function("canNotify") { () -> Bool in
      Alerts.allowed
    }

    AsyncFunction("requestNotifyPermission") { (promise: Promise) in
      UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge]) { granted, _ in
        Alerts.allowed = granted
        promise.resolve(["status": granted ? "granted" : "denied", "granted": granted])
      }
    }

    // An alert now. A tap opens `link`, or Review when there is none.
    Function("notify") { (title: String, text: String, sound: String?, link: String?) in
      Alerts.post(id: UUID().uuidString, title: title, text: text, link: link ?? "tijori://prompt", at: nil, sound: sound != nil)
    }

    // A reminder at a time (epoch millis). The same id replaces the one before.
    Function("scheduleReminder") { (id: String, atMillis: Double, title: String, text: String, link: String?) in
      Alerts.post(id: "reminder-\(id)", title: title, text: text, link: link ?? "tijori://prompt", at: Date(timeIntervalSince1970: atMillis / 1000), sound: true)
    }

    Function("cancelReminder") { (id: String) in
      UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: ["reminder-\(id)"])
    }

    // The alerts Tijori posted, newest first, for the Notifications page.
    Function("recentNotifications") { () -> String in
      Alerts.log()
    }

    Function("clearNotifications") {
      Alerts.clearLog()
      UNUserNotificationCenter.current().removeAllDeliveredNotifications()
    }

    // Kept so the shared code can call them on any phone. iPhone has no SMS reading, sounds per kind, widgets or screenshot block.
    Function("setCreditSound") { (_: Bool) in }
    Function("setDebitSound") { (_: Bool) in }
    Function("setPrivateAlerts") { (_: Bool) in }
    Function("setSecure") { (_: Bool) in }
    Function("setWidgets") { (_: String) in }
    Function("setWatch") { (_: [String], _: Bool) in }
  }
}

final class BadPassword: Exception {
  override var code: String { "BAD_PASSWORD" }
  override var reason: String { "Wrong password" }
}

final class OpenFailed: Exception {
  override var code: String { "OPEN_FAILED" }
  override var reason: String { "Cannot open this file" }
}

private func fileUrl(_ uri: String) -> URL? {
  if uri.hasPrefix("file://") { return URL(string: uri) }
  if uri.hasPrefix("/") { return URL(fileURLWithPath: uri) }
  return URL(string: uri)
}

/// Opens the link of an alert the person taps, and shows alerts while Tijori is open.
final class TapHandler: NSObject, UNUserNotificationCenterDelegate {
  static let shared = TapHandler()

  func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification, withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
    completionHandler([.banner, .list, .sound])
  }

  func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse, withCompletionHandler completionHandler: @escaping () -> Void) {
    if let link = response.notification.request.content.userInfo["link"] as? String, let url = URL(string: link) {
      DispatchQueue.main.async { UIApplication.shared.open(url) }
    }
    completionHandler()
  }
}

enum Alerts {
  private static let logKey = "tijori.alertLog"
  static var allowed: Bool {
    get { UserDefaults.standard.bool(forKey: "tijori.alertsAllowed") }
    set { UserDefaults.standard.set(newValue, forKey: "tijori.alertsAllowed") }
  }

  static func post(id: String, title: String, text: String, link: String, at: Date?, sound: Bool) {
    let content = UNMutableNotificationContent()
    content.title = title
    content.body = text
    content.userInfo = ["link": link]
    if sound { content.sound = .default }
    var trigger: UNNotificationTrigger? = nil
    if let at = at {
      let seconds = at.timeIntervalSinceNow
      if seconds <= 1 { return }
      trigger = UNTimeIntervalNotificationTrigger(timeInterval: seconds, repeats: false)
    }
    UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: id, content: content, trigger: trigger))
    if at == nil { remember(id: id, title: title, text: text, link: link) }
  }

  private static func remember(id: String, title: String, text: String, link: String) {
    var list = (try? JSONSerialization.jsonObject(with: Data(log().utf8))) as? [[String: Any]] ?? []
    list.insert(["id": id, "title": title, "text": text, "link": link, "at": Date().timeIntervalSince1970 * 1000], at: 0)
    if list.count > 50 { list = Array(list.prefix(50)) }
    if let data = try? JSONSerialization.data(withJSONObject: list), let s = String(data: data, encoding: .utf8) {
      UserDefaults.standard.set(s, forKey: logKey)
    }
  }

  static func log() -> String {
    UserDefaults.standard.string(forKey: logKey) ?? "[]"
  }

  static func clearLog() {
    UserDefaults.standard.removeObject(forKey: logKey)
  }
}
