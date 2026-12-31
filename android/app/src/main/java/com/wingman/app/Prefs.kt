package com.wingman.app

import android.content.Context

// Backend URL, app secret and the last widget model. The Torn key for the scripts is kept encrypted (TornKey).
object Prefs {
    private fun sp(c: Context) = c.getSharedPreferences("wingman", Context.MODE_PRIVATE)
    fun get(c: Context, k: String) = sp(c).getString(k, "") ?: ""
    fun put(c: Context, k: String, v: String) = sp(c).edit().putString(k, v).apply()
    // The backend address: built in, unless the hidden advanced screen set another one.
    fun url(c: Context) = get(c, "url").ifEmpty { BuildConfig.DEFAULT_BACKEND }
}
