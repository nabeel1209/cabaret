package com.music.bitchord.desktop

import com.music.bitchord.data.listentogether.JoinRequest
import com.music.bitchord.data.listentogether.PartyMembership
import com.music.bitchord.data.listentogether.PartyPlayback
import com.music.bitchord.data.listentogether.PartyTrack
import io.ktor.client.HttpClient
import io.ktor.client.call.body
import io.ktor.client.engine.cio.CIO
import io.ktor.client.plugins.HttpTimeout
import io.ktor.client.plugins.contentnegotiation.ContentNegotiation
import io.ktor.client.plugins.websocket.DefaultClientWebSocketSession
import io.ktor.client.plugins.websocket.WebSockets
import io.ktor.client.plugins.websocket.webSocketSession
import io.ktor.client.request.header
import io.ktor.client.request.post
import io.ktor.client.request.setBody
import io.ktor.http.ContentType
import io.ktor.http.contentType
import io.ktor.http.isSuccess
import io.ktor.serialization.kotlinx.json.json
import io.ktor.websocket.Frame
import io.ktor.websocket.close
import io.ktor.websocket.readText
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.json.*
import org.junit.Assume.assumeTrue
import java.util.UUID
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import kotlin.test.fail

/** Opt-in smoke test: one temporary room, synthetic identities, no user account or audio. */
class DesktopListenTogetherLiveTest {
    @Test fun desktopTransportSpeaksMobilePartyProtocol() = runBlocking<Unit> {
        val base = System.getenv("BITCHORD_PARTY_SMOKE_URL")?.trimEnd('/')
        assumeTrue("Set BITCHORD_PARTY_SMOKE_URL to run against a real party server", !base.isNullOrBlank())
        val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }
        val client = HttpClient(CIO) {
            install(ContentNegotiation) { json(json) }
            install(WebSockets)
            install(HttpTimeout) { requestTimeoutMillis = 40_000; connectTimeoutMillis = 30_000 }
        }
        val memberships = mutableListOf<PartyMembership>()
        val sockets = mutableListOf<DefaultClientWebSocketSession>()
        try {
            suspend fun enter(path: String, name: String): PartyMembership {
                val id = UUID.randomUUID().toString().replace("-", "")
                val response = client.post("$base$path") {
                    contentType(ContentType.Application.Json)
                    setBody(JoinRequest(id, "desktop-smoke-$id", name, maxMembers = 2))
                }
                assertTrue(response.status.isSuccess(), "Party request returned ${response.status}")
                return response.body<PartyMembership>().also(memberships::add)
            }
            suspend fun connect(member: PartyMembership): DefaultClientWebSocketSession {
                val ws = client.webSocketSession(
                    urlString = "${base!!.replaceFirst("https://", "wss://").replaceFirst("http://", "ws://")}/ws/parties/${member.code}",
                    block = { header("Authorization", "Bearer ${member.token}") },
                )
                sockets += ws
                return ws
            }
            suspend fun receive(ws: DefaultClientWebSocketSession, type: String,
                accept: (JsonObject) -> Boolean = { true }): JsonObject = withTimeout(20_000) {
                while (true) {
                    val frame = ws.incoming.receive()
                    if (frame !is Frame.Text) continue
                    val body = json.parseToJsonElement(frame.readText()).jsonObject
                    if (body["type"]?.jsonPrimitive?.content == "error") fail("Party rejected smoke-test command")
                    if (body["type"]?.jsonPrimitive?.content == type && accept(body)) return@withTimeout body
                }
                @Suppress("UNREACHABLE_CODE") error("No frame")
            }
            suspend fun control(ws: DefaultClientWebSocketSession, action: String,
                fields: JsonObjectBuilder.() -> Unit = {}) {
                ws.send(Frame.Text(buildJsonObject {
                    put("type", "control"); put("action", action); fields()
                }.toString()))
            }
            val host = enter("/api/parties", "Desktop compatibility host")
            val guest = enter("/api/parties/${host.code}/join", "Mobile protocol guest")
            assertEquals(host.code, guest.code)
            val a = connect(host)
            val b = connect(guest)
            val welcome = receive(b, "welcome")
            assertEquals(2, welcome["party"]!!.jsonObject["members"]!!.jsonArray.size)
            receive(a, "welcome")
            val track = PartyTrack("smoke-test1", "Protocol compatibility check", "BitChord", durationMs = 180_000)
            control(a, "setTrack") {
                put("track", json.encodeToJsonElement(PartyTrack.serializer(), track))
                put("positionMs", 0); put("isPlaying", true)
            }
            receive(b, "state") { it["playback"]?.jsonObject?.get("track")?.jsonObject?.get("videoId")?.jsonPrimitive?.content == track.videoId }
            control(b, "pause") { put("positionMs", 12_000) }
            val paused = receive(a, "state") {
                it["playback"]?.jsonObject?.get("isPlaying")?.jsonPrimitive?.booleanOrNull == false &&
                    it["playback"]?.jsonObject?.get("positionMs")?.jsonPrimitive?.longOrNull == 12_000L
            }
            assertEquals(12_000L, json.decodeFromJsonElement(PartyPlayback.serializer(), paused["playback"]!!).positionMs)
            control(a, "seek") { put("positionMs", 30_000) }
            receive(b, "state") { it["playback"]?.jsonObject?.get("positionMs")?.jsonPrimitive?.longOrNull == 30_000L }

            if (welcome["supportsQueueStart"]?.jsonPrimitive?.booleanOrNull == true) {
                val second = track.copy(videoId = "smoke-test2")
                val third = track.copy(videoId = "smoke-test3")
                control(a, "setQueue") {
                    put("queue", buildJsonArray {
                        add(json.encodeToJsonElement(PartyTrack.serializer(), track))
                        add(json.encodeToJsonElement(PartyTrack.serializer(), second))
                    })
                    put("queueIndex", 0)
                    put("startPlayback", true)
                }
                suspend fun expectTrack(ws: DefaultClientWebSocketSession, videoId: String, index: Int) {
                    receive(ws, "state") {
                        val playback = json.decodeFromJsonElement(PartyPlayback.serializer(), it["playback"]!!)
                        playback.track?.videoId == videoId && playback.queueIndex == index
                    }
                }
                expectTrack(b, track.videoId, 0)
                control(b, "queueAdd") {
                    put("track", json.encodeToJsonElement(PartyTrack.serializer(), third))
                }
                receive(a, "queue") { it["queue"]?.jsonObject?.get("items")?.jsonArray?.size == 3 }
                control(b, "next")
                expectTrack(a, second.videoId, 1)
                control(a, "previous")
                expectTrack(b, track.videoId, 0)
            }
        } finally {
            sockets.forEach { runCatching { it.close() } }
            memberships.asReversed().forEach { member ->
                runCatching { client.post("$base/api/parties/${member.code}/leave") {
                    header("Authorization", "Bearer ${member.token}")
                } }
            }
            client.close()
        }
    }
}
