package com.kaajjo.libresudoku.core.cloud

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import kotlinx.serialization.encodeToString
import okhttp3.HttpUrl.Companion.toHttpUrl
import java.security.SecureRandom

private val Context.cloudDataStore by preferencesDataStore(name = "cloud_settings")

internal data class StoredCloudSettings(val baseUrl: String, val access: String?, val refresh: String?, val user: CloudUser?,
    val revision: Long, val syncedAt: Long, val pending: List<ScoreSubmissionRequest>)

class CloudSettingsManager internal constructor(private val store: DataStore<Preferences>) {
    constructor(context: Context) : this(context.cloudDataStore)

    private val baseKey = stringPreferencesKey("server_base_url")
    private val deviceKey = stringPreferencesKey("device_key")
    private val accessKey = stringPreferencesKey("access_token")
    private val refreshKey = stringPreferencesKey("refresh_token")
    private val userKey = stringPreferencesKey("cached_user")
    private val revisionKey = longPreferencesKey("last_synced_revision")
    private val timeKey = longPreferencesKey("last_synced_at")
    private val scoresKey = stringPreferencesKey("pending_scores")
    private val scoresOwnerKey = stringPreferencesKey("pending_scores_owner")
    private val oidcVerifierKey = stringPreferencesKey("pending_oidc_verifier")
    private val oidcModeKey = stringPreferencesKey("pending_oidc_mode")
    private val oidcBaseKey = stringPreferencesKey("pending_oidc_base_url")
    private val oidcUserKey = stringPreferencesKey("pending_oidc_user_id")

    private fun pendingOidc(p: Preferences): StoredOidcAuth? {
        val verifier = p[oidcVerifierKey] ?: return null
        val mode = p[oidcModeKey] ?: return null
        val base = p[oidcBaseKey] ?: return null
        return StoredOidcAuth(verifier, mode, base, p[oidcUserKey])
    }
    internal val pendingOidcAuth = store.data.map(::pendingOidc)
    val pendingOidcVerifier = pendingOidcAuth.map { it?.verifier }
    val pendingOidcMode = pendingOidcAuth.map { it?.mode }

    private fun clearOidc(p: androidx.datastore.preferences.core.MutablePreferences) {
        p.remove(oidcVerifierKey); p.remove(oidcModeKey); p.remove(oidcBaseKey); p.remove(oidcUserKey)
    }
    internal suspend fun savePendingOidc(auth: StoredOidcAuth) {
        store.edit { p ->
            check((p[baseKey] ?: DEFAULT_SERVER_URL) == auth.baseUrl && decode<CloudUser>(p[userKey])?.id == auth.userId)
            p[oidcVerifierKey] = auth.verifier; p[oidcModeKey] = auth.mode; p[oidcBaseKey] = auth.baseUrl
            auth.userId?.let { p[oidcUserKey] = it } ?: p.remove(oidcUserKey)
        }
    }
    internal suspend fun clearPendingOidc(expected: StoredOidcAuth) {
        store.edit { if (pendingOidc(it) == expected) clearOidc(it) }
    }
    internal suspend fun completePendingOidc(expected: StoredOidcAuth, auth: AuthResponse): Boolean {
        var saved = false
        store.edit { p ->
            if (pendingOidc(p) == expected && (p[baseKey] ?: DEFAULT_SERVER_URL) == expected.baseUrl &&
                decode<CloudUser>(p[userKey])?.id == expected.userId) {
                applyAuth(p, auth); clearOidc(p); saved = true
            }
        }
        return saved
    }

    private inline fun <reified T> decode(value: String?): T? = value?.let { runCatching { CloudJson.decodeFromString<T>(it) }.getOrNull() }
    internal val stored: Flow<StoredCloudSettings> = store.data.map { p -> StoredCloudSettings(p[baseKey] ?: DEFAULT_SERVER_URL,
        p[accessKey], p[refreshKey], decode(p[userKey]), p[revisionKey] ?: 0, p[timeKey] ?: 0,
        decode<List<ScoreSubmissionRequest>>(p[scoresKey]) ?: emptyList()) }
    val serverBaseUrl = stored.map { it.baseUrl }
    val accessToken = stored.map { it.access }
    val refreshToken = stored.map { it.refresh }
    val cachedUser = stored.map { it.user }
    val lastSyncedRevision = stored.map { it.revision }
    val lastSyncedAtEpochMs = stored.map { it.syncedAt }
    val pendingScores = stored.map { it.pending }

