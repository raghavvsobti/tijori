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
  /** Money coming in gets its own channels, because on Android a sound belongs to the channel, not the alert. */
  private const val CHANNEL_CREDIT = "credits"
  private const val CHANNEL_CASH = "cashDeposits"
  /** Money going out: a soft two-note chime. */
  private const val CHANNEL_DEBIT = "spends"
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

  /** The channel to post on. Money received rings like a cash register and a cash deposit sounds like a note counter, unless the person turned that off. */
  private fun channelFor(context: Context, manager: NotificationManager, sound: String?): String {
    val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    val on = prefs.getBoolean("creditSound", true)
    val out = prefs.getBoolean("debitSound", true)
    val want = when (sound) {
      "credit" -> if (on) CHANNEL_CREDIT else CHANNEL
      "cash" -> if (on) CHANNEL_CASH else CHANNEL
      "debit" -> if (out) CHANNEL_DEBIT else CHANNEL
      else -> CHANNEL
    }
    if (Build.VERSION.SDK_INT < 26) return want
    if (manager.getNotificationChannel(CHANNEL) == null) {
      manager.createNotificationChannel(NotificationChannel(CHANNEL, "Detected transactions", NotificationManager.IMPORTANCE_HIGH))
    }
    if (want != CHANNEL && manager.getNotificationChannel(want) == null) {
      val name = when (want) {
        CHANNEL_CASH -> "Cash deposited"
        CHANNEL_DEBIT -> "Money spent"
        else -> "Money received"
      }
      val ch = NotificationChannel(want, name, NotificationManager.IMPORTANCE_HIGH)
      val attrs = android.media.AudioAttributes.Builder()
        .setUsage(android.media.AudioAttributes.USAGE_NOTIFICATION)
        .setContentType(android.media.AudioAttributes.CONTENT_TYPE_SONIFICATION)
        .build()
      ch.setSound(soundUri(context, want), attrs)
      ch.enableVibration(true)
      manager.createNotificationChannel(ch)
    }
    return want
  }

  private fun soundUri(context: Context, channel: String): Uri =
    Uri.parse(
      "android.resource://${context.packageName}/${when (channel) {
        CHANNEL_CASH -> R.raw.tijori_cash_count
        CHANNEL_DEBIT -> R.raw.tijori_spend
        else -> R.raw.tijori_kaching
      }}",
    )

  fun setCreditSound(context: Context, on: Boolean) {
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean("creditSound", on).apply()
  }

  /** On: a locked phone shows "New alert" in place of the amount and the shop. */
  fun setPrivateAlerts(context: Context, on: Boolean) {
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean("privateAlerts", on).apply()
  }

  fun setDebitSound(context: Context, on: Boolean) {
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean("debitSound", on).apply()
  }

  private val CREDIT = Regex("(?i)\\b(credited|received|deposited|deposit|refund(ed)?|cashback|salary)\\b")
  private val DEBIT = Regex("(?i)\\b(debited|deducted|spent|purchase|withdrawn|withdrawal|paid to|sent to)\\b")
  private val CASH_IN = Regex("(?i)(\\bcash\\s+dep|\\bcash\\s+credit|\\bcdm\\b|deposited\\s+(in|by)\\s+cash|\\bby\\s+cash\\b)")

  /**
   * Cheap guess, for alerts raised while the app is closed: "debit" for money going out, "cash" for a cash deposit, "credit" for other money coming in, null otherwise.
   * Same rules as alertSound in the app's lib/alerts.ts.
   */
  fun soundFor(body: String): String? = when {
    DEBIT.containsMatchIn(body) -> "debit"
    CASH_IN.containsMatchIn(body) -> "cash"
    CREDIT.containsMatchIn(body) -> "credit"
    else -> null
  }

  fun titleFor(sound: String?, fallback: String): String = when (sound) {
    "cash" -> "Cash deposited"
    "credit" -> "Money received"
    else -> fallback
  }

  fun show(context: Context, title: String, text: String, link: String = "tijori://prompt", sound: String? = null) {
    if (!canNotify(context)) return
    val id = "n${System.currentTimeMillis()}${(100..999).random()}"
    record(context, id, title, text, link)
    // Every tap goes through tijori://notif-open, which marks this alert opened and then goes on to its own screen.
    val via = "tijori://notif-open?id=$id&to=${Uri.encode(link)}"
    val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    val channel = channelFor(context, manager, sound)
    val open = Intent(Intent.ACTION_VIEW, Uri.parse(via)).setPackage(context.packageName).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    val tap = PendingIntent.getActivity(context, id.hashCode(), open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    val b = NotificationCompat.Builder(context, channel)
    // Before Android 8 there are no channels: the sound rides on the alert itself.
    if (channel != CHANNEL && Build.VERSION.SDK_INT < 26) b.setSound(soundUri(context, channel))
    if (context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean("privateAlerts", false)) {
      val covered = NotificationCompat.Builder(context, channel)
        .setSmallIcon(R.drawable.ic_tijori_notification)
        .setColor(0xFF2C4337.toInt())
        .setContentTitle("Tijori")
        .setContentText("New alert. Unlock to see it.")
        .build()
      b.setVisibility(NotificationCompat.VISIBILITY_PRIVATE).setPublicVersion(covered)
    }
    val n = b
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
  /** Autopay and mandate notices, scheduled debits, reminders: money that has not moved yet (core's UPCOMING). */
  private val UPCOMING = Regex("(?i)\\bwill\\s+be\\s+(?:auto[- ]?)?(?:debited|deducted|charged|paid|processed|collected)\\b|\\bto\\s+be\\s+(?:debited|deducted|charged)\\b|\\b(?:is|are|has\\s+been)\\s+scheduled\\b|\\bscheduled\\s+(?:for|on)\\b|\\bupcoming\\b|\\bpre-?debit\\b|\\bpayment\\s+reminder\\b")

  fun looksLikePayment(body: String): Boolean = MONEY.containsMatchIn(body) && !OTP.containsMatchIn(body) && !UPCOMING.containsMatchIn(body)

  private val PAYS_CARD = Regex("(?i)\\bpayment\\s+(?:of|to|for|towards)\\s+(?:your\\s+)?(?:[a-z]+\\s+){0,2}credit\\s*card\\b|\\bcredit\\s*card\\s+(?:bill\\s+|dues?\\s+)?payment\\b|\\bcard\\s+(?:bill|dues?)\\s+payment\\b|\\btowards\\s+(?:your\\s+)?(?:[a-z]+\\s+){0,2}credit\\s*card\\b")

  /** A credit card bill paid, as core's cardPayment reads it. Such an alert opens Credit cards, not the category sheet. */
  fun paysCard(body: String): Boolean = PAYS_CARD.containsMatchIn(body)

  fun preview(body: String): String = if (body.length <= 120) body else body.take(117) + "…"
}
