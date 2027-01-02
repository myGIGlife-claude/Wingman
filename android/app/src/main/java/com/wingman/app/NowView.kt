package com.wingman.app

import android.animation.ValueAnimator
import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.os.SystemClock
import android.view.Gravity
import android.view.View
import android.view.accessibility.AccessibilityNodeInfo
import android.widget.*
import org.json.JSONObject

private val DARK = Color.parseColor("#14130F")
private val SURFACE = Color.parseColor("#211F19")
private val TRACK = Color.parseColor("#302D24")
private val EDGE = Color.parseColor("#3B382D")
private val CREAM = Color.parseColor("#F3EEDD")
private val SOFT = Color.parseColor("#BBB39B")

// The Now screen: one colored field with the next move and a flip-board time, then the bars, what is coming up, and shortcuts.
// It draws the model the widgets use. The player taps every action; a button only opens a Torn page.
class NowView(c: Context, private val act: Act) : ScrollView(c) {
    interface Act { fun open(url: String); fun setUp(); fun retry(); fun bought(); fun update(); fun later() }

    private fun dp(n: Int) = (n * resources.displayMetrics.density).toInt()
    private val regular = resources.getFont(R.font.barlow); private val semi = resources.getFont(R.font.barlow_semibold)
    private val board = resources.getFont(R.font.barlow_condensed); private val boardBold = resources.getFont(R.font.barlow_condensed_bold)
    private val clocks = mutableListOf<Pair<Ticker, Long>>()
    private var flaps: Flaps? = null
    private var drawn = ""
    private var read = ""; private var facts: JSONObject? = null
    private var stay = 0L
    private var updateButton: TextView? = null
    // What the Update button says while it downloads. Kept here, so a redraw in between does not reset it.
    var updateText = "Update"
        set(v) { field = v; updateButton?.text = v }
    var move: Move? = null
        private set

    init { setBackgroundColor(DARK) }

    private fun text(t: String, size: Float, color: Int, face: android.graphics.Typeface = regular) = TextView(context).apply { text = t; textSize = size; setTextColor(color); typeface = face; includeFontPadding = false }
    private fun shape(fill: Int, r: Int, line: Int = 0) = GradientDrawable().apply { setColor(fill); cornerRadius = dp(r).toFloat(); if (line != 0) setStroke(dp(1), line) }
    private fun press(d: GradientDrawable?, tint: Int) = RippleDrawable(ColorStateList.valueOf(tint), d, if (d == null) GradientDrawable().apply { setColor(Color.WHITE) } else null)
    private fun col(vararg v: View) = LinearLayout(context).apply { orientation = LinearLayout.VERTICAL; v.forEach { addView(it, -1, -2) } }
    private fun View.asButton() = apply { isFocusable = true; accessibilityDelegate = object : View.AccessibilityDelegate() { override fun onInitializeAccessibilityNodeInfo(h: View, i: AccessibilityNodeInfo) { super.onInitializeAccessibilityNodeInfo(h, i); i.className = Button::class.java.name } } }

    private fun button(t: String, fill: Int, ink: Int, icon: Int = 0, line: Int = 0, tap: (TextView) -> Unit) = TextView(context).apply {
        text = t; textSize = 17f; setTextColor(ink); typeface = semi; gravity = Gravity.CENTER; minHeight = dp(52); setPadding(dp(16), dp(8), dp(16), dp(8))
        background = press(shape(fill, 10, line), (ink and 0xFFFFFF) or 0x33000000)
        if (icon != 0) { // next to the words, not at the far edge
            val d = resources.getDrawable(icon, null).mutate().apply { setTint(ink); setBounds(0, 0, dp(22), dp(22)) }
            text = android.text.SpannableString("   $t").apply { setSpan(android.text.style.ImageSpan(d, if (android.os.Build.VERSION.SDK_INT >= 29) android.text.style.ImageSpan.ALIGN_CENTER else android.text.style.ImageSpan.ALIGN_BOTTOM), 0, 1, 0) }
            contentDescription = t
        }
        setOnClickListener { tap(this) }; asButton()
    }

