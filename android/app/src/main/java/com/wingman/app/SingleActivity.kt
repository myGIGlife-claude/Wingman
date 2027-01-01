package com.wingman.app

import android.app.Activity
import android.appwidget.AppWidgetManager
import android.content.Intent
import android.os.Bundle
import android.view.Gravity
import android.widget.*
import org.json.JSONArray

// Opens when you add a Single widget (or reconfigure it): pick the one thing it shows.
class SingleActivity : Activity() {
    private var wid = AppWidgetManager.INVALID_APPWIDGET_ID
    private fun dp(n: Int) = (n * resources.displayMetrics.density).toInt()

    private class Item(val id: String, val title: String, val note: String)

    override fun onCreate(b: Bundle?) {
        super.onCreate(b)
        setResult(RESULT_CANCELED)
        wid = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID)
        val custom = try { JSONArray(Prefs.get(this, "custom")) } catch (e: Exception) { JSONArray() }
        // Same sections as the Dashboard builder. Anything the app can show is on this list.
        val items = listOf(
            "Travel" to listOf(Item("location", "Location and ETA", "in Torn, abroad or flying, with landing time"), Item("trip", "Trip", "landing time, leave by, or fly within"),
                Item("stock", "Stock of your item", "quantity and price at your destination"), Item("buymax", "Buy max", "how many you can buy now")),
            "Bars" to listOf(Item("energy", "Energy", "number and bar"), Item("nerve", "Nerve", "number and bar"), Item("life", "Health", "number and bar"), Item("trains", "Trains available", "how many trains your energy buys at your gym")),
            "Cooldowns" to listOf(Item("xanax", "Xanax cooldown", "with addiction and counts"), Item("drug", "Drug cooldown", ""), Item("booster", "Booster cooldown", ""),
                Item("medical", "Medical cooldown", ""), Item("addiction", "Addiction watch", "penalty and rehabs")),
            "Faction" to listOf(Item("chain", "Chain watch", "chain count and time before it breaks"), Item("chainhits", "My chain hits", "how many hits you have landed in the running chain"), Item("chainresp", "My chain respect", "the respect you have earned in the running chain"), Item("chainlast", "Last chain rank", "your rank among the faction in the last finished chain"), Item("war", "Ranked war", "score and time left, or when it starts")),
            "Daily" to listOf(Item("events", "Last event", "your latest attack, trade or message, and when"), Item("education", "Education", "time left on your course"), Item("refills", "Free refills", "energy, nerve and token refills still unused today"), Item("casino", "Casino tokens", "tokens and your streak"), Item("calendar", "Torn event", "the event on now, or the next one with a countdown")),
            "Money" to listOf(Item("networth", "Net worth", "total and the change today"), Item("bounty", "Top bounty", "the richest bounty on someone in your range"), Item("stocks", "Stock portfolio", "value of your stocks, and which are dipping")),
            "Loot" to listOf(Item("npc", "NPC attack time", "when the next NPC attack starts (from Loot Rangers)")),
            "OC and status" to listOf(Item("oc", "OC countdown", "colored by how long you have"), Item("hospital", "Hospital status", "countdown if you are in"), Item("jail", "Jail status", "countdown if you are in"),
                Item("cash", "Cash", ""), Item("next", "Next step", "Xanax, gym, crimes or fly"), Item("targets", "Targets", "how many players match your filters")),
            "Buttons" to listOf(Item("gym", "Gym", "opens the gym"), Item("fly", "Fly", "locks near your OC"), Item("crimes", "Crimes", "opens crimes"), Item("items", "Items", "opens your items"),
                Item("spin", "Spin the wheel", "opens the casino wheel"))
                + (1..4).mapNotNull { n -> custom.optJSONObject(n - 1)?.takeIf { it.optString("path").startsWith("/") }?.let { Item("c$n", "Shortcut: ${it.optString("name")}", it.optString("path")) } },
        )
        val col = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(20), dp(16), dp(20), dp(24)) }
        col.addView(Ui.title(this, "What should this widget show?"))
        col.addView(Ui.text(this, "Pick one. You can add as many widgets as you like and set each one differently.", 15f, DIM).apply { setPadding(0, dp(6), 0, dp(8)) })
        val current = Prefs.get(this, "single_$wid")
        for ((group, list) in items) {
            col.addView(Ui.title(this, group, 22f).apply { setPadding(0, dp(18), 0, dp(6)) })
            for (it in list) {
                val r = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setBackgroundResource(R.drawable.row_line); isFocusable = true; gravity = Gravity.CENTER_VERTICAL; minimumHeight = dp(60); setPadding(0, dp(8), 0, dp(8)) }
                r.addView(Ui.text(this, if (it.id == current) "${it.title}  ✓" else it.title, 16f, if (it.id == current) AMBER else PAPER, true))
                if (it.note.isNotEmpty()) r.addView(Ui.text(this, it.note, 15f, DIM))
                r.setOnClickListener { _ -> choose(it.id) }
                col.addView(r)
            }
        }
        Ui.page(this, col)
    }

    private fun choose(id: String) {
        Prefs.put(this, "single_$wid", id)
        WingmanWidget.updateAll(this)
        setResult(RESULT_OK, Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, wid))
        finish()
    }
}
