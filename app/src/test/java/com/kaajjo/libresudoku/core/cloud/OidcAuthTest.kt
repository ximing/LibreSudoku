package com.kaajjo.libresudoku.core.cloud

import android.net.Uri
import androidx.datastore.preferences.core.PreferenceDataStoreFactory
import io.mockk.coEvery
import io.mockk.coVerify
import io.mockk.mockk
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.job
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runTest
import org.junit.After
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.IOException
import java.nio.file.Files
import java.util.Base64

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = android.app.Application::class)
@OptIn(ExperimentalCoroutinesApi::class)
class OidcAuthTest {
    private val base = CloudSettingsManager.DEFAULT_SERVER_URL
    private val user = CloudUser("aimo-user", displayName = "Aimo", oidcLinked = true, hasPassword = false)
    private val auth = AuthResponse("access", "refresh", user = user)
    private lateinit var directory: java.io.File
    private lateinit var storeScope: CoroutineScope
    private lateinit var settings: CloudSettingsManager
    private lateinit var api: CloudApiClient
    private lateinit var local: CloudLocalStore

    private fun openStore() {
        storeScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
        settings = CloudSettingsManager(PreferenceDataStoreFactory.create(scope = storeScope,
            produceFile = { directory.resolve("cloud.preferences_pb") }))
    }
    @Before fun setup() {
        directory = Files.createTempDirectory("oidc-test").toFile()
        openStore()
        api = mockk()
        local = mockk()
        coEvery { local.backup() } returns CloudBackupPayload(emptyList(), emptyList(), emptyList(), emptyList())
        coEvery { api.startMobileOidc(any(), any(), any()) } returns OidcMobileStartResponse("https://auth.example/authorize")
        coEvery { api.exchangeMobileOidc(any(), any()) } returns auth
        coEvery { api.getSnapshot(any(), any()) } throws IOException("Offline")
    }
    @After fun cleanup() {
        OidcCallbackBus.pending.value?.let { OidcCallbackBus.consume(it) }
        runBlocking { storeScope.coroutineContext.job.cancelAndJoin() }
        directory.deleteRecursively()
    }
    private fun TestScope.repository() = CloudSyncRepository(settings, api, local, backgroundScope, "Test phone")
    private fun callback(query: String = "ticket=one-use-ticket&mode=login") =
        Uri.parse("libresudoku://oidc/callback?$query")
    private fun failure(result: Result<*>) = (result.exceptionOrNull() as OidcAuthException).reason

