package expo.modules.smsreader

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat

/**
 * Transaction alerts. Tapping one opens Tijori on the categorize sheet (tijori://prompt).
 * Also holds what the background receivers need to decide whether to alert: which senders are
 * the user's banks or UPI apps, and whether tracking is on. JS keeps both up to date.
 */
object Notifier {
  private const val CHANNEL = "transactions"
  private const val PREFS = "tijori_watch"

  fun canNotify(context: Context): Boolean =
    Build.VERSION.SDK_INT < 33 || ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED

  private const val LOG = "tijori_notifs"
  private const val LOG_MAX = 100

  /** Every alert Tijori posts, newest first, so the app can list them and see which were opened. */
  private fun record(context: Context, id: String, title: String, text: String, link: String) {
    try {
      val prefs = context.getSharedPreferences(LOG, Context.MODE_PRIVATE)
      val old = org.json.JSONArray(prefs.getString("list", "[]"))
      val next = org.json.JSONArray()
      next.put(org.json.JSONObject().put("id", id).put("title", title).put("text", text).put("link", link).put("at", System.currentTimeMillis()))
      for (i in 0 until minOf(old.length(), LOG_MAX - 1)) next.put(old.get(i))
      prefs.edit().putString("list", next.toString()).apply()
    } catch (e: Exception) {
      android.util.Log.w("Tijori", "notification log failed", e)
    }
  }

  /** The log as JSON, for the app's notification list. */
  fun recent(context: Context): String = context.getSharedPreferences(LOG, Context.MODE_PRIVATE).getString("list", "[]") ?: "[]"

  fun clearLog(context: Context) {
    context.getSharedPreferences(LOG, Context.MODE_PRIVATE).edit().remove("list").apply()
  }

  fun show(context: Context, title: String, text: String, link: String = "tijori://prompt") {
    if (!canNotify(context)) return
    val id = "n${System.currentTimeMillis()}${(100..999).random()}"
    record(context, id, title, text, link)
    // Every tap goes through tijori://notif-open, which marks this alert opened and then goes on to its own screen.
    val via = "tijori://notif-open?id=$id&to=${Uri.encode(link)}"
    val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (Build.VERSION.SDK_INT >= 26 && manager.getNotificationChannel(CHANNEL) == null) {
      manager.createNotificationChannel(NotificationChannel(CHANNEL, "Detected transactions", NotificationManager.IMPORTANCE_HIGH))
    }
    val open = Intent(Intent.ACTION_VIEW, Uri.parse(via)).setPackage(context.packageName).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    val tap = PendingIntent.getActivity(context, id.hashCode(), open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    val n = NotificationCompat.Builder(context, CHANNEL)
      .setSmallIcon(R.drawable.ic_tijori_notification)
      .setColor(0xFF2C4337.toInt())
      .setContentTitle(title)
      .setContentText(text)
      .setStyle(NotificationCompat.BigTextStyle().bigText(text))
      .setContentIntent(tap)
      .setAutoCancel(true)
      .setPriority(NotificationCompat.PRIORITY_HIGH)
      .build()
    try {
      NotificationManagerCompat.from(context).notify((System.currentTimeMillis() % Int.MAX_VALUE).toInt(), n)
    } catch (e: Exception) {
      // never let an alert crash a receiver or the listener service
      android.util.Log.w("Tijori", "alert failed", e)
    }
  }

  /** Upper case, carrier prefix ("VM-") and category suffix ("-S") removed, as core's normalizeSender. */
  fun normalize(sender: String): String {
    val s = sender.trim().uppercase()
    return Regex("^(?:[A-Z]{2}-)?(.+?)(?:-[A-Z])?$").find(s)?.groupValues?.get(1) ?: s
  }

  fun setWatch(context: Context, senders: List<String>, tracking: Boolean) {
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
      .putStringSet("senders", senders.map { normalize(it) }.toSet())
      .putBoolean("tracking", tracking)
      .apply()
  }

  fun isTracking(context: Context): Boolean = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean("tracking", true)

  fun isWatched(context: Context, sender: String): Boolean {
    val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    if (!prefs.getBoolean("tracking", true)) return false
    return prefs.getStringSet("senders", emptySet())!!.contains(normalize(sender))
  }

  private val MONEY = Regex("(?i)(₹|\\brs\\.?|\\binr|\\baed|\\busd|\\$)\\s?\\d")
  private val OTP = Regex("(?i)\\b(otp|one[- ]time password|verification code)\\b")

  /** Cheap check before alerting from the background: mentions money and is not an OTP. The real
   *  reading happens in the app's capture pipeline when it opens. */
  fun looksLikePayment(body: String): Boolean = MONEY.containsMatchIn(body) && !OTP.containsMatchIn(body)

  fun preview(body: String): String = if (body.length <= 120) body else body.take(117) + "…"
}
