package com.wingman.app

import android.app.Activity
import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.os.Build
import android.text.InputType
import android.view.Gravity
import android.view.View
import android.view.WindowInsets
import android.view.accessibility.AccessibilityNodeInfo
import android.widget.*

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

    // ---- The look of Wingman's own screens (design/preview): flat rows, Barlow, one amber main button ----
    val BG = Color.parseColor("#14130F")
    private val SURFACE = Color.parseColor("#211F19"); private val TONAL = Color.parseColor("#302D24"); private val EDGE = Color.parseColor("#756E58")
    private fun dp(c: Context, n: Int) = (n * c.resources.displayMetrics.density).toInt()
    private fun shape(c: Context, fill: Int, line: Int = 0) = GradientDrawable().apply { setColor(fill); cornerRadius = dp(c, 10).toFloat(); if (line != 0) setStroke(dp(c, 1), line) }

    fun <T : TextView> style(t: T, size: Float, color: Int, bold: Boolean = false) = t.apply { textSize = size; setTextColor(color); typeface = resources.getFont(if (bold) R.font.barlow_semibold else R.font.barlow) }
    fun text(c: Context, t: String, size: Float, color: Int, bold: Boolean = false) = style(TextView(c).apply { text = t }, size, color, bold)
    fun title(c: Context, t: String, size: Float = 30f) = TextView(c).apply { text = t; textSize = size; setTextColor(PAPER); typeface = resources.getFont(R.font.barlow_condensed_bold); if (Build.VERSION.SDK_INT >= 28) isAccessibilityHeading = true }

    fun button(c: Context, t: String, main: Boolean, tap: (Button) -> Unit) = style(Button(c), 17f, if (main) BG else PAPER, true).apply {
        text = t; isAllCaps = false; stateListAnimator = null; minHeight = dp(c, 52); setPadding(dp(c, 16), dp(c, 8), dp(c, 16), dp(c, 8))
        background = RippleDrawable(ColorStateList.valueOf(if (main) 0x33000000 else 0x33FFFFFF), shape(c, if (main) AMBER else TONAL), null); setOnClickListener { tap(this) }
    }
    // The box of a text field or a choice.
    fun <T : TextView> box(t: T) = style(t, 17f, PAPER).apply { background = shape(context, SURFACE, EDGE); minimumHeight = dp(context, 52); setPadding(dp(context, 14), dp(context, 8), dp(context, 14), dp(context, 8)); setHintTextColor(DIM) }

    // Hides what is typed, in the same letters (Android switches to typewriter letters by itself).
    fun secret(t: EditText) { t.inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD; t.typeface = t.resources.getFont(R.font.barlow) }

    // A scrolling screen. On the open Fold and tablets the lines stay short enough to read.
    fun page(a: Activity, col: LinearLayout): ScrollView {
        val m = a.resources.displayMetrics
        return ScrollView(a).apply {
            setBackgroundColor(BG); isFillViewport = true
            addView(FrameLayout(a).apply { addView(col, FrameLayout.LayoutParams(if (m.widthPixels > dp(a, 680)) dp(a, 640) else -1, -2, Gravity.CENTER_HORIZONTAL)) })
            a.setContentView(this); fitSystemBars(this)
        }
    }

    // An on/off switch: amber with the knob on the right when on.
    class Pill(c: Context, on: Boolean, private val onTap: (Boolean) -> Unit) : View(c) {
        var on = on
            private set
        var label = ""   // read out with the state, for screen readers
            set(v) { field = v; contentDescription = v }
        private val d = c.resources.displayMetrics.density; private val p = Paint(Paint.ANTI_ALIAS_FLAG)
        init {
            isFocusable = true; setOnClickListener { set(!this.on); onTap(this.on) }
            accessibilityDelegate = object : View.AccessibilityDelegate() {
                override fun onInitializeAccessibilityNodeInfo(h: View, i: AccessibilityNodeInfo) { super.onInitializeAccessibilityNodeInfo(h, i); i.className = "android.widget.Switch"; i.isCheckable = true; @Suppress("DEPRECATION") i.isChecked = this@Pill.on }
            }
        }
        fun set(v: Boolean) { on = v; invalidate() }
        override fun onMeasure(w: Int, h: Int) = setMeasuredDimension((64 * d).toInt(), (48 * d).toInt())
        override fun onDraw(g: Canvas) {
            val l = 4 * d; val r = width - 4 * d; val t = 8 * d; val b = height - 8 * d; val half = (b - t) / 2
            p.style = Paint.Style.FILL; p.color = if (on) AMBER else TONAL; g.drawRoundRect(l, t, r, b, half, half, p)
            if (!on) { p.style = Paint.Style.STROKE; p.strokeWidth = 2 * d; p.color = Color.parseColor("#8C846C"); g.drawRoundRect(l + d, t + d, r - d, b - d, half, half, p); p.style = Paint.Style.FILL }
            p.color = if (on) BG else DIM; g.drawCircle(if (on) r - half else l + half, t + half, 10 * d, p)
        }
    }

    fun pill(c: Context, on: Boolean, onTap: (Boolean) -> Unit) = Pill(c, on, onTap)
}
