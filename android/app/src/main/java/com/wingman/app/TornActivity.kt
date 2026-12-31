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
import android.view.WindowInsets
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
// Phones get a bottom bar, wide screens (an open foldable, a tablet) a side bar.
class TornActivity : Activity() {
    private class Place(val name: String, val path: String, val icon: Int = 0)
    private val main = listOf(
        Place("Home", "index.php", R.drawable.t_home), Place("Items", "item.php", R.drawable.i_box_ink), Place("Gym", "gym.php", R.drawable.t_gym),
        Place("Crimes", "page.php?sid=crimes", R.drawable.t_crimes), Place("Travel", "page.php?sid=travel", R.drawable.i_fly_dim))
    private val more = listOf(
        Place("City", "city.php"), Place("Faction", "factions.php?step=your"), Place("Messages", "messages.php"), Place("Events", "page.php?sid=events"),
        Place("Targets", "page.php?sid=list&type=targets"), Place("Hospital", "hospitalview.php"), Place("Jail", "jailview.php"), Place("Bazaar", "bazaar.php"),
        Place("Item market", "page.php?sid=ItemMarket"), Place("Auctions", "amarket.php"), Place("Stocks", "page.php?sid=stocks"), Place("Education", "education.php"),
        Place("Missions", "page.php?sid=missions"), Place("Forums", "forums.php"))

