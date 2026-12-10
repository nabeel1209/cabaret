package com.music.bitchord.ui.cabaret

import android.annotation.SuppressLint
import android.app.Activity
import android.content.ContextWrapper
import android.content.pm.ActivityInfo
import android.graphics.Color
import android.view.View
import android.view.ViewGroup
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Slider
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.activity.compose.BackHandler
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.music.bitchord.BuildConfig
import com.music.bitchord.R
import com.music.bitchord.data.cabaret.Cabaret
import com.music.bitchord.data.cabaret.CabaretWatch
import com.music.bitchord.data.cabaret.WatchPlayback
import com.music.bitchord.data.listentogether.ListenTogether
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import org.json.JSONObject

@Composable
fun CabaretWatchScreen(
    invite: String?,
    contentPadding: PaddingValues,
    onEntered: () -> Unit,
) {
    val state by CabaretWatch.state.collectAsStateWithLifecycle()
    val party by ListenTogether.state.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    var displayName by rememberSaveable { mutableStateOf("") }
    var roomCode by rememberSaveable(invite) { mutableStateOf(invite.orEmpty()) }
    var dismissedInvite by rememberSaveable(invite) { mutableStateOf(false) }
    var switching by remember { mutableStateOf(false) }
    var target by remember { mutableStateOf<String?>(null) }
    var confirm by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val room = state.room
    val showLobby = room == null || (!dismissedInvite && invite != null && invite != room.code)

    fun enter(code: String?) {
        if (switching) return
        val name = displayName.trim()
        if (name.isEmpty() || name.toByteArray(Charsets.UTF_8).size > 80) {
            error = context.getString(R.string.cabaret_watch_name_error)
            return
        }
        switching = true
        error = null
        scope.launch {
            try {
                CabaretWatch.enter(name, code) {
                    if (ListenTogether.state.value.inParty) ListenTogether.leaveParty()
                    onEntered()
                }
                dismissedInvite = true
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (failure: Exception) {
                error = failure.message?.takeIf { failure is IllegalStateException }
                    ?: context.getString(R.string.cabaret_watch_create_failed)
            } finally {
                switching = false
            }
        }
    }

    fun open(code: String?) {
        if (party.inParty) {
            target = code
            confirm = true
        } else {
            enter(code)
        }
    }

    if (confirm) AlertDialog(
        onDismissRequest = { confirm = false },
        text = { Text(stringResource(R.string.cabaret_watch_switch)) },
        confirmButton = {
            TextButton(onClick = { confirm = false; enter(target) }) { Text(stringResource(android.R.string.ok)) }
        },
        dismissButton = {
            TextButton(onClick = { confirm = false }) { Text(stringResource(android.R.string.cancel)) }
        },
    )

    LazyColumn(contentPadding = contentPadding) {
        item {
            Column(Modifier.fillMaxWidth().padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                if (showLobby || room == null) {
                    Text(stringResource(R.string.cabaret_watch_description))
                    if (state.closed) Text(stringResource(R.string.cabaret_watch_closed), color = MaterialTheme.colorScheme.error)
                    if (invite != null && Cabaret.watchCode(invite) == null) {
                        Text(stringResource(R.string.cabaret_watch_code_error), color = MaterialTheme.colorScheme.error)
                    }
                    OutlinedTextField(
                        displayName, { displayName = it.take(80) },
                        label = { Text(stringResource(R.string.cabaret_watch_name)) },
                        modifier = Modifier.fillMaxWidth(), singleLine = true,
                    )
                    OutlinedTextField(
                        roomCode, { roomCode = it.take(6) },
                        label = { Text(stringResource(R.string.cabaret_watch_code)) },
                        modifier = Modifier.fillMaxWidth(), singleLine = true,
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(enabled = !switching, onClick = {
                            val code = Cabaret.watchCode(roomCode)
                            if (code == null) error = context.getString(R.string.cabaret_watch_code_error) else open(code)
                        }) { Text(stringResource(R.string.cabaret_watch_join)) }
                        OutlinedButton(enabled = !switching, onClick = { open(null) }) {
                            Text(stringResource(R.string.cabaret_watch_create))
                        }
                    }
                    if (switching) LinearProgressIndicator(Modifier.fillMaxWidth())
                    if (error != null) Text(error.orEmpty(), color = MaterialTheme.colorScheme.error)
                    Text(stringResource(R.string.cabaret_watch_privacy), style = MaterialTheme.typography.bodySmall)
                } else {
                    Text(room.code, style = MaterialTheme.typography.headlineMedium)
                    if (!state.live) Text(stringResource(R.string.cabaret_watch_reconnecting))
                    state.error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(onClick = { Cabaret.share(context, "${Cabaret.origin}/watch-together/${room.code}") }) {
                            Text(stringResource(R.string.cabaret_watch_invite))
                        }
                        OutlinedButton(onClick = { scope.launch { CabaretWatch.leave(); roomCode = "" } }) {
                            Text(stringResource(R.string.cabaret_watch_leave))
                        }
                    }
                    WatchVideoControls(state, room.playback)
                    Text(stringResource(R.string.cabaret_watch_member_list), style = MaterialTheme.typography.titleMedium)
                    room.members.forEach { member ->
                        ListItem(
                            headlineContent = { Text(member.displayName) },
                            supportingContent = if (member.isHost) ({ Text(stringResource(R.string.cabaret_room_host)) }) else null,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun WatchVideoControls(state: CabaretWatch.State, playback: WatchPlayback) {
    val context = LocalContext.current
    val video = playback.videoId?.takeIf(Cabaret::isVideoId)
    var url by rememberSaveable { mutableStateOf("") }
    var invalid by rememberSaveable { mutableStateOf(false) }
    var enabled by remember(video) { mutableStateOf(state.host) }
    var playerStatus by remember(video) { mutableStateOf<WatchPlayerStatus?>(null) }
    var sync by remember(video) { mutableIntStateOf(0) }
    var sliderPosition by remember(video) { mutableStateOf<Float?>(null) }
    var player by remember(video) { mutableStateOf<WebView?>(null) }
    val fullscreen = remember { WatchFullscreen() }
    BackHandler(enabled = fullscreen.active) { fullscreen.exit() }
    DisposableEffect(Unit) { onDispose { fullscreen.exit() } }
    val controls = state.live && state.host && !state.pending

    if (state.host) {
        OutlinedTextField(
            url, { url = it.take(2048); invalid = false },
            label = { Text(stringResource(R.string.cabaret_watch_video_link)) },
            modifier = Modifier.fillMaxWidth(), isError = invalid, singleLine = true,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri),
        )
        if (invalid) Text(stringResource(R.string.cabaret_watch_video_error), color = MaterialTheme.colorScheme.error)
        OutlinedButton(enabled = controls, onClick = {
            val id = Cabaret.youtubeVideoId(url)
            if (id == null) invalid = true else CabaretWatch.control("setVideo", videoId = id)
        }) { Text(stringResource(R.string.cabaret_watch_load)) }
    }
    if (video == null) {
        Text(stringResource(R.string.cabaret_watch_waiting))
        return
    }
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    var foreground by remember(lifecycle) { mutableStateOf(lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) }
    DisposableEffect(lifecycle) {
        val observer = LifecycleEventObserver { _, _ ->
            foreground = lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)
            if (!foreground) player?.evaluateJavascript("suspendPlayback()", null)
        }
        lifecycle.addObserver(observer)
        onDispose { lifecycle.removeObserver(observer) }
    }
    val currentPlayback by rememberUpdatedState(playback)
    val currentStatus by rememberUpdatedState(state)
    val canPlay by rememberUpdatedState(enabled)
    val syncCount by rememberUpdatedState(sync)
    var startupFailed by remember(video) { mutableStateOf(false) }
    var startedPlayer by remember(video) { mutableIntStateOf(0) }
    androidx.compose.runtime.key(video, startedPlayer) {
        AndroidView(
            modifier = Modifier.fillMaxWidth().aspectRatio(16f / 9f),
            factory = { viewContext -> createWatchView(viewContext, fullscreen).also { player = it } },
            onRelease = { webView ->
                if (player === webView) player = null
                fullscreen.exit()
                webView.stopLoading()
                webView.destroy()
            },
        )
    }
    LaunchedEffect(player, foreground) {
        val view = player ?: return@LaunchedEffect
        if (!foreground) return@LaunchedEffect
        var ticks = 0
        val bounds = android.graphics.Rect()
        while (true) {
            val roomPlayback = currentPlayback
            val stateNow = currentStatus
            val serverNow = CabaretWatch.serverNowMs()
            val position = roomPlayback.positionAt(serverNow)
            val playerVisible = view.isShown && view.height > 0 &&
                view.getLocalVisibleRect(bounds) && bounds.height() * 2 >= view.height
            val playing = playerVisible && stateNow.live && canPlay && roomPlayback.status == "playing" &&
                serverNow != null && serverNow >= roomPlayback.anchorMs
            val command = roomPlayback.seq * 1_000_000 + syncCount
            view.evaluateJavascript("reconcile(${JSONObject.quote(video)}, ${position / 1000.0}, $playing, $command)", null)
            view.evaluateJavascript("playerStatus()") { value ->
                val status = runCatching { value?.let(::JSONObject) }.getOrNull() ?: return@evaluateJavascript
                if (player !== view) return@evaluateJavascript
                playerStatus = WatchPlayerStatus(
                    ready = status.optBoolean("ready"), failed = status.optBoolean("failure"),
                    blocked = status.optBoolean("blocked"),
                    duration = status.optDouble("duration", 0.0).toFloat(),
                    position = position / 1000f,
                )
                if (status.optBoolean("ended") && stateNow.host &&
                    roomPlayback.status == "playing" && position + 1_000 >= status.optDouble("duration", 0.0) * 1000
                ) {
                    CabaretWatch.control("finish", positionMs = (status.optDouble("duration", 0.0) * 1_000).toLong())
                }
            }
            ticks++
            if (ticks == 30 && playerStatus?.ready != true) startupFailed = true
            delay(500)
        }
    }
    if (startupFailed || playerStatus?.failed == true) {
        Text(stringResource(R.string.cabaret_watch_player_error), color = MaterialTheme.colorScheme.error)
        OutlinedButton(onClick = {
            startupFailed = false
            playerStatus = null
            startedPlayer++
        }) { Text(context.getString(R.string.retry)) }
    }
    if (!enabled || playerStatus?.blocked == true) {
        Button(onClick = {
            enabled = true
            player?.evaluateJavascript("enablePlayback()", null)
            sync++
            CabaretWatch.resync()
        }) { Text(stringResource(R.string.cabaret_watch_enable)) }
    }
    if (state.host) {
        val duration = playerStatus?.duration ?: 0f
        if (duration.isFinite() && duration > 0f) Slider(
            value = (sliderPosition ?: playerStatus?.position ?: 0f).coerceIn(0f, duration),
            onValueChange = { sliderPosition = it },
            onValueChangeFinished = {
                sliderPosition?.let { CabaretWatch.control("seek", positionMs = (it * 1000).toLong()) }
                sliderPosition = null
            },
            valueRange = 0f..duration,
            enabled = controls,
        )
        Button(enabled = controls, onClick = {
            enabled = true
            player?.evaluateJavascript("enablePlayback()", null)
            CabaretWatch.control(if (playback.status == "playing") "pause" else "play")
        }) { Text(stringResource(if (playback.status == "playing") R.string.pause else R.string.play)) }
    }
    OutlinedButton(onClick = { sync++; CabaretWatch.resync() }) {
        Text(stringResource(R.string.cabaret_watch_sync))
    }
}

private data class WatchPlayerStatus(
    val ready: Boolean,
    val failed: Boolean,
    val blocked: Boolean,
    val duration: Float,
    val position: Float,
)

@SuppressLint("SetJavaScriptEnabled")
/**
 * YouTube's fullscreen button hands the video to [WebChromeClient.onShowCustomView]. Show that
 * view over the whole window in landscape with the system bars hidden; Back or the player's own
 * button returns to the room.
 */
private class WatchFullscreen {
    var active by mutableStateOf(false)
        private set
    private var view: View? = null
    private var callback: WebChromeClient.CustomViewCallback? = null
    private var activity: Activity? = null
    private var orientation = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED

    fun enter(context: android.content.Context, custom: View, onHidden: WebChromeClient.CustomViewCallback) {
        exit()
        val host = context.findActivity() ?: return onHidden.onCustomViewHidden()
        val decor = host.window.decorView as ViewGroup
        custom.setBackgroundColor(Color.BLACK)
        decor.addView(custom, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        WindowCompat.getInsetsController(host.window, decor).apply {
            systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            hide(WindowInsetsCompat.Type.systemBars())
        }
        orientation = host.requestedOrientation
        host.requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
        view = custom; callback = onHidden; activity = host; active = true
    }

    /** Leaves fullscreen, whether the player, Back, or leaving the screen asked for it. */
    fun exit() {
        val host = activity ?: return
        val hidden = callback
        view?.let { (it.parent as? ViewGroup)?.removeView(it) }
        WindowCompat.getInsetsController(host.window, host.window.decorView)
            .show(WindowInsetsCompat.Type.systemBars())
        host.requestedOrientation = orientation
        view = null; callback = null; activity = null; active = false
        hidden?.onCustomViewHidden()
    }
}

private tailrec fun android.content.Context.findActivity(): Activity? = when (this) {
    is Activity -> this
    is ContextWrapper -> baseContext.findActivity()
    else -> null
}

private fun createWatchView(context: android.content.Context, fullscreen: WatchFullscreen): WebView = WebView(context).apply {
    settings.javaScriptEnabled = true
    settings.domStorageEnabled = true
    settings.allowFileAccess = false
    settings.allowContentAccess = false
    settings.mediaPlaybackRequiresUserGesture = false
    webViewClient = object : WebViewClient() {
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean =
            request.isForMainFrame
    }
    webChromeClient = object : WebChromeClient() {
        override fun onShowCustomView(view: View, callback: CustomViewCallback) =
            fullscreen.enter(context, view, callback)

        override fun onHideCustomView() = fullscreen.exit()
    }
    val html = context.assets.open("watch-player.html").bufferedReader().use { it.readText() }
    loadDataWithBaseURL("https://${BuildConfig.APPLICATION_ID}/", html, "text/html", "UTF-8", null)
}
