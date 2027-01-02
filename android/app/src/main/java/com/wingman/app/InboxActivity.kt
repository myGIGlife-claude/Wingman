package com.wingman.app

import android.app.Activity
import android.app.AlertDialog
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import android.view.Gravity
import android.widget.LinearLayout
import org.json.JSONArray
import org.json.JSONObject

// The alerts this phone received, newest first. Kept on the phone only.
object Inbox {
    data class Note(val text: String, val url: String, val at: Long)
    private const val MAX = 50

    fun read(json: String): List<Note> = try { JSONArray(json).let { a -> (0 until a.length()).map { a.getJSONObject(it) }.map { Note(it.getString("t"), it.optString("u"), it.getLong("at")) } } } catch (e: org.json.JSONException) { emptyList() }
    fun added(json: String, n: Note): String = JSONArray((listOf(n) + read(json)).take(MAX).map { JSONObject().put("t", it.text).put("u", it.url).put("at", it.at) }).toString()

    // Alerts arrive on several threads; without the lock one of two at the same moment would be lost.
    @Synchronized fun add(c: Context, text: String, url: String?) = Prefs.put(c, "inbox", added(Prefs.get(c, "inbox"), Note(text, url.orEmpty(), System.currentTimeMillis() / 1000)))
    @Synchronized fun clear(c: Context) = Prefs.put(c, "inbox", "")
}

class InboxActivity : Activity() {
    private val PAPER = Color.parseColor("#F3EEDD"); private val DIM = Color.parseColor("#BBB39B")
    private lateinit var col: LinearLayout
    private fun dp(n: Int) = (n * resources.displayMetrics.density).toInt()

    override fun onCreate(b: Bundle?) {
        super.onCreate(b)
        col = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(20), dp(16), dp(20), dp(24)) }
        Ui.page(this, col)
    }
    override fun onResume() { super.onResume(); draw() }

    private fun draw() {
        col.removeAllViews()
        val list = Inbox.read(Prefs.get(this, "inbox")); val now = System.currentTimeMillis() / 1000
        col.addView(LinearLayout(this).apply {
            gravity = Gravity.CENTER_VERTICAL; addView(Ui.title(context, "Alerts"), LinearLayout.LayoutParams(0, -2, 1f))
            addView(Ui.button(context, "Choose alerts", false) { startActivity(Intent(context, MainActivity::class.java).putExtra("section", "Alerts")) })
        }, LinearLayout.LayoutParams(-1, -2).apply { bottomMargin = dp(8) })
        if (list.isEmpty()) {
            col.addView(Ui.title(this, "All caught up", 22f).apply { setPadding(0, dp(28), 0, dp(6)) })
            col.addView(Ui.text(this, "New alerts are kept here, so you can read them again after you swipe them away.", 16f, DIM)); return
        }
        for (n in list) col.addView(LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER_VERTICAL; minimumHeight = dp(64); setPadding(0, dp(10), 0, dp(10)); setBackgroundResource(R.drawable.row_line)
            addView(Ui.text(context, n.text, 17f, PAPER, true))
            val ago = now - n.at
            addView(Ui.text(context, if (ago < 60) "Just now" else if (ago < 86400) "${Tiles.dur(ago)} ago" else "${Tiles.dayOf(n.at, now).orEmpty()} ${Tiles.clock(n.at)}".trim(), 15f, DIM).apply { setPadding(0, dp(3), 0, 0) })
            if (n.url.isNotEmpty()) { isFocusable = true; setOnClickListener { Opener.open(context, n.url) } }
        })
        col.addView(Ui.button(this, "Clear all", false) {
            AlertDialog.Builder(this).setMessage("Clear all ${list.size} alerts?").setNegativeButton("Cancel", null).setPositiveButton("Clear") { _, _ -> Inbox.clear(this); draw() }.show()
        }, LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(20) })
    }
}
