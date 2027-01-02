package com.wingman.app

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

// A wrong line here sends a player flying when their OC is about to start, or keeps them abroad too long.
class MovesTest {
    private val now = 1_000_000L
    private fun f(vararg p: Pair<String, Any>) = JSONObject(mapOf("target" to "Japan", "item" to "Manga", "flySecs" to 9450) + p)
    private fun home(vararg p: Pair<String, Any>) = f("phase" to "home", *p)
    private fun abroad(vararg p: Pair<String, Any>) = f("phase" to "abroad", "where" to "Japan", *p)

    @Test fun flyCountsDownToTheLockAndThenTurnsIntoStay() {
        val facts = home("next" to "fly", "flyOkUntil" to now + 100, "ocReadyAt" to now + 30_000)
        assertEquals("Fly to Japan", Moves.now(facts, now).title); assertEquals(now + 100, Moves.now(facts, now).until)
        val late = Moves.now(facts, now + 101)
        assertEquals("Stay in Torn", late.title); assertEquals(now + 30_000, late.until)
    }

    @Test fun ocReadyBeatsEverythingAtHome() {
        assertEquals("Your OC is ready", Moves.now(home("next" to "gym", "ocNow" to true), now).title)
        assertEquals("Your OC is ready", Moves.now(home("next" to "fly", "ocReadyAt" to now - 1), now).title) // the server has not said so yet
    }

    @Test fun abroadBuysThenLeavesInTime() {
        val stock = JSONObject().put("qty", 50).put("cost", 10)
        val buy = Moves.now(abroad("leaveBy" to now + 2000, "buyMax" to 29, "stock" to stock), now)
        assertEquals("Buy 29 Manga", buy.title); assertTrue(buy.askBought)
        assertEquals("Fly home now", Moves.now(abroad("leaveBy" to now + 600, "buyMax" to 29, "stock" to stock), now).title)
        val late = Moves.now(abroad("leaveBy" to now, "buyMax" to 29, "stock" to stock), now)
        assertEquals("NOW", late.word); assertNull(late.until)
        assertEquals("Fly home", Moves.now(abroad("leaveBy" to now + 2000, "bought" to true), now).title)
    }

    @Test fun abroadWithoutStock() {
        assertEquals("Wait for Manga", Moves.now(abroad("stock" to JSONObject().put("qty", 0)), now).title)
        assertEquals("Check the shelf for Manga", Moves.now(abroad(), now).title) // no report is not the same as sold out
        assertEquals("Not enough cash for Manga", Moves.now(abroad("buyMax" to 0, "buyWhy" to "cash", "stock" to JSONObject().put("qty", 5)), now).title)
    }

    @Test fun stepsAtHomeWithAndWithoutAnOc() {
        val a = Moves.now(home("next" to "xanax"), now)
        assertEquals("Take a Xanax", a.title); assertNull(a.until); assertEquals(Moves.ITEMS, a.url)
        assertEquals(now + 50, Moves.now(home("next" to "gym", "flyOkUntil" to now + 50, "ocReadyAt" to now + 9000), now).until)
        assertEquals(now + 9000, Moves.now(home("next" to "gym", "flyOkUntil" to now - 50, "ocReadyAt" to now + 9000), now).until)
    }

    @Test fun withoutAnItemNothingIsSaidAboutTrips() {
        val m = Moves.now(home("item" to "", "next" to "gym", "flyOkUntil" to now + 50, "ocReadyAt" to now + 9000), now)
        assertEquals("Your OC starts in", m.label); assertEquals(now + 9000, m.until); assertFalse(m.why.contains("Japan"))
        assertEquals("All caught up", Moves.now(home("item" to "", "flyOkUntil" to now - 50, "ocReadyAt" to now + 9000), now).title)
    }

