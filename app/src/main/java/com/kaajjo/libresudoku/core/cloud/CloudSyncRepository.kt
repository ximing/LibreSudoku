package com.kaajjo.libresudoku.core.cloud

import android.os.Build
import android.net.Uri
import androidx.room.withTransaction
import com.kaajjo.libresudoku.core.daily.DailyChallengeStreak
import com.kaajjo.libresudoku.core.qqwing.GameDifficulty
import com.kaajjo.libresudoku.core.qqwing.GameType
import com.kaajjo.libresudoku.data.database.AppDatabase
import com.kaajjo.libresudoku.data.database.model.SudokuBoard
import com.kaajjo.libresudoku.data.datastore.AppSettingsManager
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.decodeFromJsonElement
import kotlinx.serialization.json.encodeToJsonElement
import java.security.MessageDigest
import java.time.LocalDate
import okhttp3.HttpUrl.Companion.toHttpUrl

/** Storage boundary makes sync policy testable without network or Android UI. */
interface CloudLocalStore {
    suspend fun backup(): CloudBackupPayload
    suspend fun restore(payload: CloudBackupPayload)
    suspend fun statsSummary(): StatsSummaryDto
}

class RoomCloudLocalStore(private val database: AppDatabase, private val settings: AppSettingsManager) : CloudLocalStore {
    override suspend fun backup(): CloudBackupPayload = withContext(Dispatchers.IO) {
        database.withTransaction {
            CloudBackupPayload(database.boardDao().getAll().first(), database.savedGameDao().getAll().first(),
                database.recordDao().getAll().first(), database.folderDao().get().first(),
                settings.dailyChallengeEntry.first()?.let { DailyChallengeEntryDto(it.first, it.second) }, settings.dailyCompletedDates.first())
                .let { backup -> backup.copy(dailyChallengeEntry = backup.dailyChallengeEntry?.takeIf { daily -> backup.boards.any { it.uid == daily.boardUid } }) }
                .canonical()
        }
    }

    override suspend fun restore(payload: CloudBackupPayload) = withContext(Dispatchers.IO) {
        validateBackup(payload) // Validate every reference before the first destructive statement.
        val previousEntry = settings.dailyChallengeEntry.first()
        val previousDates = settings.dailyCompletedDates.first()
        try {
            database.withTransaction {
                val db = database.openHelper.writableDatabase
                listOf("record", "saved_game", "board", "Folder", "sqlite_sequence").forEach { db.execSQL("DELETE FROM $it") }
                database.folderDao().insert(payload.folders)
                database.boardDao().insert(payload.boards)
                database.savedGameDao().insert(payload.savedGames)
                database.recordDao().insert(payload.records)
                settings.restoreDailyChallengeState(payload.dailyChallengeEntry?.let { it.dateIso to it.boardUid }, payload.dailyCompletedDates)
            }
        } catch (e: Exception) {
            // Room and DataStore cannot share a transaction; compensate the daily
            // keys if the Room transaction fails after the DataStore write.
            withContext(NonCancellable) { settings.restoreDailyChallengeState(previousEntry, previousDates) }
            throw e
        }
    }

    override suspend fun statsSummary(): StatsSummaryDto {
        val backup = backup()
        var current = 0
        var best = 0
        val games = backup.savedGames.sortedWith(compareBy({ it.finishedAt?.toInstant()?.toEpochMilli() ?: it.lastPlayed?.toInstant()?.toEpochMilli() ?: 0L }, { it.uid }))
        games.forEach { game ->
            if (game.completed) { current = if (!game.giveUp && !game.canContinue) current + 1 else 0; best = maxOf(best, current) }
        }
        return StatsSummaryDto(games.count { it.completed && !it.giveUp && !it.canContinue }, current, best,
            DailyChallengeStreak.calculateDailyStreak(backup.dailyCompletedDates))
    }
}

