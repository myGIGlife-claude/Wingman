package com.wingman.app

// Names a page for a developer mode screenshot. Null for pages that can show a password or an API key: those are never sent.
object Shots {
    private val PRIVATE = listOf("login", "preferences", "authenticate", "register", "forgot", "api", "2fa", "token", "donator", "password")
    fun name(url: String): String? {
        val rest = url.substringAfter("https://www.torn.com/", "?").takeIf { it != "?" } ?: return null
        if (PRIVATE.any { rest.contains(it, ignoreCase = true) }) return null
        // Player and item numbers stay out of the name.
        return rest.replace(".php", "").replace(Regex("[^A-Za-z]+"), "-").trim('-').take(80).ifEmpty { "index" }
    }
}
