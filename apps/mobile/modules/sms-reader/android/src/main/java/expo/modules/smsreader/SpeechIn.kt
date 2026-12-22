package expo.modules.smsreader

import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer

/**
 * Speech to text for Khazanchi's voice mode, with the phone's own recognizer. Nothing is sent by
 * Tijori: the words go to whichever speech service the phone uses, and only the text comes back.
 * A SpeechRecognizer must be made and used on the main thread, so every call hops there first.
 */
object SpeechIn {
  private val main = Handler(Looper.getMainLooper())
  private var recognizer: SpeechRecognizer? = null

  /** Set by the module while the JS side is alive. */
  var emit: ((String, Map<String, Any?>) -> Unit)? = null

  fun available(context: Context): Boolean = SpeechRecognizer.isRecognitionAvailable(context)

  fun start(context: Context, language: String?) {
    val app = context.applicationContext
    main.post {
      release()
      try {
        val r = SpeechRecognizer.createSpeechRecognizer(app)
        recognizer = r
        r.setRecognitionListener(Listener())
        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
        intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
        intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
        intent.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, app.packageName)
        if (!language.isNullOrBlank()) intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, language)
        r.startListening(intent)
      } catch (e: Exception) {
        release()
        emit?.invoke("onSpeechError", mapOf("code" to -1, "message" to (e.message ?: "Could not start listening")))
      }
    }
  }

  /** Stops listening and lets the recognizer hand back what it heard so far. */
  fun stop() {
    main.post {
      try {
        recognizer?.stopListening()
      } catch (e: Exception) {
        release()
      }
    }
  }

  /** Stops at once and throws away what was heard. */
  fun cancel() {
    main.post { release() }
  }

  private fun release() {
    val r = recognizer ?: return
    recognizer = null
    try {
      r.setRecognitionListener(null)
      r.cancel()
      r.destroy()
    } catch (e: Exception) {
      // already gone
    }
  }

  private fun best(results: Bundle?): String =
    results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull() ?: ""

  private fun words(code: Int): String = when (code) {
    SpeechRecognizer.ERROR_NO_MATCH, SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "I did not hear anything. Tap the mic and try again."
    SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "Tijori needs the microphone. Allow it in the phone's settings."
    SpeechRecognizer.ERROR_NETWORK, SpeechRecognizer.ERROR_NETWORK_TIMEOUT, SpeechRecognizer.ERROR_SERVER -> "Listening needs internet on this phone. Check your connection."
    SpeechRecognizer.ERROR_AUDIO -> "The microphone is busy. Close other apps that use it."
    SpeechRecognizer.ERROR_RECOGNIZER_BUSY -> "Still finishing the last one. Try again in a moment."
    else -> "Listening stopped. Try again."
  }

  private class Listener : RecognitionListener {
    override fun onReadyForSpeech(params: Bundle?) {}
    override fun onBeginningOfSpeech() {}
    override fun onRmsChanged(rmsdB: Float) {}
    override fun onBufferReceived(buffer: ByteArray?) {}
    override fun onEndOfSpeech() {}
    override fun onEvent(eventType: Int, params: Bundle?) {}

    override fun onPartialResults(partialResults: Bundle?) {
      val text = best(partialResults)
      if (text.isNotEmpty()) emit?.invoke("onSpeechPartial", mapOf("text" to text))
    }

    override fun onResults(results: Bundle?) {
      val text = best(results)
      release()
      emit?.invoke("onSpeechFinal", mapOf("text" to text))
    }

    override fun onError(error: Int) {
      release()
      emit?.invoke("onSpeechError", mapOf("code" to error, "message" to words(error)))
    }
  }
}