    // Redraws only when something changed, so scrolling and taps are never interrupted. offline = the last try to reach the server failed.
    fun show(model: String, at: Long, offline: Boolean, signedIn: Boolean, update: Update.Info?, wide: Boolean) {
        val now = System.currentTimeMillis() / 1000
        if (model != read || stay != Model.staySecs) { read = model; stay = Model.staySecs; facts = Model.parse(model)?.facts }
        val f = facts
        val old = offline && now - at > 300 // pushes also keep it fresh, so one failed try alone is no reason to worry anyone
        val mv = when {
            !signedIn -> Move("Set up Wingman", "Sign in once and Wingman shows your next move here, with the time you have left.", "Set up Wingman", AMBER, word = "GO", button = "Sign in", url = "")
            f == null -> if (offline) Move("Can't reach Wingman", "Check your connection. Torn may still load.", "No connection", Moves.GRAY, word = "—", button = "Try again", url = "") else Move("One moment", "Getting your times.", "Loading", AMBER, word = "…", button = "Try again", url = "")
            else -> Moves.now(f, now).let { if (old) it.copy(color = Moves.GRAY, why = "Can't reach Wingman. These times are from ${Tiles.dur(now - at)} ago and still counting.", button = "Try again", url = "", askBought = false) else it }
        }
        move = mv.takeIf { signedIn && f != null }
        val later = f?.takeIf { signedIn }?.let { Moves.later(it, now) }.orEmpty().filter { it.at != mv.until }.take(6)
        val key = listOf(mv, later, signedIn, update?.code, wide, f?.optJSONObject("energy"), f?.optJSONObject("nerve"), f?.optJSONObject("life")).toString()
        if (key != drawn) { drawn = key; build(mv, later, f.takeIf { signedIn }, signedIn, update, wide) }
        tick(now)
    }

    private fun tick(now: Long) {
        clocks.forEach { (t, at) -> t.show(Moves.countdown(at - now)) }
        flaps?.let { it.show(now) }
    }

    private fun build(m: Move, later: List<Later>, f: JSONObject?, signedIn: Boolean, update: Update.Info?, wide: Boolean) {
        val y = scrollY
        removeAllViews(); clocks.clear()
        val page = col()
        page.addView(field(m, signedIn, wide), -1, -2)
        if (f != null) { page.addView(bars(f), -1, -2); page.addView(rule(), -1, dp(1)) }
        val coming = col()
        if (later.isNotEmpty()) { coming.addView(heading("Coming up")); later.forEachIndexed { i, l -> if (i > 0) coming.addView(rule(), -1, dp(1)); coming.addView(row(l), -1, -2) } }
        val side = col()
        if (update != null) side.addView(updateCard(update), LinearLayout.LayoutParams(-1, -2).apply { setMargins(dp(20), dp(16), dp(20), 0) })
        side.addView(heading("Go to")); side.addView(places(wide), LinearLayout.LayoutParams(-1, -2).apply { setMargins(dp(15), 0, dp(15), dp(24)) })
        if (wide && later.isNotEmpty()) page.addView(LinearLayout(context).apply { addView(coming, LinearLayout.LayoutParams(0, -2, 1f)); addView(side, LinearLayout.LayoutParams(0, -2, 1f)) }, -1, -2)
        else { page.addView(coming, -1, -2); page.addView(side, -1, -2) }
        addView(page, -1, -2)
        post { scrollTo(0, y) }
    }

    private fun rule() = View(context).apply { setBackgroundColor(EDGE) }
    private fun heading(t: String) = text(t, 22f, CREAM, boardBold).apply { setPadding(dp(20), dp(24), dp(20), dp(8)); if (android.os.Build.VERSION.SDK_INT >= 28) isAccessibilityHeading = true }

