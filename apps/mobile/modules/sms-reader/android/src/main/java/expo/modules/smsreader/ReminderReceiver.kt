package expo.modules.smsreader

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * Deposit maturity and SIP reminders. The app schedules them with AlarmManager each time it opens
 * (so they survive app updates); the alarm wakes this receiver, which posts the notification.
 * Inexact on purpose: no special alarm permission, and a few minutes either way is fine.
 */
class ReminderReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val title = intent.getStringExtra("title") ?: return
    Notifier.show(context, title, intent.getStringExtra("text").orEmpty(), intent.getStringExtra("link") ?: "tijori://prompt")
  }

  companion object {
    private fun pending(context: Context, id: String, title: String?, text: String?, link: String? = null): PendingIntent {
      val intent = Intent(context, ReminderReceiver::class.java).setAction("tijori.reminder.$id")
      if (title != null) intent.putExtra("title", title).putExtra("text", text)
      if (link != null) intent.putExtra("link", link)
      return PendingIntent.getBroadcast(context, id.hashCode(), intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }

    fun schedule(context: Context, id: String, atMillis: Long, title: String, text: String, link: String? = null) {
      val alarms = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
      alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, atMillis, pending(context, id, title, text, link))
    }

    fun cancel(context: Context, id: String) {
      val alarms = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
      alarms.cancel(pending(context, id, null, null))
    }
  }
}
