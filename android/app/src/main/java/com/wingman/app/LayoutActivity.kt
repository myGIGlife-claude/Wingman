package com.wingman.app

import android.app.Activity
import android.appwidget.AppWidgetManager
import android.content.Intent
import android.os.Bundle
import android.view.Gravity
import android.widget.*

// Pick which parts the widget shows and in what order. Also opens when a widget is added.
class LayoutActivity : Activity() {
    private val state = mutableListOf<Pair<TileDef, Boolean>>()
    private lateinit var col: LinearLayout
    private var title = true
    private val btnOn = mutableSetOf<String>()
    private fun dp(n: Int) = (n * resources.displayMetrics.density).toInt()

    override fun onCreate(b: Bundle?) {
        super.onCreate(b)
        setResult(RESULT_CANCELED)
        val on = Tiles.layout(Prefs.get(this, "layout").ifEmpty { Tiles.DEFAULT })
        on.forEach { id -> state.add(Tiles.ALL.first { it.id == id } to true) }
        Tiles.ALL.filter { d -> on.none { it == d.id } }.forEach { state.add(it to false) }
        title = Prefs.get(this, "show_title") != "0"
        btnOn.addAll(Prefs.get(this, "buttons").ifEmpty { Tiles.DEFAULT_BUTTONS }.split(','))
        col = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(20), dp(16), dp(20), dp(24)) }
        Ui.page(this, col)
        draw()
    }

    private fun txt(t: String, c: Int, size: Float, bold: Boolean = false) = Ui.text(this, t, size, c, bold)

    private fun group(name: String) = col.addView(Ui.title(this, name, 22f).apply { setPadding(0, dp(20), 0, dp(6)) })

    private fun row(label: String, enabled: Boolean, onToggle: (Boolean) -> Unit, up: (() -> Unit)? = null, down: (() -> Unit)? = null, note: String = ""): LinearLayout {
        val r = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL; minimumHeight = dp(60); setBackgroundResource(R.drawable.row_line); setPadding(0, dp(6), 0, dp(6)) }
        val names = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        names.addView(txt(label, if (enabled) PAPER else DIM, 16f, true))
        if (note.isNotEmpty()) names.addView(txt(note, AMBER, 14f))
        r.addView(names, LinearLayout.LayoutParams(0, -2, 1f))
        fun arrow(icon: Int, desc: String, f: () -> Unit) = ImageButton(this).apply {
            setImageResource(icon); contentDescription = desc; setBackgroundResource(R.drawable.btn_ghost); setOnClickListener { f() }
        }.also { r.addView(it, LinearLayout.LayoutParams(dp(48), dp(48)).apply { rightMargin = dp(6) }) }
        up?.let { arrow(R.drawable.ic_arrow_up, "Move $label up", it) }; down?.let { arrow(R.drawable.ic_arrow_down, "Move $label down", it) }
        r.addView(Ui.pill(this, enabled) { onToggle(it) }.also { it.label = label })
        return r
    }

    private fun draw() {
        col.removeAllViews()
        col.addView(Ui.title(this, "Widget layout"))
        col.addView(txt("Switch parts of the widget on or off. Use ▲ ▼ to move shown parts.", DIM, 15f).apply { setPadding(0, dp(6), 0, 0) })

        val shown = state.indices.filter { state[it].second }
        group("Shown (${shown.size})")
        shown.forEachIndexed { pos, i ->
            val (d, _) = state[i]
            col.addView(row(d.title, true, { state[i] = d to false; draw() },
                up = if (pos > 0) { { state.add(shown[pos - 1], state.removeAt(i)); draw() } } else null,
                down = if (pos < shown.size - 1) { { state.add(shown[pos + 1], state.removeAt(i)); draw() } } else null))
        }
        if (shown.isEmpty()) col.addView(txt("Nothing shown yet.", DIM, 15f))
        val hidden = state.indices.filter { !state[it].second }
        group("Hidden (${hidden.size})")
        hidden.forEach { i -> val (d, _) = state[i]; col.addView(row(d.title, false, { state[i] = d to true; draw() })) }

        group("Quick buttons at home")
        Tiles.BUTTONS.forEach { b ->
            col.addView(row(b.label, b.id in btnOn, { if (it) btnOn.add(b.id) else btnOn.remove(b.id); draw() }, note = if (b.id == "fly") "locks near your OC" else ""))
        }
        group("Other")
        col.addView(row("Status line on top", title, { title = it; draw() }))
        col.addView(Ui.button(this, "Save", true) { save() }, LinearLayout.LayoutParams(-1, dp(54)).apply { topMargin = dp(16) })
    }

    private fun save() {
        Prefs.put(this, "layout", state.filter { it.second }.joinToString(",") { it.first.id })
        Prefs.put(this, "show_title", if (title) "1" else "0")
        Prefs.put(this, "buttons", Tiles.BUTTONS.map { it.id }.filter { it in btnOn }.joinToString(","))
        WingmanWidget.updateAll(this)
        val id = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID)
        setResult(RESULT_OK, Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id))
        finish()
    }
}