    private fun field(m: Move, signedIn: Boolean, wide: Boolean): View {
        val top = col(text("Your next move", if (wide) 15f else 14f, DARK, semi), text(m.title, if (wide) 50f else 30f, DARK, boardBold).apply { setPadding(0, dp(if (wide) 12 else 2), 0, 0); if (android.os.Build.VERSION.SDK_INT >= 28) isAccessibilityHeading = true })
        if (m.label.isNotEmpty()) top.addView(text(m.label, if (wide) 16f else 15f, DARK, semi).apply { setPadding(0, dp(if (wide) 14 else 6), 0, 0) })
        flaps = Flaps(context, m, board, if (wide) 88 else 50)
        top.addView(flaps, LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(if (!wide) 4 else if (m.label.isEmpty()) 14 else 8) })
        val low = col()
        if (m.why.isNotEmpty()) low.addView(text(m.why, if (wide) 16f else 15f, DARK, semi).apply { setLineSpacing(0f, if (wide) 1.15f else 1.05f) })
        low.addView(button(m.button, DARK, CREAM, if (m.url.isEmpty()) 0 else m.icon) { if (!signedIn) act.setUp() else if (m.url.isEmpty()) act.retry() else act.open(m.url) }.apply { if (!wide) minHeight = dp(48) }, LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(if (wide) 16 else 10) })
        if (m.askBought) low.addView(button("I bought it", Color.TRANSPARENT, DARK, line = DARK) { act.bought() }, LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(8) })
        return LinearLayout(context).apply {
            setBackgroundColor(m.color); setPadding(dp(if (wide) 26 else 20), dp(if (wide) 20 else 12), dp(if (wide) 26 else 20), dp(if (wide) 20 else 14))
            orientation = if (wide) LinearLayout.HORIZONTAL else LinearLayout.VERTICAL
            if (wide) { gravity = Gravity.BOTTOM; addView(top, LinearLayout.LayoutParams(0, -2, 1.3f)); addView(low, LinearLayout.LayoutParams(0, -2, 1f).apply { marginStart = dp(24) }) }
            else { addView(top, -1, -2); addView(low, LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(10) }) }
        }
    }

    private fun bars(f: JSONObject) = LinearLayout(context).apply {
        isBaselineAligned = false
        fun bar(name: String, key: String, color: Int, url: String) {
            val b = f.optJSONObject(key); val cur = b?.optInt("cur") ?: 0; val max = b?.optInt("max") ?: 0
            val full = b?.let { if (it.isNull("fullAt")) 0 else it.optLong("fullAt") } ?: 0
            val state = if (b == null) "no data" else if (cur >= max) "full" else if (full > 0) "full ${Tiles.clock(full)}" else ""
            val value = android.text.SpannableString(if (b == null) "—" else "$cur/$max").apply { val i = indexOf('/'); if (i > 0) { setSpan(android.text.style.RelativeSizeSpan(.6f), i, length, 0); setSpan(android.text.style.ForegroundColorSpan(SOFT), i, length, 0) } }
            val line = View(context).apply { background = android.graphics.drawable.LayerDrawable(arrayOf(shape(TRACK, 3), android.graphics.drawable.ClipDrawable(shape(color, 3), Gravity.START, android.graphics.drawable.ClipDrawable.HORIZONTAL).apply { level = if (max > 0) (cur.toLong() * 10000 / max).coerceIn(0, 10000).toInt() else 0 })) }
            addView(col(text(name, 15f, CREAM), text("", 26f, CREAM, board).apply { text = value; maxLines = 1; setPadding(0, dp(3), 0, dp(7)) }).apply {
                addView(line, LinearLayout.LayoutParams(-1, dp(6))); addView(text(state, 14f, SOFT).apply { setPadding(0, dp(7), 0, 0) })
                setPadding(dp(if (key == "energy") 20 else 12), dp(14), dp(12), dp(14)); background = press(null, 0x22FFFFFF); contentDescription = "$name $cur of $max, $state"; setOnClickListener { act.open(url) }; asButton()
            }, LinearLayout.LayoutParams(0, -1, 1f))
            if (key != "life") addView(rule(), dp(1), -1)
        }
        bar("Energy", "energy", GO, Moves.GYM); bar("Nerve", "nerve", Moves.RED, Moves.CRIMES); bar("Life", "life", Color.parseColor("#7CC4FF"), Moves.ITEMS)
    }

    private fun row(l: Later) = LinearLayout(context).apply {
        gravity = Gravity.CENTER_VERTICAL; minimumHeight = dp(62); setPadding(dp(20), dp(10), dp(20), dp(10)); background = press(null, 0x22FFFFFF)
        val day = Tiles.dayOf(l.at, System.currentTimeMillis() / 1000)
        addView(col(text(Tiles.clock(l.at), 21f, AMBER, board).apply { minWidth = dp(84) }).apply { if (day != null) addView(text(day, 15f, SOFT).apply { setPadding(0, dp(3), 0, 0) }) })
        addView(col(text(l.title, 16f, CREAM, semi)).apply { if (l.sub.isNotEmpty()) addView(text(l.sub, 15f, SOFT).apply { setPadding(0, dp(3), 0, 0) }) }, LinearLayout.LayoutParams(0, -2, 1f).apply { marginEnd = dp(10) })
        val left = Ticker(context, 21f, CREAM, board); clocks += left to l.at; addView(left)
        contentDescription = "${l.title} ${day.orEmpty()} at ${Tiles.clock(l.at)}"; setOnClickListener { act.open(l.url) }; asButton()
    }

    private fun places(wide: Boolean) = col().apply {
        listOf(Triple("Torn home", R.drawable.t_home, Moves.SHOP), Triple("Targets", R.drawable.i_target_ink, Moves.TORN + "app:targets"), Triple("Alerts", R.drawable.t_bell, Moves.TORN + "app:alerts"), Triple("Faction", R.drawable.t_faction, Moves.FACTION), Triple("Item market", R.drawable.i_cart_ink, Moves.TORN + "page.php?sid=ItemMarket"), Triple("Spin the wheel", R.drawable.i_spin_ink, Moves.TORN + "page.php?sid=spinTheWheel")).chunked(2).forEach { pair ->
            addView(LinearLayout(context).apply { pair.forEach { (name, icon, url) -> addView(LinearLayout(context).apply {
                gravity = Gravity.CENTER_VERTICAL; minimumHeight = dp(56); setPadding(dp(14), dp(8), dp(10), dp(8)); background = press(shape(DARK, 10, EDGE), 0x33FFFFFF)
                addView(ImageView(context).apply { setImageResource(icon); imageTintList = ColorStateList.valueOf(AMBER) }, dp(24), dp(24)); addView(text(name, 16f, CREAM, semi).apply { setPadding(dp(10), 0, 0, 0) })
                setOnClickListener { act.open(url) }; asButton(); contentDescription = name
            }, LinearLayout.LayoutParams(0, -1, 1f).apply { setMargins(dp(5), dp(5), dp(5), dp(5)) }) } }, -1, -2)
        }
    }

    private fun updateCard(u: Update.Info) = LinearLayout(context).apply {
        background = shape(SURFACE, 12); setPadding(dp(16), dp(14), dp(16), dp(12))
        addView(ImageView(context).apply { setImageResource(R.drawable.t_get) }, dp(24), dp(24))
        addView(col(text("Wingman ${u.name} is ready", 16f, CREAM, semi)).apply {
            if (u.notes.isNotEmpty()) addView(text(u.notes, 15f, SOFT).apply { setPadding(0, dp(4), 0, 0); maxLines = 4; ellipsize = android.text.TextUtils.TruncateAt.END })
            addView(LinearLayout(context).apply {
                setPadding(0, dp(10), 0, 0)
                addView(button(updateText, AMBER, DARK) { act.update() }.also { updateButton = it }, -2, -2); addView(button("Later", Color.TRANSPARENT, AMBER) { act.later() }, -2, -2)
            })
        }, LinearLayout.LayoutParams(0, -2, 1f).apply { marginStart = dp(12) })
    }

    // The flip board: hours and minutes large, seconds small. Only a changed hour or minute turns.
    private class Flaps(c: Context, private val m: Move, face: android.graphics.Typeface, private val size: Int) : View(c) {
        private val d = resources.displayMetrics.density
        private val tile = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = DARK }
        private val line = Paint().apply { color = m.color; alpha = 140; strokeWidth = 2 * d }
        private val ink = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = CREAM; typeface = face; textAlign = Paint.Align.CENTER }
        private val dots = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = DARK }
        private var big = m.word; private var small = ""; private var before = ""; private var turned = 0L

        init { contentDescription = m.word }

        fun show(now: Long) {
            val until = m.until ?: return
            val s = maxOf(0, until - now); val b = "${s / 3600}:${(s % 3600 / 60).toString().padStart(2, '0')}"
            if (b != big) { before = if (big.length == b.length) big else ""; if (before.isNotEmpty() && ValueAnimator.areAnimatorsEnabled()) turned = SystemClock.uptimeMillis(); big = b; contentDescription = Tiles.dur(s) + " left" }
            small = (s % 60).toString().padStart(2, '0'); invalidate()
        }

        override fun onMeasure(w: Int, h: Int) = setMeasuredDimension(MeasureSpec.getSize(w), (size * d).toInt())

        override fun onDraw(c: Canvas) {
            // Long waits (three-digit hours) and narrow screens: shrink the whole board to fit.
            val word = m.until == null
            val need = if (word) 0f else (big.length - 1) * (size * .74f + 4) + 20 + 5 + 2 * (size * .44f + 4)
            val k = if (need * d > width) width / (need * d) else 1f
            val h = size * d * k; val u = d * k; val t = ((SystemClock.uptimeMillis() - turned) / 300f).coerceIn(0f, 1f); val ease = 1 - (1 - t) * (1 - t) * (1 - t)
            var x = 0f
            fun flap(s: String, w: Float, tall: Float, move: Float) {
                val y = h - tall; c.drawRoundRect(x, y, x + w, h, tall * .09f, tall * .09f, tile)
                ink.textSize = tall * .93f; val base = y + tall / 2 - (ink.descent() + ink.ascent()) / 2
                c.save(); c.clipRect(x, y, x + w, h)
                if (move < 1) c.scale(1f, .35f + .65f * move, x, y)
                c.drawText(s, x + w / 2, base, ink); c.restore()
                c.drawLine(x, y + tall / 2, x + w, y + tall / 2, line); x += w + 4 * u
            }
            if (word) { ink.textSize = h * .93f; flap(big, maxOf(h * .74f, ink.measureText(big) + 32 * u), h, 1f); return }
            big.forEachIndexed { i, ch ->
                if (ch == ':') { c.drawCircle(x + 8 * u, h * .38f, 4.5f * u, dots); c.drawCircle(x + 8 * u, h * .66f, 4.5f * u, dots); x += 20 * u }
                else flap(ch.toString(), size * .74f * u, h, if (before.getOrNull(i) == ch || before.isEmpty()) 1f else ease)
            }
            x += 5 * u; small.forEach { flap(it.toString(), size * .44f * u, h * .59f, 1f) }
            if (t < 1) postInvalidateOnAnimation()
        }
    }
}