    @Test fun laterIsSortedAndLeavesOutThePast() {
        val l = Moves.later(home("ocReadyAt" to now + 500, "energy" to JSONObject().put("fullAt", now + 100), "nerve" to JSONObject().put("fullAt", now - 1), "cooldowns" to JSONObject().put("drug", now + 300).put("booster", JSONObject.NULL)), now)
        assertEquals(listOf("Energy full", "Xanax ready", "OC starts"), l.map { it.title })
        assertEquals("Energy full in", Moves.now(home("energy" to JSONObject().put("fullAt", now + 100)), now).label)
    }

    @Test fun aMoveNeverHasBothATimeAndAWordAndNeverNeither() {
        for (p in listOf("home", "abroad", "traveling", "hospital", "jail", "")) for (oc in listOf(null, now + 9000)) for (next in listOf(null, "fly", "gym")) {
            val m = Moves.now(f("phase" to p).apply { if (oc != null) { put("ocReadyAt", oc); put("leaveBy", oc) }; if (next != null) put("next", next) }, now)
            if (p != "abroad" && p != "traveling") assertTrue("$p $oc $next", (m.until != null) != m.word.isNotEmpty())
            assertFalse("$p $oc $next", m.until != null && m.word.isNotEmpty())
        }
    }

    @Test fun severalTripsAreCountedAndTheLastOneGetsTheClock() {
        val stay = 3 * 3600L; val trip = 2 * 9450 + stay; val oc = now + 5 * trip + 1800 // room for exactly five, with the half hour to spare
        val lock = oc - trip - 1800
        fun at(t: Long, next: String) = Moves.now(home("next" to next, "flyOkUntil" to lock, "ocReadyAt" to oc), t, stay)
        val gym = at(now, "gym"); assertEquals("5 round trips to Japan fit before your OC. It starts in", gym.label); assertEquals(oc, gym.until)
        assertEquals("Train in the gym. 5 Japan trips, OC in", gym.short); assertEquals(Moves.GYM, gym.url)
        assertTrue(at(now + 1, "gym").label.startsWith("4 ")) // one second too late for five: only whole trips count
        val fly = at(now, "fly"); assertEquals("Fly to Japan. 5 round trips, OC in", fly.short); assertEquals(Moves.TRAVEL, fly.url)
        assertTrue(at(lock - trip, "fly").label.startsWith("2 "))
        assertEquals(lock, at(lock - trip + 1, "fly").until); assertEquals(0, Moves.trips(lock, 9450, stay, lock + 1)); assertEquals(0, Moves.trips(lock, 0, stay, now))
    }

    @Test fun aFarTimeNamesItsDay() {
        val old = java.util.TimeZone.getDefault(); java.util.TimeZone.setDefault(java.util.TimeZone.getTimeZone("UTC"))
        try {
            val noon = 1798891200L // Saturday, January 2, 2027, 12:00 UTC
            assertNull(Tiles.dayOf(noon + 11 * 3600, noon)); assertNull(Tiles.dayOf(noon - 11 * 3600, noon))
            assertNull(Tiles.dayOf(noon + 9 * 3600 + 7 * 3600, noon + 9 * 3600)) // 4 AM seen at 9 PM: the clock alone is clear
            assertEquals("Tue", Tiles.dayOf(noon + 3 * 86400, noon)); assertEquals("Jan 9", Tiles.dayOf(noon + 7 * 86400, noon))
            assertTrue(Moves.now(home("next" to "fly", "ocReadyAt" to noon + 3 * 86400), noon).why.contains("Your OC starts Tue at 12:00 PM."))
        } finally { java.util.TimeZone.setDefault(old) }
    }

    @Test fun theAttackListIsReadAndHospitalEndsOnTime() {
        val json = """{"matches":[{"id":1,"name":"Ann","level":9,"until":null,"lastAction":${now - 7200},"ff":1.5,"bs":"2.1m"}],"hosp":[{"id":2,"name":"Bo","level":8,"until":${now + 60},"lastAction":${now - 7200},"ff":null}]}"""
        assertEquals(listOf(Foe(1, "Ann", "Level 9, stats ~2.1m, offline 2h 00m", 1.5, null)), Foes.read(json, false, now))
        assertEquals(now + 60, Foes.read(json, true, now)!![0].outAt); assertNull(Foes.read(json, true, now + 60)!![0].outAt)
        assertNull(Foes.read("""{"matches":[]}""", true, now)); assertNull(Foes.read("", false, now))
    }

