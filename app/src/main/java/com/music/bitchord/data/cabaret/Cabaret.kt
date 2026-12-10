package com.music.bitchord.data.cabaret

import android.content.Context
import android.content.Intent
import android.net.Uri
import com.music.bitchord.BuildConfig
import java.net.URLEncoder
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow

object Cabaret {
    const val origin = "https://music.beel.my.id"
    const val partyOrigin = "https://jam.beel.my.id"
    const val source = "https://github.com/nabeel1209/cabaret"
    const val mcpUrl = "https://mcp.beel.my.id/mcp"
    const val defaultAccent = 0x2C1B37
    val enabled: Boolean get() = BuildConfig.FLAVOR == "cabaret"

    private val accentSetting = MutableStateFlow(defaultAccent)
    val accent = accentSetting.asStateFlow()
    private val historySetting = MutableStateFlow(true)
    val shareHistory = historySetting.asStateFlow()

    fun init(context: Context) {
        if (!enabled) return
        val prefs = context.getSharedPreferences("cabaret", Context.MODE_PRIVATE)
        accentSetting.value = prefs.getInt("accent", defaultAccent)
        historySetting.value = prefs.getBoolean("shareHistory", true)
    }

    fun setAccent(context: Context, value: Int) {
        val rgb = value and 0xFFFFFF
        context.getSharedPreferences("cabaret", Context.MODE_PRIVATE).edit().putInt("accent", rgb).apply()
        accentSetting.value = rgb
    }

    fun setShareHistory(context: Context, value: Boolean) {
        context.getSharedPreferences("cabaret", Context.MODE_PRIVATE).edit().putBoolean("shareHistory", value).apply()
        historySetting.value = value
    }

    /** Same shape as Cabaret Web's `inviteUrl`: `/invite/<CODE>`, plus `?server=` for a custom server. */
    fun inviteUrl(code: String, server: String?): String {
        val url = "$origin/invite/$code"
        val custom = server?.trim()?.trimEnd('/')?.takeIf { it.isNotEmpty() } ?: return url
        return "$url?server=" + URLEncoder.encode(custom, "UTF-8").replace("+", "%20")
    }

    fun share(context: Context, url: String) {
        context.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_TEXT, url)
        }, null))
    }

    private val videoId = Regex("[A-Za-z0-9_-]{11}")
    private val roomCode = Regex("[A-Z0-9]{6}")

    fun watchCode(value: String): String? = value.trim().uppercase()
        .replace('O', '0').replace('I', '1').replace('L', '1')
        .takeIf(roomCode::matches)

    fun youtubeVideoId(value: String): String? {
        val url = Uri.parse(value.trim())
        if (url.scheme != "https" || url.port != -1 || url.userInfo != null) return null
        val segments = url.pathSegments
        val id = when (url.host) {
            "youtu.be" -> segments.singleOrNull()
            "youtube.com", "www.youtube.com", "m.youtube.com" -> when {
                url.path == "/watch" -> url.getQueryParameter("v")
                segments.size == 2 && segments[0] == "shorts" -> segments[1]
                else -> null
            }
            else -> null
        }
        return id?.takeIf(videoId::matches)
    }

    fun isVideoId(value: String): Boolean = videoId.matches(value)

    fun isAppLink(uri: Uri): Boolean =
        uri.scheme == "https" && uri.host == "music.beel.my.id" && uri.userInfo == null && uri.port == -1
}
