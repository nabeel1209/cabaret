package com.music.bitchord.desktop

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import com.music.bitchord.data.model.ROW_ART_PX
import com.music.bitchord.data.model.Song
import com.music.bitchord.ui.icons.BitChordIcons
import com.music.bitchord.ui.player.rememberMixPulse

private val PlaybarShape = RoundedCornerShape(percent = 50)
private val PlaybarArtworkShape = RoundedCornerShape(11.dp)
private val PlaybarSecondary = Color.White.copy(alpha = 0.72f)

@Composable
internal fun DesktopPlaybar(
    song: Song?,
    progress: () -> Float,
    onOpen: () -> Unit,
    modifier: Modifier = Modifier,
    floating: Boolean = false,
    trailing: @Composable () -> Unit,
) {
    val glass = if (floating) {
        Modifier.desktopBarGlass(PlaybarShape)
    } else {
        // The toolbar has already blurred the backdrop. Tint that surface in place.
        Modifier.background(Color(0x9C191920)).desktopGlassRim(PlaybarShape)
    }
    Row(
        modifier
            .fillMaxWidth()
            .heightIn(min = 50.dp)
            .clip(PlaybarShape)
            .then(glass)
            .drawWithCache {
                val reflection = Brush.verticalGradient(
                    0f to Color.White.copy(alpha = 0.16f),
                    0.38f to Color.White.copy(alpha = 0.055f),
                    0.75f to Color.Transparent,
                    1f to Color.White.copy(alpha = 0.045f),
                )
                onDrawBehind { drawRect(reflection) }
            }
            .clickable(
                role = Role.Button,
                onClickLabel = DesktopStrings["now_playing", "Now playing"],
                onClick = onOpen,
            )
            .padding(start = 8.dp, end = 12.dp, top = 6.dp, bottom = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        val artwork = song?.thumbnailUrl
        key(artwork) {
            DesktopArtwork(
                url = artwork,
                modifier = Modifier.size(36.dp).clip(PlaybarArtworkShape),
                px = ROW_ART_PX,
                placeholder = {
                    Icon(
                        BitChordIcons.MusicNote,
                        contentDescription = null,
                        tint = PlaybarSecondary,
                        modifier = Modifier.size(17.dp),
                    )
                },
            )
        }
        Column(Modifier.weight(1f)) {
            Text(
                song?.title ?: DesktopStrings["nothing_playing", "Nothing playing"],
                color = Color.White,
                style = MaterialTheme.typography.labelLarge,
                fontWeight = FontWeight.SemiBold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            if (song != null) {
                Text(
                    song.artist,
                    color = PlaybarSecondary,
                    style = MaterialTheme.typography.labelSmall,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                PlaybarProgress(progress)
            }
        }
        trailing()
    }
}

@Composable
private fun PlaybarProgress(progress: () -> Float) {
    val mixBlend = DesktopPlayerSettings.smartMixBlend.collectAsState()
    val reduceAnimation by DesktopPlayerSettings.reduceAnimation.collectAsState()
    val mixPulse = rememberMixPulse({ mixBlend.value }, enabled = !reduceAnimation, slow = true)
    val currentProgress by rememberUpdatedState(progress)
    // Read progress and the mix pulse during drawing so the track details keep their layout.
    Box(
        Modifier
            .padding(top = 3.dp)
            .fillMaxWidth()
            .height(2.dp)
            .drawBehind {
                val base = currentProgress().coerceIn(0f, 1f)
                val fraction = base + (1f - base) * mixPulse.cover
                val filledWidth = size.width * fraction
                val radius = CornerRadius(size.height / 2f)
                drawRoundRect(Color.White.copy(alpha = 0.14f), cornerRadius = radius)
                drawRoundRect(
                    color = Color.White.copy(alpha = mixPulse.alpha(0.75f)),
                    topLeft = Offset(if (layoutDirection == LayoutDirection.Rtl) size.width - filledWidth else 0f, 0f),
                    size = Size(filledWidth, size.height),
                    cornerRadius = radius,
                )
            },
    )
}
