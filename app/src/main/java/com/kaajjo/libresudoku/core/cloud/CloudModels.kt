package com.kaajjo.libresudoku.core.cloud

import com.kaajjo.libresudoku.data.database.model.Folder
import com.kaajjo.libresudoku.data.database.model.Record
import com.kaajjo.libresudoku.data.database.model.SavedGame
import com.kaajjo.libresudoku.data.database.model.SudokuBoard
import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject

@OptIn(ExperimentalSerializationApi::class)
val CloudJson = Json { ignoreUnknownKeys = true; encodeDefaults = true; explicitNulls = false }

@Serializable
data class CloudUser(val id: String, val username: String? = null, val displayName: String,
    val avatarSeed: Int = 0, val isGuest: Boolean = false, val createdAt: String = "",
    val oidcLinked: Boolean = false, val hasPassword: Boolean = false)
typealias UserDto = CloudUser

@Serializable
data class AuthResponse(val accessToken: String, val refreshToken: String, val expiresInSec: Int = 900, val user: CloudUser)
@Serializable
data class UserResponse(val user: CloudUser)
@Serializable
data class OneTapLoginRequest(val deviceKey: String, val deviceName: String? = null, val displayName: String? = null)
@Serializable
data class RegisterRequest(val username: String, val password: String, val deviceName: String? = null, val displayName: String? = null)
@Serializable
data class LoginRequest(val username: String, val password: String, val deviceName: String? = null)
@Serializable
data class BindCredentialsRequest(val username: String, val password: String, val displayName: String? = null)
@Serializable
data class UpdateProfileRequest(val displayName: String? = null, val avatarSeed: Int? = null)
@Serializable
data class RefreshTokenRequest(val refreshToken: String)
@Serializable
data class HealthResponse(val status: String)

@Serializable
data class OidcStatusResponse(val enabled: Boolean = false)
@Serializable
data class OidcMobileStartRequest(val mode: String, val appChallenge: String, val deviceName: String)
@Serializable
data class OidcMobileStartResponse(val authorizeUrl: String)
@Serializable
data class OidcMobileExchangeRequest(val ticket: String, val appVerifier: String, val deviceName: String)

/** The verifier stays in DataStore; only the public challenge reaches the UI. */
data class OidcPendingAuth(val authorizeUrl: String, val mode: String, val appChallenge: String)
internal data class StoredOidcAuth(val verifier: String, val mode: String, val baseUrl: String, val userId: String?)
enum class OidcFailure { CANCELLED, INVALID_CALLBACK, NO_PENDING_AUTH, SESSION_CHANGED }
class OidcAuthException(val reason: OidcFailure) : Exception(reason.name)

@Serializable
data class CloudSnapshotDto(val exists: Boolean = false, val revision: Long = 0, val schemaVersion: Int = 1,
    val payload: JsonObject? = null, val checksum: String = "", val deviceName: String = "", val updatedAt: String? = null)
@Serializable
data class PutSnapshotRequest(val baseRevision: Long, val schemaVersion: Int = 1, val payload: JsonObject,
    val checksum: String, val deviceName: String? = null, val force: Boolean = false)
@Serializable
data class DailyChallengeEntryDto(val dateIso: String, val boardUid: Long)
@Serializable
data class CloudBackupPayload(val boards: List<SudokuBoard>, val savedGames: List<SavedGame>, val records: List<Record>,
    val folders: List<Folder>, val dailyChallengeEntry: DailyChallengeEntryDto? = null, val dailyCompletedDates: Set<String> = emptySet()) {
    fun canonical() = copy(boards = boards.sortedBy { it.uid }, savedGames = savedGames.sortedBy { it.uid },
        records = records.sortedBy { it.board_uid }, folders = folders.sortedBy { it.uid }, dailyCompletedDates = dailyCompletedDates.toSortedSet())
}
@Serializable
data class StatsSummaryDto(val gamesCompleted: Int = 0, val currentStreak: Int = 0, val bestStreak: Int = 0, val dailyStreak: Int = 0)
@Serializable
data class ScoreSubmissionRequest(val boardHash: String, val gameType: String, val difficulty: String, val durationMs: Long,
    val mistakes: Int = 0, val hintsUsed: Int = 0, val isDaily: Boolean = false, val dailyDate: String? = null,
    val statsSummary: StatsSummaryDto? = null)
@Serializable
data class ScoreSubmissionResponse(val scoreId: String, val improved: Boolean)
@Serializable
data class LeaderboardEntryDto(val rank: Int, val userId: String, val displayName: String, val avatarSeed: Int = 0,
    val durationMs: Long? = null, val mistakes: Int? = null, val hintsUsed: Int? = null, val gamesCompleted: Int? = null,
    val currentStreak: Int? = null, val bestStreak: Int? = null, val dailyStreak: Int? = null,
    val completedAt: String? = null, val isMe: Boolean = false)
@Serializable
data class LeaderboardResponseDto(val board: String, val entries: List<LeaderboardEntryDto> = emptyList(),
    val myEntry: LeaderboardEntryDto? = null, val totalPlayers: Int = 0, val date: String? = null,
    val type: String? = null, val difficulty: String? = null)
@Serializable
internal data class CloudErrorResponse(val error: String = "http_error", val message: String = "Request failed",
    val serverSnapshot: CloudSnapshotDto? = null)

data class CloudSessionState(val user: CloudUser? = null, val isSyncing: Boolean = false, val lastSyncedRevision: Long = 0,
    val lastSyncedAtEpochMs: Long = 0, val serverBaseUrl: String = CloudSettingsManager.DEFAULT_SERVER_URL,
    val pendingScoreCount: Int = 0, val lastSyncError: String? = null, val conflictSnapshot: CloudSnapshotDto? = null)
enum class SyncStrategy { AUTO, FORCE_PUSH, FORCE_PULL }
sealed interface SyncOutcome {
    data class Synced(val revision: Long, val restoredFromCloud: Boolean) : SyncOutcome
    data class Conflict(val serverSnapshot: CloudSnapshotDto) : SyncOutcome
    data class Error(val message: String) : SyncOutcome
    data object NotLoggedIn : SyncOutcome
}
