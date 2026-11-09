package com.music.bitchord.desktop

import androidx.compose.foundation.layout.*
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.Surface
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.ImageComposeScene
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.graphics.toComposeImageBitmap
import androidx.compose.ui.graphics.toPixelMap
import androidx.compose.ui.input.pointer.PointerEventType
import androidx.compose.ui.input.pointer.PointerType
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import com.music.bitchord.data.model.Song
import com.music.bitchord.ui.icons.BitChordIcons
import com.music.bitchord.ui.screens.CompactTrackRow
import kotlinx.coroutines.Dispatchers
import org.jetbrains.skia.EncodedImageFormat
import java.io.File
import javax.swing.SwingUtilities
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

@OptIn(ExperimentalComposeUiApi::class)
class DesktopVisualLayoutTest {
    private val backdrop = Color(0xFF202024)

    private fun scene(width: Int, height: Int, content: @Composable () -> Unit) =
        ImageComposeScene(width, height, density = Density(1f), coroutineContext = Dispatchers.Unconfined) {
            MaterialTheme(colorScheme = darkColorScheme()) {
                Surface(Modifier.fillMaxSize(), color = backdrop, contentColor = Color.White) { content() }
            }
        }

    private fun hover(scene: ImageComposeScene, at: Offset) {
        scene.render(0L).close()
        scene.sendPointerEvent(PointerEventType.Enter, at, type = PointerType.Mouse)
        scene.sendPointerEvent(PointerEventType.Move, at, type = PointerType.Mouse)
        for (frame in 1..20) scene.render(frame * 16_000_000L).close()
    }

    private fun save(scene: ImageComposeScene, name: String) {
        scene.render(400_000_000L).use { image ->
            image.encodeToData(EncodedImageFormat.PNG)!!.use { png ->
                File("build/reports/visual/$name.png").apply { parentFile.mkdirs() }.writeBytes(png.bytes)
            }
        }
    }

    @Test fun recentsHoverIsRoundedAndMenuStaysInset() = SwingUtilities.invokeAndWait {
        val scene = scene(400, 72) {
            CompactTrackRow("Memikat", "Lugia", null, onClick = {}, onLongPress = {})
        }
        try {
            hover(scene, Offset(300f, 30f))
            save(scene, "recents-hover")
            scene.render(400_000_000L).use { image ->
                val pixels = image.toComposeImageBitmap().toPixelMap()
                assertEquals(backdrop.toArgb(), pixels[0, 2].toArgb(), "hover must not paint a square corner")
                assertTrue(pixels[300, 30].red > backdrop.red, "hover feedback should remain visible")
            }
        } finally { scene.close() }
    }

    @Test fun sidebarHoverRemainsLighterThanSelectedRow() = SwingUtilities.invokeAndWait {
        val scene = scene(220, 90) {
            Column(Modifier.fillMaxWidth().padding(horizontal = 12.dp)) {
                DesktopSidebarItem(BitChordIcons.Home, "Home", true, onClick = {})
                DesktopSidebarItem(BitChordIcons.Explore, "Explore", false, onClick = {})
            }
        }
        try {
            hover(scene, Offset(160f, 58f))
            scene.render(400_000_000L).use { image ->
                val pixels = image.toComposeImageBitmap().toPixelMap()
                assertTrue(pixels[160, 18].red > pixels[160, 58].red, "hover must not look selected")
                assertTrue(pixels[160, 58].red > backdrop.red, "hover should still acknowledge the pointer")
                assertEquals(backdrop.toArgb(), pixels[160, 37].toArgb(), "adjacent pills need a visible gap")
            }
            save(scene, "sidebar-hover")
        } finally { scene.close() }
    }

    @Test fun renderLongTitlesAtCompactAndWideWidths() = SwingUtilities.invokeAndWait {
        for (width in listOf(320, 640, 980)) {
            val scene = scene(width, 320) {
                Column(Modifier.fillMaxSize().padding(16.dp)) {
                    Text("Recents", style = MaterialTheme.typography.headlineMedium)
                    Spacer(Modifier.height(12.dp))
                    CompactTrackRow("A very long song title that must stay within its row and leave the menu accessible",
                        "An artist with a long display name", null, {}, {})
                    CompactTrackRow("Backburner", "NIKI", null, {}, {})
                    CompactTrackRow("Memikat", "Lugia", null, {}, {})
                }
            }
            try { hover(scene, Offset(160f, 90f)); save(scene, "recents-$width") }
            finally { scene.close() }
        }
    }

    @Test fun renderEntireSidebarAtSmallAndNormalHeights() = SwingUtilities.invokeAndWait {
        for (height in listOf(400, 700)) {
            val scene = scene(220, height) {
                DesktopSidebar(
                    destination = DesktopDestination.LISTEN_NOW,
                    settingsOpen = false,
                    accountPlaylists = emptyList(), localPlaylists = emptyList(),
                    openedCollectionId = null, query = "",
                    onQueryChange = {}, onSearch = {}, onDestinationSelected = {},
                    onOpenAccountPlaylist = {}, onOpenLocalPlaylist = {}, onOpenSettings = {},
                    focusSearch = false, onSearchFocused = {},
                )
            }
            try {
                scene.render(0L).close()
                save(scene, "sidebar-$height")
                if (height == 700) {
                    scene.render(400_000_000L).use { image ->
                        val pixels = image.toComposeImageBitmap().toPixelMap()
                        val midY = 560
                        assertEquals(
                            pixels[110, midY].toArgb(),
                            pixels[212, midY].toArgb(),
                            "Sidebar glass fill must stay uniform up to the right divider seam",
                        )
                    }
                }
            } finally { scene.close() }
        }
    }

