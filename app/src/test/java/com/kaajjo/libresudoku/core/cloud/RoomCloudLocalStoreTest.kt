package com.kaajjo.libresudoku.core.cloud

import android.content.Context
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.kaajjo.libresudoku.core.qqwing.GameDifficulty
import com.kaajjo.libresudoku.core.qqwing.GameType
import com.kaajjo.libresudoku.data.database.AppDatabase
import com.kaajjo.libresudoku.data.database.model.Folder
import com.kaajjo.libresudoku.data.database.model.SavedGame
import com.kaajjo.libresudoku.data.database.model.SudokuBoard
import com.kaajjo.libresudoku.data.datastore.AppSettingsManager
import io.mockk.coEvery
import io.mockk.every
import io.mockk.mockk
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.decodeFromString
import kotlinx.serialization.encodeToString
import org.junit.After
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.time.Duration
import java.time.ZonedDateTime

@RunWith(RobolectricTestRunner::class)
@Config(sdk=[28])
class RoomCloudLocalStoreTest {
    private lateinit var db: AppDatabase
    private lateinit var daily: MutableStateFlow<Pair<String,Long>?>
    private lateinit var dates: MutableStateFlow<Set<String>>
    private lateinit var appSettings: AppSettingsManager
    private lateinit var store: RoomCloudLocalStore
    private val board=SudokuBoard(1,"0".repeat(81),"1".repeat(81),GameDifficulty.Easy,GameType.Default9x9)
    private val empty=CloudBackupPayload(emptyList(),emptyList(),emptyList(),emptyList())
    @Before fun setup() {
        db=Room.inMemoryDatabaseBuilder(ApplicationProvider.getApplicationContext<Context>(),AppDatabase::class.java).build()
        daily=MutableStateFlow(null); dates=MutableStateFlow(emptySet()); appSettings=mockk()
        every { appSettings.dailyChallengeEntry } returns daily
        every { appSettings.dailyCompletedDates } returns dates
        coEvery { appSettings.restoreDailyChallengeState(any(),any()) } coAnswers { daily.value=firstArg();dates.value=secondArg();Unit }
        store=RoomCloudLocalStore(db,appSettings)
    }
    @After fun cleanup() { db.close() }
    @Test fun backupRoundTripsExistingSerializersAndRestoresAllTablesAndDailyState() = runBlocking {
        val now=ZonedDateTime.parse("2026-11-28T12:00:00+08:00")
        val payload=empty.copy(folders=listOf(Folder(2,"Daily",now)),boards=listOf(board.copy(folderId=2)),
            savedGames=listOf(SavedGame(1,"0".repeat(81),"",Duration.ofSeconds(30))),
            dailyChallengeEntry=DailyChallengeEntryDto("2026-11-28",1),dailyCompletedDates=setOf("2026-11-27"))
        val decoded=CloudJson.decodeFromString<CloudBackupPayload>(CloudJson.encodeToString(payload))
        store.restore(decoded)
        val backup=store.backup()
        assertEquals(decoded.canonical(),backup)
        assertEquals("2026-11-28" to 1L,daily.value)
        store.restore(empty)
        assertTrue(store.backup().boards.isEmpty());assertTrue(store.backup().folders.isEmpty())
        assertNull(daily.value);assertTrue(dates.value.isEmpty())
    }
    @Test fun invalidReferencesDoNotDeleteExistingBoards() = runBlocking {
        store.restore(empty.copy(boards=listOf(board)))
        assertTrue(runCatching { store.restore(empty.copy(boards=listOf(board.copy(folderId=999)))) }.isFailure)
        assertEquals(listOf(board),store.backup().boards)
    }
    @Test fun deletedDailyBoardDoesNotProduceAnUnrestorableBackup() = runBlocking {
        daily.value="2026-11-28" to 999L
        assertNull(store.backup().dailyChallengeEntry)
    }
    @Test fun datastoreFailureRollsBackTheRoomReplacement() = runBlocking {
        store.restore(empty.copy(boards=listOf(board)))
        var attempts=0
        coEvery { appSettings.restoreDailyChallengeState(any(),any()) } coAnswers { attempts++;if(attempts==1)error("Disk full");Unit }
        assertTrue(runCatching { store.restore(empty.copy(boards=listOf(board.copy(uid=2)))) }.isFailure)
        assertEquals(listOf(board),store.backup().boards)
    }
    @Test fun dailyRestoreHelperReplacesAndClearsKeysWithoutTouchingOtherSettings() = runBlocking {
        val real=AppSettingsManager(ApplicationProvider.getApplicationContext())
        real.setSoundEffectsEnabled(false)
        real.setDailyChallengeEntry("2026-11-28",1);real.markDailyCompleted("2026-11-27")
        real.restoreDailyChallengeState("2026-11-26" to 2L,setOf("2026-11-25"))
        assertEquals("2026-11-26" to 2L,real.dailyChallengeEntry.first());assertEquals(setOf("2026-11-25"),real.dailyCompletedDates.first())
        assertTrue(runCatching { real.restoreDailyChallengeState(null,setOf("invalid")) }.isFailure)
        assertEquals(setOf("2026-11-25"),real.dailyCompletedDates.first())
        real.restoreDailyChallengeState(null,emptySet())
        assertNull(real.dailyChallengeEntry.first());assertTrue(real.dailyCompletedDates.first().isEmpty());assertFalse(real.soundEffectsEnabled.first())
    }
}
