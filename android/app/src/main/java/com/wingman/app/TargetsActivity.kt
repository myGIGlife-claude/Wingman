package com.wingman.app

import android.app.Activity
import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.View
import android.widget.LinearLayout
import android.widget.TextView
import org.json.JSONObject
import java.util.concurrent.Executors

// One player of the attack list. outAt = when they leave the hospital; null = can be attacked now.
data class Foe(val id: Long, val name: String, val sub: String, val ff: Double?, val outAt: Long?)

object Foes {
    // json = the list Api.refresh saved. null = the server sent no such list (an older server has no hospital list).
    fun read(json: String, hospital: Boolean, now: Long): List<Foe>? {
        val a = try { JSONObject(json).optJSONArray(if (hospital) "hosp" else "matches") } catch (e: org.json.JSONException) { null } ?: return null
        return (0 until a.length()).map { a.getJSONObject(it) }.map { t ->
            val stats = t.optString("bs").takeIf { it.isNotEmpty() && it != "null" }
            Foe(t.optLong("id"), t.optString("name"), listOfNotNull("Level ${t.optInt("level")}", stats?.let { "stats ~$it" }, "offline ${Tiles.long(maxOf(0, now - t.optLong("lastAction")))}").joinToString(", "),
                if (t.isNull("ff")) null else t.optDouble("ff"), if (hospital && !t.isNull("until")) t.optLong("until").takeIf { it > now } else null)
        }
    }
}

// The attack list as a screen. Every button only opens a Torn page; the player presses Attack there.
class TargetsActivity : Activity() {
    private val PAPER = Color.parseColor("#F3EEDD"); private val DIM = Color.parseColor("#BBB39B"); private val GO = Color.parseColor("#B5E35C"); private val AMBER = Color.parseColor("#FFB627"); private val RED = Color.parseColor("#FF7452")
    private lateinit var col: LinearLayout
    private val net = Executors.newSingleThreadExecutor(); private val clock = Handler(Looper.getMainLooper())
    private var hospital = false; private var drawn = ""; private var asked = 0L; private var busy = false; private var failed = false
    private fun dp(n: Int) = (n * resources.displayMetrics.density).toInt()
    private fun text(t: String, size: Float, color: Int, bold: Boolean = false) = Ui.text(this, t, size, color, bold)
    private val beat = object : Runnable { override fun run() { if (System.currentTimeMillis() - asked > 60_000) refresh(); draw(); clock.postDelayed(this, 1000) } }

