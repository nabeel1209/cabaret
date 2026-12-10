package com.music.bitchord.data.cabaret

import com.music.bitchord.data.listentogether.PartySnapshot
import java.util.Base64
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class CabaretProtocolTest {
    @Test
    fun decodesTheExistingMcpImportFormatInOrder() {
        val tracks = """[["Bertaut","Nadin Amizah"],["É Preciso Perdoar","João Gilberto"]]"""
        val playlist = CabaretPlaylistLinks.parse("https://music.beel.my.id/playlists/local#" + payload(tracks))
        requireNotNull(playlist)
        assertEquals("Mixtape", playlist.title)
        assertEquals("Rainy night", playlist.mood)
        assertEquals(listOf("Bertaut", "É Preciso Perdoar"), playlist.tracks.map { it.title })
        assertEquals(listOf("Nadin Amizah", "João Gilberto"), playlist.tracks.map { it.artist })
    }

    @Test
    fun rejectsMalformedOrOversizedImports() {
        val good = payload("""[["Track","Artist"]]""")
        assertNull(CabaretPlaylistLinks.parse("https://user@example.test/playlists/local#$good"))
        assertNull(CabaretPlaylistLinks.parse("https://example.test/playlist/1#$good"))
        assertNull(CabaretPlaylistLinks.decode(payload("""[["Track","Artist"]]""", version = 2)))
        assertNull(CabaretPlaylistLinks.decode(payload("""[["Track"," "]]""")))
        assertNull(CabaretPlaylistLinks.decode(payload("""[["Track",42]]""")))
        assertNull(CabaretPlaylistLinks.decode("a".repeat(16_001)))
        assertNull(CabaretPlaylistLinks.decode("_w"))
    }

    @Test
    fun playbackAdvancesOnlyAfterTheServersAnchor() {
        val playing = WatchPlayback(status = "playing", positionMs = 5_000, anchorMs = 10_000)
        assertEquals(5_000L, playing.positionAt(null))
        assertEquals(5_000L, playing.positionAt(9_500))
        assertEquals(6_200L, playing.positionAt(11_200))
        assertEquals(5_000L, playing.copy(status = "paused").positionAt(11_200))
        assertEquals(5_000L, playing.copy(status = "ended").positionAt(11_200))
    }

    @Test
    fun readsSongRequestsAndAttributionWhileAcceptingOlderServers() {
        assertEquals(emptyList<Any>(), Json.decodeFromString<PartySnapshot>("{}").songRequests)
        val snapshot = Json.decodeFromString<PartySnapshot>(
            """
            {
              "songRequests":[{"id":7,"track":{"videoId":"abcdefghijk","title":"Requested"},
                "requestedBy":{"memberId":"guest","displayName":"Rani"}}],
              "queue":{"items":[{"videoId":"abcdefghijk","queueEntryId":42,
                "addedBy":{"memberId":"guest","displayName":"Rani"}}]}
            }
            """.trimIndent(),
        )
        assertEquals(7L, snapshot.songRequests.single().id)
        assertEquals("Rani", snapshot.songRequests.single().requestedBy.displayName)
        assertEquals("guest", snapshot.queue.items.single().addedBy?.memberId)
    }

    private fun payload(tracks: String, version: Int = 1): String =
        Base64.getUrlEncoder().withoutPadding().encodeToString(
            """[$version,"11223344-1234-1234-1234-112233445566","Mixtape","Rainy night",$tracks]""".toByteArray(),
        )
}
