package com.music.bitchord.data.cabaret

import com.music.bitchord.data.YtMusicRepository
import com.music.bitchord.data.model.SearchFilter
import com.music.bitchord.data.model.SearchResult
import com.music.bitchord.data.model.Song
import com.music.bitchord.data.sources.TrackMatcher
import java.net.URI
import java.nio.ByteBuffer
import java.nio.charset.StandardCharsets
import java.util.Base64
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonPrimitive

data class CabaretPlaylist(val id: String, val title: String, val mood: String, val tracks: List<CabaretPlaylistTrack>)
data class CabaretPlaylistTrack(val title: String, val artist: String)
data class CabaretPlaylistMatches(val tracks: List<Song>, val unmatched: List<CabaretPlaylistTrack>)

object CabaretPlaylistLinks {
    private val payloadPattern = Regex("[A-Za-z0-9_-]+")
    private val idPattern = Regex("[0-9a-f-]{36}")

    fun parse(input: String): CabaretPlaylist? {
        if (input.length > 17_000) return null
        val link = runCatching { URI(input.trim()) }.getOrNull() ?: return null
        if (link.scheme !in listOf("https", "http") || link.host == null ||
            link.rawUserInfo != null || link.rawPath != "/playlists/local"
        ) return null
        return decode(link.rawFragment.orEmpty())
    }

    fun decode(payload: String): CabaretPlaylist? {
        if (payload.length > 16_000 || !payloadPattern.matches(payload)) return null
        return runCatching {
            val bytes = Base64.getUrlDecoder().decode(payload)
            val json = StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(bytes)).toString()
            val parts = Json.parseToJsonElement(json) as? JsonArray ?: return null
            if (parts.firstOrNull() != JsonPrimitive(1)) return null
            val id = parts.textAt(1, 36)?.takeIf(idPattern::matches) ?: return null
            val title = parts.textAt(2, 120) ?: return null
            val mood = parts.textAt(3, 160) ?: return null
            val tracks = parts.getOrNull(4) as? JsonArray ?: return null
            if (tracks.size !in 1..100) return null
            CabaretPlaylist(id, title, mood, tracks.map { entry ->
                val pair = entry as? JsonArray ?: return null
                if (pair.size != 2) return null
                CabaretPlaylistTrack(pair.textAt(0, 120) ?: return null, pair.textAt(1, 120) ?: return null)
            })
        }.getOrNull()
    }

    private fun JsonArray.textAt(index: Int, max: Int): String? {
        val primitive = getOrNull(index) as? JsonPrimitive ?: return null
        return primitive.content.takeIf { primitive.isString && it.length <= max }
            ?.trim()?.takeIf(String::isNotEmpty)
    }
}

suspend fun resolveCabaretPlaylist(
    playlist: CabaretPlaylist,
    onProgress: (Int) -> Unit,
): CabaretPlaylistMatches = coroutineScope {
    var checked = 0
    val matched = mutableListOf<Song>()
    val unmatched = mutableListOf<CabaretPlaylistTrack>()
    for (batch in playlist.tracks.chunked(4)) {
        val results = batch.map { track ->
            async {
                val candidates = YtMusicRepository.search("${track.title} ${track.artist}", SearchFilter.SONGS)
                    .getOrThrow().mapNotNull {
                        when (it) {
                            is SearchResult.Track -> it.song
                            is SearchResult.TopTrack -> it.song
                            else -> null
                        }
                    }
                TrackMatcher.best(candidates, TrackMatcher.Target(track.title, track.artist))
            }
        }.awaitAll()
        checked += results.size
        onProgress(checked)
        batch.zip(results).forEach { (track, song) ->
            if (song == null) unmatched += track else matched += song
        }
    }
    CabaretPlaylistMatches(matched.distinctBy(Song::videoId), unmatched)
}
