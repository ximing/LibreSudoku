package com.kaajjo.libresudoku.core.cloud

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlinx.serialization.encodeToString
import okhttp3.Call
import okhttp3.Callback
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import java.io.IOException
import java.util.concurrent.TimeUnit
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

class CloudApiException(val statusCode: Int, val errorCode: String, override val message: String,
    val conflictSnapshot: CloudSnapshotDto? = null) : Exception(message)

open class CloudApiClient(private val client: OkHttpClient = OkHttpClient.Builder()
    .connectTimeout(15, TimeUnit.SECONDS).readTimeout(15, TimeUnit.SECONDS).writeTimeout(15, TimeUnit.SECONDS)
    .callTimeout(45, TimeUnit.SECONDS).followRedirects(false).followSslRedirects(false).build()) {

    private suspend inline fun <reified T> request(base: String, path: String, method: String = "GET", token: String? = null,
        noinline body: (() -> String)? = null, query: Map<String, String> = emptyMap()): T = withContext(Dispatchers.IO) {
        val url = (base.trimEnd('/') + path).toHttpUrl().newBuilder().apply { query.forEach { (k,v) -> addQueryParameter(k,v) } }.build()
        val request = Request.Builder().url(url).header("Accept", "application/json").apply {
            token?.let { header("Authorization", "Bearer $it") }
            method(method, body?.invoke()?.toRequestBody("application/json; charset=utf-8".toMediaType()))
        }.build()
        suspendCancellableCoroutine { continuation ->
            val call = client.newCall(request)
            continuation.invokeOnCancellation { call.cancel() }
            call.enqueue(object : Callback {
                override fun onFailure(call: Call, e: IOException) {
                    if (continuation.isActive) continuation.resumeWithException(CloudApiException(0, "network_error", "Unable to connect to the cloud server"))
                }
                override fun onResponse(call: Call, response: Response) {
                    response.use {
                        try {
                            // The service caps uploads at 5 MiB; also bound downloads from configurable servers.
                            val source = response.body?.source() ?: throw IOException("Empty response")
                            if (source.request(6L * 1024 * 1024 + 1)) throw CloudApiException(502, "invalid_response", "Cloud response is too large")
                            val text = source.readUtf8()
                            if (!response.isSuccessful) {
                                val error = runCatching { CloudJson.decodeFromString<CloudErrorResponse>(text) }.getOrNull()
                                throw CloudApiException(response.code, error?.error ?: "http_error", error?.message ?: "Server returned HTTP ${response.code}", error?.serverSnapshot)
                            }
                            val result = runCatching { CloudJson.decodeFromString<T>(text) }.getOrElse { throw CloudApiException(502, "invalid_response", "Server returned an invalid cloud response") }
                            if (continuation.isActive) continuation.resume(result)
                        } catch (e: Exception) {
                            if (continuation.isActive) continuation.resumeWithException(if (e is CloudApiException) e else CloudApiException(0, "network_error", "Unable to read the cloud response"))
                        }
                    }
                }
            })
        }
    }

    open suspend fun checkHealth(baseUrl: String): Boolean = request<HealthResponse>(baseUrl, "/health").status == "ok"
    open suspend fun getOidcStatus(baseUrl: String): OidcStatusResponse = request(baseUrl, "/api/auth/oidc/status")
    open suspend fun startMobileOidc(baseUrl: String, body: OidcMobileStartRequest, token: String? = null): OidcMobileStartResponse =
        request(baseUrl, "/api/auth/oidc/mobile/start", "POST", token, { CloudJson.encodeToString(body) })
    open suspend fun exchangeMobileOidc(baseUrl: String, body: OidcMobileExchangeRequest): AuthResponse =
        request(baseUrl, "/api/auth/oidc/mobile/exchange", "POST", body = { CloudJson.encodeToString(body) })
    open suspend fun oneTapLogin(baseUrl: String, body: OneTapLoginRequest): AuthResponse = request(baseUrl, "/api/v1/auth/one-tap", "POST", body = { CloudJson.encodeToString(body) })
    open suspend fun register(baseUrl: String, body: RegisterRequest): AuthResponse = request(baseUrl, "/api/v1/auth/register", "POST", body = { CloudJson.encodeToString(body) })
    open suspend fun login(baseUrl: String, body: LoginRequest): AuthResponse = request(baseUrl, "/api/v1/auth/login", "POST", body = { CloudJson.encodeToString(body) })
    open suspend fun bindCredentials(baseUrl: String, token: String, body: BindCredentialsRequest): CloudUser = request<UserResponse>(baseUrl, "/api/v1/auth/bind", "POST", token, { CloudJson.encodeToString(body) }).user
    open suspend fun refresh(baseUrl: String, refreshToken: String): AuthResponse = request(baseUrl, "/api/v1/auth/refresh", "POST", body = { CloudJson.encodeToString(RefreshTokenRequest(refreshToken)) })
    open suspend fun logout(baseUrl: String, refreshToken: String) { request<HealthResponse>(baseUrl, "/api/v1/auth/logout", "POST", body = { CloudJson.encodeToString(RefreshTokenRequest(refreshToken)) }) }
    open suspend fun me(baseUrl: String, token: String): CloudUser = request<UserResponse>(baseUrl, "/api/v1/me", token = token).user
    open suspend fun updateProfile(baseUrl: String, token: String, body: UpdateProfileRequest): CloudUser = request<UserResponse>(baseUrl, "/api/v1/me", "PATCH", token, { CloudJson.encodeToString(body) }).user
    open suspend fun getSnapshot(baseUrl: String, token: String): CloudSnapshotDto = request(baseUrl, "/api/v1/sync/snapshot", token = token)
    open suspend fun putSnapshot(baseUrl: String, token: String, body: PutSnapshotRequest): CloudSnapshotDto = request(baseUrl, "/api/v1/sync/snapshot", "PUT", token, { CloudJson.encodeToString(body) })
    open suspend fun submitScore(baseUrl: String, token: String, body: ScoreSubmissionRequest): ScoreSubmissionResponse = request(baseUrl, "/api/v1/scores", "POST", token, { CloudJson.encodeToString(body) })
    open suspend fun dailyLeaderboard(baseUrl: String, token: String?, dateIso: String, limit: Int): LeaderboardResponseDto = request(baseUrl, "/api/v1/leaderboards/daily", token = token, query = mapOf("date" to dateIso, "limit" to limit.toString()))
    open suspend fun classicLeaderboard(baseUrl: String, token: String?, type: String, difficulty: String, limit: Int): LeaderboardResponseDto = request(baseUrl, "/api/v1/leaderboards/classic", token = token, query = mapOf("type" to type, "difficulty" to difficulty, "limit" to limit.toString()))
    open suspend fun streakLeaderboard(baseUrl: String, token: String?, limit: Int): LeaderboardResponseDto = request(baseUrl, "/api/v1/leaderboards/streak", token = token, query = mapOf("limit" to limit.toString()))
}
