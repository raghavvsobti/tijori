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
 * Reads payment notifications from UPI apps (Google Pay, PhonePe, Paytm, BHIM) and Google Wallet
 * card taps once the user turns
 * on Notification access for Tijori. Nothing else is read: every other app is ignored here.
 * While the app is open, each one goes straight to JS. Otherwise it waits in a small queue that
 * the app drains next time it opens.
 */
class UpiNotificationListener : NotificationListenerService() {
  override fun onNotificationPosted(sbn: StatusBarNotification) {
    if (sbn.packageName !in UPI_PACKAGES && sbn.packageName !in WALLET_PACKAGES) return
    val n = notificationText(sbn) ?: return
    // Apps re-post a notification when they update it. Same notification, same text: read once.
    // A new payment is a new notification (new key or new time), even with identical wording.
    if (!firstSighting(applicationContext, "${sbn.key}|${sbn.notification?.`when` ?: sbn.postTime}|${n["body"]}")) return
    // Always queue first: the app reads the queue, so nothing is lost if JS isn't listening yet.
    enqueue(applicationContext, n)
    saveLast(applicationContext, n)
    val live = onNotification
    if (live != null) {
      live(n) // a nudge: the app drains the queue
    } else {
      val body = n["body"] as String
      // UPI apps and Wallet are the user's own, so alert without waiting for a linked account.
      if (Notifier.isTracking(applicationContext) && Notifier.looksLikePayment(body)) {
        // A Wallet notification is always a card purchase: money out.
        val wallet = sbn.packageName in WALLET_PACKAGES
        val sound = if (wallet) "debit" else Notifier.soundFor(body)
        Notifier.show(applicationContext, if (wallet) "New card payment" else Notifier.titleFor(sound, "New UPI payment"), Notifier.preview(body), sound = sound)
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
    /** Google Wallet: one notification per tap-to-pay purchase. */
    val WALLET_PACKAGES = setOf("com.google.android.apps.walletnfcrel")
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

    @Synchronized fun firstSighting(context: Context, key: String): Boolean {
      val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
      val seen = JSONArray(prefs.getString("seen", "[]"))
      for (i in 0 until seen.length()) if (seen.getString(i) == key) return false
      seen.put(key)
      while (seen.length() > 300) seen.remove(0)
      prefs.edit().putString("seen", seen.toString()).apply()
      return true
    }

    fun saveLast(context: Context, n: Map<String, Any>) {
      context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("last", JSONObject(n).toString()).apply()
    }

    /** The most recent UPI notification seen, for the app's "Last seen" line. */
    fun last(context: Context): Map<String, Any>? {
      val raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("last", null) ?: return null
      val o = JSONObject(raw)
      return mapOf("packageName" to o.getString("packageName"), "body" to o.getString("body"), "receivedAtMillis" to o.getDouble("receivedAtMillis"))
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
