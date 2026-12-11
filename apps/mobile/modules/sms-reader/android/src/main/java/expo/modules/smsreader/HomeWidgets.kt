package expo.modules.smsreader

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.view.View
import android.widget.RemoteViews
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.text.DecimalFormat
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Tijori's home-screen widgets. The app works out the numbers (lib/home-widgets.ts) and hands them over as
 * ready-made words with setWidgets; the widgets show the last numbers the app gave them. The rates widget
 * also fetches live gold, silver and AED to INR itself every half hour, so it stays fresh while the app is closed.
 */
object HomeWidgets {
  private const val PREFS = "tijori_widgets"
  private val PROVIDERS = listOf(TodayWidget::class.java, CardsWidget::class.java, RatesWidget::class.java)

  fun save(context: Context, json: String) {
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("data", json).apply()
    refreshAll(context)
  }

  fun data(context: Context): JSONObject? =
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("data", null)?.let { runCatching { JSONObject(it) }.getOrNull() }

  fun refreshAll(context: Context) {
    val manager = AppWidgetManager.getInstance(context)
    for (p in PROVIDERS) {
      val ids = manager.getAppWidgetIds(ComponentName(context, p))
      if (ids.isNotEmpty()) context.sendBroadcast(Intent(context, p).setAction(AppWidgetManager.ACTION_APPWIDGET_UPDATE).putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids))
    }
  }

  /** A tap opens the app at `path` (an app route such as "cards"). */
  fun open(context: Context, path: String, code: Int): PendingIntent {
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse("tijori://$path")).setPackage(context.packageName).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    return PendingIntent.getActivity(context, code, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }

  fun str(o: JSONObject?, key: String): String? = if (o == null || !o.has(key)) null else o.optString(key).takeIf { it.isNotEmpty() }

  // ---- live rates, for the rates widget ----

  private const val UA = "Mozilla/5.0"
  private const val GRAMS_PER_OZ = 31.1034768
  /** India's duty (6%) and GST (3%) on gold and silver, as lib/market.ts. */
  private const val INDIA = 1.06 * 1.03

  private fun quote(symbol: String): Double? = runCatching {
    val c = URL("https://query1.finance.yahoo.com/v8/finance/chart/${Uri.encode(symbol)}?interval=1d&range=1d").openConnection() as HttpURLConnection
    c.setRequestProperty("User-Agent", UA)
    c.connectTimeout = 8000
    c.readTimeout = 8000
    try {
      if (c.responseCode != 200) return@runCatching null
      val meta = JSONObject(c.inputStream.bufferedReader().readText()).getJSONObject("chart").getJSONArray("result").getJSONObject(0).getJSONObject("meta")
      meta.optDouble("regularMarketPrice").takeIf { !it.isNaN() && it > 0 }
    } finally {
      c.disconnect()
    }
  }.getOrNull()

  private fun aed(n: Double) = "AED " + DecimalFormat("#,##0.00").format(n)

  /** Rupees with Indian grouping and no paise: Rs 1,32,944. */
  fun inr(n: Double): String {
    val whole = Math.round(n).toString()
    if (whole.length <= 3) return "Rs $whole"
    val last = whole.takeLast(3)
    val rest = whole.dropLast(3).reversed().chunked(2).joinToString(",").reversed()
    return "Rs $rest,$last"
  }

  /** Fetches live rates and writes them into the saved data's "rates". Runs off the main thread. */
  fun fetchRates(context: Context) {
    val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    // at most every five minutes, however often the widgets redraw
    if (System.currentTimeMillis() - prefs.getLong("ratesFetchedMs", 0) < 5 * 60_000) return
    prefs.edit().putLong("ratesFetchedMs", System.currentTimeMillis()).apply()
    val gold = quote("GC=F") ?: return
    val silver = quote("SI=F")
    val usdAed = quote("USDAED=X") ?: 3.6725
    val usdInr = quote("USDINR=X") ?: return
    val gram = gold / GRAMS_PER_OZ
    val rates = JSONObject()
      .put("aedInr", "1 AED = Rs " + DecimalFormat("0.00").format(usdInr / usdAed))
      .put("goldDubai", aed(gram * 10 * usdAed))
      .put("goldChandigarh", inr(gram * 10 * usdInr * INDIA))
    if (silver != null) rates.put("silverChandigarh", inr(silver / GRAMS_PER_OZ * 10 * 0.999 * usdInr * INDIA))
    val all = data(context) ?: JSONObject()
    all.put("rates", rates).put("ratesAt", SimpleDateFormat("HH:mm", Locale.US).format(Date()))
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("data", all.toString()).apply()
  }

  fun dot(color: String?): Int = runCatching { Color.parseColor(color) }.getOrDefault(Color.parseColor("#E9C46A"))
}

