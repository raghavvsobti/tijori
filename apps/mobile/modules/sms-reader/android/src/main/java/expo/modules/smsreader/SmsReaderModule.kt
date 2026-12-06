package expo.modules.smsreader

import android.Manifest
import android.content.Context
import android.content.Intent
import android.provider.Settings
import android.content.pm.PackageManager
import android.net.Uri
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

    // Fires once per native-reported SMS, backlog and live alike is NOT funneled through here —
    // only new, post-registration messages are; the backlog is read once via scanInbox() instead.
    Events("onSmsReceived", "onUpiNotification")

    // UPI app notifications (Google Pay, PhonePe, Paytm, BHIM). Needs Notification access, which
    // only the user can turn on, in system settings.
    Function("isNotificationAccessGranted") { UpiNotificationListener.isEnabled(reactContext()) }

    Function("openNotificationAccessSettings") {
      val intent = Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      reactContext().startActivity(intent)
    }

    // Notifications that came while the app was closed, oldest first. Clears the queue.
    Function("drainUpiNotifications") { UpiNotificationListener.drain(reactContext()) }

    AsyncFunction("getPermissionStatus") { promise: expo.modules.kotlin.Promise ->
      promise.resolve(if (hasPermission()) "granted" else "undetermined")
    }

    AsyncFunction("requestPermission") { promise: expo.modules.kotlin.Promise ->
      Permissions.askForPermissionsWithPermissionsManager(appContext.permissions, promise, *SMS_PERMISSIONS)
    }

    // sinceMillis: only messages strictly newer than this (epoch millis). 0 reads the whole inbox.
    AsyncFunction("scanInbox") { sinceMillis: Double, promise: expo.modules.kotlin.Promise ->
      promise.resolve(if (hasPermission()) readInbox(sinceMillis.toLong()) else emptyList<Map<String, Any>>())
    }

    // One OS-level BroadcastReceiver registration no matter how many JS listeners are attached:
    // the first addSmsReceivedListener() call triggers OnStartObserving, the last removal triggers
    // OnStopObserving (Expo Modules API semantics — both can fire multiple times, hence the guard).
    OnStartObserving {
      if (!receiverRegistered) {
        SmsReceiver.register(reactContext()) { sender, body, receivedAtMillis ->
          sendEvent("onSmsReceived", mapOf("sender" to sender, "body" to body, "receivedAtMillis" to receivedAtMillis.toDouble()))
        }
        receiverRegistered = true
      }
      UpiNotificationListener.onNotification = { n -> sendEvent("onUpiNotification", n) }
    }

    OnStopObserving {
      UpiNotificationListener.onNotification = null
      if (receiverRegistered) {
        SmsReceiver.unregister(reactContext())
        receiverRegistered = false
      }
    }

    OnDestroy {
      UpiNotificationListener.onNotification = null
      if (receiverRegistered) {
        SmsReceiver.unregister(reactContext())
        receiverRegistered = false
      }
    }
  }

  private fun reactContext(): Context =
    appContext.reactContext ?: throw IllegalStateException("SmsReader: no react context available")

  private fun hasPermission(): Boolean =
    SMS_PERMISSIONS.all { ContextCompat.checkSelfPermission(reactContext(), it) == PackageManager.PERMISSION_GRANTED }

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
