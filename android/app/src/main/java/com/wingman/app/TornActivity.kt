package com.wingman.app

import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.content.res.ColorStateList
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.text.InputType
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import android.view.WindowManager
import android.webkit.*
import android.widget.*
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.ScriptHandler
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

// Torn itself, in our own app: the player's own logged-in pages with the Wingman scripts on them. It never presses anything on a page.
// The bar at the bottom holds Now, the player's own buttons and Menu. Torn's own links stay on the left of wide screens.
class TornActivity : Activity() {
    private class Place(val name: String, val path: String)
    private val icons = mapOf("item.php" to R.drawable.i_box_ink, "gym.php" to R.drawable.t_gym, "page.php?sid=crimes" to R.drawable.t_crimes, "page.php?sid=travel" to R.drawable.i_fly_dim,
        "index.php" to R.drawable.t_home, "factions.php?step=your" to R.drawable.t_faction, "app:targets" to R.drawable.i_target_ink, "app:alerts" to R.drawable.t_bell, "page.php?sid=list&type=targets" to R.drawable.i_target_ink, "page.php?sid=ItemMarket" to R.drawable.i_cart_ink, "casino.php" to R.drawable.i_spin_ink)
    private val more = listOf(
        Place("Torn home", "index.php"), Place("City", "city.php"), Place("Faction", "factions.php?step=your"), Place("Messages", "messages.php"), Place("Events", "page.php?sid=events"),
        Place("Targets", "app:targets"), Place("Alerts", "app:alerts"), Place("Torn target list", "page.php?sid=list&type=targets"), Place("Hospital", "hospitalview.php"), Place("Jail", "jailview.php"), Place("Bazaar", "bazaar.php"),
        Place("Item market", "page.php?sid=ItemMarket"), Place("Auctions", "amarket.php"), Place("Stocks", "page.php?sid=stocks"), Place("Education", "education.php"),
        Place("Missions", "page.php?sid=missions"), Place("Forums", "forums.php"), Place("Casino", "casino.php"))

