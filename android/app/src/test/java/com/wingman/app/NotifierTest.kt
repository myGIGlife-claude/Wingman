package com.wingman.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Test

class NotifierTest {
    @Test fun everyPageHasItsOwnTap() {
        val travel = "https://www.torn.com/page.php?sid=travel"
        assertNotEquals(Notifier.tapCode("https://www.torn.com/gym.php", 0), Notifier.tapCode(travel, 0))
        assertNotEquals("the locked Fly button is not a plain travel link", Notifier.tapCode(travel, 0), Notifier.tapCode(travel, 1_800_000_000))
        assertEquals("a new lock time updates the same button", Notifier.tapCode(travel, 1_800_000_000), Notifier.tapCode(travel, 1_800_000_060))
    }
}
