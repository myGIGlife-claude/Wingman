package com.wingman.app

import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.text.InputType
import android.view.Gravity
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import java.util.concurrent.Executors

// Every script on Torn's pages: Wingman's own, and the ones the player added from a link, with their updates.
class ScriptsActivity : Activity() {
    private val INK = Color.parseColor("#0E0E0C"); private val PAPER = Color.parseColor("#EDE7D3"); private val DIM = Color.parseColor("#B0A88F"); private val AMBER = Color.parseColor("#FFB627")
    private lateinit var col: LinearLayout
    private val net = Executors.newSingleThreadExecutor()
    private fun dp(n: Int) = (n * resources.displayMetrics.density).toInt()
    private fun text(t: String, size: Float, color: Int) = TextView(this).apply { text = t; textSize = size; setTextColor(color) }
    private fun action(t: String, main: Boolean = false, tap: (Button) -> Unit) = Button(this).apply { text = t; isAllCaps = false; textSize = 15f; setTextColor(if (main) INK else PAPER); setBackgroundResource(if (main) R.drawable.pill_on else R.drawable.btn_ghost); setOnClickListener { tap(this) } }
    private fun say(t: String) = Toast.makeText(this, t, Toast.LENGTH_LONG).show()

    override fun onCreate(b: Bundle?) {
        super.onCreate(b)
        col = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(16), dp(16), dp(16), dp(24)) }
        val scroll = ScrollView(this).apply { setBackgroundColor(INK); addView(col) }
        setContentView(scroll); Ui.fitSystemBars(scroll); draw()
    }
    override fun onDestroy() { net.shutdown(); super.onDestroy() }

    // Work with the network: the button says so, and a failure is told in plain words.
    private fun <T> work(b: Button, busy: String, job: () -> T, then: (T) -> Unit) {
        val was = b.text; b.isEnabled = false; b.text = busy
        net.execute {
            val r = try { Result.success(job()) } catch (e: Exception) { Result.failure(e) }
            runOnUiThread { if (!isDestroyed) { b.isEnabled = true; b.text = was; r.fold(then) { e -> say(if (e is AddedScripts.Problem) e.message!! else if (e is java.io.IOException) "Could not reach that site. Check your connection and try again." else "Something went wrong. Try again.") } } }
        }
    }

    private fun draw() {
        col.removeAllViews()
        fun title(t: String) = col.addView(text(t, 14f, AMBER).apply { setPadding(0, dp(20), 0, dp(4)) })
        fun row(s: Script, under: String, more: (() -> Unit)?) = col.addView(LinearLayout(this).apply {
            gravity = Gravity.CENTER_VERTICAL; minimumHeight = dp(56)
            addView(LinearLayout(context).apply {
                orientation = LinearLayout.VERTICAL; setPadding(0, dp(6), dp(12), dp(6))
                addView(text(s.name, 16f, PAPER)); addView(text(under, 13f, if (under.startsWith("Update")) AMBER else DIM))
                if (more != null) { isFocusable = true; setOnClickListener { more() } }
            }, LinearLayout.LayoutParams(0, -2, 1f))
            addView(Ui.pill(context, Script.isOn(context, s)) { Script.setOn(context, s, it); AddedScripts.changed(context) }.apply { label = s.name })
        })
        val added = AddedScripts.all(this); val news = added.filter { it.hasUpdate }
        col.addView(text("Scripts", 24f, PAPER))
        col.addView(action("Add a script from a link", true) { add() }, LinearLayout.LayoutParams(-1, dp(52)).apply { topMargin = dp(12) })
        if (added.isNotEmpty()) col.addView(action("Check for updates") { b ->
            work(b, "Checking…", { AddedScripts.checkUpdates(this) }) { n -> say(if (n < 0) "Could not reach the script sites. Try again later." else if (n == 0) "Your scripts are up to date." else if (n == 1) "1 script has an update." else "$n scripts have an update."); draw() }
        }, LinearLayout.LayoutParams(-1, dp(52)).apply { topMargin = dp(8) })

        title("Scripts you added")
        if (added.isEmpty()) col.addView(text("None yet. Find one on Greasy Fork, copy its link and add it here.", 15f, DIM))
        for (i in added) row(i.script, if (i in news) "Update to ${i.latest} ready. Tap to see it." else "Version ${i.script.version.ifEmpty { "unknown" }}. Tap for more.") { details(i) }
        title("Wingman scripts")
        for (s in Script.own(this)) row(s, "Updates with the app", null)
        if (Prefs.get(this, "hosts_read").isNotEmpty() || Prefs.get(this, "hosts_key").isNotEmpty()) {
            title("Sites you allowed")
            col.addView(text(Prefs.get(this, "hosts_read").split("\n").filter { it.isNotEmpty() }.joinToString("\n") { it + if (it in AddedScripts.keyHosts(this)) " (gets your Torn key)" else "" }, 15f, DIM))
            col.addView(action("Ask me again for all of them") { AddedScripts.forgetHosts(this); AddedScripts.changed(this); draw() }, LinearLayout.LayoutParams(-1, dp(52)).apply { topMargin = dp(8) })
        }
    }

    private fun add() {
        val f = EditText(this).apply { hint = "https://greasyfork.org/…"; inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI }
        val d = AlertDialog.Builder(this).setTitle("Add a script").setView(f).setMessage("Paste the link of a script's page on Greasy Fork, or of a script file on GitHub or another site.")
            .setPositiveButton("Next", null).setNeutralButton("Open Greasy Fork") { _, _ -> try { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://greasyfork.org/en/scripts/by-site/torn.com"))) } catch (e: android.content.ActivityNotFoundException) { say("No browser found.") } }
            .setNegativeButton("Cancel", null).show()
        d.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener { b -> work(b as Button, "Loading…", { AddedScripts.look(f.text.toString()) }) { d.dismiss(); confirm(it, null) } }
    }

    // What the player should know before a script runs as them.
    private fun confirm(found: AddedScripts.Found, old: Script?) {
        val s = found.script; val fresh = s.connects.filter { old == null || it !in old.connects }
        val about = listOfNotNull(
            if (old == null) "Version ${s.version.ifEmpty { "unknown" }}" + (if (s.author.isEmpty()) "" else " by ${s.author}") else "Version ${old.version} to ${s.version}",
            if (fresh.isEmpty()) null else "${if (old == null) "Uses these sites" else "New sites it uses"}:\n" + fresh.joinToString("\n"),
            "Someone else made this script. It can see and do anything you can on Torn's pages, and some scripts break Torn's rules, such as ones that press buttons for you. Only add scripts you trust.")
        AlertDialog.Builder(this).setTitle(s.name).setMessage(about.joinToString("\n\n")).setNegativeButton("Cancel", null)
            .setPositiveButton(if (old == null) "Add" else "Update") { _, _ ->
                val b = col.getChildAt(1) as Button
                work(b, "Installing…", { AddedScripts.install(this, found) }) { say("${s.name} is ${if (old == null) "added" else "updated"}."); draw() }
            }.show()
    }

    private fun details(i: AddedScripts.Item) {
        val s = i.script; val box = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(20), dp(8), dp(20), dp(8)) }
        val d = AlertDialog.Builder(this).setTitle(s.name).setView(ScrollView(this).apply { addView(box) }).setNegativeButton("Close", null).create()
        box.addView(text(listOfNotNull("Version ${s.version}", s.author.ifEmpty { null }?.let { "By $it" }, "From ${i.url}", if (s.connects.isEmpty()) null else "Uses ${s.connects.joinToString(", ")}", if (s.ownKey.isEmpty()) "Uses your Torn key the safe way: the script never sees it." else "Has a Torn key of its own.").joinToString("\n"), 14f, DIM))
        fun b(t: String, main: Boolean = false, tap: (Button) -> Unit) = box.addView(action(t, main, tap), LinearLayout.LayoutParams(-1, dp(52)).apply { topMargin = dp(8) })
        if (i.hasUpdate) b("Update to ${i.latest}", true) { v -> work(v, "Loading…", { AddedScripts.look(i.url) }) { d.dismiss(); confirm(it, s) } }
        b("Torn key for this script") { d.dismiss(); ownKey(i) }
        b("Remove") { AlertDialog.Builder(this).setMessage("Remove ${s.name}?").setNegativeButton("Cancel", null).setPositiveButton("Remove") { _, _ -> AddedScripts.remove(this, i.id); d.dismiss(); draw() }.show() }
        d.show()
    }

    private fun ownKey(i: AddedScripts.Item) {
        val f = EditText(this).apply { hint = "16-character Torn API key"; inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD }
        fun save(k: String) { TornKey.save(this, k, AddedScripts.slot(i.id)); AddedScripts.changed(this); draw() }
        val d = AlertDialog.Builder(this).setTitle("Torn key for ${i.script.name}").setView(f)
            .setMessage("Most scripts work without this: Wingman adds your key for them. If this one says the key is wrong, give it a key of its own here. The script can then see that key, so make a separate one in Torn's settings with the lowest access the script needs.")
            .setPositiveButton("Save", null).setNeutralButton("Use the safe way") { _, _ -> save("") }.setNegativeButton("Cancel", null).show()
        d.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener { val k = f.text.toString().trim(); if (!TornKey.SHAPE.matches(k)) f.error = "A Torn key has 16 letters and numbers" else { save(k); d.dismiss() } }
    }
}