    override fun onCreate(b: Bundle?) {
        super.onCreate(b)
        hospital = b?.getBoolean("hospital") ?: false
        col = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(20), dp(16), dp(20), dp(24)) }
        Ui.page(this, col)
    }
    override fun onSaveInstanceState(o: Bundle) { super.onSaveInstanceState(o); o.putBoolean("hospital", hospital) }
    override fun onResume() { super.onResume(); asked = 0; beat.run() }
    override fun onPause() { super.onPause(); clock.removeCallbacks(beat) }
    override fun onDestroy() { net.shutdown(); super.onDestroy() }

    private fun refresh() {
        if (busy || Prefs.get(this, "secret").isEmpty()) return
        asked = System.currentTimeMillis(); busy = true
        net.execute { val ok = Api.refresh(this); runOnUiThread { busy = false; failed = !ok; if (!isDestroyed) draw() } }
    }

    // Runs every second, but only builds the rows again when something on them changed, so a tap is never lost.
    private fun draw() {
        val now = System.currentTimeMillis() / 1000; val json = Prefs.get(this, "targets"); val f = Model.parse(Prefs.get(this, "model"))?.facts
        val signedIn = Prefs.get(this, "secret").isNotEmpty(); val hasHospital = Foes.read(json, true, now) != null
        if (!hasHospital) hospital = false
        val list = if (signedIn) Foes.read(json, hospital, now) else emptyList()
        val error = try { JSONObject(json).let { if (it.isNull("error")) "" else it.optString("error") } } catch (e: org.json.JSONException) { "" }
        val energy = f?.optJSONObject("energy")?.let { "Energy ${it.optInt("cur")}/${it.optInt("max")}, enough for ${it.optInt("cur") / 25} attacks" }.orEmpty()
        val mine = f?.optLong("hospitalUntil", 0)?.takeIf { it > now }
        val key = listOf(list?.map { it to it.outAt?.let { o -> Tiles.dur(o - now) } }, hospital, hasHospital, error, energy, mine?.let { Tiles.dur(it - now) }, signedIn, failed).toString()
        if (key == drawn) return
        drawn = key; col.removeAllViews()

        col.addView(LinearLayout(this).apply {
            gravity = Gravity.CENTER_VERTICAL; addView(Ui.title(context, "Targets"), LinearLayout.LayoutParams(0, -2, 1f))
            addView(Ui.button(context, "Filters", false) { startActivity(Intent(context, MainActivity::class.java).putExtra("section", "Targets")) })
        })
        if (!signedIn) {
            col.addView(text("Sign in to see who you can attack.", 16f, DIM).apply { setPadding(0, dp(12), 0, dp(12)) })
            col.addView(Ui.button(this, "Sign in", true) { startActivity(Intent(this, AccountActivity::class.java)) }, -1, -2); return
        }
        if (mine != null) col.addView(text("You are in hospital for ${Tiles.dur(mine - now)}", 16f, RED, true).apply { setPadding(0, dp(8), 0, 0) })
        else if (energy.isNotEmpty()) col.addView(text(energy, 16f, DIM).apply { setPadding(0, dp(8), 0, 0) })
        if (failed) col.addView(text("Can't reach Wingman. This list may be old.", 15f, RED).apply { setPadding(0, dp(8), 0, 0) })
        if (error.isNotEmpty()) col.addView(text(error, 15f, RED).apply { setPadding(0, dp(8), 0, 0) })
        if (hasHospital) col.addView(LinearLayout(this).apply {
            fun half(t: String, on: Boolean, tap: () -> Unit) = Ui.button(context, t, on) { tap(); draw() }.apply { isSelected = on }
            addView(half("Ready", !hospital) { hospital = false }, LinearLayout.LayoutParams(0, -2, 1f).apply { marginEnd = dp(8) })
            addView(half("In hospital", hospital) { hospital = true }, LinearLayout.LayoutParams(0, -2, 1f))
        }, LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(16); bottomMargin = dp(4) })

        if (list == null) col.addView(text("Getting your list…", 16f, DIM).apply { setPadding(0, dp(20), 0, 0) })
        else if (list.isEmpty()) {
            col.addView(Ui.title(this, if (hospital) "No one is in hospital" else "No one to attack right now", 22f).apply { setPadding(0, dp(28), 0, dp(6)) })
            col.addView(text(if (hospital) "Players who match your filters show up here while they recover." else "Loosen your filters to see more players.", 16f, DIM))
        } else list.forEach { col.addView(row(it, now)) }
    }

    private fun row(t: Foe, now: Long) = LinearLayout(this).apply {
        gravity = Gravity.CENTER_VERTICAL; minimumHeight = dp(72); setBackgroundResource(R.drawable.row_line)
        t.ff?.let { ff -> addView(TextView(context).apply {
            text = "%.2f".format(java.util.Locale.US, ff); textSize = 21f; typeface = resources.getFont(R.font.barlow_condensed_bold); setTextColor(if (ff <= 2.0) GO else if (ff <= 2.6) AMBER else RED)
            minWidth = dp(56); contentDescription = "Fair fight $text"
        }) }
        addView(LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL; setPadding(0, dp(8), dp(12), dp(8)); isFocusable = true
            addView(text(t.name, 17f, PAPER, true)); addView(text(t.sub, 15f, DIM))
            contentDescription = "${t.name}, ${t.sub}. Open profile"; setOnClickListener { Opener.open(context, "https://www.torn.com/profiles.php?XID=${t.id}") }
        }, LinearLayout.LayoutParams(0, -2, 1f))
        if (t.outAt != null) addView(text("Out in ${Tiles.dur(t.outAt - now)}", 16f, AMBER, true))
        else addView(Ui.button(context, "Attack", true) { Opener.open(context, "https://www.torn.com/page.php?sid=attack&user2ID=${t.id}") }.apply { contentDescription = "Attack ${t.name}" })
    }
}
