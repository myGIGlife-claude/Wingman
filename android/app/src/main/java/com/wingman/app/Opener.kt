package com.wingman.app

import android.content.Context
import android.content.Intent
import android.net.Uri

// Opens a Torn page for the player: in our own Torn screen, or (switch in its Menu) in Torn PDA, then PDA's main screen, then the browser.
object Opener {
    private const val PDA = "com.manuito.tornpda"

    fun here(c: Context) = Prefs.get(c, "open_in_pda") != "1"

    fun open(c: Context, url: String) {
        // Torn retired loader.php in favor of page.php; saved shortcuts and older alerts can still hold the old address.
        val view = Intent(Intent.ACTION_VIEW, Uri.parse(url.replace("torn.com/loader.php?", "torn.com/page.php?"))).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        val tryList = listOf(
            Intent(view).setClass(c, TornActivity::class.java).takeIf { here(c) && TornActivity.isTorn(view.data!!) },
            Intent(view).setPackage(PDA),
            c.packageManager.getLaunchIntentForPackage(PDA),
            view,
        )
        for (i in tryList) {
            if (i == null) continue
            try { c.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); return } catch (e: Exception) { /* next */ }
        }
    }
}
