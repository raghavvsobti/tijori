package expo.modules.smsreader

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.provider.Telephony

/**
 * Declared in the manifest, so it runs even when Tijori is closed. When the app is running its own
 * receiver (SmsReceiver) handles the message and this one stays quiet. Otherwise, a payment SMS
 * from one of the user's banks raises an alert; the app reads it properly on the next open (the
 * inbox scan picks up everything since the last scan).
 */
class BackgroundSmsReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != Telephony.Sms.Intents.SMS_RECEIVED_ACTION || SmsReceiver.isActive) return
    val parts = Telephony.Sms.Intents.getMessagesFromIntent(intent).map {
      SmsPart(it.originatingAddress ?: "", it.messageBody ?: "", it.timestampMillis)
    }
    for (m in joinParts(parts)) {
      if (Notifier.isWatched(context, m.sender) && Notifier.looksLikePayment(m.body)) {
        if (Notifier.paysCard(m.body)) {
          Notifier.show(context, "Card bill paid", Notifier.preview(m.body), link = "tijori://cards")
          continue
        }
        val sound = Notifier.soundFor(m.body)
        Notifier.show(context, Notifier.titleFor(sound, "New transaction"), Notifier.preview(m.body), sound = sound)
      }
    }
  }
}