// A countdown that only repaints each second. A TextView would lay out the page again and tell screen readers about every second.
private class Ticker(c: Context, sp: Float, color: Int, face: android.graphics.Typeface) : View(c) {
    private val ink = Paint(Paint.ANTI_ALIAS_FLAG).apply { this.color = color; typeface = face; fontFeatureSettings = "tnum"; textSize = android.util.TypedValue.applyDimension(android.util.TypedValue.COMPLEX_UNIT_SP, sp, resources.displayMetrics) }
    private var t = ""
    fun show(s: String) { if (s == t) return; val longer = s.length != t.length; t = s; if (longer) requestLayout(); invalidate() }
    override fun onMeasure(w: Int, h: Int) = setMeasuredDimension(Math.ceil(ink.measureText(t).toDouble()).toInt(), Math.ceil((ink.descent() - ink.ascent()).toDouble()).toInt())
    override fun onDraw(c: Canvas) = c.drawText(t, 0f, -ink.ascent(), ink)
}

// The slim bar above Torn's pages: the same move and time. A tap goes to the Now screen.
class Strip(c: Context) : LinearLayout(c) {
    private val d = resources.displayMetrics.density
    private val name = TextView(c).apply { textSize = 15f; typeface = resources.getFont(R.font.barlow_semibold); setTextColor(DARK); maxLines = 1; ellipsize = android.text.TextUtils.TruncateAt.END }
    private val time = Ticker(c, 19f, DARK, resources.getFont(R.font.barlow_condensed_bold)); private var last: Move? = null
    init {
        gravity = Gravity.CENTER_VERTICAL; minimumHeight = (32 * d).toInt(); setPadding((16 * d).toInt(), 0, (12 * d).toInt(), 0); isFocusable = true; visibility = View.GONE
        addView(name, LayoutParams(0, -2, 1f)); addView(time)
        addView(ImageView(c).apply { setImageResource(R.drawable.t_next); imageTintList = ColorStateList.valueOf(DARK) }, LayoutParams((20 * d).toInt(), (20 * d).toInt()).apply { marginStart = (8 * d).toInt() })
    }
    fun show(m: Move?) {
        visibility = if (m == null) View.GONE else View.VISIBLE
        if (m == null) return
        time.show(m.until?.let { Moves.countdown(it - System.currentTimeMillis() / 1000) }.orEmpty())
        if (m != last) { last = m; setBackgroundColor(m.color); name.text = m.short; contentDescription = "${m.short}. Open the Now screen" }
    }
}
