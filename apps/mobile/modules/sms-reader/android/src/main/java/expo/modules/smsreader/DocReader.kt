package expo.modules.smsreader

import android.content.Context
import android.net.Uri
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import com.tom_roush.pdfbox.android.PDFBoxResourceLoader
import com.tom_roush.pdfbox.pdmodel.PDDocument
import com.tom_roush.pdfbox.pdmodel.encryption.InvalidPasswordException
import com.tom_roush.pdfbox.text.PDFTextStripper

/** Reads text out of documents on the phone itself: nothing leaves the device. */
object DocReader {
  class BadPassword : Exception("BAD_PASSWORD")

  private var pdfReady = false

  /** All text of a PDF, page by page, in reading order. Throws BadPassword when the password is wrong. */
  fun pdfText(context: Context, uri: String, password: String): String {
    if (!pdfReady) {
      PDFBoxResourceLoader.init(context.applicationContext)
      pdfReady = true
    }
    val input = context.contentResolver.openInputStream(Uri.parse(uri)) ?: throw IllegalArgumentException("Cannot open file")
    input.use { stream ->
      val doc = try {
        PDDocument.load(stream, password)
      } catch (e: InvalidPasswordException) {
        throw BadPassword()
      }
      doc.use {
        if (it.isEncrypted) it.setAllSecurityToBeRemoved(true)
        val stripper = PDFTextStripper()
        stripper.sortByPosition = true
        return stripper.getText(it)
      }
    }
  }

  /** Text in a photo (a bill or receipt), line by line, top to bottom. */
  fun imageText(context: Context, uri: String): String {
    val image = InputImage.fromFilePath(context, Uri.parse(uri))
    val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
    try {
      val result = Tasks.await(recognizer.process(image))
      return result.textBlocks
        .flatMap { it.lines }
        .sortedWith(compareBy({ it.boundingBox?.top ?: 0 }, { it.boundingBox?.left ?: 0 }))
        .let { lines -> joinRows(lines.map { Triple(it.boundingBox?.top ?: 0, it.boundingBox?.bottom ?: 0, Pair(it.boundingBox?.left ?: 0, it.text)) }) }
    } finally {
      recognizer.close()
    }
  }

  /** Puts lines that sit at the same height on one row, left to right, so "TOTAL ... 450.00" stays together. */
  internal fun joinRows(lines: List<Triple<Int, Int, Pair<Int, String>>>): String {
    val rows = mutableListOf<MutableList<Triple<Int, Int, Pair<Int, String>>>>()
    for (l in lines) {
      val row = rows.lastOrNull()
      val mid = (l.first + l.second) / 2
      if (row != null && mid in row.first().first..row.first().second) row.add(l) else rows.add(mutableListOf(l))
    }
    return rows.joinToString("\n") { r -> r.sortedBy { it.third.first }.joinToString("  ") { it.third.second } }
  }
}
