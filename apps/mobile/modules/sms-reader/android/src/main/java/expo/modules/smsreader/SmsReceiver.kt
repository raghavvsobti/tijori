package expo.modules.smsreader

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.provider.Telephony
import androidx.core.content.ContextCompat

/**
 * UNVERIFIED (issue #15): written against the standard `Telephony.Sms.Intents.SMS_RECEIVED_ACTION`
 * broadcast, which is the normal way a RECEIVE_SMS-holding app observes incoming SMS, but this repo
 * has no Android SDK, emulator or device to compile or run it against. See the module README for
 * exactly what a human needs to check on a real device.
 *
 * Wraps a single statically-held BroadcastReceiver so register()/unregister() are cheap and
 * idempotent no matter how many times SmsReaderModule's OnStartObserving/OnStopObserving fire (once
 * per JS listener added/removed) — only the first register() and the last unregister() actually
 * touch the OS registration.
 */
object SmsReceiver {
  private var receiver: BroadcastReceiver? = null

  fun register(context: Context, onMessage: (sender: String, body: String, receivedAtMillis: Long) -> Unit) {
    if (receiver != null) return
    val r = object : BroadcastReceiver() {
      override fun onReceive(ctx: Context, intent: Intent) {
        if (intent.action != Telephony.Sms.Intents.SMS_RECEIVED_ACTION) return
        for (message in Telephony.Sms.Intents.getMessagesFromIntent(intent)) {
          onMessage(message.originatingAddress ?: "", message.messageBody ?: "", message.timestampMillis)
        }
      }
    }
    // SMS_RECEIVED is a protected system broadcast (only the OS can send it), so RECEIVER_EXPORTED
    // is safe here and is required by ContextCompat on API 33+ (Android 13), which otherwise throws
    // SecurityException for a receiver registered without an explicit exported flag.
    ContextCompat.registerReceiver(
      context.applicationContext,
      r,
      IntentFilter(Telephony.Sms.Intents.SMS_RECEIVED_ACTION),
      ContextCompat.RECEIVER_EXPORTED,
    )
    receiver = r
  }

  fun unregister(context: Context) {
    val r = receiver ?: return
    context.applicationContext.unregisterReceiver(r)
    receiver = null
  }
}
