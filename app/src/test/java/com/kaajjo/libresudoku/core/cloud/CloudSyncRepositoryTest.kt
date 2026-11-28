package com.kaajjo.libresudoku.core.cloud

import androidx.datastore.preferences.core.PreferenceDataStoreFactory
import com.kaajjo.libresudoku.core.qqwing.GameDifficulty
import com.kaajjo.libresudoku.core.qqwing.GameType
import com.kaajjo.libresudoku.data.database.model.SudokuBoard
import io.mockk.coEvery
import io.mockk.coVerify
import io.mockk.mockk
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.cancel
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.job
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.encodeToJsonElement
import org.junit.After
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import java.nio.file.Files

@OptIn(ExperimentalCoroutinesApi::class)
class CloudSyncRepositoryTest {
    private val user = CloudUser("user-a", displayName = "Player", isGuest = true)
    private val auth = AuthResponse("old-access", "old-refresh", user = user)
    private val board = SudokuBoard(1, "0".repeat(81), "1".repeat(81), GameDifficulty.Easy, GameType.Default9x9)
    private val empty = CloudBackupPayload(emptyList(), emptyList(), emptyList(), emptyList())
    private val populated = empty.copy(boards = listOf(board))
    private val base = CloudSettingsManager.DEFAULT_SERVER_URL
    private lateinit var settings: CloudSettingsManager
    private lateinit var storeScope: CoroutineScope
    private lateinit var directory: java.io.File
    private lateinit var api: CloudApiClient
    private lateinit var local: Local

    private class Local(var payload: CloudBackupPayload) : CloudLocalStore {
        var restored: CloudBackupPayload? = null
        var restoreCalls = 0
        override suspend fun backup() = payload
        override suspend fun restore(payload: CloudBackupPayload) { restored = payload; this.payload = payload; restoreCalls++ }
        override suspend fun statsSummary() = StatsSummaryDto(2, 1, 2, 1)
    }
    @Before fun setup() {
        directory = Files.createTempDirectory("cloud-test").toFile()
        storeScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
        settings = CloudSettingsManager(PreferenceDataStoreFactory.create(scope = storeScope, produceFile = { directory.resolve("cloud.preferences_pb") }))
        api = mockk()
        local = Local(populated)
    }
    @After fun cleanup() { runBlocking { storeScope.coroutineContext.job.cancelAndJoin() }; directory.deleteRecursively() }
    private fun TestScope.repository() = CloudSyncRepository(settings, api, local, backgroundScope, "Test phone")
    private suspend fun signIn() = settings.saveAuthSession(auth)
    private fun snapshot(payload: CloudBackupPayload = populated, revision: Long = 7) = CloudSnapshotDto(true, revision,
        payload = CloudJson.encodeToJsonElement(payload.canonical()) as JsonObject, checksum = CloudSyncRepository.checksum(payload))
    private val score get() = ScoreSubmissionRequest("hash", "Default9x9", "Easy", 45000)

