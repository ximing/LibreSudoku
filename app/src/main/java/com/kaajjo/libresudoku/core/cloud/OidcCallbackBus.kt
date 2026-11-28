package com.kaajjo.libresudoku.core.cloud

import android.net.Uri
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Base64

/** Retains a cold-start callback until the account destination is ready to consume it. */
object OidcCallbackBus {
    private val callback = MutableStateFlow<Uri?>(null)
    val pending = callback.asStateFlow()

    fun accepts(uri: Uri): Boolean = uri.scheme == "libresudoku" && uri.host == "oidc" &&
        uri.path == "/callback" && uri.fragment == null && uri.userInfo == null && uri.port == -1

    fun publish(uri: Uri) { if (accepts(uri)) callback.value = uri }
    fun consume(uri: Uri): Boolean = callback.compareAndSet(uri, null)
}

internal object OidcPkce {
    fun verifier(): String = encode(ByteArray(32).also { SecureRandom().nextBytes(it) })
    fun challenge(verifier: String): String = encode(MessageDigest.getInstance("SHA-256")
        .digest(verifier.toByteArray(Charsets.US_ASCII)))
    private fun encode(bytes: ByteArray): String = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes)
}
