package com.music.bitchord.ui.cabaret

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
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
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.music.bitchord.R
import com.music.bitchord.data.YtMusicRepository
import com.music.bitchord.data.cabaret.Cabaret
import com.music.bitchord.data.cabaret.CabaretPlaylist
import com.music.bitchord.data.cabaret.CabaretPlaylistLinks
import com.music.bitchord.data.cabaret.CabaretPlaylistMatches
import com.music.bitchord.data.cabaret.resolveCabaretPlaylist
import com.music.bitchord.data.model.PlaylistPrivacy
import com.music.bitchord.data.model.Song
import com.music.bitchord.data.spotify.LocalPlaylistStore
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

@Composable
fun CabaretPlaylists(
    incoming: CabaretPlaylist?,
    localId: String?,
    browserCopy: Boolean,
    showImport: Boolean,
    signedIn: Boolean,
    contentPadding: PaddingValues,
    onImport: (CabaretPlaylist) -> Unit,
    onOpenImport: () -> Unit,
    onOpenMcp: () -> Unit,
    onOpenLocal: (String) -> Unit,
    onBackToLocal: () -> Unit,
    onOpenRemote: (String) -> Unit,
    onSignIn: () -> Unit,
    onPlay: (List<Song>, Int) -> Unit,
) {
    val local by LocalPlaylistStore.playlists.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    val savedLocal = local.firstOrNull { it.id == localId }
    val displayed = incoming ?: savedLocal?.let { CabaretPlaylist(it.id, it.title, it.description, emptyList()) }
    var editing by rememberSaveable(localId) { mutableStateOf(false) }
    var deleting by rememberSaveable(localId) { mutableStateOf(false) }
    var url by rememberSaveable { mutableStateOf("") }
    var invalid by rememberSaveable { mutableStateOf(false) }
    var attempt by rememberSaveable(incoming?.id) { mutableIntStateOf(0) }
    var checked by remember(incoming) { mutableIntStateOf(0) }
    var matches by remember(incoming) { mutableStateOf<CabaretPlaylistMatches?>(null) }
    var searchFailed by remember(incoming) { mutableStateOf(false) }
    var saving by remember(displayed?.id) { mutableStateOf(false) }
    var savedRemote by rememberSaveable(displayed?.id) { mutableStateOf<String?>(null) }
    var saveFailed by remember(displayed?.id) { mutableStateOf(false) }

    LaunchedEffect(incoming, attempt) {
        if (incoming == null || attempt == 0) return@LaunchedEffect
        checked = 0
        searchFailed = false
        matches = null
        try {
            matches = resolveCabaretPlaylist(incoming) { checked = it }
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            searchFailed = true
        }
    }

    if (editing && savedLocal != null) {
        var name by rememberSaveable { mutableStateOf(savedLocal.title) }
        var description by rememberSaveable { mutableStateOf(savedLocal.description) }
        AlertDialog(
            onDismissRequest = { editing = false },
            title = { Text(stringResource(R.string.cabaret_playlist_edit)) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(name, { name = it.take(120) }, label = { Text(stringResource(R.string.cabaret_playlist_name)) })
                    OutlinedTextField(description, { description = it.take(160) },
                        label = { Text(stringResource(R.string.cabaret_playlist_description)) })
                }
            },
            confirmButton = {
                TextButton(enabled = name.isNotBlank(), onClick = {
                    LocalPlaylistStore.updateCabaretPlaylist(savedLocal.id, name.trim(), description.trim())
                    editing = false
                }) { Text(stringResource(R.string.save)) }
            },
            dismissButton = { TextButton(onClick = { editing = false }) { Text(stringResource(android.R.string.cancel)) } },
        )
    }
    if (deleting && savedLocal != null) {
        AlertDialog(
            onDismissRequest = { deleting = false },
            text = { Text(stringResource(R.string.cabaret_playlist_delete_confirm, savedLocal.title)) },
            confirmButton = {
                TextButton(onClick = {
                    LocalPlaylistStore.deletePlaylist(savedLocal.id)
                    deleting = false
                    onBackToLocal()
                }) { Text(stringResource(R.string.cabaret_playlist_delete)) }
            },
            dismissButton = { TextButton(onClick = { deleting = false }) { Text(stringResource(android.R.string.cancel)) } },
        )
    }

    val resolved = if (savedLocal != null) CabaretPlaylistMatches(savedLocal.songs, emptyList()) else matches
    LazyColumn(contentPadding = contentPadding) {
        item {
            Column(Modifier.fillMaxWidth().padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                if (browserCopy) Text(stringResource(R.string.cabaret_playlist_browser))
                if (displayed == null) {
                    if (showImport) {
                        OutlinedTextField(
                            value = url,
                            onValueChange = { url = it.take(17_000); invalid = false },
                            label = { Text(stringResource(R.string.cabaret_playlist_link)) },
                            isError = invalid,
                            modifier = Modifier.fillMaxWidth(),
                        )
                        if (invalid) Text(stringResource(R.string.cabaret_playlist_invalid), color = MaterialTheme.colorScheme.error)
                        Button(onClick = {
                            val playlist = CabaretPlaylistLinks.parse(url)
                            invalid = playlist == null
                            if (playlist != null) onImport(playlist)
                        }) { Text(stringResource(R.string.cabaret_playlist_import)) }
                    } else {
                        Button(onClick = onOpenImport) { Text(stringResource(R.string.cabaret_playlist_import)) }
                    }
                    OutlinedButton(onClick = onOpenMcp) { Text(stringResource(R.string.cabaret_playlist_mcp)) }
                    if (local.isEmpty()) Text(stringResource(R.string.cabaret_playlist_empty))
                } else {
                    Text(displayed.title, style = MaterialTheme.typography.headlineMedium)
                    if (displayed.mood.isNotBlank()) Text(displayed.mood, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    val looking = incoming != null && attempt > 0 && resolved == null && !searchFailed
                    if (looking) {
                        LinearProgressIndicator(
                            progress = { checked.toFloat() / displayed.tracks.size },
                            modifier = Modifier.fillMaxWidth(),
                        )
                        Text(stringResource(R.string.cabaret_playlist_progress, checked, displayed.tracks.size))
                    }
                    if (searchFailed) Text(stringResource(R.string.cabaret_playlist_failed), color = MaterialTheme.colorScheme.error)
                    if (incoming != null && !looking && (resolved == null || resolved.tracks.isEmpty())) {
                        Button(onClick = { attempt++ }) { Text(stringResource(R.string.cabaret_playlist_find)) }
                    }
                    if (resolved != null && resolved.tracks.isNotEmpty()) {
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Button(onClick = { onPlay(resolved.tracks, 0) }) {
                                Text(stringResource(R.string.play))
                            }
                            OutlinedButton(onClick = { onPlay(resolved.tracks.shuffled(), 0) }) {
                                Text(stringResource(R.string.shuffle))
                            }
                        }
                        if (incoming != null) {
                            OutlinedButton(onClick = {
                                val saved = LocalPlaylistStore.saveCabaretPlaylist(
                                    incoming.id, incoming.title, incoming.mood, resolved.tracks,
                                )
                                onOpenLocal(saved.id)
                            }) { Text(stringResource(R.string.cabaret_playlist_save_local)) }
                        }
                        val remote = savedRemote
                        if (remote != null) {
                            OutlinedButton(onClick = { onOpenRemote(remote) }) {
                                Text(stringResource(R.string.cabaret_playlist_saved_youtube))
                            }
                        } else {
                            OutlinedButton(enabled = !saving, onClick = {
                                if (!signedIn) {
                                    onSignIn()
                                } else {
                                    saving = true
                                    saveFailed = false
                                    scope.launch {
                                        try {
                                            val id = YtMusicRepository.createPlaylist(
                                                title = displayed.title,
                                                privacy = PlaylistPrivacy.PRIVATE,
                                                description = displayed.mood,
                                                videoIds = resolved.tracks.map(Song::videoId),
                                            ).getOrThrow()
                                            savedRemote = if (id.startsWith("VL")) id else "VL$id"
                                        } catch (cancelled: CancellationException) {
                                            throw cancelled
                                        } catch (_: Exception) {
                                            saveFailed = true
                                        } finally {
                                            saving = false
                                        }
                                    }
                                }
                            }) { Text(stringResource(R.string.cabaret_playlist_save_youtube)) }
                            if (!signedIn) Text(stringResource(R.string.cabaret_playlist_sign_in))
                            if (saving) LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
                            if (saveFailed) Text(stringResource(R.string.cabaret_playlist_save_failed), color = MaterialTheme.colorScheme.error)
                        }
                    }
                    if (savedLocal != null) Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedButton(onClick = { editing = true }) { Text(stringResource(R.string.cabaret_playlist_edit)) }
                        OutlinedButton(onClick = { deleting = true }) { Text(stringResource(R.string.cabaret_playlist_delete)) }
                    }
                }
            }
        }
        if (displayed == null) {
            items(local, key = { it.id }) { playlist ->
                ListItem(
                    headlineContent = { Text(playlist.title) },
                    supportingContent = playlist.description.takeIf(String::isNotBlank)?.let { description ->
                        { Text(description) }
                    },
                    modifier = Modifier.clickable { onOpenLocal(playlist.id) },
                )
            }
        } else {
            val songs = resolved?.tracks.orEmpty()
            items(songs, key = { it.videoId }) { song ->
                ListItem(
                    headlineContent = { Text(song.title) },
                    supportingContent = { Text(song.artist) },
                    modifier = Modifier.clickable { onPlay(songs, songs.indexOf(song)) },
                )
            }
            val unmatched = resolved?.unmatched.orEmpty()
            if (unmatched.isNotEmpty()) {
                item {
                    Text(stringResource(R.string.cabaret_playlist_unmatched), Modifier.padding(20.dp), style = MaterialTheme.typography.titleMedium)
                }
                items(unmatched) { track ->
                    ListItem(headlineContent = { Text(track.title) }, supportingContent = { Text(track.artist) })
                }
            }
        }
    }
}

@Composable
fun CabaretMcp(contentPadding: PaddingValues, onImport: () -> Unit) {
    val context = LocalContext.current
    val description = stringResource(R.string.cabaret_mcp_description)
    val example = stringResource(R.string.cabaret_mcp_example)
    LazyColumn(contentPadding = contentPadding) {
        item {
            Column(Modifier.fillMaxWidth().padding(20.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
                Text(description)
                Text(Cabaret.mcpUrl, color = MaterialTheme.colorScheme.primary)
                OutlinedButton(onClick = { copyCabaretText(context, "MCP URL", Cabaret.mcpUrl) }) {
                    Text(stringResource(android.R.string.copy))
                }
                Text(example)
                OutlinedButton(onClick = { copyCabaretText(context, "Playlist prompt", example) }) {
                    Text(stringResource(android.R.string.copy))
                }
                Button(onClick = onImport) { Text(stringResource(R.string.cabaret_playlist_import)) }
            }
        }
    }
}

private fun copyCabaretText(context: android.content.Context, label: String, text: String) {
    context.getSystemService(android.content.ClipboardManager::class.java)
        .setPrimaryClip(android.content.ClipData.newPlainText(label, text))
}
