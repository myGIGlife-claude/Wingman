package com.wingman.app

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

// The Wingman userscripts, packed into the app from /userscript and run on Torn's pages by TornActivity.
class Script(val file: String, val name: String, val matches: List<String>, val atStart: Boolean, val source: String) {
    // The script as Torn's page gets it: only in the main page, only on its own pages, at its own time.
    fun wrapped() = """(function(){if(window.top!==window)return;
if(!${JSONArray(matches.map(::toRegex))}.some(function(m){return new RegExp(m).test(location.href)}))return;
function run(){if(window._cf_chl_opt)return; // Cloudflare's "are you human" page: leave it alone
${source.replace(PLACEHOLDER, STAND_IN)}
}
${if (atStart) "run();" else "if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',run);else run();"}
})();"""

    companion object {
        private const val PLACEHOLDER = "###PDA-APIKEY###"
        // Pages only ever see this stand-in. TornActivity swaps in the real key on the way out, so nothing on the page can read it.
        const val STAND_IN = "WingmanAppKey000"

        fun toRegex(glob: String) = "^" + glob.split("*").joinToString(".*") { it.replace(Regex("[.?+^$|(){}\\[\\]\\\\]")) { m -> "\\" + m.value } } + "$"

        fun parse(file: String, source: String): Script {
            fun all(k: String) = Regex("""^// @$k\s+(.+?)\s*$""", RegexOption.MULTILINE).findAll(source).map { it.groupValues[1] }.toList()
            return Script(file, all("name").firstOrNull() ?: file, all("match"), all("run-at").firstOrNull() == "document-start", source)
        }

        fun all(c: Context) = c.assets.list("")!!.filter { it.endsWith(".user.js") }.sorted().map { f -> parse(f, c.assets.open(f).bufferedReader().use { it.readText() }) }
        fun isOn(c: Context, s: Script) = Prefs.get(c, "script_off_" + s.file) != "1"
        fun setOn(c: Context, s: Script, on: Boolean) = Prefs.put(c, "script_off_" + s.file, if (on) "" else "1")

        // Where scripts may read from, and which of those may get the player's key.
        private val HOSTS = setOf("api.torn.com", "ffscouter.com", "weav3r.dev", "yata.yt", "raw.githubusercontent.com", "docs.google.com")
        private val KEY_HOSTS = setOf("api.torn.com", "ffscouter.com")

        // The address to fetch with the real key in place, or null when scripts may not read from there.
        fun request(url: String, key: String): String? {
            val u = try { java.net.URI(url) } catch (e: Exception) { return null }
            if (u.scheme != "https" || u.host !in HOSTS || u.userInfo != null || u.port != -1) return null
            return if (u.host in KEY_HOSTS) url.replace(STAND_IN, key) else url
        }
        fun needsKey(url: String) = url.contains(STAND_IN)
        fun noKey() = JSONObject().put("error", JSONObject().put("code", 2).put("error", "add your Torn key in the app: Menu, Torn key")).toString()
    }
}