    private lateinit var web: WebView
    private lateinit var root: LinearLayout
    private lateinit var page: FrameLayout
    private lateinit var body: LinearLayout
    private lateinit var bar: ProgressBar
    private lateinit var offline: LinearLayout
    private lateinit var shots: TextView
    private var nav: View? = null
    private val buttons = mutableMapOf<Place, LinearLayout>()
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
            settings.apply { javaScriptEnabled = true; domStorageEnabled = true; allowFileAccess = false; allowContentAccess = false; textZoom = zoom(); setSupportMultipleWindows(true); javaScriptCanOpenWindowsAutomatically = true }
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
        shots = text("Developer mode: sending screenshots", 12f, INK).apply { setBackgroundColor(AMBER); gravity = Gravity.CENTER; setPadding(0, dp(2), 0, dp(2)); setOnClickListener { menu() } }
        body = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; addView(shots, -1, -2); addView(page, LinearLayout.LayoutParams(-1, 0, 1f)) }
        root = LinearLayout(this).apply { setBackgroundColor(INK) }
        setContentView(root)
        arrange(); markShots()
        root.setOnApplyWindowInsetsListener { v, i ->
            if (Build.VERSION.SDK_INT >= 30) {
                val e = i.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout() or WindowInsets.Type.ime())
                v.setPadding(e.left, e.top, e.right, e.bottom)
                if (!wide()) nav?.visibility = if (i.isVisible(WindowInsets.Type.ime())) View.GONE else View.VISIBLE // more room to type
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
    }

    // Only Torn's own pages open in here, whoever sent the address.
    private fun wanted(i: Intent?) = i?.dataString?.takeIf { isTorn(Uri.parse(it)) }
    override fun onNewIntent(i: Intent) { super.onNewIntent(i); wanted(i)?.let { web.loadUrl(it) } }
    override fun onSaveInstanceState(o: Bundle) { super.onSaveInstanceState(o); web.saveState(o) }
    override fun onPause() { super.onPause(); CookieManager.getInstance().flush() }
    override fun onDestroy() { closePopup?.invoke(); net.shutdownNow(); page.removeView(web); web.destroy(); super.onDestroy() }
    override fun onConfigurationChanged(c: Configuration) { super.onConfigurationChanged(c); arrange() } // folding keeps the page as it is

    private fun back() { if (web.canGoBack()) web.goBack() else moveTaskToBack(true) }
    @Deprecated("Android 12 and older") override fun onBackPressed() = back()

    // ---- Layout: bottom bar or side bar ----
    private fun wide() = resources.configuration.screenWidthDp >= 600

    private fun arrange() {
        root.removeAllViews(); buttons.clear()
        val side = wide()
        root.orientation = if (side) LinearLayout.HORIZONTAL else LinearLayout.VERTICAL
        val bar = LinearLayout(this).apply { orientation = if (side) LinearLayout.VERTICAL else LinearLayout.HORIZONTAL; setBackgroundColor(CARD) }
        val size = if (side) LinearLayout.LayoutParams(-1, dp(68)) else LinearLayout.LayoutParams(0, dp(60), 1f)
        for (p in main) { val v = navButton(p.name, p.icon) { go(p) }; buttons[p] = v; bar.addView(v, size) }
        if (side) bar.addView(navButton("Reload", R.drawable.i_refresh_dim) { web.reload() }, size)
        bar.addView(navButton("Menu", R.drawable.t_menu) { menu() }, size)
        if (side) {
            nav = ScrollView(this).apply { setBackgroundColor(CARD); isVerticalScrollBarEnabled = false; addView(bar) }
            root.addView(nav, dp(84), -1); root.addView(body, LinearLayout.LayoutParams(0, -1, 1f))
        } else { nav = bar; root.addView(body, LinearLayout.LayoutParams(-1, 0, 1f)); root.addView(bar, -1, -2) }
        markPlace(web.url); shoot() // a new shape is worth a new picture
    }

    private fun navButton(name: String, icon: Int, tap: () -> Unit) = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER; isFocusable = true; contentDescription = name; setOnClickListener { tap() }
        addView(ImageView(context).apply { setImageResource(icon) }, dp(24), dp(24))
        addView(text(name, 12f, DIM).apply { gravity = Gravity.CENTER; maxLines = 1; setPadding(0, dp(4), 0, 0) })
        paint(this, false)
    }
    private fun paint(b: LinearLayout, on: Boolean) {
        val c = if (on) AMBER else DIM
        (b.getChildAt(0) as ImageView).imageTintList = ColorStateList.valueOf(c); (b.getChildAt(1) as TextView).setTextColor(c); b.isSelected = on
    }
    private fun markPlace(url: String?) = buttons.forEach { (p, b) -> paint(b, url?.substringAfter("torn.com/")?.startsWith(p.path) == true) }
    private fun go(p: Place) = web.loadUrl(HOME + p.path)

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

        grid(listOf("Reload" to { web.reload() }, "Forward" to { web.goForward() }) + more.map { p -> p.name to { go(p) } })
        title("Text size")
        col.addView(LinearLayout(this).apply {
            gravity = Gravity.CENTER_VERTICAL
            val now = text("${zoom()}%", 16f, PAPER).apply { gravity = Gravity.CENTER }
            fun step(by: Int) { val z = (zoom() + by).coerceIn(80, 200); Prefs.put(context, "text_zoom", "$z"); web.settings.textZoom = z; now.text = "$z%" }
            addView(action("A−") { step(-10) }.apply { contentDescription = "Smaller text" }, LinearLayout.LayoutParams(0, dp(52), 1f)); addView(now, LinearLayout.LayoutParams(0, -2, 1f))
            addView(action("A+") { step(10) }.apply { contentDescription = "Larger text" }, LinearLayout.LayoutParams(0, dp(52), 1f))
        })
        title("Wingman scripts")
        val scripts = Script.all(this)
        scripts.forEach { s -> switch(s.name, Script.isOn(this, s)) { Script.setOn(this, s, it); addScripts(); d.setOnDismissListener { web.reload() } } }
        title("Settings")
        switch("Open widgets and alerts in this app", Opener.here(this)) { Prefs.put(this, "open_in_pda", if (it) "" else "1") }
        switch("Save page layouts to improve the look", Prefs.get(this, "layouts") == "1") { Prefs.put(this, "layouts", if (it) "1" else "0"); addScripts() }
        switch("Developer mode: send a screenshot of every page", Prefs.get(this, "shots") == "1") { Prefs.put(this, "shots", if (it) "1" else ""); markShots() }
        grid(listOf("Torn key" to { askKey() }, "Wingman settings" to { startActivity(Intent(this, MainActivity::class.java)) }))
        d.show()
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
        if (Prefs.get(this, "layouts") == "1") add(asset("layout.js"))
        Script.all(this).filter { Script.isOn(this, it) }.forEach { add(it.wrapped()) }
    }

    // A script asks the app to read an address, or hands over a page layout.
    private fun answer(data: String, reply: JavaScriptReplyProxy) {
        val m = try { JSONObject(data) } catch (e: org.json.JSONException) { return }
        val out = JSONObject().put("id", m.optInt("id"))
        net.execute {
            m.optJSONObject("layout")?.let { l -> if (Prefs.get(this, "layouts") == "1") out.put("ok", Api.send(this, "POST", "/layout", l.toString()).first == 200) } ?: read(m.optString("get"), out)
            runOnUiThread { if (!isDestroyed) reply.postMessage(out.toString()) }
        }
    }

    private fun read(asked: String, out: JSONObject) {
        val key = TornKey.get(this)
        if (Script.needsKey(asked) && key.isEmpty()) { out.put("status", 200).put("text", Script.noKey()); return }
        val url = Script.request(asked, key) ?: run { out.put("error", "Wingman does not read from that address"); return }
        try {
            val h = URL(url).openConnection() as HttpURLConnection
            h.connectTimeout = 15000; h.readTimeout = 60000
            h.setRequestProperty("User-Agent", "Wingman/${BuildConfig.VERSION_NAME} (Android)") // api.torn.com answers 403 to Android's default one
            h.instanceFollowRedirects = url == asked // never carry the key to another address
            val s = h.responseCode
            out.put("status", s).put("text", (if (s < 400) h.inputStream else h.errorStream)?.bufferedReader()?.use { it.readText() }.orEmpty())
        } catch (e: java.io.IOException) { out.put("error", "Could not reach ${Uri.parse(asked).host}") }
    }

    // ---- Developer mode: a screenshot of every page the player opens, a few seconds after it settles ----
    private val shot = Runnable { takeShot() }
    private val lastShot = mutableMapOf<String, Long>()
    private fun shoot() { web.removeCallbacks(shot); if (Prefs.get(this, "shots") == "1") web.postDelayed(shot, 4000) }
    private fun markShots() { shots.visibility = if (Prefs.get(this, "shots") == "1") View.VISIBLE else View.GONE; shoot() }

    private fun takeShot() {
        val url = web.url ?: return
        val name = Shots.name(url) ?: return
        val now = System.currentTimeMillis(); val spot = "$url ${web.width}"
        if (!hasWindowFocus() || web.width == 0 || now - (lastShot[spot] ?: 0) < 10 * 60_000) return // the same page at the same size: once in 10 minutes
        web.evaluateJavascript("!!window._cf_chl_opt||!!document.querySelector('input[type=password],input[autocomplete=one-time-code]')||/two-factor authentication/i.test(document.body.innerText)") { skip -> // the "are you human" page, or a password or login code on screen
            if (skip != "false" || web.url != url || isDestroyed) return@evaluateJavascript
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

    private fun zoom() = Prefs.get(this, "text_zoom").toIntOrNull() ?: 100

    companion object {
        private const val PICK = 1
        private const val HOME = "https://www.torn.com/"
        private val TORN = setOf("https://www.torn.com")
        fun isTorn(u: Uri) = u.scheme == "https" && (u.host == "torn.com" || u.host?.endsWith(".torn.com") == true)
        private fun isGoogle(u: Uri) = u.scheme == "https" && (u.host == "accounts.google.com" || u.host == "accounts.youtube.com")
        private fun refused(url: String?) = url != null && isGoogle(Uri.parse(url)) && (url.contains("disallowed_useragent") || url.contains("/signin/rejected") || url.contains("/oauth/error"))
        private val INK = Color.parseColor("#0E0E0C"); private val CARD = Color.parseColor("#17160F")
        private val AMBER = Color.parseColor("#FFB627"); private val PAPER = Color.parseColor("#EDE7D3"); private val DIM = Color.parseColor("#B0A88F")
    }
}
