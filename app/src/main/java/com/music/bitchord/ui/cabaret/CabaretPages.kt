package com.music.bitchord.ui.cabaret

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil3.compose.AsyncImage
import com.music.bitchord.R
import com.music.bitchord.data.YtMusicRepository
import com.music.bitchord.data.cabaret.Cabaret
import com.music.bitchord.data.listentogether.ListenTogether
import com.music.bitchord.data.model.HomeShelf
import com.music.bitchord.data.model.ShelfItem
import com.music.bitchord.data.model.Song

data class CabaretShare(val app: String, val youtube: String)

@Composable
fun CabaretShareDialog(links: CabaretShare, onDismiss: () -> Unit) {
    val context = LocalContext.current
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(stringResource(R.string.cabaret_share_title)) },
        text = {
            Column {
                ListItem(headlineContent = { Text(stringResource(R.string.cabaret_home)) },
                    modifier = Modifier.clickable { onDismiss(); Cabaret.share(context, links.app) })
                ListItem(headlineContent = { Text(stringResource(R.string.cabaret_share_youtube)) },
                    modifier = Modifier.clickable { onDismiss(); Cabaret.share(context, links.youtube) })
            }
        },
        confirmButton = { TextButton(onClick = onDismiss) { Text(stringResource(android.R.string.cancel)) } },
    )
}

@Composable
fun CabaretAppearance(contentPadding: PaddingValues) {
    val context = LocalContext.current
    val accent by Cabaret.accent.collectAsStateWithLifecycle()
    val shareHistory by Cabaret.shareHistory.collectAsStateWithLifecycle()
    var hex by remember(accent) { mutableStateOf("#%06X".format(accent)) }
    var invalid by remember { mutableStateOf(false) }
    LazyColumn(contentPadding = contentPadding) {
        item {
            Column(Modifier.fillMaxWidth().padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                OutlinedTextField(
                    hex, { hex = it.take(7); invalid = false }, singleLine = true, isError = invalid,
                    label = { Text(stringResource(R.string.cabaret_accent)) },
                    modifier = Modifier.fillMaxWidth(),
                    supportingText = if (invalid) ({ Text(stringResource(R.string.cabaret_accent_invalid)) }) else null,
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(onClick = {
                        val value = hex.trim().removePrefix("#")
                        if (value.length == 6 && value.all { it in "0123456789abcdefABCDEF" }) {
                            Cabaret.setAccent(context, value.toInt(16))
                        } else invalid = true
                    }) { Text(stringResource(R.string.save)) }
                    OutlinedButton(onClick = {
                        hex = "#%06X".format(Cabaret.defaultAccent)
                        invalid = false
                        Cabaret.setAccent(context, Cabaret.defaultAccent)
                    }) { Text(stringResource(R.string.cabaret_reset_accent)) }
                }
                ListItem(
                    headlineContent = { Text(stringResource(R.string.cabaret_history)) },
                    trailingContent = { Switch(shareHistory, { Cabaret.setShareHistory(context, it) }) },
                )
            }
        }
    }
}

@Composable
fun CabaretAbout(contentPadding: PaddingValues) {
    val uri = LocalUriHandler.current
    LazyColumn(contentPadding = contentPadding) {
        item {
            Column(Modifier.fillMaxWidth().padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(stringResource(R.string.cabaret_credit))
                OutlinedButton(onClick = { uri.openUri("https://github.com/kushagrasinghx/BitChord") }) {
                    Text("BitChord")
                }
                OutlinedButton(onClick = { uri.openUri(Cabaret.source) }) {
                    Text(stringResource(R.string.cabaret_source))
                }
            }
        }
    }
}

@Composable
fun CabaretSharedTrack(videoId: String, contentPadding: PaddingValues, onPlay: (Song) -> Unit) {
    var song by remember(videoId) { mutableStateOf<Song?>(null) }
    var failed by remember(videoId) { mutableStateOf(false) }
    var attempt by remember(videoId) { mutableIntStateOf(0) }
    LaunchedEffect(videoId, attempt) {
        failed = false
        song = YtMusicRepository.trackLinks(videoId).getOrNull()
        failed = song == null
    }
    LazyColumn(contentPadding = contentPadding) {
        item {
            Column(Modifier.fillMaxWidth().padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                val track = song
                if (track != null) {
                    if (track.thumbnailUrl != null) AsyncImage(
                        model = track.thumbnailUrl, contentDescription = null,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.fillMaxWidth().aspectRatio(1f).clip(MaterialTheme.shapes.large),
                    )
                    Text(track.title, style = MaterialTheme.typography.headlineMedium)
                    Text(track.artist)
                    Button(onClick = { onPlay(track) }) { Text(stringResource(R.string.play)) }
                } else if (failed) {
                    Text(stringResource(R.string.cabaret_link_invalid))
                    OutlinedButton(onClick = { attempt++ }) { Text(stringResource(R.string.retry)) }
                } else LinearProgressIndicator(Modifier.fillMaxWidth())
            }
        }
    }
}