    suspend fun setServerBaseUrl(url: String) {
        val normalized = normalizeServerUrl(url)
        store.edit { p ->
            if ((p[baseKey] ?: DEFAULT_SERVER_URL) != normalized) {
                // Never forward one server's credentials, revisions or score queue to another.
                p.remove(accessKey); p.remove(refreshKey); p.remove(userKey)
                p.remove(revisionKey); p.remove(timeKey); p.remove(scoresKey); p.remove(scoresOwnerKey)
                clearOidc(p)
            }
            p[baseKey] = normalized
        }
    }

    suspend fun getOrCreateDeviceKey(): String {
        var result = ""
        store.edit { p ->
            result = p[deviceKey] ?: ByteArray(16).also { SecureRandom().nextBytes(it) }
                .joinToString("") { "%02x".format(it.toInt() and 255) }.also { p[deviceKey] = it }
        }
        return result
    }

    private fun applyAuth(p: androidx.datastore.preferences.core.MutablePreferences, auth: AuthResponse) {
        val oldUser = decode<CloudUser>(p[userKey])
        if (oldUser?.id != auth.user.id) { p.remove(revisionKey); p.remove(timeKey) }
        if (p[scoresOwnerKey] != null && p[scoresOwnerKey] != auth.user.id) p.remove(scoresKey)
        p[scoresOwnerKey] = auth.user.id
        p[accessKey] = auth.accessToken; p[refreshKey] = auth.refreshToken
        p[userKey] = CloudJson.encodeToString(auth.user)
    }
    suspend fun saveAuthSession(auth: AuthResponse) { store.edit { applyAuth(it, auth); clearOidc(it) } }

    /** Compare-and-set prevents an in-flight refresh from reviving a logged-out session. */
    internal suspend fun rotateIfCurrent(baseUrl: String, access: String, auth: AuthResponse): Boolean {
        var saved = false
        store.edit { p ->
            if ((p[baseKey] ?: DEFAULT_SERVER_URL) == baseUrl && p[accessKey] == access) { applyAuth(p, auth); saved = true }
        }
        return saved
    }
    internal suspend fun clearIfCurrent(baseUrl: String, access: String) {
        store.edit { p ->
            if ((p[baseKey] ?: DEFAULT_SERVER_URL) == baseUrl && p[accessKey] == access) {
                p.remove(accessKey); p.remove(refreshKey); p.remove(userKey); p.remove(revisionKey); p.remove(timeKey)
                clearOidc(p)
            }
        }
    }
    suspend fun updateCachedUser(user: CloudUser) {
        store.edit { p -> if (decode<CloudUser>(p[userKey])?.id == user.id) p[userKey] = CloudJson.encodeToString(user) }
    }
    suspend fun clearAuthSession() {
        store.edit { p -> p.remove(accessKey); p.remove(refreshKey); p.remove(userKey); p.remove(revisionKey); p.remove(timeKey); clearOidc(p) }
    }
    suspend fun saveSyncMeta(revision: Long, syncedAtEpochMs: Long) {
        require(revision >= 0 && syncedAtEpochMs >= 0)
        store.edit { p -> p[revisionKey] = revision; p[timeKey] = syncedAtEpochMs }
    }
    suspend fun enqueuePendingScore(score: ScoreSubmissionRequest) {
        store.edit { p ->
            val user = decode<CloudUser>(p[userKey]) ?: return@edit
            val pending = if (p[scoresOwnerKey] == user.id) decode<List<ScoreSubmissionRequest>>(p[scoresKey]).orEmpty() else emptyList()
            val old = pending.find { it.queueKey() == score.queueKey() }
            val best = if (old != null && compareValuesBy(old, score, { it.durationMs }, { it.mistakes }, { it.hintsUsed }) < 0)
                old.copy(statsSummary = score.statsSummary) else score
            p[scoresOwnerKey] = user.id
            p[scoresKey] = CloudJson.encodeToString(pending.filterNot { it.queueKey() == score.queueKey() } + best)
        }
    }
    suspend fun replacePendingScores(scores: List<ScoreSubmissionRequest>) { store.edit { it[scoresKey] = CloudJson.encodeToString(scores) } }
    internal suspend fun acknowledgePendingScore(score: ScoreSubmissionRequest) {
        store.edit { p -> p[scoresKey] = CloudJson.encodeToString(decode<List<ScoreSubmissionRequest>>(p[scoresKey]).orEmpty().filterNot { it == score }) }
    }

    companion object {
        const val DEFAULT_SERVER_URL = "https://shudu.aimo.plus"
        fun normalizeServerUrl(url: String): String {
            val parsed = url.trim().toHttpUrl()
            require(parsed.username.isEmpty() && parsed.password.isEmpty() && parsed.query == null && parsed.fragment == null) { "Use an HTTP(S) server address without credentials, query or fragment" }
            return parsed.toString().trimEnd('/')
        }
    }
}

private fun ScoreSubmissionRequest.queueKey() = Triple(boardHash, isDaily, dailyDate)
