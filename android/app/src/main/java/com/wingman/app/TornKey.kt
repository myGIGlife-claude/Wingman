package com.wingman.app

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

// The Torn key the scripts use, encrypted with a key that never leaves this phone's secure storage.
object TornKey {
    private const val ALIAS = "torn-key"
    private const val MODE = "AES/GCM/NoPadding"
    const val FF = "ff_key" // the slot of the FF Scouter key
    val SHAPE = Regex("[A-Za-z0-9]{16}")

    private fun secret(): SecretKey {
        val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (ks.getKey(ALIAS, null) as? SecretKey)?.let { return it }
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").run {
            init(KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build())
            generateKey()
        }
    }

    // An empty key forgets the saved one. An added script can have a key of its own, in its own slot.
    fun save(c: Context, key: String, slot: String = "torn_key") {
        if (key.isEmpty()) return Prefs.put(c, slot, "")
        val x = Cipher.getInstance(MODE).apply { init(Cipher.ENCRYPT_MODE, secret()) }
        Prefs.put(c, slot, Base64.encodeToString(x.iv + x.doFinal(key.toByteArray()), Base64.NO_WRAP))
    }

    fun get(c: Context, slot: String = "torn_key"): String {
        val b = Prefs.get(c, slot).ifEmpty { return "" }.let { Base64.decode(it, Base64.NO_WRAP) }
        return try { String(Cipher.getInstance(MODE).apply { init(Cipher.DECRYPT_MODE, secret(), GCMParameterSpec(128, b, 0, 12)) }.doFinal(b, 12, b.size - 12)) }
        catch (e: java.security.GeneralSecurityException) { "" } // the phone lost its secure key: ask for the Torn key again
    }
}
