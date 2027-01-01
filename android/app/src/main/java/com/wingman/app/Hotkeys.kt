package com.wingman.app

import org.json.JSONArray
import org.json.JSONObject

// The player's own buttons in the bottom bar: a name and a Torn page each.
data class Hotkey(val name: String, val path: String)

object Hotkeys {
    val START = listOf(Hotkey("Items", "item.php"), Hotkey("Gym", "gym.php"), Hotkey("Crimes", "page.php?sid=crimes"), Hotkey("Travel", "page.php?sid=travel"))

    // Never changed = the starting set; an empty list is the player's own choice.
    fun read(saved: String): List<Hotkey> = if (saved.isEmpty()) START else try {
        val a = JSONArray(saved)
        (0 until a.length()).map { a.getJSONObject(it) }.map { Hotkey(it.getString("n"), it.getString("p")) }
    } catch (e: org.json.JSONException) { START }
    fun write(keys: List<Hotkey>): String = JSONArray(keys.map { JSONObject().put("n", it.name).put("p", it.path) }).toString()

    // What to save for the page on screen. Torn's one-time rfcv number is left out; null for anything but a Torn page.
    fun path(url: String?): String? {
        val rest = url?.takeIf { it.startsWith("https://www.torn.com/") }?.removePrefix("https://www.torn.com/") ?: return null
        return rest.replace(Regex("(?<=[?&])rfcv=[^&#]*&?"), "").replace(Regex("[?&](?=#|$)"), "").ifEmpty { "index.php" }
    }

    // The button to light up: the one that fits the page most closely.
    fun match(paths: List<String>, url: String?): String? = path(url)?.let { at -> paths.filter { at.startsWith(it) }.maxByOrNull { it.length } }

    fun move(keys: List<Hotkey>, at: Int, by: Int): List<Hotkey> = keys.toMutableList().apply { if (at in indices && at + by in indices) add(at + by, removeAt(at)) }
}