internal fun validateBackup(payload: CloudBackupPayload) {
    fun validDate(date: String) = runCatching { LocalDate.parse(date).toString() == date }.getOrDefault(false)
    val boards = payload.boards.map { it.uid }.toSet()
    val folders = payload.folders.map { it.uid }.toSet()
    require(boards.size == payload.boards.size && boards.all { it > 0 } && folders.size == payload.folders.size && folders.all { it > 0 }) { "Cloud save contains duplicate or invalid IDs" }
    require(payload.boards.all { it.folderId == null || it.folderId in folders }) { "Cloud save references a missing folder" }
    require(payload.savedGames.all { it.uid in boards } && payload.savedGames.distinctBy { it.uid }.size == payload.savedGames.size) { "Cloud save references a missing board or duplicates a save" }
    require(payload.records.all { it.board_uid in boards } && payload.records.distinctBy { it.board_uid }.size == payload.records.size) { "Cloud save references a missing board or duplicates a record" }
    require(payload.dailyCompletedDates.all(::validDate)) { "Cloud save contains an invalid daily date" }
    require(payload.dailyChallengeEntry?.let { it.boardUid in boards && validDate(it.dateIso) } != false) { "Cloud save contains an invalid daily challenge" }
}

class CloudSyncRepository(
    private val settings: CloudSettingsManager,
    private val api: CloudApiClient,
    private val local: CloudLocalStore,
    private val scope: CoroutineScope = CoroutineScope(SupervisorJob() + Dispatchers.IO),
    private val deviceName: String = Build.MODEL ?: "Android"
) {
    private data class Runtime(val syncing: Boolean = false, val error: String? = null, val conflict: CloudSnapshotDto? = null)
    private val runtime = MutableStateFlow(Runtime())
    private val operationMutex = Mutex()
    private val refreshMutex = Mutex()
    val sessionState: StateFlow<CloudSessionState> = combine(settings.stored, runtime) { stored, state ->
        CloudSessionState(stored.user, state.syncing, stored.revision, stored.syncedAt, stored.baseUrl,
            stored.pending.size, state.error, state.conflict)
    }.catch { emit(CloudSessionState(lastSyncError = "Unable to read cloud settings")) }
        .stateIn(scope, SharingStarted.Eagerly, CloudSessionState())

    private suspend fun <T> result(block: suspend () -> T): Result<T> = try { Result.success(block()) }
        catch (e: CancellationException) { throw e } catch (e: Exception) { Result.failure(e) }

    private suspend fun <T> withAuthRetry(block: suspend (baseUrl: String, token: String) -> T): T {
        val original = settings.stored.first()
        val token = original.access ?: throw CloudApiException(401, "not_logged_in", "Sign in to use cloud saves")
        try { return block(original.baseUrl, token) } catch (e: CloudApiException) { if (e.statusCode != 401) throw e }
        val next = refreshMutex.withLock {
            val latest = settings.stored.first()
            if (latest.baseUrl != original.baseUrl || latest.user?.id != original.user?.id || latest.access == null)
                throw CloudApiException(401, "session_changed", "Sign-in session has changed")
            if (latest.access != token) latest.access else {
                val refresh = latest.refresh ?: throw CloudApiException(401, "not_logged_in", "Sign in again")
                val renewed = try { api.refresh(latest.baseUrl, refresh) } catch (e: CloudApiException) {
                    if (e.statusCode == 401) settings.clearIfCurrent(latest.baseUrl, token)
                    throw e
                }
                if (!settings.rotateIfCurrent(latest.baseUrl, token, renewed)) throw CloudApiException(401, "session_changed", "Sign-in session has changed")
                renewed.accessToken
            }
        }
        return block(original.baseUrl, next)
    }

    private suspend fun authenticate(call: suspend (String) -> AuthResponse): Result<CloudUser> = result {
        val user = operationMutex.withLock {
            val before = settings.stored.first()
            val response = call(before.baseUrl)
            check(settings.serverBaseUrl.first() == before.baseUrl) { "Server address changed during sign-in" }
            settings.saveAuthSession(response)
            runtime.value = Runtime()
            response.user
        }
        syncNow() // Best effort: a conflict/offline sync never changes successful sign-in into failure.
        user
    }

    suspend fun oneTapLogin(displayName: String? = null): Result<CloudUser> = authenticate { api.oneTapLogin(it, OneTapLoginRequest(settings.getOrCreateDeviceKey(), deviceName, displayName?.takeIf(String::isNotBlank))) }
    suspend fun register(username: String, password: String, displayName: String? = null): Result<CloudUser> = authenticate { api.register(it, RegisterRequest(username, password, deviceName, displayName?.takeIf(String::isNotBlank))) }
    suspend fun login(username: String, password: String): Result<CloudUser> = authenticate { api.login(it, LoginRequest(username, password, deviceName)) }
    suspend fun bindCredentials(username: String, password: String, displayName: String? = null): Result<CloudUser> = result {
        operationMutex.withLock { withAuthRetry { base, token -> api.bindCredentials(base, token, BindCredentialsRequest(username, password, displayName?.takeIf(String::isNotBlank))) }.also { settings.updateCachedUser(it) } }
    }
    suspend fun updateProfile(displayName: String? = null, avatarSeed: Int? = null): Result<CloudUser> = result {
        operationMutex.withLock { withAuthRetry { base, token -> api.updateProfile(base, token, UpdateProfileRequest(displayName, avatarSeed)) }.also { settings.updateCachedUser(it) } }
    }
    suspend fun logout(): Unit = operationMutex.withLock {
        val stored = settings.stored.first()
        try { stored.refresh?.let { api.logout(stored.baseUrl, it) } }
        catch (e: CancellationException) { throw e } catch (_: Exception) { /* Sign out locally even while offline. */ }
        finally { withContext(NonCancellable) { settings.clearAuthSession(); runtime.value = Runtime() } }
        Unit
    }
    suspend fun setServerBaseUrl(url: String): Result<Unit> = result { operationMutex.withLock { settings.setServerBaseUrl(url); runtime.value = Runtime() } }
    suspend fun checkHealth(baseUrl: String? = null): Result<Boolean> = result { api.checkHealth(CloudSettingsManager.normalizeServerUrl(baseUrl ?: settings.serverBaseUrl.first())) }

    suspend fun fetchOidcEnabled(): Boolean = result {
        api.getOidcStatus(settings.serverBaseUrl.first()).enabled
    }.getOrDefault(false)

    suspend fun startOidcAuth(mode: String = "login"): Result<OidcPendingAuth> = result {
        operationMutex.withLock {
            require(mode == "login" || mode == "bind")
            val before = settings.stored.first()
            if (mode == "bind" && (before.user == null || before.access == null))
                throw OidcAuthException(OidcFailure.SESSION_CHANGED)
            val verifier = OidcPkce.verifier()
            val challenge = OidcPkce.challenge(verifier)
            val request = OidcMobileStartRequest(mode, challenge, deviceName)
            val response = if (before.access != null) withAuthRetry { base, token ->
                api.startMobileOidc(base, request, token)
            } else api.startMobileOidc(before.baseUrl, request)
            // Reject non-web intents and credential-bearing URLs from a configurable server.
            val url = response.authorizeUrl.toHttpUrl()
            require(url.username.isEmpty() && url.password.isEmpty())
            val latest = settings.stored.first()
            if (latest.baseUrl != before.baseUrl || latest.user?.id != before.user?.id)
                throw OidcAuthException(OidcFailure.SESSION_CHANGED)
            // Persist before opening the browser, including after an activity/process recreation.
            settings.savePendingOidc(StoredOidcAuth(verifier, mode, before.baseUrl, before.user?.id))
            OidcPendingAuth(url.toString(), mode, challenge)
        }
    }

    suspend fun cancelOidcAuth(appChallenge: String) = operationMutex.withLock {
        settings.pendingOidcAuth.first()?.takeIf { OidcPkce.challenge(it.verifier) == appChallenge }
            ?.let { settings.clearPendingOidc(it) }
    }

    suspend fun completeOidcCallback(uri: Uri): Result<CloudUser> = result {
        val user = operationMutex.withLock {
            fun invalid(): Nothing = throw OidcAuthException(OidcFailure.INVALID_CALLBACK)
            if (!OidcCallbackBus.accepts(uri)) invalid()
            val pending = settings.pendingOidcAuth.first() ?: throw OidcAuthException(OidcFailure.NO_PENDING_AUTH)
            val current = settings.stored.first()
            if (current.baseUrl != pending.baseUrl || current.user?.id != pending.userId)
                throw OidcAuthException(OidcFailure.SESSION_CHANGED)
            if (uri.getQueryParameters("mode").singleOrNull() != pending.mode) invalid()
            val errors = uri.getQueryParameters("error")
            val tickets = uri.getQueryParameters("ticket")
            if (errors.isNotEmpty()) {
                if (errors.size != 1 || errors.single().isBlank() || tickets.isNotEmpty()) invalid()
                settings.clearPendingOidc(pending)
                throw OidcAuthException(if (errors.single() == "access_denied") OidcFailure.CANCELLED else OidcFailure.INVALID_CALLBACK)
            }
            val ticket = tickets.singleOrNull()?.takeIf { it.isNotBlank() } ?: invalid()
            val response = api.exchangeMobileOidc(pending.baseUrl, OidcMobileExchangeRequest(ticket, pending.verifier, deviceName))
            if (!response.user.oidcLinked || (pending.mode == "bind" && response.user.id != pending.userId)) invalid()
            // Save tokens and consume the verifier atomically. Refreshes preserve pending auth;
            // logout, a server change or another login invalidate it instead.
            withContext(NonCancellable) {
                if (!settings.completePendingOidc(pending, response)) throw OidcAuthException(OidcFailure.SESSION_CHANGED)
            }
            runtime.value = Runtime()
            response.user
        }
        syncNow(SyncStrategy.AUTO) // Offline/conflict feedback never undoes a successful login.
        user
    }

    suspend fun syncNow(strategy: SyncStrategy = SyncStrategy.AUTO): SyncOutcome = withContext(Dispatchers.IO) { operationMutex.withLock {
        runtime.value = Runtime(syncing = true)
        try {
            val session = settings.stored.first()
            if (session.user == null || session.access == null) { runtime.value = Runtime(); return@withLock SyncOutcome.NotLoggedIn }
            val outcome = syncLocked(strategy, session)
            runtime.value = when (outcome) {
                is SyncOutcome.Conflict -> Runtime(error = "Cloud and local progress differ", conflict = outcome.serverSnapshot)
                is SyncOutcome.Error -> Runtime(error = outcome.message)
                else -> Runtime(error = runtime.value.error)
            }
            outcome
        } catch (e: CancellationException) { runtime.value = Runtime(); throw e }
        catch (e: Exception) {
            if (e is CloudApiException && e.statusCode == 409 && e.conflictSnapshot != null) {
                runtime.value = Runtime(error = e.message, conflict = e.conflictSnapshot)
                SyncOutcome.Conflict(e.conflictSnapshot)
            } else {
                val message = e.message ?: "Unable to sync cloud progress"
                runtime.value = Runtime(error = message)
                SyncOutcome.Error(message)
            }
        }
    } }

    private suspend fun syncLocked(strategy: SyncStrategy, session: StoredCloudSettings): SyncOutcome {
        val backup = local.backup().canonical()
        val checksum = checksum(backup)
        if (strategy == SyncStrategy.FORCE_PULL || strategy == SyncStrategy.AUTO && session.revision == 0L) {
            val server = withAuthRetry { base, token -> api.getSnapshot(base, token) }
            if (server.exists) {
                if (strategy == SyncStrategy.FORCE_PULL || backup.boards.isEmpty()) {
                    val payload = decodeSnapshot(server)
                    ensureSameAccount(session)
                    local.restore(payload)
                    completeSync(server.revision)
                    return SyncOutcome.Synced(server.revision, restoredFromCloud = true)
                }
                if (server.checksum != checksum) return SyncOutcome.Conflict(server)
                completeSync(server.revision)
                return SyncOutcome.Synced(server.revision, restoredFromCloud = false)
            }
            if (strategy == SyncStrategy.FORCE_PULL) return SyncOutcome.Error("No cloud save exists for this account")
        }
        val payload = CloudJson.encodeToJsonElement(backup) as JsonObject
        require(CloudJson.encodeToString(payload).toByteArray(Charsets.UTF_8).size <= 5 * 1024 * 1024) { "Cloud save exceeds the 5 MiB limit" }
        ensureSameAccount(session)
        val saved = withAuthRetry { base, token -> api.putSnapshot(base, token, PutSnapshotRequest(session.revision, payload = payload,
            checksum = checksum, deviceName = deviceName, force = strategy == SyncStrategy.FORCE_PUSH)) }
        require(saved.exists && saved.revision > 0) { "Server returned an invalid snapshot acknowledgement" }
        ensureSameAccount(session)
        completeSync(saved.revision)
        return SyncOutcome.Synced(saved.revision, restoredFromCloud = false)
    }

    private suspend fun ensureSameAccount(before: StoredCloudSettings) {
        val current = settings.stored.first()
        check(current.baseUrl == before.baseUrl && current.user?.id == before.user?.id && current.access != null) { "Sign-in session changed during sync" }
    }
    private fun decodeSnapshot(snapshot: CloudSnapshotDto): CloudBackupPayload {
        require(snapshot.schemaVersion == 1 && snapshot.revision > 0) { "Unsupported cloud save version" }
        val payload = CloudJson.decodeFromJsonElement<CloudBackupPayload>(snapshot.payload ?: error("Cloud save has no payload")).canonical()
        validateBackup(payload)
        require(snapshot.checksum == checksum(payload) || snapshot.checksum == legacyChecksum(payload)) { "Cloud save checksum does not match" }
        return payload
    }
    private suspend fun completeSync(revision: Long) {
        settings.saveSyncMeta(revision, System.currentTimeMillis())
        flushPendingScores()
    }
    private suspend fun flushPendingScores() {
        for (score in settings.pendingScores.first()) {
            try { withAuthRetry { base, token -> api.submitScore(base, token, score) }; settings.acknowledgePendingScore(score) }
            catch (e: CancellationException) { throw e }
            catch (e: Exception) { runtime.value = runtime.value.copy(error = e.message ?: "Scores are queued for retry"); break }
        }
    }

    /** Runs in the application scope; local game persistence never awaits network I/O. */
    fun onGameCompleted(board: SudokuBoard, durationMs: Long, mistakes: Int = 0, hintsUsed: Int = 0): Job = scope.launch {
        try {
            operationMutex.withLock {
                if (settings.cachedUser.first() == null) return@launch
                val backup = local.backup()
                val daily = backup.dailyChallengeEntry?.takeIf { it.boardUid == board.uid }
                val score = ScoreSubmissionRequest(sha256("${board.type.name}:${board.initialBoard}"), board.type.name, board.difficulty.name,
                    durationMs.coerceAtLeast(1000), mistakes.coerceAtLeast(0), hintsUsed.coerceAtLeast(0), daily != null, daily?.dateIso, local.statsSummary())
                // Persist before attempting delivery, so cancellation/process death cannot lose it.
                settings.enqueuePendingScore(score)
                flushPendingScores()
            }
            syncNow()
        } catch (e: CancellationException) { throw e }
        catch (e: Exception) { runtime.value = runtime.value.copy(error = e.message ?: "Cloud update will be retried") }
    }

    private suspend fun leaderboard(call: suspend (String, String?) -> LeaderboardResponseDto): Result<LeaderboardResponseDto> = result {
        val stored = settings.stored.first()
        if (stored.access == null) call(stored.baseUrl, null) else withAuthRetry { base, token -> call(base, token) }
    }
    suspend fun fetchDailyLeaderboard(dateIso: String, limit: Int = 50): Result<LeaderboardResponseDto> = leaderboard { base, token -> api.dailyLeaderboard(base, token, dateIso, limit) }
    suspend fun fetchClassicLeaderboard(type: GameType, difficulty: GameDifficulty, limit: Int = 50): Result<LeaderboardResponseDto> = leaderboard { base, token -> api.classicLeaderboard(base, token, type.name, difficulty.name, limit) }
    suspend fun fetchStreakLeaderboard(limit: Int = 50): Result<LeaderboardResponseDto> = leaderboard { base, token -> api.streakLeaderboard(base, token, limit) }

    companion object {
        fun sha256(value: String): String = MessageDigest.getInstance("SHA-256").digest(value.toByteArray(Charsets.UTF_8)).joinToString("") { "%02x".format(it.toInt() and 255) }
        /** JSONB may reorder every object, including nested technique-count maps. */
        fun checksum(payload: CloudBackupPayload): String = sha256(canonicalJson(CloudJson.encodeToJsonElement(payload.canonical())).toString())

        private fun canonicalJson(value: JsonElement): JsonElement = when (value) {
            is JsonObject -> JsonObject(value.toSortedMap().mapValues { canonicalJson(it.value) })
            is JsonArray -> JsonArray(value.map(::canonicalJson))
            else -> value
        }

        /** Verify the original v1 generator's enum-ordered map without weakening integrity. */
        private fun legacyChecksum(payload: CloudBackupPayload): String {
            val original = payload.canonical().let { backup -> backup.copy(boards = backup.boards.map { board ->
                board.copy(ratingMetadata = board.ratingMetadata?.let { metadata ->
                    metadata.copy(techniqueCounts = metadata.techniqueCounts.toSortedMap(compareBy { it.ordinal }))
                })
            }) }
            return sha256(CloudJson.encodeToString(original))
        }
    }
}
