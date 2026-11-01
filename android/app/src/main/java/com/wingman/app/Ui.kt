package com.wingman.app

import android.content.Context
import android.graphics.Color
import android.graphics.Typeface
import android.os.Build
import android.view.Gravity
import android.view.View
import android.view.WindowInsets
import android.widget.TextView

object Ui {
    // Newer Android draws apps edge to edge. Pad a screen's root so nothing sits under the status bar, nav bar or camera cutout.
    fun fitSystemBars(v: View) {
        v.setOnApplyWindowInsetsListener { view, insets ->
            if (Build.VERSION.SDK_INT >= 30) {
                val b = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout())
                view.setPadding(b.left, b.top, b.right, b.bottom)
            } else @Suppress("DEPRECATION") view.setPadding(insets.systemWindowInsetLeft, insets.systemWindowInsetTop, insets.systemWindowInsetRight, insets.systemWindowInsetBottom)
            insets
        }
        v.requestApplyInsets()
    }

    private val INK = Color.parseColor("#0E0E0C")

    // Links each label (tagged "label") to the field right after it, so a screen reader announces the label with the field.
    fun linkLabels(root: android.view.ViewGroup) {
        for (i in 0 until root.childCount) {
            val v = root.getChildAt(i)
            if (v is android.view.ViewGroup) linkLabels(v)
            if (v is TextView && v.tag == "label" && i + 1 < root.childCount) { val n = root.getChildAt(i + 1); if (n.id == View.NO_ID) n.id = View.generateViewId(); v.labelFor = n.id }
        }
    }

    // A failure in words a player can act on, never an exception name.
    fun plainError(e: Throwable) = if (e is java.io.IOException) "Could not reach the server. Check your connection and try again." else "Something went wrong. Try again."

    // A clear ON / OFF pill: filled amber when on, dim outline when off.
    class Pill(c: Context, on: Boolean, private val onTap: (Boolean) -> Unit) : TextView(c) {
        var on = on
            private set
        var label = ""   // read out with the state, for screen readers
            set(v) { field = v; paint() }
        init {
            val d = c.resources.displayMetrics.density
            gravity = Gravity.CENTER; typeface = Typeface.create(Typeface.MONOSPACE, Typeface.BOLD); textSize = 13f; letterSpacing = 0.08f
            minWidth = (60 * d).toInt(); minHeight = (44 * d).toInt(); setPadding((12 * d).toInt(), 0, (12 * d).toInt(), 0)
            paint(); setOnClickListener { set(!this.on); onTap(this.on) }
        }
        fun set(v: Boolean) { on = v; paint() }
        private fun paint() { contentDescription = if (label.isEmpty()) null else "$label, ${if (on) "on" else "off"}"; text = if (on) "ON" else "OFF"; setTextColor(if (on) INK else Color.parseColor("#B0A88F")); setBackgroundResource(if (on) R.drawable.pill_on else R.drawable.pill_off) }
    }

    fun pill(c: Context, on: Boolean, onTap: (Boolean) -> Unit) = Pill(c, on, onTap)
}