    @Test fun pkceChallengeMatchesRfc7636S256Vector() {
        assertEquals("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
            OidcPkce.challenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"))
    }
    @Test fun verifiersContain32RandomBytesAndUseUnpaddedBase64url() {
        val values = (1..100).map { OidcPkce.verifier() }
        assertEquals(100, values.toSet().size)
        values.forEach {
            assertTrue(it.matches(Regex("[A-Za-z0-9_-]{43}")))
            assertEquals(32, Base64.getUrlDecoder().decode(it).size)
            assertTrue(OidcPkce.challenge(it).matches(Regex("[A-Za-z0-9_-]{43}")))
        }
    }
    @Test fun loginSendsOnlyTheChallengeAndPersistsTheVerifierBeforeBrowserLaunch() = runTest {
        val pending = repository().startOidcAuth().getOrThrow()
        val saved = settings.pendingOidcAuth.first()!!
        assertEquals("login", saved.mode)
        assertEquals(base, saved.baseUrl)
        assertEquals(pending.appChallenge, OidcPkce.challenge(saved.verifier))
        coVerify { api.startMobileOidc(base, OidcMobileStartRequest("login", pending.appChallenge, "Test phone"), null) }
    }
    @Test fun processRecreationRetainsVerifierAndExchangesTheTicketExactlyOnce() = runTest {
        repository().startOidcAuth().getOrThrow()
        val verifier = settings.pendingOidcVerifier.first()
        storeScope.coroutineContext.job.cancelAndJoin()
        openStore()
        val recreated = repository()
        assertEquals(user, recreated.completeOidcCallback(callback()).getOrThrow())
        assertEquals(auth.accessToken, settings.accessToken.first())
        assertTrue(settings.cachedUser.first()!!.oidcLinked)
        assertNull(settings.pendingOidcVerifier.first())
        assertEquals(OidcFailure.NO_PENDING_AUTH, failure(recreated.completeOidcCallback(callback())))
        coVerify(exactly = 1) { api.exchangeMobileOidc(base, OidcMobileExchangeRequest("one-use-ticket", verifier!!, "Test phone")) }
    }
    @Test fun offlineSyncDoesNotTurnASuccessfulExchangeIntoAFailedLogin() = runTest {
        val repo = repository()
        repo.startOidcAuth().getOrThrow()
        assertTrue(repo.completeOidcCallback(callback()).isSuccess)
        assertEquals(user, settings.cachedUser.first())
        coVerify { api.getSnapshot(base, "access") }
    }
    @Test fun unsolicitedCallbacksNeverReachTheExchangeEndpoint() = runTest {
        assertEquals(OidcFailure.NO_PENDING_AUTH, failure(repository().completeOidcCallback(callback())))
        coVerify(exactly = 0) { api.exchangeMobileOidc(any(), any()) }
    }
    @Test fun malformedOrMismatchedCallbacksPreserveTheRealPendingLogin() = runTest {
        val repo = repository()
        repo.startOidcAuth().getOrThrow()
        val validPending = settings.pendingOidcAuth.first()
        val invalid = listOf(
            "https://oidc/callback?ticket=x&mode=login",
            "libresudoku://oidc/callback/extra?ticket=x&mode=login",
            "libresudoku://oidc/callback?ticket=x&mode=login#fragment",
            "libresudoku://other/callback?ticket=x&mode=login",
            callback("ticket=x&mode=bind").toString(),
            callback("ticket=x&mode=login&mode=login").toString(),
            callback("ticket=x&ticket=y&mode=login").toString(),
            callback("ticket=&mode=login").toString(),
            callback("ticket=x").toString(),
            callback("ticket=x&error=access_denied&mode=login").toString())
        invalid.forEach { assertEquals(it, OidcFailure.INVALID_CALLBACK, failure(repo.completeOidcCallback(Uri.parse(it)))) }
        assertEquals(validPending, settings.pendingOidcAuth.first())
        coVerify(exactly = 0) { api.exchangeMobileOidc(any(), any()) }
    }
    @Test fun providerCancellationConsumesPendingAuthAndKeepsLocalAccount() = runTest {
        val guest = user.copy(oidcLinked = false, isGuest = true)
        settings.saveAuthSession(auth.copy(user = guest))
        val repo = repository()
        repo.startOidcAuth("bind").getOrThrow()
        assertEquals(OidcFailure.CANCELLED, failure(repo.completeOidcCallback(callback("error=access_denied&mode=bind"))))
        assertEquals(guest, settings.cachedUser.first())
        assertNull(settings.pendingOidcAuth.first())
        coVerify(exactly = 0) { api.exchangeMobileOidc(any(), any()) }
    }
    @Test fun providerFailureIsTypedAndNeverLeaksErrorTextAsAUserMessage() = runTest {
        val repo = repository()
        repo.startOidcAuth().getOrThrow()
        val result = repo.completeOidcCallback(callback("error=provider_internal_secret&mode=login"))
        assertEquals(OidcFailure.INVALID_CALLBACK, failure(result))
        assertFalse(result.exceptionOrNull()!!.message!!.contains("secret"))
        assertNull(settings.pendingOidcAuth.first())
    }
    @Test fun failedExchangeKeepsVerifierForRetryAndDoesNotSaveSession() = runTest {
        coEvery { api.exchangeMobileOidc(any(), any()) } throws IOException("Offline")
        val repo = repository()
        repo.startOidcAuth().getOrThrow()
        assertTrue(repo.completeOidcCallback(callback()).isFailure)
        assertNotNull(settings.pendingOidcAuth.first())
        assertNull(settings.accessToken.first())
    }
    @Test fun bindRequiresAUserAndUsesBearerWithoutChangingAccountIdentity() = runTest {
        val repo = repository()
        assertEquals(OidcFailure.SESSION_CHANGED, failure(repo.startOidcAuth("bind")))
        val guest = user.copy(isGuest = true, oidcLinked = false)
        settings.saveAuthSession(auth.copy(user = guest))
        val pending = repo.startOidcAuth("bind").getOrThrow()
        assertEquals(user, repo.completeOidcCallback(callback("ticket=bind-ticket&mode=bind")).getOrThrow())
        coVerify { api.startMobileOidc(base, OidcMobileStartRequest("bind", pending.appChallenge, "Test phone"), "access") }
    }
    @Test fun bindRejectsAnExchangeForAnotherUserWithoutReplacingTheOriginalSession() = runTest {
        settings.saveAuthSession(auth.copy(user = user.copy(id = "local-player", oidcLinked = false)))
        val repo = repository()
        repo.startOidcAuth("bind").getOrThrow()
        assertEquals(OidcFailure.INVALID_CALLBACK, failure(repo.completeOidcCallback(callback("ticket=x&mode=bind"))))
        assertEquals("local-player", settings.cachedUser.first()!!.id)
    }
    @Test fun logoutServerChangeAndPasswordLoginInvalidatePendingBrowserAuth() = runTest {
        val repo = repository()
        repo.startOidcAuth().getOrThrow()
        settings.clearAuthSession()
        assertNull(settings.pendingOidcAuth.first())
        repo.startOidcAuth().getOrThrow()
        settings.setServerBaseUrl("https://other.example")
        assertNull(settings.pendingOidcAuth.first())
        repo.startOidcAuth().getOrThrow()
        settings.saveAuthSession(auth)
        assertNull(settings.pendingOidcAuth.first())
    }
    @Test fun tokenRefreshPreservesPendingBindVerifier() = runTest {
        settings.saveAuthSession(auth)
        repository().startOidcAuth("bind").getOrThrow()
        val pending = settings.pendingOidcAuth.first()
        assertTrue(settings.rotateIfCurrent(base, "access", auth.copy(accessToken = "renewed")))
        assertEquals(pending, settings.pendingOidcAuth.first())
    }
    @Test fun anExchangeCannotReviveASessionInvalidatedWhileItWasInFlight() = runTest {
        val entered = CompletableDeferred<Unit>()
        val resume = CompletableDeferred<Unit>()
        coEvery { api.exchangeMobileOidc(any(), any()) } coAnswers {
            entered.complete(Unit)
            resume.await()
            auth
        }
        val repo = repository()
        repo.startOidcAuth().getOrThrow()
        val result = async { repo.completeOidcCallback(callback()) }
        entered.await()
        settings.clearAuthSession()
        resume.complete(Unit)
        assertEquals(OidcFailure.SESSION_CHANGED, failure(result.await()))
        assertNull(settings.cachedUser.first())
    }
    @Test fun unlinkedExchangeResponsesNeverInstallTokens() = runTest {
        coEvery { api.exchangeMobileOidc(any(), any()) } returns auth.copy(user = user.copy(oidcLinked = false))
        val repo = repository()
        repo.startOidcAuth().getOrThrow()
        assertEquals(OidcFailure.INVALID_CALLBACK, failure(repo.completeOidcCallback(callback())))
        assertNull(settings.accessToken.first())
    }
    @Test fun browserFailureClearsOnlyItsOwnPendingLogin() = runTest {
        val repo = repository()
        val first = repo.startOidcAuth().getOrThrow()
        val second = repo.startOidcAuth().getOrThrow()
        repo.cancelOidcAuth(first.appChallenge)
        assertNotNull(settings.pendingOidcAuth.first())
        repo.cancelOidcAuth(second.appChallenge)
        assertNull(settings.pendingOidcAuth.first())
    }
    @Test fun nonWebAuthorizationUrlsAreRejectedBeforePersistingAuth() = runTest {
        coEvery { api.startMobileOidc(any(), any(), any()) } returns OidcMobileStartResponse("intent://unsafe")
        assertTrue(repository().startOidcAuth().isFailure)
        assertNull(settings.pendingOidcAuth.first())
    }
    @Test fun statusIsSilentlyDisabledWhenTheServerIsOfflineOrUnsupported() = runTest {
        coEvery { api.getOidcStatus(base) } throws IOException("Offline")
        assertFalse(repository().fetchOidcEnabled())
        coEvery { api.getOidcStatus(base) } returns OidcStatusResponse(true)
        assertTrue(repository().fetchOidcEnabled())
    }
    @Test fun callbackBusRetainsColdStartUriAndAllowsExactlyOneConsumer() {
        val uri = callback()
        OidcCallbackBus.publish(uri)
        assertEquals(uri, OidcCallbackBus.pending.value)
        assertTrue(OidcCallbackBus.consume(uri))
        assertFalse(OidcCallbackBus.consume(uri))
        OidcCallbackBus.publish(Uri.parse("libresudoku://oidc/callback/other"))
        assertNull(OidcCallbackBus.pending.value)
    }
}