    @Test fun theInboxKeepsTheNewestFifty() {
        var s = ""; for (i in 1..52L) s = Inbox.added(s, Inbox.Note("a$i", "", i))
        val l = Inbox.read(s); assertEquals(50, l.size); assertEquals("a52", l[0].text); assertEquals("a3", l.last().text)
        assertTrue(Inbox.read("").isEmpty()); assertTrue(Inbox.read("broken").isEmpty())
    }

    @Test fun countdownFormat() {
        assertEquals("1:04:09", Moves.countdown(3849)); assertEquals("4:09", Moves.countdown(249)); assertEquals("0:00", Moves.countdown(-5))
    }

    @Test fun aTripNeedsThreeHoursAbroadAndHalfAnHourToSpare() {
        fun lock(server: Long) = Model.parse("""{"primary":{},"facts":{"ocReadyAt":100000,"flySecs":9000,"flyOkUntil":$server,"flyBufferSecs":5400}}""")!!.facts!!
        assertEquals(100000L - 18000 - 12600, lock(90000).getLong("flyOkUntil"))
        assertEquals(12600L, lock(90000).getLong("flyBufferSecs"))
        assertEquals(50000L, lock(50000).getLong("flyOkUntil")) // a stricter setting of the player's own stays
        Model.staySecs = 1800
        try { assertEquals(100000L - 18000 - 3600, lock(90000).getLong("flyOkUntil")) } finally { Model.staySecs = 3 * 3600L }
    }

    @Test fun abroadCountsTheStayUnlessTheOcComesFirst() {
        val stay = 5 * 3600L; val landed = "landedAt" to now - 100; val end = now - 100 + stay
        fun at(t: Long, vararg p: Pair<String, Any>) = Moves.now(abroad(landed, *p), t, stay)
        val free = at(now); assertEquals(end, free.until); assertEquals("Time left in Japan", free.short)
        val both = at(now, "leaveBy" to end + 50); assertEquals(end, both.until); assertTrue(both.why, both.why.contains("For your OC, leave by"))
        val oc = at(now, "leaveBy" to end - 50); assertEquals(end - 50, oc.until); assertEquals("Fly home for your OC in", oc.short); assertTrue(oc.why, oc.why.contains("before your 5 hours"))
        assertEquals(end, at(now, "bought" to true, "leaveBy" to end + 9000).until)
        val up = at(end, "leaveBy" to end + 9000); assertEquals("Time to fly home", up.title); assertEquals(end + 9000, up.until)
        assertEquals("GO", at(end).word); assertNull(at(end).until)
        assertEquals("Fly home now", at(now, "leaveBy" to now + 600).title) // the OC warning beats the stay
    }

    @Test fun theLandingTimeIsKeptFromTheFlight() {
        fun m(f: String) = """{"primary":{},"facts":{$f}}"""
        fun landed(new: String, old: String) = Model.parse(Model.withLanding(m(new), old))!!.facts!!.optLong("landedAt")
        val here = """"phase":"abroad","departedAt":1000,"flySecs":900"""
        assertEquals(2000L, landed(here, m(""""phase":"traveling","outbound":true,"landAt":2000""")))
        assertEquals(2000L, landed(here, m(""""phase":"abroad","landedAt":2000""")))
        assertEquals(1900L, landed(here, "")); assertEquals(1900L, landed(here, m(""""phase":"home"""")))
        assertEquals(1900L, landed(here, m(""""phase":"abroad","landedAt":500"""))) // from an older trip
        assertEquals(0L, landed(""""phase":"abroad","departedAt":null""", "")); assertEquals(0L, landed(""""phase":"home"""", m(""""phase":"abroad","landedAt":2000""")))
    }
}
