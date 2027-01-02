package com.wingman.app

import org.json.JSONObject

// The one thing to do now, for the Now screen and the strip above Torn's pages.
// until = the time the flip board counts down to (epoch seconds). word = shown on the board instead of a time. short = the strip's text.
data class Move(
    val title: String, val why: String, val short: String, val color: Int = AMBER, val label: String = "", val until: Long? = null,
    val word: String = "", val button: String, val url: String, val icon: Int = R.drawable.i_link_ink, val askBought: Boolean = false,
)

// Something that happens later, for the list under the board.
data class Later(val at: Long, val title: String, val sub: String, val url: String)

object Moves {
    const val TORN = "https://www.torn.com/"
    const val TRAVEL = TORN + "page.php?sid=travel"; const val ITEMS = TORN + "item.php"; const val GYM = TORN + "gym.php"
    const val CRIMES = TORN + "page.php?sid=crimes"; const val FACTION = TORN + "factions.php?step=your"; const val SHOP = TORN + "index.php"
    val SAND = 0xFFE6DEC5.toInt(); val GRAY = 0xFFA9A28D.toInt(); val RED = 0xFFFF7452.toInt()

    private fun JSONObject.l(k: String): Long? = if (has(k) && !isNull(k)) getLong(k) else null
    private fun JSONObject.s(k: String): String? = if (has(k) && !isNull(k)) getString(k).ifEmpty { null } else null