@Composable
fun CabaretBrowsePage(id: String, params: String?, contentPadding: PaddingValues, onItem: (ShelfItem) -> Unit) {
    var shelves by remember(id, params) { mutableStateOf<List<HomeShelf>?>(null) }
    var failed by remember(id, params) { mutableStateOf(false) }
    var attempt by remember(id, params) { mutableIntStateOf(0) }
    LaunchedEffect(id, params, attempt) {
        failed = false
        val result = YtMusicRepository.moodGenreShelves(id, params)
        shelves = result.getOrNull()
        failed = result.isFailure
    }
    LazyColumn(contentPadding = contentPadding) {
        if (shelves == null) {
            item {
                Column(Modifier.padding(20.dp)) {
                    if (failed) {
                        Text(stringResource(R.string.cabaret_link_invalid))
                        OutlinedButton(onClick = { attempt++ }) { Text(stringResource(R.string.retry)) }
                    } else LinearProgressIndicator(Modifier.fillMaxWidth())
                }
            }
        }
        shelves.orEmpty().forEach { shelf ->
            item { Text(shelf.title, Modifier.padding(20.dp), style = MaterialTheme.typography.titleLarge) }
            items(shelf.items) { row ->
                ListItem(headlineContent = { Text(row.title) }, supportingContent = { Text(row.subtitle) },
                    modifier = Modifier.clickable { onItem(row) })
            }
        }
    }
}

@Composable
fun CabaretHomeHeader(
    featured: ShelfItem?,
    onPlay: (ShelfItem) -> Unit,
    onOpen: (ShelfItem) -> Unit,
    onWatch: () -> Unit,
) {
    Column(Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 8.dp)) {
        if (featured != null) Box(
            Modifier.fillMaxWidth().aspectRatio(1.65f).clip(MaterialTheme.shapes.extraLarge).background(Color(0xFF2C1B37))
        ) {
            AsyncImage(model = featured.thumbnailUrl, contentDescription = null, contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize())
            Box(Modifier.fillMaxSize().background(Brush.verticalGradient(listOf(Color.Transparent, Color(0xF0181220)))))
            Column(Modifier.align(Alignment.BottomStart).padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(featured.title, color = Color.White, style = MaterialTheme.typography.titleLarge, maxLines = 2)
                if (featured.subtitle.isNotBlank()) Text(featured.subtitle, color = Color.White, maxLines = 1)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(onClick = { onPlay(featured) }) { Text(stringResource(R.string.play)) }
                    TextButton(onClick = { onOpen(featured) }) { Text(stringResource(R.string.cabaret_view_playlist), color = Color.White) }
                }
            }
        }
        OutlinedButton(onClick = onWatch, modifier = Modifier.padding(top = 8.dp)) {
            Text(stringResource(R.string.cabaret_watch_together))
        }
    }
}

@Composable
fun CabaretSongRequests(state: ListenTogether.State) {
    if (!state.supportsSongRequests || !state.inParty) return
    val host = state.you?.isHost == true
    val requests = if (host) state.songRequests else state.songRequests.filter { it.requestedBy.memberId == state.you?.memberId }
    if (!host && !state.controlsLocked && requests.isEmpty() && state.songRequestResult == null) return
    Column(Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(stringResource(if (host) R.string.cabaret_requests else R.string.cabaret_requests_yours), style = MaterialTheme.typography.titleMedium)
        if (requests.isEmpty()) Text(stringResource(R.string.cabaret_requests_empty))
        requests.forEach { request ->
            Text(request.track.title.ifBlank { request.track.videoId }, style = MaterialTheme.typography.bodyLarge)
            Text(listOf(request.track.artist, request.requestedBy.displayName).filter(String::isNotBlank).joinToString(" · "))
            if (host) Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Button(enabled = state.connection == ListenTogether.Connection.LIVE,
                    onClick = { ListenTogether.reviewSongRequest(request.id, true) }) {
                    Text(stringResource(R.string.cabaret_requests_approve))
                }
                OutlinedButton(enabled = state.connection == ListenTogether.Connection.LIVE,
                    onClick = { ListenTogether.reviewSongRequest(request.id, false) }) {
                    Text(stringResource(R.string.cabaret_requests_dismiss))
                }
            }
        }
        state.songRequestResult?.let { (title, approved) ->
            Text(stringResource(if (approved) R.string.cabaret_request_approved else R.string.cabaret_request_dismissed, title))
        }
        state.error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
    }
}