    @Test fun signedOutSyncNeverTouchesNetworkOrLocalData() = runTest {
        assertEquals(SyncOutcome.NotLoggedIn, repository().syncNow())
        coVerify(exactly = 0) { api.getSnapshot(any(), any()) }
        assertEquals(0, local.restoreCalls)
    }
    @Test fun unreadableCloudPreferencesDoNotCrashTheApplicationScope() = runTest {
        val broken = object : androidx.datastore.core.DataStore<androidx.datastore.preferences.core.Preferences> {
            override val data = kotlinx.coroutines.flow.flow<androidx.datastore.preferences.core.Preferences> { throw java.io.IOException("Disk unavailable") }
            override suspend fun updateData(transform: suspend (androidx.datastore.preferences.core.Preferences) -> androidx.datastore.preferences.core.Preferences): androidx.datastore.preferences.core.Preferences = error("Disk unavailable")
        }
        val repo=CloudSyncRepository(CloudSettingsManager(broken),api,local,backgroundScope,"Test")
        assertTrue(repo.syncNow() is SyncOutcome.Error);runCurrent()
        assertEquals("Unable to read cloud settings",repo.sessionState.value.lastSyncError)
    }
    @Test fun firstSyncRestoresCloudIntoAnEmptyDevice() = runTest {
        signIn(); local.payload = empty
        coEvery { api.getSnapshot(base, "old-access") } returns snapshot()
        assertEquals(SyncOutcome.Synced(7, true), repository().syncNow())
        assertEquals(populated, local.restored); assertEquals(7L, settings.lastSyncedRevision.first())
    }
    @Test fun firstSyncWithDifferentLocalDataIsAConflictWithoutWritingEitherCopy() = runTest {
        signIn(); val cloud = snapshot(empty)
        coEvery { api.getSnapshot(any(), any()) } returns cloud
        val repo = repository()
        assertEquals(SyncOutcome.Conflict(cloud), repo.syncNow()); runCurrent()
        assertEquals(cloud, repo.sessionState.value.conflictSnapshot)
        assertEquals(0, local.restoreCalls); assertEquals(0L, settings.lastSyncedRevision.first())
        coVerify(exactly = 0) { api.putSnapshot(any(), any(), any()) }
    }
    @Test fun matchingFirstSyncAdoptsRevisionWithoutUploading() = runTest {
        signIn(); coEvery { api.getSnapshot(any(), any()) } returns snapshot()
        assertEquals(SyncOutcome.Synced(7, false), repository().syncNow())
        coVerify(exactly = 0) { api.putSnapshot(any(), any(), any()) }
    }
    @Test fun absentCloudSaveUploadsTheCurrentPayload() = runTest {
        signIn(); coEvery { api.getSnapshot(any(), any()) } returns CloudSnapshotDto()
        coEvery { api.putSnapshot(any(), any(), any()) } answers { val r = thirdArg<PutSnapshotRequest>(); assertEquals(0L,r.baseRevision); assertFalse(r.force); snapshot(revision = 1) }
        assertEquals(SyncOutcome.Synced(1, false), repository().syncNow())
    }
    @Test fun knownRevisionUsesOptimisticPutAndSurfacesServer409() = runTest {
        signIn(); settings.saveSyncMeta(3, 100)
        val conflict = snapshot(revision = 4)
        coEvery { api.putSnapshot(any(), any(), any()) } throws CloudApiException(409, "revision_conflict", "Newer save", conflict)
        assertEquals(SyncOutcome.Conflict(conflict), repository().syncNow())
        assertEquals(3L, settings.lastSyncedRevision.first())
        coVerify { api.putSnapshot(base, "old-access", match { it.baseRevision == 3L && !it.force }) }
    }
    @Test fun invalidUploadAcknowledgementDoesNotAdvanceSyncMetadata() = runTest {
        signIn(); settings.saveSyncMeta(3,100)
        coEvery { api.putSnapshot(any(),any(),any()) } returns CloudSnapshotDto()
        assertTrue(repository().syncNow() is SyncOutcome.Error)
        assertEquals(3L,settings.lastSyncedRevision.first())
    }
    @Test fun forcePushExplicitlyOverridesTheCloudRevision() = runTest {
        signIn(); coEvery { api.putSnapshot(any(), any(), any()) } returns snapshot(revision = 9)
        assertEquals(SyncOutcome.Synced(9, false), repository().syncNow(SyncStrategy.FORCE_PUSH))
        coVerify { api.putSnapshot(base, "old-access", match { it.force }) }
        coVerify(exactly = 0) { api.getSnapshot(any(), any()) }
    }
    @Test fun forcePullCanReplacePopulatedLocalDataAndDailyState() = runTest {
        signIn(); val cloud = populated.copy(dailyChallengeEntry = DailyChallengeEntryDto("2026-11-28", 1), dailyCompletedDates = setOf("2026-11-27"))
        coEvery { api.getSnapshot(any(), any()) } returns snapshot(cloud)
        assertEquals(SyncOutcome.Synced(7, true), repository().syncNow(SyncStrategy.FORCE_PULL))
        assertEquals(cloud, local.restored)
    }
    @Test fun missingForcePullDoesNotEraseLocalGames() = runTest {
        signIn(); coEvery { api.getSnapshot(any(), any()) } returns CloudSnapshotDto()
        assertTrue(repository().syncNow(SyncStrategy.FORCE_PULL) is SyncOutcome.Error); assertEquals(0, local.restoreCalls)
    }
    @Test fun invalidChecksumAndUnsupportedSchemaNeverRestore() = runTest {
        signIn()
        for (bad in listOf(snapshot().copy(checksum = "broken"), snapshot().copy(schemaVersion = 2))) {
            coEvery { api.getSnapshot(any(), any()) } returns bad
            assertTrue(repository().syncNow(SyncStrategy.FORCE_PULL) is SyncOutcome.Error)
        }
        assertEquals(0, local.restoreCalls)
    }
    @Test fun firstSyncRestoreRejectsDanglingForeignKeysBeforeTouchingRoom() = runTest {
        signIn(); local.payload = empty
        coEvery { api.getSnapshot(any(), any()) } returns snapshot(populated.copy(boards = listOf(board.copy(folderId = 999))))
        assertTrue(repository().syncNow() is SyncOutcome.Error); assertEquals(0, local.restoreCalls)
    }
    @Test fun networkErrorsReturnAnOutcomeAndClearBusyState() = runTest {
        signIn(); coEvery { api.getSnapshot(any(), any()) } throws CloudApiException(0, "network_error", "Offline")
        val repo = repository(); assertEquals(SyncOutcome.Error("Offline"), repo.syncNow()); runCurrent()
        assertFalse(repo.sessionState.value.isSyncing)
    }
    @Test fun concurrent401sRefreshExactlyOnceAndRetryWithTheNewToken() = runTest {
        signIn(); val renewed = auth.copy(accessToken = "fresh", refreshToken = "rotated")
        val barrier = CompletableDeferred<Unit>(); var calls = 0
        coEvery { api.streakLeaderboard(base, "old-access", 50) } coAnswers { calls++; if (calls == 2) barrier.complete(Unit); barrier.await(); throw CloudApiException(401,"expired","Expired") }
        coEvery { api.refresh(base, "old-refresh") } returns renewed
        coEvery { api.streakLeaderboard(base, "fresh", 50) } returns LeaderboardResponseDto("streak")
        val repo = repository()
        val results = listOf(async { repo.fetchStreakLeaderboard() }, async { repo.fetchStreakLeaderboard() }).awaitAll()
        assertTrue(results.all { it.isSuccess }); assertEquals("rotated", settings.refreshToken.first())
        coVerify(exactly = 1) { api.refresh(base,"old-refresh") }
    }
    @Test fun invalidRefreshClearsOnlyTheExpiredSession() = runTest {
        signIn(); coEvery { api.streakLeaderboard(any(), any(), any()) } throws CloudApiException(401,"expired","Expired")
        coEvery { api.refresh(any(), any()) } throws CloudApiException(401,"invalid_refresh_token","Expired")
        assertTrue(repository().fetchStreakLeaderboard().isFailure); assertNull(settings.cachedUser.first())
    }
    @Test fun anInFlightRefreshCannotRecreateALoggedOutSession() = runTest {
        signIn(); val entered = CompletableDeferred<Unit>(); val resume = CompletableDeferred<Unit>()
        coEvery { api.streakLeaderboard(any(), any(), any()) } throws CloudApiException(401,"expired","Expired")
        coEvery { api.refresh(any(), any()) } coAnswers { entered.complete(Unit); resume.await(); auth.copy(accessToken = "fresh") }
        val result = async { repository().fetchStreakLeaderboard() }
        entered.await(); settings.clearAuthSession(); resume.complete(Unit)
        assertTrue(result.await().isFailure); assertNull(settings.accessToken.first())
    }
    @Test fun publicLeaderboardsUseNoBearerAndAllFiltersArePreserved() = runTest {
        coEvery { api.dailyLeaderboard(base,null,"2026-11-28",10) } returns LeaderboardResponseDto("daily")
        coEvery { api.classicLeaderboard(base,null,"Default9x9","Easy",20) } returns LeaderboardResponseDto("classic")
        coEvery { api.streakLeaderboard(base,null,30) } returns LeaderboardResponseDto("streak")
        val repo = repository()
        assertTrue(repo.fetchDailyLeaderboard("2026-11-28",10).isSuccess)
        assertTrue(repo.fetchClassicLeaderboard(GameType.Default9x9,GameDifficulty.Easy,20).isSuccess)
        assertTrue(repo.fetchStreakLeaderboard(30).isSuccess)
    }
    @Test fun signingInSucceedsEvenWhenTheImmediateSyncIsOffline() = runTest {
        coEvery { api.oneTapLogin(base,any()) } returns auth
        coEvery { api.getSnapshot(any(), any()) } throws CloudApiException(0,"network_error","Offline")
        assertEquals(user, repository().oneTapLogin().getOrThrow()); assertEquals(user, settings.cachedUser.first())
    }
    @Test fun registrationLoginBindingAndProfileUseTheirExactContracts() = runTest {
        coEvery { api.register(base,any()) } returns auth
        coEvery { api.login(base,any()) } returns auth
        coEvery { api.getSnapshot(any(),any()) } throws CloudApiException(0,"network_error","Offline")
        val bound = user.copy(username="player",isGuest=false)
        coEvery { api.bindCredentials(base,"old-access",any()) } returns bound
        coEvery { api.updateProfile(base,"old-access",any()) } returns bound.copy(displayName="Changed",avatarSeed=3)
        val repo = repository()
        assertTrue(repo.register("player","secret").isSuccess); assertTrue(repo.login("player","secret").isSuccess)
        assertEquals(bound,repo.bindCredentials("player","secret").getOrThrow())
        assertEquals(3,repo.updateProfile("Changed",3).getOrThrow().avatarSeed)
        assertEquals("Changed",settings.cachedUser.first()?.displayName)
    }
    @Test fun logoutWhileOfflineClearsCredentialsAndMetadataButKeepsOfflineGames() = runTest {
        signIn(); settings.saveSyncMeta(9,100)
        coEvery { api.logout(any(),any()) } throws CloudApiException(0,"network_error","Offline")
        repository().logout(); assertNull(settings.accessToken.first()); assertEquals(0L,settings.lastSyncedRevision.first())
        assertEquals(populated,local.payload); assertEquals(0,local.restoreCalls)
    }
    @Test fun pendingScoresFlushAfterSuccessfulSyncAndRemainQueuedOnFailure() = runTest {
        signIn(); settings.enqueuePendingScore(score)
        coEvery { api.getSnapshot(any(),any()) } returns snapshot()
        coEvery { api.submitScore(any(),any(),any()) } throws CloudApiException(0,"network_error","Offline")
        val repo=repository(); assertTrue(repo.syncNow() is SyncOutcome.Synced); assertEquals(1,settings.pendingScores.first().size)
        coEvery { api.submitScore(any(),any(),any()) } returns ScoreSubmissionResponse("id",true)
        coEvery { api.putSnapshot(any(),any(),any()) } returns snapshot(revision=8)
        assertTrue(repo.syncNow() is SyncOutcome.Synced); assertTrue(settings.pendingScores.first().isEmpty())
    }
    @Test fun completionIsPureOfflineWhenSignedOut() = runTest {
        repository().onGameCompleted(board,10000).join()
        assertTrue(settings.pendingScores.first().isEmpty())
        coVerify(exactly=0) { api.submitScore(any(),any(),any()) }
    }
    @Test fun completionQueuesDeterministicDailyScoreAndSchedulesSyncWithoutFailing() = runTest {
        signIn(); local.payload=populated.copy(dailyChallengeEntry=DailyChallengeEntryDto("2026-11-28",1))
        coEvery { api.submitScore(any(),any(),any()) } throws CloudApiException(0,"network_error","Offline")
        coEvery { api.getSnapshot(any(),any()) } throws CloudApiException(0,"network_error","Offline")
        repository().onGameCompleted(board,12345,2,1).join()
        val score=settings.pendingScores.first().single()
        assertEquals(CloudSyncRepository.sha256("Default9x9:${board.initialBoard}"),score.boardHash)
        assertTrue(score.isDaily); assertEquals("2026-11-28",score.dailyDate); assertEquals(12345L,score.durationMs)
        assertEquals(StatsSummaryDto(2,1,2,1),score.statsSummary)
    }
    @Test fun deviceKeyCreationIsAtomicStableAndThirtyTwoHexCharacters() = runTest {
        val keys=(1..6).map { async { settings.getOrCreateDeviceKey() } }.awaitAll()
        assertEquals(1,keys.toSet().size); assertTrue(keys.first().matches(Regex("[0-9a-f]{32}")))
        settings.clearAuthSession(); assertEquals(keys.first(),settings.getOrCreateDeviceKey())
    }
    @Test fun changingServerClearsCredentialsAndQueuesBeforeAnyNewHostRequest() = runTest {
        signIn(); settings.saveSyncMeta(5,100); settings.enqueuePendingScore(score)
        settings.setServerBaseUrl("http://127.0.0.1:3020///")
        assertEquals("http://127.0.0.1:3020",settings.serverBaseUrl.first()); assertNull(settings.accessToken.first())
        assertEquals(0L,settings.lastSyncedRevision.first()); assertTrue(settings.pendingScores.first().isEmpty())
        assertTrue(runCatching { settings.setServerBaseUrl("http://user:password@localhost") }.isFailure)
    }
    @Test fun queuedScoresAreScopedToTheAccountAndDuplicatesKeepTheBest() = runTest {
        signIn(); settings.enqueuePendingScore(score); settings.enqueuePendingScore(score.copy(durationMs=50000)); settings.enqueuePendingScore(score.copy(durationMs=40000))
        assertEquals(40000L,settings.pendingScores.first().single().durationMs)
        settings.clearAuthSession(); signIn(); assertEquals(1,settings.pendingScores.first().size)
        settings.saveAuthSession(auth.copy(user=user.copy(id="other-user")))
        assertTrue(settings.pendingScores.first().isEmpty()); assertEquals(0L,settings.lastSyncedRevision.first())
    }
    @Test fun checksumIgnoresRoomOrderAndCompletedDateSetOrder() {
        val a=empty.copy(boards=listOf(board,board.copy(uid=2)),dailyCompletedDates=linkedSetOf("2026-11-28","2026-11-27"))
        val b=a.copy(boards=a.boards.reversed(),dailyCompletedDates=a.dailyCompletedDates.reversed().toSet())
        assertEquals(CloudSyncRepository.checksum(a),CloudSyncRepository.checksum(b))
    }
    @Test fun jsonbReorderedNestedTechniqueMapsHaveTheSameChecksumAndRestore() = runTest {
        signIn()
        val counts=com.kaajjo.libresudoku.core.generator.rating.Technique.entries.associateWith { it.ordinal }
        val metadata=com.kaajjo.libresudoku.core.qqwing.models.RatingMetadata("v1",com.kaajjo.libresudoku.core.generator.rating.LogicTier.SINGLES,counts)
        val original=populated.copy(boards=listOf(board.copy(ratingMetadata=metadata)))
        val reordered=original.copy(boards=listOf(board.copy(ratingMetadata=metadata.copy(techniqueCounts=counts.toList().reversed().toMap()))))
        assertEquals(CloudSyncRepository.checksum(original),CloudSyncRepository.checksum(reordered))
        coEvery { api.getSnapshot(any(),any()) } returns snapshot(reordered).copy(checksum=CloudSyncRepository.checksum(original))
        assertTrue(repository().syncNow(SyncStrategy.FORCE_PULL) is SyncOutcome.Synced)
    }
    @Test fun originalV1ChecksumStillVerifiesAfterJsonbReordersTechniqueMaps() = runTest {
        signIn()
        val counts=com.kaajjo.libresudoku.core.generator.rating.Technique.entries.associateWith { it.ordinal }
        val metadata=com.kaajjo.libresudoku.core.qqwing.models.RatingMetadata("v1",com.kaajjo.libresudoku.core.generator.rating.LogicTier.SINGLES,counts)
        val original=populated.copy(boards=listOf(board.copy(ratingMetadata=metadata)))
        val legacyHash=CloudSyncRepository.sha256(CloudJson.encodeToString(original.canonical()))
        val reordered=original.copy(boards=listOf(board.copy(ratingMetadata=metadata.copy(techniqueCounts=counts.toList().reversed().toMap()))))
        coEvery { api.getSnapshot(any(),any()) } returns snapshot(reordered).copy(checksum=legacyHash)
        assertTrue(repository().syncNow(SyncStrategy.FORCE_PULL) is SyncOutcome.Synced)
        coEvery { api.getSnapshot(any(),any()) } returns snapshot(reordered.copy(boards=listOf(board.copy(ratingMetadata=metadata.copy(techniqueCounts=counts.mapValues { it.value+1 }))))).copy(checksum=legacyHash)
        assertTrue(repository().syncNow(SyncStrategy.FORCE_PULL) is SyncOutcome.Error)
    }
}