    private lateinit var web: WebView
    private lateinit var root: LinearLayout
    private lateinit var page: FrameLayout
    private lateinit var body: LinearLayout
    private lateinit var bar: ProgressBar
    private lateinit var offline: LinearLayout
    private lateinit var shots: TextView
    private lateinit var now: NowView
    private lateinit var strip: Strip
    private var nav: View? = null
    private val buttons = mutableMapOf<String, LinearLayout>()
    private val handlers = mutableListOf<ScriptHandler>()
    private val net = Executors.newFixedThreadPool(4)
    private var picking: ValueCallback<Array<Uri>>? = null
    private fun dp(n: Int) = (n * resources.displayMetrics.density).toInt()

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(b: Bundle?) {
        super.onCreate(b)
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
        web = WebView(this).apply {
            setBackgroundColor(INK)
            settings.apply { javaScriptEnabled = true; domStorageEnabled = true; allowFileAccess = false; allowContentAccess = false; useWideViewPort = false; setSupportMultipleWindows(true); javaScriptCanOpenWindowsAutomatically = true }
            CookieManager.getInstance().setAcceptThirdPartyCookies(this, true) // sign-in buttons run in a frame of their own
            webViewClient = Client(); webChromeClient = Chrome()
        }
        bar = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply { progressTintList = ColorStateList.valueOf(AMBER); visibility = View.GONE }
        offline = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER; setBackgroundColor(INK); setPadding(dp(24), 0, dp(24), 0); visibility = View.GONE
            addView(text("Can't reach Torn. Check your connection.", 16f, PAPER).apply { gravity = Gravity.CENTER })
            addView(action("Try again") { web.reload() }, LinearLayout.LayoutParams(-1, dp(52)).apply { topMargin = dp(16) })
        }
        page = FrameLayout(this).apply { addView(web, -1, -1); addView(offline, -1, -1); addView(bar, FrameLayout.LayoutParams(-1, dp(4))) }
        web.addOnLayoutChangeListener { _, l, _, r, _, ol, _, or, _ -> if (r - l != or - ol) fit() }
        web.setOnTouchListener { _, e -> if (e.action == android.view.MotionEvent.ACTION_UP) tapped(); false }
        now = NowView(this, moves).apply { visibility = View.GONE }
        page.addView(now, -1, -1)
        strip = Strip(this).apply { setOnClickListener { showNow(true) } }
        shots = text("Developer mode: sending screenshots", 12f, INK).apply { setBackgroundColor(AMBER); gravity = Gravity.CENTER; setPadding(0, dp(2), 0, dp(2)); setOnClickListener { menu() } }
        body = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; addView(shots, -1, -2); addView(strip, -1, -2); addView(page, LinearLayout.LayoutParams(-1, 0, 1f)) }
        root = LinearLayout(this).apply { setBackgroundColor(INK) }
        setContentView(root)
        onNow = b?.getBoolean("now") ?: (wanted(intent) == null && (signedIn() || intent.getBooleanExtra("now", false)))
        arrange(); markShots(); keepOn()
        scriptsSeen = Prefs.get(this, "scripts_changed")
        root.setOnApplyWindowInsetsListener { v, i ->
            if (Build.VERSION.SDK_INT >= 30) {
                val e = i.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout() or WindowInsets.Type.ime())
                v.setPadding(e.left, e.top, e.right, e.bottom)
                nav?.visibility = if (i.isVisible(WindowInsets.Type.ime())) View.GONE else View.VISIBLE // more room to type
            } else @Suppress("DEPRECATION") v.setPadding(i.systemWindowInsetLeft, i.systemWindowInsetTop, i.systemWindowInsetRight, i.systemWindowInsetBottom)
            i.consumeSystemWindowInsets()
        }
        if (Build.VERSION.SDK_INT >= 33) onBackInvokedDispatcher.registerOnBackInvokedCallback(0) { back() }

        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER) && WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            WebViewCompat.addWebMessageListener(web, "WingmanNative", TORN) { _, m, _, mainFrame, reply -> if (mainFrame) m.data?.let { answer(it, reply) } }
            addScripts()
        } else Toast.makeText(this, "Update Android System WebView in the Play Store to use the Wingman scripts.", Toast.LENGTH_LONG).show()

        if (b == null || web.restoreState(b) == null) web.loadUrl(wanted(intent) ?: HOME)
        if (Prefs.get(this, "layouts").isEmpty()) askLayouts()
        if (AddedScripts.checkDue(this)) net.execute { // twice a day at most
            val n = AddedScripts.checkUpdates(this)
            if (n > 0) runOnUiThread { if (!isDestroyed) Toast.makeText(this, if (n == 1) "1 script has an update: Menu, Scripts" else "$n scripts have an update: Menu, Scripts", Toast.LENGTH_LONG).show() }
        }
    }

    // ---- The Now screen: lies over Torn's page, which stays loaded underneath ----
    private var onNow = false
    private var unreached = false
    private var update: Update.Info? = null
    private var updateAsked = 0L; private var asked = 0L
    private val clock = android.os.Handler(android.os.Looper.getMainLooper())
    private val beat = object : Runnable { override fun run() { drawNow(); clock.postDelayed(this, 1000 - System.currentTimeMillis() % 1000) } }
    private fun signedIn() = Prefs.get(this, "secret").isNotEmpty()

    private fun showNow(on: Boolean) {
        onNow = on
        if (on) { getSystemService(android.view.inputmethod.InputMethodManager::class.java).hideSoftInputFromWindow(web.windowToken, 0); now.scrollTo(0, 0); asked = 0 }
        drawNow(); markPlace(web.url); shoot()
    }

    // Once a second. Asks the server every minute while the app is on screen; pushes arrive in between.
    private fun drawNow() {
        now.visibility = if (onNow) View.VISIBLE else View.GONE
        web.visibility = if (onNow) View.INVISIBLE else View.VISIBLE // hidden from taps and screen readers, still loaded
        now.show(Prefs.get(this, "model"), Prefs.get(this, "model_at").toLongOrNull() ?: 0, unreached, signedIn(), update, wide())
        strip.show(now.move.takeIf { !onNow })
        val t = android.os.SystemClock.elapsedRealtime()
        if (signedIn() && (asked == 0L || t - asked > 60_000)) { asked = t; net.execute { val ok = Api.refresh(this); runOnUiThread { if (!isDestroyed) unreached = !ok } } }
        if (signedIn() && (updateAsked == 0L || t - updateAsked > 3600_000)) { updateAsked = t; net.execute { val u = Update.check(this); runOnUiThread { if (!isDestroyed) update = u?.takeIf { Prefs.get(this, "update_later") != "${it.code}" } } } }
    }

    private val moves = object : NowView.Act {
        // Wingman's own screens share the buttons and menu with Torn's pages.
        override fun open(url: String) {
            val own = when (url) { HOME + "app:targets" -> TargetsActivity::class.java; HOME + "app:alerts" -> InboxActivity::class.java; else -> null }
            if (own != null) startActivity(Intent(this@TornActivity, own)) else { showNow(false); web.loadUrl(url) }
        }
        override fun setUp() = startActivity(Intent(this@TornActivity, AccountActivity::class.java))
        override fun retry() { asked = 0; say("Trying again…"); drawNow() }
        override fun bought() { say("Marking bought…"); net.execute { val ok = Api.call(this@TornActivity, "POST", "/bought") != null && Api.refresh(this@TornActivity, true); runOnUiThread { if (!isDestroyed) say(if (ok) "Marked as bought" else "Could not save that. Check your connection and try again.") } } }
        override fun later() { update?.let { Prefs.put(this@TornActivity, "update_later", "${it.code}") }; update = null; drawNow(); say("You can update later from Menu, Wingman settings") }
        override fun update() {
            val u = update ?: return
            if (now.updateText != "Update") return // already downloading
            now.updateText = "Starting…"
            net.execute {
                val f = Update.download(this@TornActivity, u) { p -> runOnUiThread { now.updateText = "$p%" } }
                runOnUiThread { if (!isDestroyed) { now.updateText = "Update"; if (f == null) say(Update.lastFailure.ifEmpty { "Download failed. Try again." }) else Update.install(this@TornActivity, f) } }
            }
        }
    }
    private fun say(t: String) = Toast.makeText(this, t, if (t.length > 30) Toast.LENGTH_LONG else Toast.LENGTH_SHORT).show()

    // Back from the Scripts screen: run what was added, changed or switched there.
    private var scriptsSeen = ""
    override fun onResume() {
        super.onResume()
        asked = 0; clock.removeCallbacks(beat); beat.run()
        val changed = Prefs.get(this, "scripts_changed")
        if (changed != scriptsSeen) { scriptsSeen = changed; addScripts(); web.reload() }
    }
    private fun keepOn() = if (Prefs.get(this, "screen_on") == "1") window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

    // Only Torn's own pages open in here, whoever sent the address.
    private fun wanted(i: Intent?) = i?.dataString?.takeIf { isTorn(Uri.parse(it)) }
    override fun onNewIntent(i: Intent) { super.onNewIntent(i); val to = wanted(i); if (to != null) moves.open(to) else if (i.getBooleanExtra("now", false)) showNow(true) }
    override fun onSaveInstanceState(o: Bundle) { super.onSaveInstanceState(o); web.saveState(o); o.putBoolean("now", onNow) }
    override fun onPause() { super.onPause(); clock.removeCallbacks(beat); CookieManager.getInstance().flush() }
    override fun onDestroy() { closePopup?.invoke(); net.shutdownNow(); page.removeView(web); web.destroy(); super.onDestroy() }
    override fun onConfigurationChanged(c: Configuration) { super.onConfigurationChanged(c); arrange() } // folding keeps the page as it is

    private fun back() { if (onNow) moveTaskToBack(true) else if (web.canGoBack()) web.goBack() else if (signedIn()) showNow(true) else moveTaskToBack(true) }
    @Deprecated("Android 12 and older") override fun onBackPressed() = back()

    // ---- Layout: the page, and the bar below it ----
    private fun wide() = resources.configuration.screenWidthDp >= 600

    private fun arrange() {
        root.removeAllViews(); (body.parent as? ViewGroup)?.removeView(body); buttons.clear()
        root.orientation = LinearLayout.VERTICAL
        val high = dp(if (wide()) 76 else 62); val least = dp(if (wide()) 84 else 58)
        val keys = LinearLayout(this)
        fun add(v: LinearLayout) { v.minimumWidth = least; keys.addView(v, LinearLayout.LayoutParams(-2, high, 1f)) }
        Hotkeys.read(Prefs.get(this, "hotkeys")).forEachIndexed { at, k ->
            add(navButton(k.name, icons[k.path] ?: 0) { moves.open(HOME + k.path) }.apply { buttons[k.path] = this; setOnLongClickListener { editKey(at); true } })
        }
        add(navButton("Add", 0, "+") { addKey() }.apply { contentDescription = "Add a button" })
        val bar = LinearLayout(this).apply {
            setBackgroundColor(CARD)
            addView(navButton("Now", R.drawable.t_now) { showNow(true) }.apply { buttons[NOW] = this }, least, high)
            addView(HorizontalScrollView(context).apply { isFillViewport = true; isHorizontalScrollBarEnabled = false; isHorizontalFadingEdgeEnabled = true; setFadingEdgeLength(dp(24)); addView(keys) }, LinearLayout.LayoutParams(0, high, 1f))
            if (wide()) addView(navButton("Reload", R.drawable.i_refresh_dim) { showNow(false); web.reload() }, least, high)
            addView(navButton("Menu", R.drawable.t_menu) { menu() }, least, high)
        }
        nav = bar; root.addView(body, LinearLayout.LayoutParams(-1, 0, 1f)); root.addView(bar, -1, -2)
        markPlace(web.url); shoot() // a new shape is worth a new picture
    }

    // No picture for this page: its first letter, in the same place.
    private fun navButton(name: String, icon: Int, letter: String = name.take(1).uppercase(), tap: () -> Unit) = LinearLayout(this).apply {
        val big = wide(); val side = dp(if (big) 30 else 24)
        orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER; isFocusable = true; contentDescription = name; setPadding(dp(4), 0, dp(4), 0); setOnClickListener { tap() }
        addView(if (icon != 0) ImageView(context).apply { setImageResource(icon) } else text(letter, 0f, DIM).apply { setTextSize(android.util.TypedValue.COMPLEX_UNIT_PX, side * 0.8f); includeFontPadding = false; gravity = Gravity.CENTER; typeface = android.graphics.Typeface.DEFAULT_BOLD }, side, side)
        addView(text(name, if (big) 15f else 12f, DIM).apply { gravity = Gravity.CENTER; maxLines = 1; setPadding(0, dp(4), 0, 0) })
        paint(this, false)
    }
    private fun paint(b: LinearLayout, on: Boolean) {
        val c = if (on) AMBER else DIM
        b.getChildAt(0).let { if (it is ImageView) it.imageTintList = ColorStateList.valueOf(c) else (it as TextView).setTextColor(c) }
        (b.getChildAt(1) as TextView).setTextColor(c); b.isSelected = on
    }
    private fun markPlace(url: String?) { val at = if (onNow) NOW else Hotkeys.match(buttons.keys.filter { it != NOW }, url); buttons.forEach { (p, b) -> paint(b, p == at) } }
    private fun go(p: Place) = moves.open(HOME + p.path)

    // ---- The player's own buttons ----
    private fun saveKeys(k: List<Hotkey>) { Prefs.put(this, "hotkeys", Hotkeys.write(k)); arrange() }

    private fun addKey() {
        val keys = Hotkeys.read(Prefs.get(this, "hotkeys"))
        val here = if (onNow) null else Hotkeys.path(web.url)
        val places = (Hotkeys.START + more.map { Hotkey(it.name, it.path) }).filter { p -> keys.none { it.path == p.path } }
        val names = listOfNotNull(here?.let { "The page I'm on now" }) + places.map { it.name }
        AlertDialog.Builder(this).setTitle("Add a button").setNegativeButton("Cancel", null)
            .setItems(names.toTypedArray()) { _, i ->
                val p = places.getOrNull(if (here != null) i - 1 else i)
                if (p != null) { saveKeys(keys + p); say("Added. Hold a button to move, rename or remove it.") }
                else if (here != null) nameKey("", "Name this button") { saveKeys(keys + Hotkey(it, here)); say("Added. Hold a button to move, rename or remove it.") }
            }.show()
    }

    private fun editKey(at: Int) {
        val keys = Hotkeys.read(Prefs.get(this, "hotkeys")); val k = keys.getOrNull(at) ?: return
        val jobs = listOfNotNull(
            if (at > 0) "Move left" to { saveKeys(Hotkeys.move(keys, at, -1)) } else null,
            if (at < keys.lastIndex) "Move right" to { saveKeys(Hotkeys.move(keys, at, 1)) } else null,
            "Rename" to { nameKey(k.name, "Rename ${k.name}") { n -> saveKeys(keys.mapIndexed { i, o -> if (i == at) o.copy(name = n) else o }) } },
            "Remove" to { saveKeys(keys.filterIndexed { i, _ -> i != at }) })
        AlertDialog.Builder(this).setTitle(k.name).setItems(jobs.map { it.first }.toTypedArray()) { _, i -> jobs[i].second() }.setNegativeButton("Cancel", null).show()
    }

    private fun nameKey(old: String, title: String, done: (String) -> Unit) {
        val f = EditText(this).apply { setText(old); setSelection(old.length); hint = "Short name"; isSingleLine = true; filters = arrayOf(android.text.InputFilter.LengthFilter(12)) }
        val d = AlertDialog.Builder(this).setTitle(title).setView(f).setPositiveButton("Save", null).setNegativeButton("Cancel", null).show()
        d.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener { val n = f.text.toString().trim(); if (n.isEmpty()) f.error = "Type a name" else { d.dismiss(); done(n) } }
    }

    private fun text(t: String, size: Float, color: Int) = TextView(this).apply { text = t; textSize = size; setTextColor(color) }
    private fun action(t: String, tap: () -> Unit) = Button(this).apply { text = t; isAllCaps = false; textSize = 15f; setTextColor(PAPER); setBackgroundResource(R.drawable.btn_ghost); setOnClickListener { tap() } }

    // ---- Menu ----
    private fun menu() {
        val col = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(16), dp(16), dp(16), dp(16)); setBackgroundColor(INK) }
        val d = AlertDialog.Builder(this).setView(ScrollView(this).apply { setBackgroundColor(INK); addView(col) }).create()
        fun grid(items: List<Pair<String, () -> Unit>>) = items.chunked(if (wide()) 3 else 2).forEach { row ->
            col.addView(LinearLayout(this).apply { row.forEach { (t, f) -> addView(action(t) { d.dismiss(); f() }, LinearLayout.LayoutParams(0, dp(52), 1f).apply { setMargins(dp(4), dp(4), dp(4), dp(4)) }) } })
        }
        fun title(t: String) = col.addView(text(t, 14f, AMBER).apply { setPadding(dp(4), dp(16), 0, dp(4)) })
        fun switch(t: String, on: Boolean, set: (Boolean) -> Unit) = col.addView(LinearLayout(this).apply {
            gravity = Gravity.CENTER_VERTICAL; setPadding(dp(4), dp(4), dp(4), dp(4))
            addView(text(t, 15f, PAPER), LinearLayout.LayoutParams(0, -2, 1f)); addView(Ui.pill(context, on, set).apply { label = t })
        })

        grid(listOf("Reload" to { showNow(false); web.reload() }, "Forward" to { showNow(false); web.goForward() }) + more.map { p -> p.name to { go(p) } })
        title("Text size")
        col.addView(LinearLayout(this).apply {
            gravity = Gravity.CENTER_VERTICAL
            val now = text("${zoom()}%", 16f, PAPER).apply { gravity = Gravity.CENTER }
            fun step(by: Int) { val z = (zoom() + by).coerceIn(80, 200); Prefs.put(context, zoomKey(), "$z"); web.settings.textZoom = z; now.text = "$z%" }
            addView(action("A−") { step(-10) }.apply { contentDescription = "Smaller text" }, LinearLayout.LayoutParams(0, dp(52), 1f)); addView(now, LinearLayout.LayoutParams(0, -2, 1f))
            addView(action("A+") { step(10) }.apply { contentDescription = "Larger text" }, LinearLayout.LayoutParams(0, dp(52), 1f))
        })
        val updates = AddedScripts.updates(this)
        grid(listOf((if (updates > 0) "Scripts ($updates to update)" else "Scripts") to { startActivity(Intent(this, ScriptsActivity::class.java)) }, "Torn key" to { askKey() }, "Find on page" to { find() },
            "Clear saved pages" to { web.clearCache(true); web.reload(); Toast.makeText(this, "Cleared. You stay logged in.", Toast.LENGTH_SHORT).show() }))
        title("Settings")
        switch("Hide Torn's chat", Prefs.get(this, "no_chat") == "1") { Prefs.put(this, "no_chat", if (it) "1" else ""); addScripts(); d.setOnDismissListener { web.reload() } }
        switch("Keep the screen on", Prefs.get(this, "screen_on") == "1") { Prefs.put(this, "screen_on", if (it) "1" else ""); keepOn() }
        switch("Open widgets and alerts in this app", Opener.here(this)) { Prefs.put(this, "open_in_pda", if (it) "" else "1") }
        if (wide()) switch("Torn's full page on this wide screen", Prefs.get(this, "full_page") != "0") { Prefs.put(this, "full_page", if (it) "1" else "0"); fit(); web.reload() }
        switch("Save page layouts to improve the look", Prefs.get(this, "layouts") == "1") { Prefs.put(this, "layouts", if (it) "1" else "0"); addScripts() }
        switch("Developer mode: send a screenshot of every page", Prefs.get(this, "shots") == "1") { Prefs.put(this, "shots", if (it) "1" else ""); markShots() }
        grid(listOf("Wingman settings" to { startActivity(Intent(this, MainActivity::class.java)) }))
        d.show()
    }

    // ---- Find on page ----
    private var finder: View? = null
    private fun find() {
        if (finder != null) return
        showNow(false)
        val f = EditText(this).apply { hint = "Find on this page"; textSize = 16f; setTextColor(PAPER); setHintTextColor(DIM); isSingleLine = true; imeOptions = android.view.inputmethod.EditorInfo.IME_ACTION_SEARCH }
        fun step(forward: Boolean) = web.findNext(forward)
        val strip = LinearLayout(this).apply {
            gravity = Gravity.CENTER_VERTICAL; setBackgroundColor(CARD); setPadding(dp(8), 0, 0, 0)
            addView(f, LinearLayout.LayoutParams(0, dp(52), 1f))
            addView(action("↑") { step(false) }.apply { contentDescription = "Previous match" }, dp(52), dp(52)); addView(action("↓") { step(true) }.apply { contentDescription = "Next match" }, dp(52), dp(52))
            addView(action("×") { web.clearMatches(); body.removeView(finder); finder = null; getSystemService(android.view.inputmethod.InputMethodManager::class.java).hideSoftInputFromWindow(f.windowToken, 0) }.apply { contentDescription = "Close find" }, dp(52), dp(52))
        }
        f.addTextChangedListener(object : android.text.TextWatcher {
            override fun afterTextChanged(t: android.text.Editable) = web.findAllAsync(t.toString())
            override fun beforeTextChanged(t: CharSequence, a: Int, b: Int, c: Int) = Unit
            override fun onTextChanged(t: CharSequence, a: Int, b: Int, c: Int) = Unit
        })
        f.setOnEditorActionListener { _, _, _ -> step(true); true }
        finder = strip; body.addView(strip, 0, LinearLayout.LayoutParams(-1, -2)); f.requestFocus()
        getSystemService(android.view.inputmethod.InputMethodManager::class.java).showSoftInput(f, 0)
    }

    private fun askKey() {
        val f = EditText(this).apply { hint = if (TornKey.get(context).isEmpty()) "16-character Torn API key" else "Key saved. Type a new one to replace it."; inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD }
        val d = AlertDialog.Builder(this).setTitle("Torn key").setView(f)
            .setMessage("The Wingman scripts use it to read your data. A Limited Access key is enough. It is stored encrypted on this phone, and sent only to Torn, plus FF Scouter if you choose that in the Targets script.")
            .setPositiveButton("Save", null).setNeutralButton("Forget key") { _, _ -> TornKey.save(this, "") }.setNegativeButton("Cancel", null).show()
        d.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener { // stays open when the key is mistyped
            val k = f.text.toString().trim()
            if (!TornKey.SHAPE.matches(k)) f.error = "A Torn key has 16 letters and numbers" else { TornKey.save(this, k); d.dismiss(); web.reload() }
        }
    }

    private fun askLayouts() {
        AlertDialog.Builder(this).setTitle("Help shape the new look?").setCancelable(false)
            .setMessage("As you play, Wingman can save how each Torn page is laid out: boxes, sizes and colors, with every letter and number blanked out and chat left out.\n\nDeveloper mode also sends a screenshot of every page you open to the Wingman server. Screenshots show everything on the screen, including chat and messages. Login and settings pages are never sent.\n\nYou can change this in the Menu.")
            .setPositiveButton("Developer mode") { _, _ -> Prefs.put(this, "layouts", "1"); Prefs.put(this, "shots", "1"); addScripts(); markShots() }
            .setNeutralButton("Layouts only") { _, _ -> Prefs.put(this, "layouts", "1"); addScripts() }
            .setNegativeButton("No") { _, _ -> Prefs.put(this, "layouts", "0") }.show()
    }

    // ---- Scripts ----
    private fun addScripts() {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) return
        handlers.forEach { it.remove() }; handlers.clear()
        fun add(js: String) { handlers += WebViewCompat.addDocumentStartJavaScript(web, js, TORN) }
        fun asset(f: String) = assets.open("torn/$f").bufferedReader().use { it.readText() }
        add(asset("bridge.js"))
        add("window.WingmanStay=${Model.staySecs};") // the Travel button's lock uses the same stay as the Now screen
        if (Prefs.get(this, TornKey.FF).isNotEmpty()) add("window.WingmanFF=true;") // tells the Targets script that an FF Scouter key is saved, not which
        if (Prefs.get(this, "layouts") == "1") add(asset("layout.js"))
        if (Prefs.get(this, "no_chat") == "1") add("(function(){if(window.top!==window)return;function f(){var s=document.createElement('style');s.textContent='#chatRoot{display:none!important}';document.documentElement.append(s)}if(document.documentElement)f();else document.addEventListener('DOMContentLoaded',f)})();")
        (Script.own(this) + AddedScripts.all(this).map { it.script }).filter { Script.isOn(this, it) }.forEach { add(it.wrapped()) }
        readHosts = AddedScripts.readHosts(this); keyHosts = AddedScripts.keyHosts(this)
    }

    // A script asks the app to read an address, or hands over a page layout.
    private var readHosts = emptySet<String>()
    private var keyHosts = emptySet<String>()
    private fun answer(data: String, reply: JavaScriptReplyProxy) {
        val m = try { JSONObject(data) } catch (e: org.json.JSONException) { return }
        val out = JSONObject().put("id", m.optInt("id"))
        fun work(job: () -> Unit) = net.execute { job(); runOnUiThread { if (!isDestroyed) reply.postMessage(out.toString()) } }
        m.optJSONObject("layout")?.let { l -> return work { if (Prefs.get(this, "layouts") == "1") out.put("ok", Api.send(this, "POST", "/layout", l.toString()).first == 200) } }
        m.optString("toast").take(200).ifEmpty { null }?.let { Toast.makeText(this, it, Toast.LENGTH_LONG).show(); return reply.postMessage(out.toString()) }
        val ask = m.optJSONObject("http") ?: return
        val host = Script.hostOf(ask.optString("url")) ?: return reply.postMessage(out.put("error", "Wingman does not read from that address").toString())
        val withKey = ask.toString().contains(Script.STAND_IN)
        permit(host, withKey) { ok -> if (ok) work { read(ask, withKey, out) } else reply.postMessage(out.put("error", "$host is not allowed in Wingman").toString()) }
    }

    // The player decides once for each new site a script wants. A refusal lasts until the app is closed.
    private val asking = mutableMapOf<String, MutableList<(Boolean) -> Unit>>()
    private val denied = mutableSetOf<String>()
    private fun permit(host: String, withKey: Boolean, then: (Boolean) -> Unit) {
        if (Script.mayRead(host, readHosts) && !withKey || withKey && Script.mayHaveKey(host, keyHosts)) return then(true)
        val what = "$host $withKey"
        if (what in denied) return then(false)
        asking[what]?.let { it.add(then); return }
        asking[what] = mutableListOf(then)
        fun done(ok: Boolean) {
            if (ok) { AddedScripts.allow(this, host, withKey); readHosts = AddedScripts.readHosts(this); keyHosts = AddedScripts.keyHosts(this) } else denied += what
            asking.remove(what)?.forEach { it(ok) }
        }
        AlertDialog.Builder(this).setCancelable(false).setTitle(if (withKey) "Send your Torn key to $host?" else "Let a script use $host?")
            .setMessage(if (withKey) "A script on this page wants to send your Torn key to $host. Whoever runs that site can then read everything your key allows. Only allow sites you trust." else "A script on this page wants to send and receive data at $host.")
            .setPositiveButton("Allow") { _, _ -> done(true) }.setNegativeButton("Don't allow") { _, _ -> done(false) }.show()
    }

    private fun read(ask: JSONObject, withKey: Boolean, out: JSONObject) {
        val asked = ask.optString("url")
        val key = (if (Uri.parse(asked).host == "ffscouter.com") TornKey.get(this, TornKey.FF) else "").ifEmpty { TornKey.get(this) }
        if (withKey && key.isEmpty()) { out.put("status", 200).put("text", Script.noKey()); return }
        fun fill(s: String) = if (withKey) s.replace(Script.STAND_IN, key) else s
        try {
            val h = URL(fill(asked)).openConnection() as HttpURLConnection
            h.requestMethod = ask.optString("method", "GET")
            h.connectTimeout = 15000; h.readTimeout = 60000
            h.setRequestProperty("User-Agent", "Wingman/${BuildConfig.VERSION_NAME} (Android)") // api.torn.com answers 403 to Android's default one
            ask.optJSONObject("headers")?.let { l -> l.keys().forEach { k -> if (k.lowercase() !in setOf("user-agent", "host", "cookie", "content-length", "connection", "accept-encoding")) h.setRequestProperty(k, fill(l.getString(k))) } }
            h.instanceFollowRedirects = !withKey // never carry the key to another address
            if (!ask.isNull("body") && h.requestMethod != "GET") { h.doOutput = true; h.outputStream.use { it.write(fill(ask.getString("body")).toByteArray()) } }
            val s = h.responseCode
            out.put("status", s).put("text", (if (s < 400) h.inputStream else h.errorStream)?.bufferedReader()?.use { it.readText() }.orEmpty())
            out.put("headers", h.headerFields.filterKeys { it != null }.entries.joinToString("\r\n") { "${it.key}: ${it.value.joinToString(", ")}" })
        } catch (e: java.io.IOException) { out.put("error", "Could not reach ${Uri.parse(asked).host}") }
        catch (e: IllegalArgumentException) { out.put("error", "That request is not valid") }
    }

    // ---- Developer mode: a screenshot of every page the player opens, a few seconds after it settles ----
    private val shot = Runnable { takeShot() }
    private val lastShot = mutableMapOf<String, Long>()
    private fun shoot() { web.removeCallbacks(shot); if (Prefs.get(this, "shots") == "1") web.postDelayed(shot, 4000) }
    private fun markShots() { shots.visibility = if (Prefs.get(this, "shots") == "1") View.VISIBLE else View.GONE; shoot() }

    // Opening the chat loads no page, so a tap asks for a picture when a chat window is open.
    private val chatShot = Runnable {
        if (!onNow && !isDestroyed) web.evaluateJavascript("[...document.querySelectorAll('#chatRoot *')].some(e=>e.offsetHeight>200&&e.offsetWidth>150&&e.checkVisibility())") { if (it == "true") takeShot("-chat") }
    }
    private fun tapped() { web.removeCallbacks(chatShot); if (Prefs.get(this, "shots") == "1") web.postDelayed(chatShot, 2500) }

    private fun takeShot(extra: String = "") {
        if (onNow) return // the picture would show our own screen, not Torn's page
        val url = web.url ?: return
        val name = (Shots.name(url) ?: return).take(75) + extra
        val now = System.currentTimeMillis(); val spot = if (extra.isEmpty()) "$url ${web.width}" else "$extra ${web.width}"
        if (!hasWindowFocus() || web.width == 0 || now - (lastShot[spot] ?: 0) < 10 * 60_000) return // the same page at the same size: once in 10 minutes
        web.evaluateJavascript("!!window._cf_chl_opt||!!document.querySelector('input[type=password],input[autocomplete=one-time-code]')||/two-factor authentication/i.test(document.body.innerText)") { skip -> // the "are you human" page, or a password or login code on screen
            if (skip != "false" || web.url != url || onNow || isDestroyed) return@evaluateJavascript
            val pic = Bitmap.createBitmap(web.width, web.height, Bitmap.Config.ARGB_8888)
            val at = IntArray(2).also { web.getLocationInWindow(it) }
            android.view.PixelCopy.request(window, android.graphics.Rect(at[0], at[1], at[0] + web.width, at[1] + web.height), pic, { ok ->
                if (ok != android.view.PixelCopy.SUCCESS || isDestroyed) return@request
                lastShot[spot] = now
                val size = "${resources.configuration.screenWidthDp}"
                net.execute {
                    val jpg = java.io.ByteArrayOutputStream().also { pic.compress(Bitmap.CompressFormat.JPEG, 80, it) }.toByteArray()
                    if (Api.upload(this, "/shot?page=$name&width=$size", jpg) != 200) lastShot.remove(spot) // try again on the next visit
                }
            }, web.handler)
        }
    }

    // Shown only when Google refuses to sign in inside the app.
    private fun googleHelp() {
        AlertDialog.Builder(this).setTitle("Google refused to sign in here")
            .setMessage("Google can block its sign-in inside apps. Use your Torn email and password instead. If you have only ever used Google, tap Forgot password on Torn's login page and enter your Google email address to set a password.")
            .setPositiveButton("OK", null).show()
    }

    // ---- The page ----
    private inner class Client : WebViewClient() {
        private var failed = false
        override fun shouldOverrideUrlLoading(v: WebView, r: WebResourceRequest): Boolean {
            if (!r.isForMainFrame || isTorn(r.url)) return false
            if (isGoogle(r.url)) return false
            outside(r.url)
            return true
        }
        override fun onPageStarted(v: WebView, url: String?, i: Bitmap?) { failed = false }
        override fun onPageFinished(v: WebView, url: String?) { if (!failed) offline.visibility = View.GONE; if (refused(url)) googleHelp(); shoot() }
        override fun doUpdateVisitedHistory(v: WebView, url: String?, again: Boolean) { markPlace(url); shoot() }
        override fun onReceivedError(v: WebView, r: WebResourceRequest, e: WebResourceError) { if (r.isForMainFrame) { failed = true; offline.visibility = View.VISIBLE } }
        override fun onRenderProcessGone(v: WebView, d: RenderProcessGoneDetail): Boolean { recreate(); return true }
    }

    private fun outside(u: Uri) { if (u.scheme == "https" || u.scheme == "http") try { startActivity(Intent(Intent.ACTION_VIEW, u)) } catch (e: android.content.ActivityNotFoundException) { /* no browser */ } }

    // A new window the page asked for. Google sign-in stays in a window over the page, because it reports back to the page that opened it. Other links open as usual.
    private var closePopup: (() -> Unit)? = null
    @SuppressLint("SetJavaScriptEnabled")
    private fun openWindow(): WebView {
        closePopup?.invoke()
        val w = WebView(this).apply { settings.apply { javaScriptEnabled = true; domStorageEnabled = true; allowFileAccess = false; allowContentAccess = false }; CookieManager.getInstance().setAcceptThirdPartyCookies(this, true) }
        val d = android.app.Dialog(this, android.R.style.Theme_DeviceDefault_NoActionBar).apply {
            setContentView(FrameLayout(context).apply { addView(w, -1, -1); Ui.fitSystemBars(this) })
            setOnDismissListener { w.destroy() }
        }
        var open = true
        // A window that was never shown gets no dismiss event, so it is destroyed here.
        val close = { if (open) { open = false; closePopup = null; if (d.isShowing) d.dismiss() else w.destroy() } }
        d.setOnCancelListener { open = false; closePopup = null }
        closePopup = close
        w.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(v: WebView, r: WebResourceRequest): Boolean {
                if (!r.isForMainFrame) return false
                if (isGoogle(r.url)) { d.show(); return false }
                if (isTorn(r.url) && d.isShowing) return false // Google handing the sign-in back to Torn
                if (isTorn(r.url)) web.loadUrl(r.url.toString()) else outside(r.url)
                web.post { close() } // not v.post: a view that is not on screen never runs it
                return true
            }
            override fun onPageFinished(v: WebView, url: String?) { if (refused(url)) { web.post { close() }; googleHelp() } }
            override fun onRenderProcessGone(v: WebView, x: RenderProcessGoneDetail): Boolean { close(); return true }
        }
        w.webChromeClient = object : WebChromeClient() { override fun onCloseWindow(v: WebView) { web.post { close() } } }
        return w
    }

    private inner class Chrome : WebChromeClient() {
        override fun onCreateWindow(v: WebView, dialog: Boolean, tapped: Boolean, m: android.os.Message): Boolean {
            if (!tapped) return false // no pop-ups the player didn't ask for
            (m.obj as WebView.WebViewTransport).webView = openWindow(); m.sendToTarget(); return true
        }
        override fun onProgressChanged(v: WebView, p: Int) { bar.progress = p; bar.visibility = if (p < 100) View.VISIBLE else View.GONE }
        override fun onShowFileChooser(v: WebView, cb: ValueCallback<Array<Uri>>, p: FileChooserParams): Boolean {
            picking?.onReceiveValue(null); picking = cb
            return try { startActivityForResult(p.createIntent(), PICK); true } catch (e: android.content.ActivityNotFoundException) { picking = null; false }
        }
    }
    override fun onActivityResult(q: Int, r: Int, i: Intent?) {
        if (q == PICK) { picking?.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(r, i)); picking = null } else super.onActivityResult(q, r, i)
    }

    // Torn has three page widths: phone, tablet (a narrow column up to 1000 wide) and the full page. On the open Fold this zooms out
    // just enough that Torn picks the full page, which fills the screen. Torn PDA's "browser scale" does the same.
    private fun fit() {
        if (web.width == 0) return
        web.setInitialScale(if (full()) (web.width * 100 / FULL_PAGE) else 0) // 0 = Android's own choice
        web.settings.textZoom = zoom()
    }
    private fun full() = wide() && Prefs.get(this, "full_page") != "0" && web.width < FULL_PAGE * resources.displayMetrics.density

    // The zoomed-out full page needs larger words, so it has a text size of its own. At 120% nearly everything still fits Torn's boxes.
    private fun zoomKey() = if (full()) "text_zoom_full" else "text_zoom"
    private fun zoom() = Prefs.get(this, zoomKey()).toIntOrNull() ?: if (full()) 120 else 100

    companion object {
        private const val PICK = 1
        private const val FULL_PAGE = 1003 // just wide enough for Torn's full page, which starts at 1002
        private const val NOW = "now"
        private const val HOME = "https://www.torn.com/"
        private val TORN = setOf("https://www.torn.com")
        fun isTorn(u: Uri) = u.scheme == "https" && (u.host == "torn.com" || u.host?.endsWith(".torn.com") == true)
        private fun isGoogle(u: Uri) = u.scheme == "https" && (u.host == "accounts.google.com" || u.host == "accounts.youtube.com")
        private fun refused(url: String?) = url != null && isGoogle(Uri.parse(url)) && (url.contains("disallowed_useragent") || url.contains("/signin/rejected") || url.contains("/oauth/error"))
        private val INK = Color.parseColor("#0E0E0C"); private val CARD = Color.parseColor("#17160F")
        private val AMBER = Color.parseColor("#FFB627"); private val PAPER = Color.parseColor("#EDE7D3"); private val DIM = Color.parseColor("#B0A88F")
    }
}
