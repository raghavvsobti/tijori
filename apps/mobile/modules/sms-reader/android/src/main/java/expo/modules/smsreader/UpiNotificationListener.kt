package expo.modules.smsreader

import android.app.Notification
import android.content.ComponentName
import android.content.Context
import android.provider.Settings
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import org.json.JSONArray
import org.json.JSONObject

/**
 * Reads payment notifications from UPI apps (Google Pay, PhonePe, Paytm, BHIM) once the user turns
 * on Notification access for Tijori. Nothing else is read: every other app is ignored here.
 * While the app is open, each one goes straight to JS. Otherwise it waits in a small queue that
 * the app drains next time it opens.
 */
class UpiNotificationListener : NotificationListenerService() {
  override fun onNotificationPosted(sbn: StatusBarNotification) {
    if (sbn.packageName !in UPI_PACKAGES) return
    val n = notificationText(sbn) ?: return
    val live = onNotification
    if (live != null) {
      live(n)
    } else {
      enqueue(applicationContext, n)
      val sender = SENDERS[sbn.packageName]
      val body = n["body"] as String
      if (sender != null && Notifier.isWatched(applicationContext, sender) && Notifier.looksLikePayment(body)) {
        Notifier.show(applicationContext, "New UPI payment", Notifier.preview(body))
      }
    }
  }

  companion object {
    val UPI_PACKAGES = setOf(
      "com.google.android.apps.nbu.paisa.user",
      "com.phonepe.app",
      "net.one97.paytm",
      "in.org.npci.upiapp",
    )
    /** Same IDs as UPI_APPS in @tijori/core. */
    private val SENDERS = mapOf(
      "com.google.android.apps.nbu.paisa.user" to "GPAY",
      "com.phonepe.app" to "PHONEPE",
      "net.one97.paytm" to "PAYTM",
      "in.org.npci.upiapp" to "BHIM",
    )
    private const val PREFS = "tijori_upi_queue"
    private const val KEY = "items"
    private const val MAX = 200

    @Volatile var onNotification: ((Map<String, Any>) -> Unit)? = null

    fun notificationText(sbn: StatusBarNotification): Map<String, Any>? {
      val extras = sbn.notification?.extras ?: return null
      val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString().orEmpty()
      val text = (extras.getCharSequence(Notification.EXTRA_BIG_TEXT) ?: extras.getCharSequence(Notification.EXTRA_TEXT))?.toString().orEmpty()
      val body = listOf(title, text).filter { it.isNotBlank() }.joinToString(" ").trim()
      if (body.isEmpty()) return null
      return mapOf("packageName" to sbn.packageName, "body" to body, "receivedAtMillis" to sbn.postTime.toDouble())
    }

    @Synchronized fun enqueue(context: Context, n: Map<String, Any>) {
      val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
      val list = JSONArray(prefs.getString(KEY, "[]"))
      list.put(JSONObject(n))
      while (list.length() > MAX) list.remove(0)
      prefs.edit().putString(KEY, list.toString()).apply()
    }

    @Synchronized fun drain(context: Context): List<Map<String, Any>> {
      val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
      val list = JSONArray(prefs.getString(KEY, "[]"))
      prefs.edit().putString(KEY, "[]").apply()
      return (0 until list.length()).map { i ->
        val o = list.getJSONObject(i)
        mapOf("packageName" to o.getString("packageName"), "body" to o.getString("body"), "receivedAtMillis" to o.getDouble("receivedAtMillis"))
      }
    }

    fun isEnabled(context: Context): Boolean {
      val flat = Settings.Secure.getString(context.contentResolver, "enabled_notification_listeners") ?: return false
      val me = ComponentName(context, UpiNotificationListener::class.java).flattenToString()
      return flat.split(":").any { it == me }
    }
  }
}
