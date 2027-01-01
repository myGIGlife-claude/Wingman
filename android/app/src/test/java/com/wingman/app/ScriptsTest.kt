package com.wingman.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

class ScriptsTest {
    @Test fun theKeyGoesOnlyToTornFFScouterAndSitesThePlayerAllowed() {
        for (h in listOf("api.torn.com", "ffscouter.com")) assertTrue(h, Script.mayHaveKey(h))
        for (h in listOf("weav3r.dev", "evil.example", "x.ffscouter.com")) assertFalse(h, Script.mayHaveKey(h))
        assertTrue(Script.mayHaveKey("tornstats.com", setOf("tornstats.com")))
        assertFalse("allowed to read is not allowed to have the key", Script.mayRead("x.evil.example") || Script.mayHaveKey("sub.tornstats.com", setOf("tornstats.com")))
        assertTrue(Script.mayRead("www.tornstats.com", setOf("tornstats.com")))
        assertFalse(Script.mayRead("eviltornstats.com", setOf("tornstats.com")))
    }

    @Test fun someAddressesAreNeverRead() {
        for (u in listOf("http://api.torn.com/v2/user", "https://api.torn.com@evil.example/", "https://api.torn.com:8443/", "https://www.torn.com/gym.php", "https://torn.com/x", "https://192.168.1.1/", "https://localhost/", "file:///data/x", "nonsense"))
            assertNull(u, Script.hostOf(u))
        assertEquals("api.torn.com.evil.example", Script.hostOf("https://api.torn.com.evil.example/"))
    }

    @Test fun linksBecomeScriptAddresses() {
        val gf = "https://update.greasyfork.org/scripts/566464/script.user.js"
        for (l in listOf("https://greasyfork.org/en/scripts/566464-torn-addiction-watch", " https://greasyfork.org/scripts/566464 ", "https://greasyfork.org/en/scripts/566464-x/code", "https://update.greasyfork.org/scripts/566464/Torn%20x.user.js")) assertEquals(l, gf, AddedScripts.codeUrl(l))
        assertEquals("https://raw.githubusercontent.com/a/b/main/x.user.js", AddedScripts.codeUrl("https://github.com/a/b/blob/main/x.user.js"))
        for (l in listOf("http://x.example/a.user.js", "hello", "", "https://www.torn.com/index.php")) assertNull(l, AddedScripts.codeUrl(l))
    }

    @Test fun newerVersions() {
        for ((a, b) in listOf("1.10" to "1.9", "2" to "1.9.9", "1.0.1" to "1.0", "2.0" to "2.0-beta", "2026.12.31.1" to "2026.12.31", "v3" to "2")) { assertTrue("$a > $b", AddedScripts.newer(a, b)); assertFalse("$b > $a", AddedScripts.newer(b, a)) }
        assertFalse(AddedScripts.newer("1.0", "1.0.0")); assertFalse(AddedScripts.newer("", "1"))
    }

    @Test fun addedScriptsAreCheckedAndWrapped() {
        fun js(match: String, body: String = "") = "// ==UserScript==\n// @name  A \"b\"\n// @version 1.2\n// @match $match\n// @exclude https://www.torn.com/gym.php*\n// @connect tornstats.com\n// @connect *\n// ==/UserScript==\n$body\n// @connect evil.example"
        val s = AddedScripts.check(js("https://*.torn.com/*", "const GM_addStyle=1;k='###PDA-APIKEY###'"), "u").script
        assertEquals("1.2", s.version); assertEquals(listOf("tornstats.com"), s.connects)
        assertTrue(Script("f", s.source, "id1").wrapped().contains("k='${Script.STAND_IN}'"))
        assertTrue(Script("f", s.source, "id1", "", "abcdefgh12345678").wrapped().contains("k='abcdefgh12345678'"))
        for (bad in listOf("<html>", js("https://www.example.com/*"))) try { AddedScripts.check(bad, "u"); org.junit.Assert.fail(bad) } catch (e: AddedScripts.Problem) { /* right */ }
    }

    @Test fun matchRulesFollowTheHeader() {
        fun hit(glob: String, url: String) = Regex(Script.toRegex(glob)).containsMatchIn(url)
        assertTrue(hit("https://www.torn.com/page.php?sid=crimes*", "https://www.torn.com/page.php?sid=crimes#/pickpocketing"))
        assertFalse(hit("https://www.torn.com/page.php?sid=crimes*", "https://www.torn.com/page.php?sid=travel"))
        assertFalse(hit("https://www.torn.com/gym.php*", "https://www.torn.com/gymXphp"))
    }

    @Test fun everyScriptIsReadableAndGetsNoRealKeyPlaceholder() {
        val files = File("../../userscript").listFiles()!!.filter { it.name.endsWith(".user.js") }
        assertTrue(files.size >= 8)
        for (f in files) {
            val s = Script(f.name, f.readText())
            assertTrue(f.name, s.matches.isNotEmpty() && s.name.startsWith("Wingman"))
            assertFalse(f.name, s.wrapped().contains("###PDA-APIKEY###"))
        }
    }

    @Test fun screenshotsSkipPagesThatCanShowAPasswordOrKey() {
        for (u in listOf("https://www.torn.com/login", "https://www.torn.com/preferences.php#tab=api", "https://www.torn.com/authenticate.php", "https://www.torn.com/api.html", "https://evil.example/", "about:blank")) assertNull(u, Shots.name(u))
        assertEquals("index", Shots.name("https://www.torn.com/"))
        assertEquals("page-sid-crimes-pickpocketing", Shots.name("https://www.torn.com/page.php?sid=crimes#/pickpocketing"))
        assertEquals("profiles-XID", Shots.name("https://www.torn.com/profiles.php?XID=2759359"))
    }
}