    fun now(f: JSONObject, now: Long, stay: Long = Model.staySecs): Move {
        val oc = f.l("ocReadyAt"); val item = f.s("item"); val target = f.s("target") ?: "your destination"
        val ocLine = oc?.takeIf { it > now }?.let { "Your OC starts ${Tiles.dayOf(it, now)?.let { d -> "$d " }.orEmpty()}at ${Tiles.clock(it)}." }.orEmpty()
        val stock = f.optJSONObject("stock")
        val shelf = if (item == null) "" else if (stock == null) "No stock report for $item right now."
            else "$item: ${if (stock.optInt("qty") == 0) "sold out" else "%,d in stock".format(java.util.Locale.US, stock.optInt("qty"))}${stock.l("seen")?.let { ", seen ${Tiles.dur(maxOf(0, now - it))} ago" }.orEmpty()}."
        fun and(vararg s: String) = s.filter { it.isNotEmpty() }.joinToString(" ")
        when (f.optString("phase")) {
            "traveling" -> {
                val out = f.optBoolean("outbound"); val at = f.l("landAt"); val where = if (out) f.s("where") ?: target else "Torn"
                if (at != null && at <= now) return Move("You landed in $where", "Wingman is checking what comes next.", "Landed in $where", GO, word = "GO", button = "Open Torn", url = SHOP)
                return Move(if (out) "Flying to $where" else "Flying home", if (out) shelf else ocLine, if (out) "Landing in $where" else "Landing home", label = "You land in", until = at, button = "Open flight page", url = TRAVEL, icon = R.drawable.i_fly_ink)
            }
            "abroad" -> {
                val by = f.l("leaveBy"); val where = f.s("where") ?: "a foreign country"; val n = f.optInt("buyMax", 0)
                val flight = "The flight takes ${Tiles.dur(f.optLong("flySecs"))}."
                val home = Move("Fly home now", "Later than that and you miss your OC. $flight", "Fly home now", RED, "Leave within", by, button = "Open travel page", url = TRAVEL, icon = R.drawable.i_fly_ink)
                if (by != null && now >= by) return home.copy(label = "", until = null, word = "NOW", why = "You may miss your OC. $flight")
                if (by != null && by - now <= 600) return home
                // Two clocks: the time the player wants to stay, and the last moment that still makes the OC. The one that ends first is shown.
                val stayEnd = f.l("landedAt")?.let { it + stay }; val mine = stayEnd != null && (by == null || stayEnd < by); val bought = f.optBoolean("bought")
                if (mine && now >= stayEnd!!) return Move("Time to fly home", and("Your time in $where is up (${Model.stayWords(stay)}).", flight, ocLine), if (by == null) "Your time in $where is up" else "Fly home for your OC in",
                    label = if (by == null) "" else "To make your OC, fly home within", until = by, word = if (by == null) "GO" else "", button = "Open travel page", url = TRAVEL, icon = R.drawable.i_fly_ink, askBought = item != null && !bought)
                val end = if (mine) stayEnd else by
                val label = if (mine) "You can stay in $where for" else if (by == null) "" else "To make your OC, fly home within"
                val short = if (mine) "Time left in $where" else if (by == null) "" else "Fly home for your OC in"
                val ocCheck = if (by == null) "" else if (mine) "For your OC, leave by ${Tiles.dayOf(by, now)?.let { d -> "$d " }.orEmpty()}${Tiles.clock(by)}." else if (stayEnd != null) "Your OC comes before your ${Model.stayWords(stay)} here would end." else ""
                if (bought) return Move("Fly home", and(flight, ocCheck.ifEmpty { ocLine }), short.ifEmpty { "Fly home" }, label = label, until = end, word = if (end == null) "GO" else "", button = "Open travel page", url = TRAVEL, icon = R.drawable.i_fly_ink)
                val m = Move("", and(shelf, ocCheck), short.ifEmpty { "In $where" }, label = label, until = end, button = "Open the shop", url = SHOP, icon = R.drawable.i_cart_ink, askBought = true)
                return when {
                    item == null -> m.copy(title = "You are in $where", why = and("No item picked for this trip.", flight, ocCheck), askBought = false)
                    f.s("buyWhy") == "cash" && n == 0 -> m.copy(title = "Not enough cash for $item", why = and(shelf, ocCheck))
                    stock != null && stock.optInt("qty") > 0 && n > 0 -> m.copy(title = "Buy $n $item", color = GO)
                    stock == null -> m.copy(title = "Check the shelf for $item")
                    else -> m.copy(title = "Wait for $item", why = and("Sold out. Wingman tells you when it is back.", ocCheck))
                }
            }
            "hospital" -> return out("You are in hospital", f.l("hospitalUntil"), ocLine, "Out of hospital in", now, "Open medical items", ITEMS, R.drawable.i_box_ink)
            "jail", "federal" -> return out("You are in jail", f.l("jailUntil"), ocLine, "Out of jail in", now, "Open jail page", TORN + "jailview.php", R.drawable.i_link_ink)
        }
        if (f.optBoolean("ocNow") || oc != null && oc <= now) return Move("Your OC is ready", "Stay in Torn until it starts.", "OC ready, stay in Torn", GO, word = "GO", button = "Open faction page", url = FACTION)
        val lock = f.l("flyOkUntil").takeIf { item != null } // no item picked means no trip planned
        val next = f.s("next")
        val step = when (next) {
            "xanax" -> Triple("Take a Xanax", "Your drug cooldown is over.", ITEMS to "Open items")
            "gym" -> Triple("Train in the gym", "Your energy is full.", GYM to "Open the gym")
            "crimes" -> Triple("Do your crimes", "Your nerve is full.", CRIMES to "Open crimes")
            else -> null
        }
        val canFly = !Tiles.flyBlocked(f, now)
        // With time for several trips: how many whole round trips still fit, and the time to the OC. For the last one the clock shows when to leave.
        val trips = if (canFly) trips(lock, f.optLong("flySecs"), stay, now) else 0
        if (trips > 1 && oc != null && (step != null || next == "fly")) {
            val title = step?.first ?: "Fly to $target"
            return Move(title, and(step?.second.orEmpty(), "Each round trip takes ${Tiles.dur(2 * f.optLong("flySecs") + stay)}, with ${Model.stayWords(stay)} there."), "$title. $trips ${if (step != null) "$target" else "round"} trips, OC in",
                label = "$trips round trips to $target fit before your OC. It starts in", until = oc, button = step?.third?.second ?: "Open travel page", url = step?.third?.first ?: TRAVEL, icon = if (step == null) R.drawable.i_fly_ink else R.drawable.i_link_ink)
        }
        if (step != null) return Move(step.first, and(step.second, if (canFly && lock != null) "After that, $target still fits." else ocLine), step.first + if (oc == null) "" else if (canFly && lock != null) ", then fly within" else ", OC in",
            label = if (oc == null) "" else if (canFly && lock != null) "To still make a trip, leave within" else "Your OC starts in", until = if (oc == null) null else if (canFly) lock ?: oc else oc, word = if (oc == null) "GO" else "", button = step.third.second, url = step.third.first)
        if (next == "fly" && canFly) return Move("Fly to $target", and("${Tiles.dur(f.optLong("flySecs"))} each way.", ocLine), if (lock == null) "Fly to $target" else "Fly within", label = if (lock == null) "" else "The trip fits if you leave within", until = lock, word = if (lock == null) "GO" else "", button = "Open travel page", url = TRAVEL, icon = R.drawable.i_fly_ink)
        if (oc != null && !canFly && item != null) return Move("Stay in Torn", "$target and back, with ${Model.stayWords(stay)} there, no longer fits before your OC.", "OC starts in", SAND, "Your OC starts in", oc, button = "Open faction page", url = FACTION)
        val soon = later(f, now).firstOrNull()
        return Move("All caught up", and(if (item == null) "Pick an item to buy in Wingman settings to plan trips." else "", ocLine), soon?.title ?: "All caught up", SAND, soon?.let { "${it.title} in" }.orEmpty(), soon?.at, if (soon == null) "OK" else "", "Open Torn", SHOP)
    }

