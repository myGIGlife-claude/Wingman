package com.wingman.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class HotkeysTest {
    private val a = Hotkey("A", "a.php"); private val b = Hotkey("B, \"b\"", "b.php?x=1#/tab=2")

    @Test fun savedButtonsComeBackTheSame() {
        assertEquals(listOf(a, b), Hotkeys.read(Hotkeys.write(listOf(a, b))))
        assertEquals(Hotkeys.START, Hotkeys.read(""))
        assertEquals(Hotkeys.START, Hotkeys.read("broken"))
        assertEquals(emptyList<Hotkey>(), Hotkeys.read(Hotkeys.write(emptyList())))
    }

    @Test fun onlyTornPagesCanBeSavedAndWithoutTheOneTimeNumber() {
        assertEquals("factions.php?step=your#/tab=crimes", Hotkeys.path("https://www.torn.com/factions.php?step=your&rfcv=12ab#/tab=crimes"))
        assertEquals("item.php", Hotkeys.path("https://www.torn.com/item.php?rfcv=12ab"))
        assertEquals("item.php?a=1", Hotkeys.path("https://www.torn.com/item.php?rfcv=12ab&a=1"))
        assertEquals("index.php", Hotkeys.path("https://www.torn.com/"))
        assertNull(Hotkeys.path("https://www.torn.com.evil.example/item.php"))
        assertNull(Hotkeys.path(null))
    }

    @Test fun theClosestButtonLightsUp() {
        val keys = listOf("factions.php?step=your", "factions.php?step=your#/tab=crimes", "gym.php")
        assertEquals(keys[1], Hotkeys.match(keys, "https://www.torn.com/factions.php?step=your#/tab=crimes"))
        assertEquals(keys[0], Hotkeys.match(keys, "https://www.torn.com/factions.php?step=your#/tab=info"))
        assertNull(Hotkeys.match(keys, "https://www.torn.com/jailview.php"))
    }

    @Test fun movingStopsAtTheEnds() {
        assertEquals(listOf(b, a), Hotkeys.move(listOf(a, b), 0, 1))
        assertEquals(listOf(a, b), Hotkeys.move(listOf(a, b), 1, 1))
    }
}
