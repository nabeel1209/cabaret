package com.music.bitchord.desktop

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class DesktopUpdateCheckerTest {
    private val release = Json.parseToJsonElement("""
        {"assets": [
          {"name":"BitChord-1.9.1-linux-arm64.AppImage","state":"uploaded","browser_download_url":"linux-arm"},
          {"name":"BitChord-1.9.1-macos-x64.dmg","state":"uploaded","browser_download_url":"mac-intel"},
          {"name":"BitChord-1.9.1-macos-arm64.dmg","state":"uploaded","browser_download_url":"mac-arm"},
          {"name":"BitChord-1.9.1-linux-amd64.deb","state":"uploaded","browser_download_url":"deb"},
          {"name":"BitChord-1.9.1-linux-x86_64.AppImage","state":"uploaded","browser_download_url":"appimage"}
        ]}
    """).jsonObject

    @Test fun macDownloadsMatchArchitecture() {
        assertEquals("mac-arm", DesktopUpdateChecker.installerUrl(release, "Mac OS X", "aarch64"))
        assertEquals("mac-intel", DesktopUpdateChecker.installerUrl(release, "Mac OS X", "x86_64"))
    }

    @Test fun linuxPrefersMatchingAppImage() {
        assertEquals("appimage", DesktopUpdateChecker.installerUrl(release, "Linux", "amd64"))
        assertNull(DesktopUpdateChecker.installerUrl(release, "Linux", "aarch64"))
    }
}