/** Spent today, and what is still safe to spend. */
class TodayWidget : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    val d = HomeWidgets.data(context)
    val t = d?.optJSONObject("today")
    for (id in ids) {
      val v = RemoteViews(context.packageName, R.layout.tijori_widget_today)
      v.setTextViewText(R.id.w_value, HomeWidgets.str(t, "spent") ?: "Open Tijori")
      val n = t?.optInt("count") ?: 0
      v.setTextViewText(R.id.w_sub, if (t == null) "to see today" else if (n == 0) "Nothing spent yet" else "$n spend${if (n == 1) "" else "s"}")
      val safe = HomeWidgets.str(t, "safe")
      if (safe != null) {
        v.setViewVisibility(R.id.w_safe, View.VISIBLE)
        v.setTextViewText(R.id.w_safe, if (t?.optBoolean("over") == true) "Budgets used up" else "Safe to spend $safe")
      } else v.setViewVisibility(R.id.w_safe, View.GONE)
      v.setTextViewText(R.id.w_time, "Tijori · ${HomeWidgets.str(d, "at") ?: ""}")
      v.setOnClickPendingIntent(R.id.w_root, HomeWidgets.open(context, "calendar", 9101))
      manager.updateAppWidget(id, v)
    }
  }
}

/** Available limit across the cards, what is owed, the next due date and up to three cards. */
class CardsWidget : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    val d = HomeWidgets.data(context)
    val c = d?.optJSONObject("cards")
    val list = c?.optJSONArray("list")
    val rows = listOf(Triple(R.id.w_row1, R.id.w_row1_name, R.id.w_row1_value), Triple(R.id.w_row2, R.id.w_row2_name, R.id.w_row2_value), Triple(R.id.w_row3, R.id.w_row3_name, R.id.w_row3_value))
    val dots = listOf(R.id.w_row1_dot, R.id.w_row2_dot, R.id.w_row3_dot)
    for (id in ids) {
      val v = RemoteViews(context.packageName, R.layout.tijori_widget_cards)
      val hasLimit = c?.optBoolean("hasLimit") == true
      v.setTextViewText(R.id.w_label, if (hasLimit) "AVAILABLE LIMIT" else "OWED ON CARDS")
      v.setTextViewText(R.id.w_value, (if (hasLimit) HomeWidgets.str(c, "available") else HomeWidgets.str(c, "owed")) ?: "Open Tijori")
      val owed = HomeWidgets.str(c, "owed")
      val due = HomeWidgets.str(c, "due")
      v.setTextViewText(R.id.w_sub, listOfNotNull(if (hasLimit && owed != null) "Owed $owed" else null, due?.let { "Due $it" }).joinToString(" · ").ifEmpty { if (list == null || list.length() == 0) "No cards yet" else "Nothing due" })
      rows.forEachIndexed { i, (row, name, value) ->
        val card = list?.optJSONObject(i)
        if (card == null) v.setViewVisibility(row, View.GONE)
        else {
          v.setViewVisibility(row, View.VISIBLE)
          v.setTextViewText(name, card.optString("name"))
          v.setTextViewText(value, if (hasLimit) card.optString("available") else card.optString("owed"))
          v.setInt(dots[i], "setColorFilter", HomeWidgets.dot(card.optString("color")))
        }
      }
      v.setTextViewText(R.id.w_time, "Tijori · ${HomeWidgets.str(d, "at") ?: ""}")
      v.setOnClickPendingIntent(R.id.w_root, HomeWidgets.open(context, "cards", 9102))
      manager.updateAppWidget(id, v)
    }
  }
}

/** AED to INR, and gold and silver per 10 grams. Fetches live rates itself every half hour. */
class RatesWidget : AppWidgetProvider() {
  private fun draw(context: Context, manager: AppWidgetManager, ids: IntArray) {
    val d = HomeWidgets.data(context)
    val r = d?.optJSONObject("rates")
    for (id in ids) {
      val v = RemoteViews(context.packageName, R.layout.tijori_widget_rates)
      v.setTextViewText(R.id.w_value, HomeWidgets.str(r, "aedInr") ?: "1 AED = Rs …")
      v.setTextViewText(R.id.w_gold_dxb, HomeWidgets.str(r, "goldDubai") ?: "…")
      v.setTextViewText(R.id.w_gold_chd, HomeWidgets.str(r, "goldChandigarh") ?: "…")
      v.setTextViewText(R.id.w_silver_chd, HomeWidgets.str(r, "silverChandigarh") ?: "…")
      v.setTextViewText(R.id.w_time, "Live · ${HomeWidgets.str(d, "ratesAt") ?: HomeWidgets.str(d, "at") ?: ""}")
      v.setOnClickPendingIntent(R.id.w_root, HomeWidgets.open(context, "markets", 9103))
      manager.updateAppWidget(id, v)
    }
  }

  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    draw(context, manager, ids)
    val done = goAsync()
    Thread {
      try {
        HomeWidgets.fetchRates(context)
        draw(context, manager, ids)
      } catch (e: Throwable) {
        // offline: the widget keeps its last rates
      } finally {
        done.finish()
      }
    }.start()
  }
}
