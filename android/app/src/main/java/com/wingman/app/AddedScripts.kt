package com.wingman.app

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

// Scripts the player added from a link (Greasy Fork, GitHub, any https address). Kept on the phone; a new version is only installed when the player says so.
object AddedScripts {
    class Item(val id: String, val url: String, val latest: String, val script: Script) { val hasUpdate get() = latest.isNotEmpty() && newer(latest, script.version) }
    class Found(val url: String, val script: Script)
    class Problem(message: String) : Exception(message)

    private const val LIST = "added_scripts"
    private fun dir(c: Context) = File(c.filesDir, "scripts").apply { mkdirs() }
    private fun list(c: Context) = Prefs.get(c, LIST).ifEmpty { "[]" }.let(::JSONArray).let { a -> List(a.length()) { a.getJSONObject(it) } }
    private fun store(c: Context, l: List<JSONObject>) { Prefs.put(c, LIST, JSONArray(l).toString()); changed(c) }
    fun changed(c: Context) = Prefs.put(c, "scripts_changed", "${System.nanoTime()}") // the Torn screen reloads when it sees a new value

    fun all(c: Context) = list(c).mapNotNull { o ->
        val id = o.getString("id"); val f = File(dir(c), "$id.js"); val lib = File(dir(c), "$id.lib.js")
        if (!f.exists()) null else Item(id, o.getString("url"), o.optString("latest"), Script("added_$id", f.readText(), id, if (lib.exists()) lib.readText() else "", TornKey.get(c, slot(id))))
    }
    fun slot(id: String) = "script_key_$id"

    // A page link turned into the address of the script itself.
    fun codeUrl(link: String): String? {
        val l = link.trim()
        Regex("""^https://(?:www\.|update\.)?(greasyfork|sleazyfork)\.org/(?:[A-Za-z-]+/)?scripts/(\d+)\b.*$""").find(l)?.let { return "https://update.${it.groupValues[1]}.org/scripts/${it.groupValues[2]}/script.user.js" }
        Regex("""^https://github\.com/([^/]+/[^/]+)/(?:blob|raw)/([^?#]+).*$""").find(l)?.let { return "https://raw.githubusercontent.com/${it.groupValues[1]}/${it.groupValues[2]}" }
        return l.takeIf { Script.hostOf(it) != null }
    }

    // True when version a is newer than b: 1.10 beats 1.9, and 2.0 beats 2.0-beta.
    fun newer(a: String, b: String): Boolean {
        fun nums(v: String) = v.substringBefore('-').split('.').map { it.filter(Char::isDigit).toBigIntegerOrNull() ?: java.math.BigInteger.ZERO }
        val x = nums(a); val y = nums(b)
        for (i in 0 until maxOf(x.size, y.size)) { val d = (x.getOrNull(i) ?: java.math.BigInteger.ZERO).compareTo(y.getOrNull(i) ?: java.math.BigInteger.ZERO); if (d != 0) return d > 0 }
        val p = a.substringAfter('-', ""); val q = b.substringAfter('-', "")
        return if (p.isEmpty() || q.isEmpty()) p.isEmpty() && q.isNotEmpty() else p > q
    }

    private fun download(url: String): String {
        val h = URL(url).openConnection() as HttpURLConnection
        h.connectTimeout = 15000; h.readTimeout = 30000; h.setRequestProperty("User-Agent", "Wingman/${BuildConfig.VERSION_NAME} (Android)")
        if (h.responseCode != 200) throw Problem(if (h.responseCode == 404) "There is no script at that link." else "That site answered with error ${h.responseCode}. Try again later.")
        val out = java.io.ByteArrayOutputStream(); val part = ByteArray(64 * 1024)
        h.inputStream.use { s -> while (true) { val n = s.read(part); if (n < 0) break; out.write(part, 0, n); if (out.size() > 5_000_000) throw Problem("That script is too large.") } }
        return out.toString("UTF-8")
    }

    fun check(text: String, url: String): Found {
        if (!text.contains("==UserScript==") || !text.contains("==/UserScript==")) throw Problem("That link is not a script. Copy the link of the script's own page.")
        val s = Script("", text)
        if (s.matches.none { it.contains("torn", true) || it.startsWith("*") || it.startsWith("http*") || it.startsWith("https://*/") }) throw Problem("${s.name} is not made for Torn.")
        return Found(url, s)
    }
    fun look(link: String): Found { val u = codeUrl(link) ?: throw Problem("Paste a link that starts with https://"); return check(download(u), u) }

    fun install(c: Context, f: Found) {
        val lib = f.script.all("require").joinToString("\n;\n") { u -> if (Script.hostOf(u) == null) throw Problem("This script needs a file Wingman can't load: $u") else download(u) }
        val old = list(c); val same = old.find { it.getString("url") == f.url }
        val id = same?.getString("id") ?: java.util.UUID.randomUUID().toString().take(8)
        File(dir(c), "$id.lib.js").let { if (lib.isEmpty()) it.delete() else it.writeText(lib) }
        File(dir(c), "$id.tmp").apply { writeText(f.script.source) }.renameTo(File(dir(c), "$id.js"))
        store(c, old.filter { it !== same } + JSONObject().put("id", id).put("url", f.url))
    }

    fun remove(c: Context, id: String) {
        File(dir(c), "$id.js").delete(); File(dir(c), "$id.lib.js").delete(); TornKey.save(c, "", slot(id)); Prefs.put(c, "script_off_added_$id", "")
        store(c, list(c).filter { it.getString("id") != id })
    }

    // Asks each script's site for its newest version number. Returns how many have an update; -1 when no site could be reached.
    fun checkUpdates(c: Context): Int {
        var reached = false
        val found = all(c).associate { i ->
            i.id to try {
                val from = if (Regex("^https://update\\.(greasy|sleazy)fork\\.org/").containsMatchIn(i.url)) i.url.replace(".user.js", ".meta.js") else i.url
                Script("", download(from)).version.also { reached = true }
            } catch (e: IOException) { i.latest } catch (e: Problem) { reached = true; i.latest }
        }
        Prefs.put(c, LIST, JSONArray(list(c).onEach { o -> found[o.getString("id")]?.let { o.put("latest", it) } }).toString())
        if (reached) Prefs.put(c, "scripts_checked", "${System.currentTimeMillis()}")
        return if (!reached && found.isNotEmpty()) -1 else updates(c)
    }
    fun updates(c: Context) = all(c).count { it.hasUpdate }
    fun checkDue(c: Context) = list(c).isNotEmpty() && System.currentTimeMillis() - (Prefs.get(c, "scripts_checked").toLongOrNull() ?: 0) > 12 * 3600_000L

    // Sites the player allowed: to read from, and to send the Torn key to. What an installed script lists itself (@connect) was shown before installing.
    private fun saved(c: Context, k: String) = Prefs.get(c, k).split("\n").filter { it.isNotEmpty() }.toSet()
    fun readHosts(c: Context) = saved(c, "hosts_read") + all(c).filter { Script.isOn(c, it.script) }.flatMap { it.script.connects }
    fun keyHosts(c: Context) = saved(c, "hosts_key")
    fun allow(c: Context, host: String, withKey: Boolean) { for (k in if (withKey) listOf("hosts_read", "hosts_key") else listOf("hosts_read")) Prefs.put(c, k, (saved(c, k) + host).joinToString("\n")) }
    fun forgetHosts(c: Context) { Prefs.put(c, "hosts_read", ""); Prefs.put(c, "hosts_key", "") }
}
