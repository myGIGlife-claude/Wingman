package com.wingman.app

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

// A userscript for Torn's pages, run by TornActivity. Wingman's own are packed into the app from /userscript; the player can add others (AddedScripts).
// id: empty for Wingman's own. lib: the libraries it asked for (@require). ownKey: a Torn key the player gave to this script alone.
class Script(val file: String, val source: String, val id: String = "", val lib: String = "", val ownKey: String = "") {
    private val header = source.substringAfter("==UserScript==", "").substringBefore("==/UserScript==")
    fun all(k: String) = Regex("""^\s*//\s*@$k[ \t]+(.+?)\s*$""", RegexOption.MULTILINE).findAll(header).map { it.groupValues[1] }.toList()
    private fun one(k: String) = all(k).firstOrNull().orEmpty()
    val name = one("name").ifEmpty { file }
    val version = one("version")
    val author = one("author")
    val matches = all("match") + all("include")
    val atStart = one("run-at") == "document-start"
    val connects = all("connect").map { it.lowercase() }.filter { Regex("[a-z0-9-]+(\\.[a-z0-9-]+)+").matches(it) }.distinct()

    // The script as Torn's page gets it: only in the main page, only on its own pages, at its own time.
    fun wrapped() = """(function(){if(window.top!==window)return;
function hit(l){return l.some(function(m){return new RegExp(m).test(location.href)})}
if(!hit(${JSONArray(matches.map(::toRegex))})||hit(${JSONArray(all("exclude").map(::toRegex))}))return;
function run(){if(window._cf_chl_opt)return; // Cloudflare's "are you human" page: leave it alone
${if (id.isEmpty()) source.replace(PLACEHOLDER, STAND_IN) else guest()}
}
${if (atStart) "run();" else "if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',run);else run();"}
})();"""

    // An added script also gets the usual GM functions, and its libraries. Torn's own jQuery is put back after a library replaced it.
    private fun guest(): String {
        val jq = lib.contains("jQuery")
        return """if(!window.WingmanGM)return;
var WMG=window.WingmanGM(${JSONObject.quote(id)},${JSONObject().put("name", name).put("version", version).put("author", author)}),GM=WMG.GM,unsafeWindow=window,GM_info=GM.info,GM_getValue=WMG.getValue,GM_setValue=WMG.setValue,GM_deleteValue=WMG.deleteValue,GM_listValues=WMG.listValues,GM_getValues=WMG.getValues,GM_setValues=WMG.setValues,GM_deleteValues=WMG.deleteValues,GM_addStyle=WMG.addStyle,GM_setClipboard=WMG.setClipboard,GM_notification=WMG.notification,GM_openInTab=WMG.openInTab,GM_xmlhttpRequest=WMG.request,GM_registerMenuCommand=WMG.nothing,GM_unregisterMenuCommand=WMG.nothing,GM_log=console.log;
${if (jq) "var WMJ=window.jQuery,WMD=window.$;" else ""}
$lib
${if (jq) "var jQuery=window.jQuery,$=window.$;if(WMJ){window.jQuery=WMJ;window.$=WMD;}" else ""}
(function(){
${source.replace(PLACEHOLDER, ownKey.ifEmpty { STAND_IN })}
})();"""
    }

    companion object {
        private const val PLACEHOLDER = "###PDA-APIKEY###"
        // Pages only ever see this stand-in. TornActivity swaps in the real key on the way out, so nothing on the page can read it.
        const val STAND_IN = "WingmanAppKey000"

        fun toRegex(glob: String) = if (glob.length > 2 && glob.startsWith("/") && glob.endsWith("/")) glob.substring(1, glob.length - 1)
            else "^" + glob.split("*").joinToString(".*") { it.replace(Regex("[.?+^$|(){}\\[\\]\\\\]")) { m -> "\\" + m.value } } + "$"

        fun own(c: Context) = c.assets.list("")!!.filter { it.endsWith(".user.js") }.sorted().map { f -> Script(f, c.assets.open(f).bufferedReader().use { it.readText() }) }
        fun isOn(c: Context, s: Script) = Prefs.get(c, "script_off_" + s.file) != "1"
        fun setOn(c: Context, s: Script, on: Boolean) = Prefs.put(c, "script_off_" + s.file, if (on) "" else "1")

        // Where Wingman's own scripts read from, and which of those may get the player's key. The player can allow more for added scripts.
        private val HOSTS = setOf("api.torn.com", "ffscouter.com", "weav3r.dev", "yata.yt", "raw.githubusercontent.com", "docs.google.com")
        private val KEY_HOSTS = setOf("api.torn.com", "ffscouter.com")

        // The site of an address scripts could ever use, or null. Never Torn's own pages: that would be playing by itself.
        fun hostOf(url: String): String? {
            val u = try { java.net.URI(url) } catch (e: Exception) { return null }
            val h = u.host?.lowercase() ?: return null
            if (u.scheme != "https" || u.userInfo != null || u.port != -1 || !Regex("([a-z0-9-]+\\.)+[a-z][a-z0-9-]*").matches(h)) return null
            return if (h != "api.torn.com" && (h == "torn.com" || h.endsWith(".torn.com"))) null else h
        }
        private fun listed(h: String, list: Set<String>) = list.any { h == it || h.endsWith(".$it") }
        fun mayRead(host: String, allowed: Set<String> = emptySet()) = host in HOSTS || listed(host, allowed)
        fun mayHaveKey(host: String, allowed: Set<String> = emptySet()) = host in KEY_HOSTS || host in allowed

        fun noKey() = JSONObject().put("error", JSONObject().put("code", 2).put("error", "add your Torn key in the app: Menu, Torn key")).toString()
    }
}
