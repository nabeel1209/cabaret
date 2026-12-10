package com.music.bitchord.data.cabaret

import android.os.SystemClock
import com.music.bitchord.BuildConfig
import com.music.bitchord.data.listentogether.PartyMember
import com.music.bitchord.data.listentogether.ServerClock
import io.ktor.client.HttpClient
import io.ktor.client.call.body
import io.ktor.client.engine.okhttp.OkHttp
import io.ktor.client.plugins.HttpTimeout
import io.ktor.client.plugins.contentnegotiation.ContentNegotiation
import io.ktor.client.plugins.websocket.DefaultClientWebSocketSession
import io.ktor.client.plugins.websocket.WebSockets
import io.ktor.client.plugins.websocket.webSocket
import io.ktor.client.request.get
import io.ktor.client.request.header
import io.ktor.client.request.post
import io.ktor.client.request.setBody
import io.ktor.http.ContentType
import io.ktor.http.contentType
import io.ktor.http.isSuccess
import io.ktor.serialization.kotlinx.json.json
import io.ktor.websocket.Frame
import io.ktor.websocket.readText
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put

@Serializable
data class WatchPlayback(
    val videoId: String? = null,
    val status: String = "paused",
    val positionMs: Long = 0,
    val anchorMs: Long = 0,
    val seq: Long = 0,
) {
    fun positionAt(serverNow: Long?): Long =
        positionMs + if (status == "playing" && serverNow != null) (serverNow - anchorMs).coerceAtLeast(0) else 0
}

@Serializable
data class WatchRoom(
    val code: String,
    val members: List<PartyMember>,
    val playback: WatchPlayback,
)

object CabaretWatch {
    data class State(
        val room: WatchRoom? = null,
        val memberId: String? = null,
        val live: Boolean = false,
        val clockReady: Boolean = false,
        val pending: Boolean = false,
        val error: String? = null,
        val closed: Boolean = false,
    ) {
        val host: Boolean get() = room?.members?.any { it.memberId == memberId && it.isHost } == true
    }

    @Serializable
    private data class Membership(val code: String, val token: String, val you: PartyMember, val party: WatchRoom)

    private val json = Json { ignoreUnknownKeys = true }
    private val http = HttpClient(OkHttp) {
        followRedirects = false
        install(HttpTimeout) { requestTimeoutMillis = 12_000 }
        install(ContentNegotiation) { json(json) }
        install(WebSockets)
    }
    private val server = BuildConfig.LISTEN_TOGETHER_SERVER
    private val endpoint get() = "$server/api/watch-parties"
    private val clock = ServerClock(SystemClock::elapsedRealtime)
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val membershipLock = Mutex()
    private val stateStore = MutableStateFlow(State())
    val state = stateStore.asStateFlow()
    private var socket: DefaultClientWebSocketSession? = null
    private var membership: Membership? = null
    private var socketJob: Job? = null
    private var commandTimeout: Job? = null

    suspend fun enter(name: String, code: String?, beforeSwitch: suspend () -> Unit) = membershipLock.withLock {
        val response = http.post(endpoint + if (code == null) "" else "/$code/join") {
            contentType(ContentType.Application.Json)
            setBody(buildJsonObject { put("displayName", name) })
        }
        if (!response.status.isSuccess()) {
            val message = runCatching { response.body<JsonObject>()["message"]?.jsonPrimitive?.content }
                .onFailure { if (it is CancellationException) throw it }.getOrNull()
            throw IllegalStateException(message)
        }
        val joined = response.body<Membership>()
        try {
            beforeSwitch()
        } catch (failure: Exception) {
            withContext(NonCancellable) { release(joined) }
            throw failure
        }
        val previous = membership
        socketJob?.cancel()
        commandTimeout?.cancel()
        socket = null
        membership = joined
        stateStore.value = State(room = joined.party, memberId = joined.you.memberId)
        socketJob = scope.launch { connect(joined) }
        if (previous != null && previous.token != joined.token) scope.launch { release(previous) }
    }

    suspend fun leave() = membershipLock.withLock {
        val previous = membership
        clear(closed = false)
        if (previous != null) scope.launch { release(previous) }
    }

    private fun clear(closed: Boolean) {
        socketJob?.cancel()
        socketJob = null
        commandTimeout?.cancel()
        socket = null
        membership = null
        clock.reset()
        stateStore.value = State(closed = closed)
    }

    private suspend fun release(joined: Membership) {
        try {
            http.post("$endpoint/${joined.code}/leave") { header("Authorization", "Bearer ${joined.token}") }
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            // The server expires disconnected memberships.
        }
    }

    fun serverNowMs(): Long? = clock.serverNowMs()

    fun control(action: String, videoId: String? = null, positionMs: Long? = null) {
        val current = state.value
        val live = socket ?: return
        val playback = current.room?.playback ?: return
        if (!current.live || !current.host || current.pending) return
        val frame = buildJsonObject {
            put("type", "control")
            put("action", action)
            put("ifPlaybackSeq", playback.seq)
            videoId?.let { put("videoId", it) }
            positionMs?.let { put("positionMs", it) }
        }
        stateStore.update { it.copy(pending = true, error = null) }
        commandTimeout?.cancel()
        commandTimeout = scope.launch {
            delay(5_000)
            stateStore.update { it.copy(pending = false) }
            resync()
        }
        scope.launch { send(live, frame) }
    }

