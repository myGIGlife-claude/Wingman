package com.wingman.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

class ScriptsTest {
    private val key = "abcdefgh12345678"
    private val ask = "https://api.torn.com/v2/user?key=${Script.STAND_IN}"

    @Test fun theKeyGoesOnlyToTornAndFFScouter() {
        assertEquals("https://api.torn.com/v2/user?key=$key", Script.request(ask, key))
        assertEquals("https://ffscouter.com/x?key=$key", Script.request("https://ffscouter.com/x?key=${Script.STAND_IN}", key))
        assertFalse(Script.request("https://weav3r.dev/x?key=${Script.STAND_IN}", key)!!.contains(key))
    }

    @Test fun otherAddressesAreRefused() {
        for (u in listOf("http://api.torn.com/v2/user", "https://evil.example/?key=${Script.STAND_IN}", "https://api.torn.com.evil.example/", "https://api.torn.com@evil.example/", "https://api.torn.com:8443/", "https://www.torn.com/gym.php", "file:///data/x", "nonsense"))
            assertNull(u, Script.request(u, key))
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
            val s = Script.parse(f.name, f.readText())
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