    @Test fun renderFullGlassAppWindowAndModal() = SwingUtilities.invokeAndWait {
        val sampleSong = Song(
            videoId = "dQw4w9WgXcQ",
            title = "Midnight City",
            artist = "M83 · Hurry Up, We're Dreaming",
            thumbnailUrl = null,
            durationText = "4:03",
        )
        for ((width, showEqualizer) in listOf(980 to false, 1280 to false, 1280 to true)) {
            val scene = scene(width, 780) {
                DesktopFrame(
                    containerColor = Color(0xFF202020),
                    backdrop = { transparentBase ->
                        DesktopPageBackdrop(artworkUrl = null, transparentBase = transparentBase)
                    },
                    topBar = { compact ->
                        DesktopTopBar(
                            compact = compact,
                            song = sampleSong,
                            isPlaying = true,
                            isLoading = false,
                            previousEnabled = true,
                            progress = { 0.42f },
                            volume = 0.78f,
                            shuffle = true,
                            repeatMode = DesktopRepeatMode.ALL,
                            onPlayPause = {},
                            onPrevious = {},
                            onNext = {},
                            onShuffleChange = {},
                            onRepeatModeChange = {},
                            onOpenNowPlaying = {},
                            onVolumeChange = {},
                            onOpenAudioOutput = {},
                            onOpenLyrics = {},
                            onOpenQueue = {},
                            sidePanel = DesktopSidePanel.QUEUE,
                            accountAvatar = null,
                            onOpenAccounts = {},
                            canGoBack = true,
                            onBack = {},
                        )
                    },
                    sidebar = {
                        DesktopSidebar(
                            destination = DesktopDestination.LISTEN_NOW,
                            settingsOpen = !showEqualizer,
                            accountPlaylists = emptyList(),
                            localPlaylists = emptyList(),
                            openedCollectionId = null,
                            query = "",
                            onQueryChange = {},
                            onSearch = {},
                            onDestinationSelected = {},
                            onOpenAccountPlaylist = {},
                            onOpenLocalPlaylist = {},
                            onOpenSettings = {},
                            focusSearch = false,
                            onSearchFocused = {},
                        )
                    },
                    bottomBar = {},
                    overlay = {
                        if (showEqualizer) {
                            DesktopEqualizerDialog(onDismiss = {})
                        }
                    },
                ) {
                    Column(Modifier.fillMaxSize().padding(horizontal = 32.dp, vertical = 22.dp)) {
                        Text("Settings", style = MaterialTheme.typography.headlineMedium, color = Color.White)
                        Spacer(Modifier.height(14.dp))
                        SettingsGroup("Appearance & Glass") {
                            SettingsNavigationRow("Window backdrop", "Acrylic · Liquid Glass active") {}
                            SettingsNavigationRow("Ambient artwork backdrop", "Diffuses album colors under glass chrome") {}
                        }
                        SettingsGroup("Audio & Playback") {
                            SettingsNavigationRow("Equalizer", "Dynamic tone pad · 7-band graphic EQ") {}
                            SettingsNavigationRow("Audio output & pipeline", "Bit-perfect 24-bit · 96 kHz") {}
                        }
                        Spacer(Modifier.height(8.dp))
                        Text("Recently Played", style = MaterialTheme.typography.titleLarge, color = Color.White)
                        Spacer(Modifier.height(8.dp))
                        CompactTrackRow("Midnight City", "M83", null, {}, {})
                        CompactTrackRow("Backburner", "NIKI", null, {}, {})
                        CompactTrackRow("Memikat", "Lugia", null, {}, {})
                    }
                }
            }
            try {
                hover(scene, Offset(520f, 520f))
                save(scene, if (showEqualizer) "app-dialog-glass" else "app-window-glass-$width")
            } finally {
                scene.close()
            }
        }
    }

    @Test fun compactPlaybarKeepsTransportClicksSeparateFromOpeningPlayer() = SwingUtilities.invokeAndWait {
        val actions = mutableListOf<String>()
        val scene = scene(320, 140) {
            DesktopBottomChrome(
                compact = true,
                destination = DesktopDestination.LISTEN_NOW,
                song = Song(
                    videoId = "test",
                    title = "A long title that must leave space for both transport buttons",
                    artist = "An artist with a longer display name",
                    thumbnailUrl = null,
                    durationText = "4:03",
                ),
                isPlaying = true,
                isLoading = false,
                progress = { 0.42f },
                onDestinationSelected = {},
                onExpand = { actions.add("open") },
                onPlayPause = { actions.add("pause") },
                onNext = { actions.add("next") },
            )
        }
        try {
            scene.render(0L).close()
            save(scene, "compact-playbar")
            for (x in listOf(95f, 228f, 278f)) {
                val point = Offset(x, 34f)
                scene.sendPointerEvent(PointerEventType.Press, point, type = PointerType.Mouse)
                scene.sendPointerEvent(PointerEventType.Release, point, type = PointerType.Mouse)
            }
            assertEquals(listOf("open", "pause", "next"), actions)
        } finally {
            scene.close()
        }
    }
}
