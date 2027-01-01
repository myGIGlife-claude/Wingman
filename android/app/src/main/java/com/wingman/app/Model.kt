package com.wingman.app

import org.json.JSONObject

// Widget model from the backend (GET /state or FCM data "model").
data class Model(
    val phase: String, val title: String, val countdownTo: Long?, val countdownLabel: String,
    val sub: String, val label: String, val url: String?, val style: String, val showBought: Boolean,
    val facts: JSONObject? = null,
) {
    companion object {
        // How long the player wants to stay abroad (setting "stay_min", loaded in App).
        @Volatile var staySecs = 3 * 3600L
        const val SPARE = 30 * 60L
        // A trip fits only with that stay and 30 minutes to spare before the OC: the same rule as the Travel button (wingman.user.js, tripCheck).
        private fun leaveTimeToSleep(f: JSONObject) {
            val oc = f.optLong("ocReadyAt"); val fly = f.optLong("flySecs"); val by = oc - 2 * fly - staySecs - SPARE
            if (oc > 0 && fly > 0 && f.optLong("flyOkUntil") >= by) f.put("flyOkUntil", by).put("flyBufferSecs", staySecs + SPARE)
        }

        // "3 hours", "1 hour 30 minutes"
        fun stayWords(secs: Long = staySecs): String { val h = secs / 3600; val m = secs % 3600 / 60; return listOfNotNull(if (h > 0) "$h hour${if (h == 1L) "" else "s"}" else null, if (m > 0) "$m minutes" else null).joinToString(" ") }

        // The server does not say when you landed abroad, so it is kept from the flight seen before; without one it is take-off plus the flight time.
        fun withLanding(json: String, old: String): String = try {
            val j = JSONObject(json); val f = j.optJSONObject("facts")
            if (f == null || f.optString("phase") in listOf("home", "traveling")) json else {
                val p = try { JSONObject(old).optJSONObject("facts") } catch (e: Exception) { null }
                val left = f.optLong("departedAt"); val fly = f.optLong("flySecs")
                val seen = if (p == null) 0 else if (p.optString("phase") == "traveling") (if (p.optBoolean("outbound")) p.optLong("landAt") else 0) else p.optLong("landedAt")
                val at = if (seen > left) seen else if (left > 0 && fly > 0) left + fly else 0
                if (at > 0) f.put("landedAt", at)
                j.toString()
            }
        } catch (e: Exception) { json }

        fun parse(json: String): Model? = try {
            val j = JSONObject(json)
            val p = j.getJSONObject("primary")
            Model(
                j.optString("phase"), j.optString("title"),
                if (j.isNull("countdownTo")) null else j.getLong("countdownTo"),
                j.optString("countdownLabel"), j.optString("sub"),
                p.optString("label"), if (p.isNull("url")) null else p.getString("url"),
                p.optString("style", "ghost"), j.optBoolean("showBought"), j.optJSONObject("facts")?.also(::leaveTimeToSleep),
            )
        } catch (e: Exception) { null }
    }
}
