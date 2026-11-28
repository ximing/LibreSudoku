package com.kaajjo.libresudoku.core.cloud

import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test

class CloudApiClientTest {
    private lateinit var server: MockWebServer
    private lateinit var base: String
    private var status = 200
    private var response = ""
    @Before fun setup() {
        server = MockWebServer()
        server.start(); base=server.url("/").toString().trimEnd('/')
    }
    @After fun cleanup() { server.shutdown() }
    private fun respond() { server.enqueue(MockResponse().setResponseCode(status).setHeader("Content-Type","application/json").setBody(response)) }

    @Test fun oidcStatusStartAndExchangeUseTheMobileContract() = runBlocking {
        val api = CloudApiClient()
        response = """{"enabled":true}"""
        respond()
        assertTrue(api.getOidcStatus(base).enabled)
        assertEquals("/api/auth/oidc/status", server.takeRequest().path)
        response = """{"authorizeUrl":"https://auth.example/authorize"}"""
        respond()
        api.startMobileOidc(base, OidcMobileStartRequest("login", "challenge", "Phone"))
        val login = server.takeRequest()
        assertEquals("/api/auth/oidc/mobile/start", login.path)
        assertNull(login.getHeader("Authorization"))
        assertEquals(OidcMobileStartRequest("login", "challenge", "Phone"), CloudJson.decodeFromString<OidcMobileStartRequest>(login.body.readUtf8()))
        respond()
        api.startMobileOidc(base, OidcMobileStartRequest("bind", "challenge", "Phone"), "access")
        assertEquals("Bearer access", server.takeRequest().getHeader("Authorization"))
        response = """{"accessToken":"access","refreshToken":"refresh","user":{"id":"u","displayName":"Player","oidcLinked":true,"hasPassword":true}}"""
        respond()
        val result = api.exchangeMobileOidc(base, OidcMobileExchangeRequest("ticket", "verifier", "Phone"))
        val exchange = server.takeRequest()
        assertEquals("/api/auth/oidc/mobile/exchange", exchange.path)
        assertNull(exchange.getHeader("Authorization"))
        assertEquals(OidcMobileExchangeRequest("ticket", "verifier", "Phone"), CloudJson.decodeFromString<OidcMobileExchangeRequest>(exchange.body.readUtf8()))
        assertTrue(result.user.oidcLinked)
        assertTrue(result.user.hasPassword)
    }
    @Test fun legacyUserResponsesRemainCompatibleWithoutOidcFields() {
        val user = CloudJson.decodeFromString<CloudUser>("""{"id":"old","displayName":"Guest"}""")
        assertFalse(user.oidcLinked)
        assertFalse(user.hasPassword)
    }

    @Test fun requestSerializesCamelCaseOmitsNullsAndAcceptsRegister201() = runBlocking {
        status=201
        response="""{"accessToken":"access","refreshToken":"refresh","expiresInSec":900,"user":{"id":"u","displayName":"Player","isGuest":false,"avatarSeed":2,"createdAt":"now"},"futureField":true}"""
        respond()
        val result=CloudApiClient().register(base,RegisterRequest("player","secret"))
        assertEquals("access",result.accessToken); assertNull(result.user.username)
        val request=server.takeRequest()
        val body=request.body.readUtf8()
        assertTrue(body.contains("\"username\":\"player\"")); assertFalse(body.contains("displayName")); assertNull(request.getHeader("Authorization"))
    }
    @Test fun optionalBearerAndEncodedLeaderboardFiltersFollowTheContract() = runBlocking {
        response="""{"board":"daily","entries":[{"rank":1,"userId":"u","displayName":"Player","avatarSeed":0,"isMe":true}],"myEntry":null,"totalPlayers":1}"""
        val api=CloudApiClient()
        respond()
        val board=api.dailyLeaderboard(base,"token","2026-11-28",10)
        val request=server.takeRequest()
        assertEquals("Bearer token",request.getHeader("Authorization")); assertEquals("/api/v1/leaderboards/daily?date=2026-11-28&limit=10",request.path)
        assertNull(board.entries.single().durationMs)
        respond(); api.streakLeaderboard(base,null,50); assertNull(server.takeRequest().getHeader("Authorization"))
    }
    @Test fun revisionConflictRetainsTheServerSnapshotForResolution() = runBlocking {
        status=409
        response="""{"error":"revision_conflict","message":"Newer save","serverSnapshot":{"exists":true,"revision":12,"schemaVersion":1,"payload":{},"checksum":"x","deviceName":"Phone","updatedAt":null}}"""
        respond()
        val error=runCatching { CloudApiClient().getSnapshot(base,"token") }.exceptionOrNull() as CloudApiException
        assertEquals(409,error.statusCode); assertEquals("revision_conflict",error.errorCode)
        assertEquals(12L,error.conflictSnapshot?.revision)
    }
    @Test fun usernameTakenAndUnauthorizedAreTypedErrors() = runBlocking {
        for ((code,name) in listOf(409 to "username_taken",401 to "unauthorized")) {
            status=code; response="""{"error":"$name","message":"Try again"}"""
            respond()
            val error=runCatching { CloudApiClient().me(base,"token") }.exceptionOrNull() as CloudApiException
            assertEquals(code,error.statusCode); assertEquals(name,error.errorCode)
        }
    }
    @Test fun invalidSuccessBodyAndNonJsonServerErrorsAreSanitized() = runBlocking {
        response="not json"
        respond()
        val invalid=runCatching { CloudApiClient().checkHealth(base) }.exceptionOrNull() as CloudApiException
        assertEquals("invalid_response",invalid.errorCode)
        status=502; response="<html>sensitive reverse proxy details</html>"
        respond()
        val gateway=runCatching { CloudApiClient().checkHealth(base) }.exceptionOrNull() as CloudApiException
        assertFalse(gateway.message.contains("sensitive")); assertEquals(502,gateway.statusCode)
    }
    @Test fun unavailableServerIsANetworkErrorWithoutExposingCredentials() = runBlocking {
        server.shutdown()
        val error=runCatching { CloudApiClient().checkHealth(base) }.exceptionOrNull() as CloudApiException
        assertEquals(0,error.statusCode); assertEquals("network_error",error.errorCode)
    }
}
