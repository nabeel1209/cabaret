package com.music.bitchord.desktop

import java.awt.EventQueue

/** Publishes playback to macOS Control Center and receives system media commands. */
internal object DesktopMacMedia {
    internal class Controller(
        val play: () -> Unit,
        val pause: () -> Unit,
        val toggle: () -> Unit,
        val next: () -> Unit,
        val previous: () -> Unit,
        val seek: (Long) -> Unit,
    )

    @Volatile private var controller: Controller? = null
    private var started = false
    private val available by lazy {
        DesktopPlatform.isMac && runCatching { DesktopAnalysisRuntime.loadNative("bitchord_mac_media") }
            .onFailure { DesktopTrackLog.log("macOS Now Playing unavailable: ${it.message}") }
            .isSuccess
    }

    fun start(controller: Controller) {
        this.controller = controller
        if (started || !available) return
        started = runCatching { nativeStart() }
            .onFailure { DesktopTrackLog.log("macOS Now Playing could not start: ${it.message}") }
            .getOrDefault(false)
        if (started) DesktopTrackLog.log("macOS Now Playing connected")
    }

    fun stop() {
        controller = null
        if (!started) return
        started = false
        nativeStop()
    }

    fun publish(state: DesktopPlaybackState, speed: Double) {
        if (!started) return
        val song = state.song
        nativeUpdate(song?.title.orEmpty(), song?.artist.orEmpty(), song?.albumName.orEmpty(),
            song?.thumbnailUrl.orEmpty(), song != null, state.isPlaying && !state.awaitingAudio,
            state.positionMs, state.durationMs, speed)
    }

    /** Native callbacks arrive on AppKit's thread; Compose/player actions belong on AWT's EDT. */
    @JvmStatic fun onCommand(action: Int, positionMs: Long) {
        EventQueue.invokeLater {
            val target = controller ?: return@invokeLater
            when (action) {
                0 -> target.play()
                1 -> target.pause()
                2 -> target.toggle()
                3 -> target.next()
                4 -> target.previous()
                5 -> target.seek(positionMs.coerceAtLeast(0))
            }
        }
    }

    private external fun nativeStart(): Boolean
    private external fun nativeStop()
    private external fun nativeUpdate(title: String, artist: String, album: String, artUrl: String,
        hasTrack: Boolean, playing: Boolean, positionMs: Long, durationMs: Long, rate: Double)
}