    fun resync() {
        val live = socket ?: return
        scope.launch {
            ping(live)
            send(live, buildJsonObject { put("type", "sync") })
        }
    }

    private suspend fun send(connection: DefaultClientWebSocketSession, frame: JsonObject) {
        try {
            connection.send(Frame.Text(frame.toString()))
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            // Reconnect obtains a fresh authoritative snapshot.
        }
    }

    private suspend fun ping(connection: DefaultClientWebSocketSession) = send(connection, buildJsonObject {
        put("type", "ping")
        put("clientMs", clock.nowMs())
    })

    private suspend fun connect(joined: Membership) {
        var retryMs = 500L
        val ws = server.replaceFirst(Regex("^http"), "ws")
        while (kotlin.coroutines.coroutineContext.isActive) {
            clock.reset()
            var terminal = false
            var opened = false
            try {
                http.webSocket(
                    urlString = "$ws/ws/watch-parties/${joined.code}",
                    request = { header("Authorization", "Bearer ${joined.token}") },
                ) {
                    socket = this
                    val welcome = withTimeoutOrNull(8_000) {
                        val frame = incoming.receiveCatching().getOrNull() as? Frame.Text
                        frame?.let { parse(it.readText()) }
                    }
                    if (welcome == null || !applyWelcome(welcome)) return@webSocket
                    opened = true
                    val pings = launch {
                        repeat(4) { ping(this@webSocket); delay(300) }
                        while (isActive) { delay(15_000); ping(this@webSocket) }
                    }
                    try {
                        while (true) {
                            val frame = withTimeoutOrNull(40_000) { incoming.receiveCatching().getOrNull() } ?: break
                            if (frame is Frame.Text && !applyFrame(parse(frame.readText()))) {
                                terminal = true
                                break
                            }
                        }
                    } finally {
                        pings.cancel()
                    }
                    terminal = terminal || withTimeoutOrNull(1_000) { closeReason.await()?.code?.toInt() } == 4001
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                // Network failures use the same reconnect path as a closed socket.
            }
            if (membership !== joined) return
            socket = null
            commandTimeout?.cancel()
            stateStore.update { it.copy(live = false, clockReady = false, pending = false) }
            if (terminal || expired(joined)) {
                clear(closed = true)
                return
            }
            if (opened) retryMs = 500L
            delay(retryMs)
            retryMs = (retryMs * 2).coerceAtMost(8_000L)
        }
    }

    private suspend fun expired(joined: Membership): Boolean {
        return try {
            withTimeoutOrNull(5_000) {
                val status = http.get("$endpoint/${joined.code}") {
                    header("Authorization", "Bearer ${joined.token}")
                }.status.value
                status == 401 || status == 404
            } ?: false
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            false
        }
    }

    private fun applyWelcome(frame: JsonObject): Boolean {
        if (frame.text("type") != "welcome") return false
        val room = frame["party"]?.let {
            runCatching { json.decodeFromJsonElement(WatchRoom.serializer(), it) }.getOrNull()
        } ?: return false
        stateStore.update { it.copy(room = room, live = true, error = null) }
        return true
    }

    private fun parse(value: String): JsonObject? = runCatching { json.parseToJsonElement(value) as? JsonObject }.getOrNull()

    private fun JsonObject.text(key: String): String? = (get(key) as? JsonPrimitive)?.content

    private fun applyFrame(message: JsonObject?): Boolean {
        val frame = message ?: return true
        when (frame.text("type")) {
            "pong" -> {
                val sentAt = frame.text("clientMs")?.toLongOrNull() ?: return true
                val now = frame.text("serverMs")?.toLongOrNull() ?: return true
                clock.record(sentAt, now, clock.nowMs())
                stateStore.update { it.copy(clockReady = true) }
            }
            "state" -> {
                val room = state.value.room ?: return true
                val playback = frame["playback"]?.let {
                    runCatching { json.decodeFromJsonElement(WatchPlayback.serializer(), it) }.getOrNull()
                } ?: return true
                if (playback.seq > room.playback.seq) {
                    commandTimeout?.cancel()
                    stateStore.update { it.copy(room = room.copy(playback = playback), pending = false, error = null) }
                }
            }
            "members" -> {
                val room = state.value.room ?: return true
                val members = frame["members"]?.let {
                    runCatching { json.decodeFromJsonElement(ListSerializer(PartyMember.serializer()), it) }.getOrNull()
                } ?: return true
                stateStore.update { it.copy(room = room.copy(members = members)) }
            }
            "error" -> {
                commandTimeout?.cancel()
                val error = frame.text("message")
                stateStore.update { it.copy(pending = false, error = error) }
            }
            "bye" -> return false
        }
        return true
    }
}
