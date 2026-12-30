package expo.modules.smsreader

import android.Manifest
import android.content.Context
import android.content.Intent
import android.provider.Settings
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import androidx.core.content.ContextCompat
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.interfaces.permissions.Permissions

private val SMS_PERMISSIONS = arrayOf(Manifest.permission.READ_SMS, Manifest.permission.RECEIVE_SMS)

/**
 * UNVERIFIED (issue #15): this repo has no Android SDK, emulator or device, so nothing below has
 * been compiled or run. It is written to the Expo Modules API (expo.modules.kotlin) as precisely as
 * could be done without a build, following the same request/response and Events shape every other
 * Expo permission + sensor module (expo-contacts, expo-media-library, ...) uses. See
 * apps/mobile/modules/sms-reader/README.md for exactly what a human needs to verify on a real
 * Android device before relying on this.
 *
 * Backs apps/mobile/modules/sms-reader/index.ts, which apps/mobile/lib/native-sms-inbox.tsx wires
 * into useAppState().injectSms — the same action apps/mobile/app/__test/inject-sms.tsx already
 * drives from the test harness, so every message this module reports (backlog or live) goes
 * through the exact same capture pipeline path as a test-injected one.
 */
class SmsReaderModule : Module() {
  private var receiverRegistered = false

  override fun definition() = ModuleDefinition {
    Name("SmsReader")

    // While the JS runtime is alive, every UPI notification nudges the app to drain the queue.
    OnCreate {
      UpiNotificationListener.onNotification = { n -> sendEvent("onUpiNotification", n) }
      SpeechIn.emit = { name, body -> sendEvent(name, body) }
    }

    // Fires once per native-reported SMS, backlog and live alike is NOT funneled through here —
    // only new, post-registration messages are; the backlog is read once via scanInbox() instead.
    Events("onSmsReceived", "onUpiNotification", "onSharedFile", "onSpeechPartial", "onSpeechFinal", "onSpeechError")

    // A file shared to Tijori while it is already open. The JS side then calls takeSharedFile().
    OnNewIntent { intent ->
      if (SharedFiles.streamOf(intent) != null) {
        SharedFiles.pending = intent
        sendEvent("onSharedFile", mapOf("at" to System.currentTimeMillis().toDouble()))
      }
    }

    // The file from "Share > Tijori", copied into the cache, or null. Each share is handed out once.
    AsyncFunction("takeSharedFile") {
      val intent = SharedFiles.pending ?: appContext.currentActivity?.intent
      SharedFiles.pending = null
      val uri = SharedFiles.streamOf(intent) ?: return@AsyncFunction null
      val type = intent?.type
      intent?.action = Intent.ACTION_MAIN
      intent?.removeExtra(Intent.EXTRA_STREAM)
      SharedFiles.copyIn(reactContext(), uri, type)
    }

    // The build number of the installed APK (its versionCode). CI sets it to the APK's number, apk-N.
    Function("appBuild") {
      val ctx = reactContext()
      val info = ctx.packageManager.getPackageInfo(ctx.packageName, 0)
      (if (Build.VERSION.SDK_INT >= 28) info.longVersionCode else @Suppress("DEPRECATION") info.versionCode.toLong()).toDouble()
    }

    // Android asks once if Tijori may install apps. False until the user allows it.
    Function("canInstallApps") {
      if (playBuild()) false else if (Build.VERSION.SDK_INT >= 26) reactContext().packageManager.canRequestPackageInstalls() else true
    }

    // Opens the setting where the user allows Tijori to install apps.
    Function("openInstallSettings") {
      if (!playBuild()) {
        val ctx = reactContext()
        val i = Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + ctx.packageName))
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        ctx.startActivity(i)
      }
      null
    }

    // Hands a downloaded APK (as a content:// address) to Android's installer.
    Function("installApk") { contentUri: String ->
      if (playBuild()) return@Function
      val i = Intent(Intent.ACTION_VIEW)
      i.setDataAndType(Uri.parse(contentUri), "application/vnd.android.package-archive")
      i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
      reactContext().startActivity(i)
    }

    // A file opened with Tijori (content:// or file://), copied into the cache.
    AsyncFunction("copySharedFile") { uri: String -> SharedFiles.copyIn(reactContext(), Uri.parse(uri), null) }

    // UPI app notifications (Google Pay, PhonePe, Paytm, BHIM). Needs Notification access, which
    // only the user can turn on, in system settings.
    Function("isNotificationAccessGranted") { !playBuild() && UpiNotificationListener.isEnabled(reactContext()) }

    Function("openNotificationAccessSettings") {
      if (!playBuild()) {
        val intent = Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        reactContext().startActivity(intent)
      }
      null
    }

    // Transaction alerts.
    // Khazanchi's voice mode: the phone's own speech to text.
    Function("speechAvailable") { SpeechIn.available(reactContext()) }

    AsyncFunction("requestMicPermission") { promise: expo.modules.kotlin.Promise ->
      Permissions.askForPermissionsWithPermissionsManager(appContext.permissions, promise, Manifest.permission.RECORD_AUDIO)
    }

    Function("startListening") { language: String? -> SpeechIn.start(reactContext(), language) }

    Function("stopListening") { SpeechIn.stop() }

    Function("cancelListening") { SpeechIn.cancel() }

    Function("canNotify") { Notifier.canNotify(reactContext()) }

    Function("recentNotifications") { Notifier.recent(reactContext()) }

    Function("clearNotifications") { Notifier.clearLog(reactContext()) }

    AsyncFunction("requestNotifyPermission") { promise: expo.modules.kotlin.Promise ->
      if (Build.VERSION.SDK_INT < 33) promise.resolve(mapOf("status" to "granted", "granted" to true))
      else Permissions.askForPermissionsWithPermissionsManager(appContext.permissions, promise, Manifest.permission.POST_NOTIFICATIONS)
    }

    Function("scheduleReminder") { id: String, atMillis: Double, title: String, text: String, link: String? ->
      ReminderReceiver.schedule(reactContext(), id, atMillis.toLong(), title, text, link)
    }

    Function("cancelReminder") { id: String -> ReminderReceiver.cancel(reactContext(), id) }

    Function("notify") { title: String, text: String, sound: String?, link: String? -> Notifier.show(reactContext(), title, text, link = link ?: "tijori://prompt", sound = sound) }

    Function("setCreditSound") { on: Boolean -> Notifier.setCreditSound(reactContext(), on) }
    // Home-screen widgets: the app hands over ready-made words (lib/home-widgets.ts).
    // Keeps Tijori out of screenshots, screen recordings and the recent-apps preview.
    Function("setSecure") { on: Boolean ->
      val activity = appContext.currentActivity
      activity?.runOnUiThread {
        if (on) activity.window.addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE)
        else activity.window.clearFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE)
      }
    }

    Function("setWidgets") { json: String -> HomeWidgets.save(reactContext(), json) }
    Function("setPrivateAlerts") { on: Boolean -> Notifier.setPrivateAlerts(reactContext(), on) }
    Function("setDebitSound") { on: Boolean -> Notifier.setDebitSound(reactContext(), on) }

    // Which senders are the user's banks and UPI apps, and whether tracking is on: what the
    // background receivers check before alerting while the app is closed.
    // Launcher icon theme: enable the chosen alias (see plugins/app-icons.js), disable the rest.
    Function("setAppIcon") { id: String ->
      val ctx = reactContext()
      val pm = ctx.packageManager
      val pkg = ctx.packageName
      val ids = listOf("gold", "emerald", "rose", "platinum", "midnight", "royal")
      if (id !in ids) return@Function
      val want = android.content.ComponentName(pkg, "$pkg.Icon_$id")
      // Builds without the aliases have nothing to switch.
      val known = runCatching { pm.getActivityInfo(want, android.content.pm.PackageManager.MATCH_DISABLED_COMPONENTS) }.isSuccess
      if (!known) return@Function
      val on = android.content.pm.PackageManager.COMPONENT_ENABLED_STATE_ENABLED
      val off = android.content.pm.PackageManager.COMPONENT_ENABLED_STATE_DISABLED
      val keep = android.content.pm.PackageManager.DONT_KILL_APP
      if (pm.getComponentEnabledSetting(want) != on) pm.setComponentEnabledSetting(want, on, keep)
      for (other in ids) {
        if (other == id) continue
        val c = android.content.ComponentName(pkg, "$pkg.Icon_$other")
        // The default alias is on in the manifest, so turning it off needs an explicit state too.
        if (pm.getComponentEnabledSetting(c) != off) pm.setComponentEnabledSetting(c, off, keep)
      }
    }

    Function("setWatch") { senders: List<String>, tracking: Boolean -> if (!playBuild()) Notifier.setWatch(reactContext(), senders, tracking) }

    // Notifications that came while the app was closed, oldest first. Clears the queue.
    Function("drainUpiNotifications") { if (playBuild()) emptyList<Map<String, Any>>() else UpiNotificationListener.drain(reactContext()) }

    Function("lastUpiNotification") { if (playBuild()) null else UpiNotificationListener.last(reactContext()) }

    AsyncFunction("getPermissionStatus") { promise: expo.modules.kotlin.Promise ->
      promise.resolve(if (hasPermission()) "granted" else "undetermined")
    }

    AsyncFunction("requestPermission") { promise: expo.modules.kotlin.Promise ->
      if (playBuild()) promise.resolve(mapOf("status" to "denied", "granted" to false))
      else Permissions.askForPermissionsWithPermissionsManager(appContext.permissions, promise, *SMS_PERMISSIONS)
    }

    // sinceMillis: only messages strictly newer than this (epoch millis). 0 reads the whole inbox.
    // Text from a PDF (CAS statements), with its password. Rejects with BAD_PASSWORD.
    AsyncFunction("readPdfText") { uri: String, password: String ->
      try {
        DocReader.pdfText(reactContext(), uri, password)
      } catch (e: DocReader.BadPassword) {
        throw expo.modules.kotlin.exception.CodedException("BAD_PASSWORD", "Wrong password", null)
      }
    }

    // Text from a photo of a bill, read on the phone with ML Kit.
    AsyncFunction("readImageText") { uri: String -> DocReader.imageText(reactContext(), uri) }

    AsyncFunction("scanInbox") { sinceMillis: Double, promise: expo.modules.kotlin.Promise ->
      promise.resolve(if (hasPermission()) readInbox(sinceMillis.toLong()) else emptyList<Map<String, Any>>())
    }

    // One OS-level BroadcastReceiver registration no matter how many JS listeners are attached:
    // the first addSmsReceivedListener() call triggers OnStartObserving, the last removal triggers
    // OnStopObserving (Expo Modules API semantics — both can fire multiple times, hence the guard).
    OnStartObserving {
      if (!playBuild() && !receiverRegistered) {
        SmsReceiver.register(reactContext()) { sender, body, receivedAtMillis ->
          sendEvent("onSmsReceived", mapOf("sender" to sender, "body" to body, "receivedAtMillis" to receivedAtMillis.toDouble()))
        }
        receiverRegistered = true
      }
    }

    OnStopObserving {
      if (receiverRegistered) {
        SmsReceiver.unregister(reactContext())
        receiverRegistered = false
      }
    }

    OnDestroy {
      UpiNotificationListener.onNotification = null
      SpeechIn.cancel()
      SpeechIn.emit = null
      if (receiverRegistered) {
        SmsReceiver.unregister(reactContext())
        receiverRegistered = false
      }
    }
  }

  private fun reactContext(): Context =
    appContext.reactContext ?: throw IllegalStateException("SmsReader: no react context available")

  @Suppress("DEPRECATION")
  private fun playBuild(): Boolean {
    val ctx = reactContext()
    return ctx.packageManager.getApplicationInfo(ctx.packageName, PackageManager.GET_META_DATA).metaData?.getBoolean("tijori.playBuild", false) ?: false
  }

  private fun hasPermission(): Boolean =
    !playBuild() && SMS_PERMISSIONS.all { ContextCompat.checkSelfPermission(reactContext(), it) == PackageManager.PERMISSION_GRANTED }

  /** Oldest-first backlog read over content://sms/inbox, the standard Android SMS provider. */
  private fun readInbox(sinceMillis: Long): List<Map<String, Any>> {
    val results = mutableListOf<Map<String, Any>>()
    val uri = Uri.parse("content://sms/inbox")
    val cursor = reactContext().contentResolver.query(uri, arrayOf("address", "body", "date"), "date > ?", arrayOf(sinceMillis.toString()), "date ASC")
    cursor?.use {
      val addressIdx = it.getColumnIndex("address")
      val bodyIdx = it.getColumnIndex("body")
      val dateIdx = it.getColumnIndex("date")
      while (it.moveToNext()) {
        val sender = if (addressIdx >= 0) it.getString(addressIdx) ?: "" else ""
        val body = if (bodyIdx >= 0) it.getString(bodyIdx) ?: "" else ""
        val millis = if (dateIdx >= 0) it.getLong(dateIdx) else System.currentTimeMillis()
        results.add(mapOf("sender" to sender, "body" to body, "receivedAtMillis" to millis.toDouble()))
      }
    }
    return results
  }
}
