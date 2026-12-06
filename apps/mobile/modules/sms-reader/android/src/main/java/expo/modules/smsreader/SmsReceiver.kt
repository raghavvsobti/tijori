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

  /** True while the running app listens; the manifest receiver then leaves the message to it. */
  val isActive: Boolean get() = receiver != null

  fun register(context: Context, onMessage: (sender: String, body: String, receivedAtMillis: Long) -> Unit) {
    if (receiver != null) return
    val r = object : BroadcastReceiver() {
      override fun onReceive(ctx: Context, intent: Intent) {
        if (intent.action != Telephony.Sms.Intents.SMS_RECEIVED_ACTION) return
        // A long SMS arrives as several parts in one intent. Join the parts from each sender into
        // one message, in the order received, before it reaches the capture pipeline.
        val parts = Telephony.Sms.Intents.getMessagesFromIntent(intent).map {
          SmsPart(it.originatingAddress ?: "", it.messageBody ?: "", it.timestampMillis)
        }
        for (joined in joinParts(parts)) onMessage(joined.sender, joined.body, joined.timestampMillis)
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

data class SmsPart(val sender: String, val body: String, val timestampMillis: Long)

/** Joins message parts into whole messages: one per sender, bodies concatenated in order, stamped
 *  with the first part's time. Senders keep the order they first appeared in. */
fun joinParts(parts: List<SmsPart>): List<SmsPart> =
  parts.groupBy { it.sender }.map { (sender, group) ->
    SmsPart(sender, group.joinToString("") { it.body }, group.first().timestampMillis)
  }
