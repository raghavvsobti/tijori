package expo.modules.smsreader

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.OpenableColumns
import java.io.File
import java.io.IOException

/**
 * Files shared to Tijori from other apps ("Share > Tijori"), or opened with it. Each one is copied into the app's
 * cache, so the JS side reads a plain file:// path and the sending app's permission can end without breaking it.
 */
object SharedFiles {
  private const val MAX_BYTES = 30L * 1024 * 1024

  /** A share that arrived while the app was already open. */
  @Volatile var pending: Intent? = null

  fun streamOf(intent: Intent?): Uri? {
    if (intent == null || intent.action != Intent.ACTION_SEND) return null
    val extra: Uri? =
      if (Build.VERSION.SDK_INT >= 33) intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
      else @Suppress("DEPRECATION") intent.getParcelableExtra(Intent.EXTRA_STREAM)
    return extra ?: intent.clipData?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.uri
  }

  /** Copies the file into cache/shared and says what it is. Earlier shared copies are removed first. */
  fun copyIn(ctx: Context, uri: Uri, typeHint: String?): Map<String, Any> {
    val cr = ctx.contentResolver
    var name = uri.lastPathSegment ?: "shared"
    var size = -1L
    if (uri.scheme == "content") {
      cr.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use { c ->
        if (c.moveToFirst()) {
          c.getString(0)?.let { name = it }
          if (!c.isNull(1)) size = c.getLong(1)
        }
      }
    }
    if (size > MAX_BYTES) throw IOException("This file is too big. Tijori takes files up to 30 MB.")
    val mime = (if (uri.scheme == "content") cr.getType(uri) else null) ?: typeHint ?: ""
    val safe = name.substringAfterLast('/').replace(Regex("[^A-Za-z0-9._ -]"), "_").take(120).ifBlank { "shared" }
    val dir = File(ctx.cacheDir, "shared").apply {
      mkdirs()
      listFiles()?.forEach { it.delete() }
    }
    val out = File(dir, safe)
    val input = cr.openInputStream(uri) ?: throw IOException("Could not open the shared file.")
    input.use { i ->
      out.outputStream().use { o ->
        val buf = ByteArray(64 * 1024)
        var total = 0L
        while (true) {
          val n = i.read(buf)
          if (n < 0) break
          total += n
          if (total > MAX_BYTES) {
            o.close()
            out.delete()
            throw IOException("This file is too big. Tijori takes files up to 30 MB.")
          }
          o.write(buf, 0, n)
        }
      }
    }
    return mapOf("uri" to Uri.fromFile(out).toString(), "name" to name, "mime" to mime, "size" to out.length().toDouble())
  }
}