    // Whole round trips back to back, each with the stay. lock = the last moment to leave for a trip that still makes the OC.
    fun trips(lock: Long?, fly: Long, stay: Long, now: Long): Int = if (lock == null || fly <= 0 || now > lock) 0 else ((lock - now) / (2 * fly + stay) + 1).toInt()

    private fun out(title: String, until: Long?, ocLine: String, short: String, now: Long, button: String, url: String, icon: Int) =
        if (until == null || until <= now) Move(title, "You should be out any moment.", title, SAND, word = "SOON", button = button, url = url, icon = icon)
        else Move(title, ocLine, short, SAND, "You get out in", until, button = button, url = url, icon = icon)

    // Everything with a known time that is still ahead, soonest first.
    fun later(f: JSONObject, now: Long): List<Later> {
        val cd = f.optJSONObject("cooldowns"); val all = mutableListOf<Later>()
        fun add(at: Long?, title: String, sub: String, url: String) { if (at != null && at > now) all += Later(at, title, sub, url) }
        fun full(k: String) = f.optJSONObject(k)?.l("fullAt")
        add(full("energy"), "Energy full", "Gym is next", GYM); add(full("nerve"), "Nerve full", "Crimes are next", CRIMES)
        add(cd?.l("drug"), "Xanax ready", "Drug cooldown ends", ITEMS); add(cd?.l("booster"), "Booster ready", "Booster cooldown ends", ITEMS); add(cd?.l("medical"), "Medical ready", "Medical cooldown ends", ITEMS)
        add(f.l("ocReadyAt"), "OC starts", f.s("ocName") ?: "Be in Torn", FACTION)
        add(f.l("hospitalUntil"), "Out of hospital", "", ITEMS); add(f.l("jailUntil"), "Out of jail", "", TORN + "jailview.php")
        if (f.optString("phase") == "traveling") add(f.l("landAt"), if (f.optBoolean("outbound")) "Land in ${f.s("where") ?: "your destination"}" else "Land in Torn", "", TRAVEL)
        f.optJSONObject("npc")?.takeIf { it.optString("state") == "set" }?.let { add(it.l("at"), "NPC attack", "Times from Loot Rangers", TORN + "page.php?sid=list&type=targets") }
        return all.sortedBy { it.at }
    }

    // 1:04:09, or 4:09 under an hour.
    fun countdown(secs: Long): String { val s = maxOf(0, secs); val h = s / 3600; val m = s % 3600 / 60; val r = (s % 60).toString().padStart(2, '0'); return if (h > 0) "$h:${m.toString().padStart(2, '0')}:$r" else "$m:$r" }
}
