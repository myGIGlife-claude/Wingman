package com.wingman.app

import org.json.JSONObject

// Widget model from the backend (GET /state or FCM data "model").
data class Model(
    val phase: String, val title: String, val countdownTo: Long?, val countdownLabel: String,
    val sub: String, val label: String, val url: String?, val style: String, val showBought: Boolean,
    val facts: JSONObject? = null,
) {
    companion object {
        // A trip fits only with 3 hours abroad and 30 minutes to spare before the OC: the same rule as the Travel button (wingman.user.js, tripCheck).
        private const val STAY_AND_SPARE = 3 * 3600L + 30 * 60
        private fun leaveTimeToSleep(f: JSONObject) {
            val oc = f.optLong("ocReadyAt"); val fly = f.optLong("flySecs"); val by = oc - 2 * fly - STAY_AND_SPARE
            if (oc > 0 && fly > 0 && f.optLong("flyOkUntil") > by) f.put("flyOkUntil", by).put("flyBufferSecs", STAY_AND_SPARE)
        }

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
