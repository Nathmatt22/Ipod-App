/*
 * Part of iPod Classic Launcher, licensed under GPL-3.0.
 * Uses InnerTubeX, the YouTube Music engine from Metrolist (GPL-3.0).
 */
package com.ipodclassic.launcher

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.webkit.CookieManager
import android.webkit.WebSettings
import com.metrolist.innertubex.InnerTube
import com.metrolist.innertubex.InnerTubeLogLevel
import com.metrolist.innertubex.InnerTubeLogger
import com.metrolist.innertubex.extraction.AudioQuality
import com.metrolist.innertubex.extraction.ContentHints
import com.metrolist.innertubex.extraction.PlayableStream
import com.metrolist.innertubex.extraction.StreamResolveException
import com.metrolist.innertubex.extraction.TokenProvider
import com.metrolist.innertubex.extraction.YouTubeStreams
import com.metrolist.innertubex.extraction.potoken.PageBoundTokenProvider
import com.metrolist.innertubex.extraction.potoken.WebViewTokenProvider
import com.metrolist.innertubex.models.AccountInfo
import com.metrolist.innertubex.models.YouTubeClient
import com.metrolist.innertubex.pages.AlbumItem
import com.metrolist.innertubex.pages.BrowsePage
import com.metrolist.innertubex.pages.PlaylistItem
import com.metrolist.innertubex.pages.SearchFilter
import com.metrolist.innertubex.pages.SongItem
import com.metrolist.innertubex.pages.albumPage
import com.metrolist.innertubex.pages.browsePage
import com.metrolist.innertubex.pages.charts
import com.metrolist.innertubex.pages.home
import com.metrolist.innertubex.pages.moreSections
import com.metrolist.innertubex.pages.playlistPage
import com.metrolist.innertubex.pages.searchPage
import com.metrolist.innertubex.utils.parseCookieString
import com.metrolist.innertubex.utils.sanitizeCookieString
import io.ktor.client.HttpClient
import io.ktor.client.engine.okhttp.OkHttp
import io.ktor.client.plugins.HttpTimeout
import io.ktor.client.plugins.contentnegotiation.ContentNegotiation
import io.ktor.client.statement.bodyAsText
import io.ktor.serialization.kotlinx.json.json
import kotlinx.serialization.json.Json
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.ConcurrentHashMap

/**
 * On-device YouTube Music engine. InnerTubeX (the engine library from Metrolist) provides
 * home/charts/search pages and audio stream resolution; Media3 ExoPlayer plays the audio.
 * The existing `IpodNative.api(...)` protocol is implemented natively here.
 */
object IpodEngine {
    private const val TAG = "iPodEngine"
    private const val LIBRARY_TTL_MS = 10 * 60 * 1000L
    private const val STREAM_TTL_MS = 10 * 60 * 1000L
    private const val RESOLVE_TIMEOUT_MS = 35 * 1000L
    private const val PAGE_TIMEOUT_MS = 20 * 1000L
    private const val EXTRA_TIMEOUT_MS = 15 * 1000L
    private const val ACCOUNT_PREFS = "ipod_account"
    private const val ACCOUNT_TIMEOUT_MS = 15 * 1000L
    private const val ACCOUNT_LOOKUP_TIMEOUT_MS = 4 * 1000L
    private const val MAX_ACCOUNT_PLAYLISTS = 6

    // InnerTubeX's own token WebView needs async/await (Chrome 55) and globalThis (Chrome 71).
    // Old WebViews (Android 5/6 with stock Chromium 37-44) use LegacyPoTokenRuntime instead,
    // which runs the same BotGuard page with an ES5 wrapper.
    private const val MIN_TOKEN_WEBVIEW_CHROME = 80

    /** Callback used by the Java WebView bridge. */
    fun interface Callback {
        fun onResult(callbackId: Int, ok: Boolean, status: Int, body: String)
    }

    private data class CachedStream(val at: Long, val playable: PlayableStream)

    private data class AccountState(
        val signedIn: Boolean = false,
        val name: String = "",
        val email: String? = null,
        val channelHandle: String? = null,
        val thumbnailUrl: String? = null,
        val authUser: String = "0",
    )

    private data class ParsedAccount(
        val name: String,
        val isSelected: Boolean,
        val dataSyncId: String?,
        val pageId: String?,
    )

    private data class TokenFields(
        val cookie: String,
        val visitorData: String?,
        val dataSyncId: String?,
        val authUser: String?,
    )

    private val mainHandler = Handler(Looper.getMainLooper())
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val libraryMutex = Mutex()

    @Volatile
    private var appContext: Context? = null

    @Volatile
    private var streams: YouTubeStreams? = null

    @Volatile
    private var playlists: List<PlaylistData> = emptyList()

    @Volatile
    private var libraryLoadedAt = 0L

    @Volatile
    private var accountState = AccountState()

    @Volatile
    private var verboseLogging = false

    private val playlistMap = ConcurrentHashMap<String, PlaylistData>()
    private val songCache = ConcurrentHashMap<String, Track>()
    private val streamCache = ConcurrentHashMap<String, CachedStream>()
    private val failedProfiles = ConcurrentHashMap<String, MutableSet<String>>()

    /** Forwards InnerTubeX diagnostics to logcat under the iPodInnerTube tag. */
    private val engineLogger =
        InnerTubeLogger { event ->
            if (event.level == InnerTubeLogLevel.DEBUG && !verboseLogging) return@InnerTubeLogger
            val suffix =
                buildString {
                    event.mediaId?.takeIf { it.isNotBlank() }?.let { append(" [").append(it).append(']') }
                    if (event.details.isNotEmpty()) {
                        append(' ')
                        append(event.details.entries.joinToString(", ") { it.key + "=" + it.value })
                    }
                }
            val line = event.tag + ": " + event.message + suffix
            when (event.level) {
                InnerTubeLogLevel.ERROR -> Log.e("iPodInnerTube", line)
                InnerTubeLogLevel.WARN -> Log.w("iPodInnerTube", line)
                else -> Log.d("iPodInnerTube", line)
            }
        }

    /** Major Chromium version of the system WebView, or 0 when it cannot be read. */
    private fun webViewChromeMajor(context: Context): Int {
        val userAgent =
            try {
                WebSettings.getDefaultUserAgent(context)
            } catch (_: Throwable) {
                null
            }
        Regex("Chrome/(\\d+)").find(userAgent.orEmpty())?.groupValues?.getOrNull(1)?.toIntOrNull()?.let { return it }
        for (name in listOf("com.google.android.webview", "com.android.webview", "com.android.chrome")) {
            try {
                @Suppress("DEPRECATION")
                val version = context.packageManager.getPackageInfo(name, 0).versionName.orEmpty()
                if (version.contains('.')) version.substringBefore('.').toIntOrNull()?.let { return it }
            } catch (_: Throwable) {
                // Package is not the active WebView provider.
            }
        }
        return 0
    }

    /** Initializes the engine on the main thread (safe to call more than once). */
    @JvmStatic
    fun init(context: Context) {
        val app = context.applicationContext
        appContext = app
        verboseLogging = (app.applicationInfo.flags and android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0
        PlaybackManager.setContext(app)
        if (streams != null) return
        synchronized(this) {
            if (streams != null) return
            val httpClient =
                HttpClient(OkHttp) {
                    expectSuccess = false
                    // Signed-in InnerTube calls (account menu, library, player) send serialized JSON
                    // bodies through a client that inherits this configuration. The library only
                    // installs JSON on its anonymous client, so it must be installed here too.
                    install(ContentNegotiation) {
                        json(Json { ignoreUnknownKeys = true; explicitNulls = false })
                    }
                    install(HttpTimeout) {
                        requestTimeoutMillis = 45_000
                        connectTimeoutMillis = 15_000
                        socketTimeoutMillis = 30_000
                    }
                }
            val innerTube = InnerTube(httpClient)
            innerTubeInstance = innerTube
            restoreAccountSession(app, innerTube)
            val webViewChrome = webViewChromeMajor(app)
            val tokenProvider: TokenProvider? =
                when {
                    webViewChrome >= MIN_TOKEN_WEBVIEW_CHROME -> {
                        Log.i(TAG, "WebView Chrome/$webViewChrome: using InnerTubeX PO token service")
                        WebViewTokenProvider(app, engineLogger)
                    }
                    webViewChrome > 0 -> {
                        Log.i(TAG, "WebView Chrome/$webViewChrome: using the legacy PO token runtime")
                        val userAgent = try { WebSettings.getDefaultUserAgent(app) } catch (_: Throwable) { "" }
                        PageBoundTokenProvider(LegacyPoTokenRuntime(app), httpClient, userAgent, engineLogger)
                    }
                    else -> {
                        Log.i(TAG, "WebView version unknown; playing without PO tokens")
                        null
                    }
                }
            val youTubeStreams = YouTubeStreams(innerTube, tokenProvider, engineLogger)
            streams = youTubeStreams
            // Warm up player scripts and the token service in the background.
            scope.launch {
                try {
                    youTubeStreams.prewarm()
                } catch (cancelled: CancellationException) {
                    throw cancelled
                } catch (error: Throwable) {
                    Log.d(TAG, "Engine prewarm skipped: ${error.javaClass.simpleName}")
                }
            }
        }
    }

    /** Entry point for `window.IpodNative.api(...)`. */
    @JvmStatic
    fun dispatch(callbackId: Int, method: String, operation: String, body: String, callback: Callback) {
        val op = operation.trim()
        if (!op.matches(Regex("[A-Za-z0-9_]+"))) {
            deliver(callback, callbackId, false, 400, errorJson("Invalid API operation."))
            return
        }
        when (op) {
            "operations" -> {
                deliver(callback, callbackId, true, 200, operationsJson())
                return
            }
            "now_playing" -> {
                mainHandler.post {
                    deliver(callback, callbackId, true, 200, PlaybackManager.snapshotJson().toString())
                }
                return
            }
            "playback_control" -> {
                mainHandler.post {
                    try {
                        val args = parseArgs(body)
                        val action = args.optString("action", "").trim()
                        if (action.isEmpty()) throw ApiException(400, "Missing playback action.")
                        PlaybackManager.control(action)
                        deliver(callback, callbackId, true, 200, PlaybackManager.snapshotJson().toString())
                    } catch (error: ApiException) {
                        deliver(callback, callbackId, false, error.status, errorJson(error.message ?: "Playback error."))
                    } catch (error: Throwable) {
                        Log.w(TAG, "playback_control failed", error)
                        deliver(callback, callbackId, false, 500, errorJson("Playback error: ${error.message ?: error.javaClass.simpleName}"))
                    }
                }
                return
            }
        }
        scope.launch {
            try {
                val args = parseArgs(body)
                val result =
                    when (op) {
                        "list_playlists" -> opListPlaylists(args)
                        "get_playlist" -> opGetPlaylist(args)
                        "search_songs" -> opSearchSongs(args)
                        "play" -> opPlay(args)
                        "account_status" -> opAccountStatus()
                        "account_refresh" -> opAccountRefresh()
                        "account_token_login" -> opTokenLogin(args)
                        "account_signout" -> opAccountSignOut()
                        else -> throw ApiException(404, "Unknown operation: $op")
                    }
                deliver(callback, callbackId, true, 200, result)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: ApiException) {
                deliver(callback, callbackId, false, error.status, errorJson(error.message ?: "Operation failed."))
            } catch (error: Throwable) {
                Log.w(TAG, "Operation $op failed", error)
                deliver(
                    callback,
                    callbackId,
                    false,
                    0,
                    errorJson("Music engine error: ${error.message ?: error.javaClass.simpleName}"),
                )
            }
        }
    }

    /** Resolves a playable audio stream for [videoId] (Direct, HLS or SABR). */
    suspend fun resolvePlayable(videoId: String): PlayableStream {
        val cached = streamCache[videoId]
        if (cached != null &&
            cached.playable !is PlayableStream.Sabr &&
            System.currentTimeMillis() - cached.at < STREAM_TTL_MS
        ) {
            return cached.playable
        }
        val youTubeStreams = streams ?: throw ApiException(500, "The music engine is not ready.")
        val excludedClients = failedProfiles[videoId]?.toSet().orEmpty()
        val directHints =
            ContentHints(wantVideo = false)
                .withStreamCapabilities(allowHls = true, allowSabr = false, allowProgressive = true)
        val fullHints =
            ContentHints(wantVideo = false)
                .withStreamCapabilities(allowHls = true, allowSabr = true, allowProgressive = true)
        val sabrHints =
            ContentHints(wantVideo = false, sabrFirst = true)
                .withStreamCapabilities(allowHls = true, allowSabr = true, allowProgressive = true)
        val attempts = listOf(directHints, fullHints, sabrHints)
        var lastError: Throwable? = null
        for (hints in attempts) {
            try {
                val startedAt = System.currentTimeMillis()
                val playable =
                    withTimeoutOrNull(RESOLVE_TIMEOUT_MS) {
                        youTubeStreams.resolve(videoId, hints, AudioQuality.AUTO, excludedClients = excludedClients)
                    }
                if (playable != null) {
                    logResolved(videoId, playable, System.currentTimeMillis() - startedAt)
                    if (playable !is PlayableStream.Sabr) {
                        streamCache[videoId] = CachedStream(System.currentTimeMillis(), playable)
                    }
                    return playable
                }
                lastError = ApiException(500, "Timed out while loading this song.")
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Throwable) {
                lastError = error
                if (error is StreamResolveException) {
                    val outcomes =
                        error.diagnostics?.attempts.orEmpty()
                            .map { attempt -> (attempt.profileId ?: attempt.clientName) + "=" + attempt.outcome }
                            .distinct()
                            .joinToString("; ")
                    Log.w(TAG, "Resolve $videoId failed (${error.reason}): $outcomes")
                }
            }
        }
        throw ApiException(
            500,
            "Could not play this song: ${lastError?.message ?: "stream unavailable"}",
        )
    }

    /** Logs which client and transport served a stream, without printing signed URLs. */
    private fun logResolved(videoId: String, playable: PlayableStream, elapsedMs: Long) {
        val stream = playable.stream
        val kind = playable.javaClass.simpleName
        val url = if (playable is PlayableStream.Sabr) "" else stream.audioUrl
        val host =
            try {
                java.net.URI(url).host.orEmpty()
            } catch (_: Throwable) {
                ""
            }
        val hasPot = url.contains("pot=") || url.contains("&pot=") || url.contains("?pot=")
        Log.i(
            TAG,
            "Resolved $videoId in ${elapsedMs}ms: $kind client=${stream.clientName} profile=${stream.profileId} " +
                "itag=${stream.itag} mime=${stream.mimeType} host=$host poToken=$hasPot headers=${stream.headers.keys}",
        )
    }

    /**
     * Drops a cached stream and remembers the client that failed, so the next resolve picks
     * another one (InnerTubeX returns 403 on some CDN URLs, for example without a PO token).
     */
    fun evictStream(videoId: String) {
        val removed = streamCache.remove(videoId)
        val profile = removed?.playable?.stream?.profileId
        if (!profile.isNullOrBlank()) {
            if (failedProfiles.size > 200) failedProfiles.clear()
            failedProfiles.computeIfAbsent(videoId) { ConcurrentHashMap.newKeySet() }.add(profile)
            Log.i(TAG, "Excluding profile $profile for $videoId after a playback failure")
        }
    }

    /* ---------------- Operations ---------------- */

    private fun operationsJson(): String {
        val operations =
            listOf(
                "list_playlists" to "Lists the built-in YouTube Music playlists",
                "get_playlist" to "Returns the songs of a playlist",
                "search_songs" to "Searches YouTube Music songs",
                "play" to "Plays a playlist or a list of songs",
                "playback_control" to "Pauses, resumes or skips playback",
                "now_playing" to "Returns the current playback state",
                "account_status" to "Returns the signed-in YouTube Music account",
                "account_refresh" to "Refreshes the signed-in account from YouTube Music",
                "account_token_login" to "Signs in with a YouTube Music cookie or token",
                "account_signout" to "Signs out of the YouTube Music account",
            )
        val names = JSONArray()
        operations.forEach { (name, description) ->
            names.put(
                JSONObject()
                    .put("name", name)
                    .put("description", description)
                    .put("input_schema", JSONObject()),
            )
        }
        return names.toString()
    }

    private suspend fun opListPlaylists(args: JSONObject): String {
        val list = ensureLibrary(force = args.optBoolean("force", false))
        val array = JSONArray()
        list.forEach { playlist ->
            array.put(
                JSONObject()
                    .put("playlist_id", playlist.id)
                    .put("name", playlist.name)
                    .put("song_count", playlist.songs.size)
                    .put("editable", false),
            )
        }
        return array.toString()
    }

    private suspend fun opGetPlaylist(args: JSONObject): String {
        val id = args.optString("playlist_id", "").trim()
        if (id.isEmpty()) throw ApiException(400, "Missing playlist_id.")
        var playlist = playlistMap[id]
        if (playlist == null) {
            playlist = fetchSinglePlaylist(id)
            if (playlist != null) {
                playlistMap[id] = playlist
                playlist.songs.forEach { songCache[it.id] = it }
            }
        }
        if (playlist == null) throw ApiException(404, "Playlist not found.")
        val songs = JSONArray()
        playlist.songs.forEach { songs.put(it.toJson()) }
        val header =
            JSONObject()
                .put("playlist_id", playlist.id)
                .put("name", playlist.name)
                .put("song_count", playlist.songs.size)
                .put("editable", false)
        return JSONObject().put("playlist", header).put("songs", songs).toString()
    }

    private suspend fun opSearchSongs(args: JSONObject): String {
        val query = args.optString("query", "").trim()
        if (query.isEmpty()) return "[]"
        val limit = args.optInt("limit", 30).coerceIn(1, 50)
        val page =
            try {
                withTimeoutOrNull(PAGE_TIMEOUT_MS * 5 / 4) {
                    innerTube().searchPage(query, SearchFilter.SONGS)
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Throwable) {
                throw ApiException(0, "Cannot reach YouTube Music. Check your internet connection and try again.")
            } ?: throw ApiException(0, "YouTube Music search timed out. Try again.")
        val seen = HashSet<String>()
        val array = JSONArray()
        for (item in page.items) {
            if (item !is SongItem) continue
            val track = item.toTrack() ?: continue
            if (seen.add(track.id)) {
                songCache[track.id] = track
                array.put(track.toJson())
                if (array.length() >= limit) break
            }
        }
        return array.toString()
    }

    private suspend fun opPlay(args: JSONObject): String {
        val context = appContext ?: throw ApiException(500, "The music engine is not ready.")
        val ids = args.optJSONArray("video_ids")
        val playlistId = args.optString("playlist_id", "").trim()
        var tracks: List<Track> = emptyList()
        var title = ""
        if (ids != null && ids.length() > 0) {
            val list = ArrayList<Track>(ids.length())
            for (i in 0 until ids.length()) {
                val id = ids.optString(i, "").trim()
                if (id.isEmpty()) continue
                list.add(songCache[id] ?: Track(id, "Unknown Title", "Unknown Artist", "", 0))
            }
            tracks = list
        } else if (playlistId.isNotEmpty()) {
            var playlist = playlistMap[playlistId]
            if (playlist == null) {
                playlist = fetchSinglePlaylist(playlistId)
                if (playlist != null) {
                    playlistMap[playlistId] = playlist
                    playlist.songs.forEach { songCache[it.id] = it }
                }
            }
            if (playlist == null) throw ApiException(404, "Playlist not found.")
            tracks = playlist.songs
            title = playlist.name
        } else {
            throw ApiException(400, "No songs were selected.")
        }
        if (tracks.isEmpty()) throw ApiException(400, "No playable songs.")
        if (args.optBoolean("shuffle", false) && tracks.size > 1) {
            tracks = tracks.shuffled()
        }
        PlaybackManager.play(context, tracks, title)
        return JSONObject().put("queued_songs", tracks.size).toString()
    }

    /* ---------------- Account ---------------- */

    private fun accountJson(state: AccountState = accountState): JSONObject =
        JSONObject()
            .put("signedIn", state.signedIn)
            .put("name", state.name)
            .put("email", state.email ?: "")
            .put("channelHandle", state.channelHandle ?: "")
            .put("thumbnailUrl", state.thumbnailUrl ?: "")
            .put("authUser", state.authUser)

    private fun opAccountStatus(): String = accountJson().toString()

    private fun restoreAccountSession(context: Context, innerTube: InnerTube) {
        val prefs = context.getSharedPreferences(ACCOUNT_PREFS, Context.MODE_PRIVATE)
        val cookie = prefs.getString("cookie", null)
        if (cookie.isNullOrBlank()) return
        val authUser = prefs.getString("authUser", "0") ?: "0"
        innerTube.replaceSession(
            cookie = cookie,
            visitorData = prefs.getString("visitorData", null),
            dataSyncId = prefs.getString("dataSyncId", null)?.takeIf { it.isNotBlank() },
            authUser = authUser,
            useLoginForBrowse = true,
            delegatedSessionId = prefs.getString("delegatedSessionId", null)?.takeIf { it.isNotBlank() },
        )
        accountState =
            AccountState(
                signedIn = true,
                name = prefs.getString("name", null)?.takeIf { it.isNotBlank() } ?: "YouTube Music",
                email = prefs.getString("email", null)?.takeIf { it.isNotBlank() },
                channelHandle = prefs.getString("channelHandle", null)?.takeIf { it.isNotBlank() },
                thumbnailUrl = prefs.getString("thumbnailUrl", null)?.takeIf { it.isNotBlank() },
                authUser = authUser,
            )
    }

    private fun saveAccountSession(
        context: Context,
        cookie: String,
        visitorData: String,
        dataSyncId: String,
        authUser: String,
        delegatedSessionId: String?,
        info: AccountInfo,
    ) {
        context
            .getSharedPreferences(ACCOUNT_PREFS, Context.MODE_PRIVATE)
            .edit()
            .putString("cookie", cookie)
            .putString("visitorData", visitorData)
            .putString("dataSyncId", dataSyncId)
            .putString("authUser", authUser)
            .putString("delegatedSessionId", delegatedSessionId ?: "")
            .putString("name", info.name)
            .putString("email", info.email ?: "")
            .putString("channelHandle", info.channelHandle ?: "")
            .putString("thumbnailUrl", info.thumbnailUrl ?: "")
            .commit()
        accountState =
            AccountState(
                signedIn = true,
                name = info.name,
                email = info.email,
                channelHandle = info.channelHandle,
                thumbnailUrl = info.thumbnailUrl,
                authUser = authUser,
            )
    }

    private fun isSignedIn(): Boolean = accountState.signedIn

    private fun invalidateLibrary() {
        playlists = emptyList()
        playlistMap.clear()
        libraryLoadedAt = 0L
    }

    private fun signOutInternal() {
        appContext?.getSharedPreferences(ACCOUNT_PREFS, Context.MODE_PRIVATE)?.edit()?.clear()?.commit()
        accountState = AccountState()
        invalidateLibrary()
        innerTubeInstance?.replaceSession(
            cookie = null,
            visitorData = null,
            dataSyncId = null,
            authUser = "0",
            useLoginForBrowse = false,
        )
        mainHandler.post {
            try {
                val cookies = CookieManager.getInstance()
                cookies.removeAllCookies(null)
                cookies.flush()
            } catch (error: Throwable) {
                Log.w(TAG, "Could not clear sign-in cookies", error)
            }
        }
    }

    private fun opAccountSignOut(): String {
        signOutInternal()
        return accountJson().toString()
    }

    private suspend fun opAccountRefresh(): String {
        if (!isSignedIn()) return accountJson().toString()
        val context = appContext ?: throw ApiException(500, "The music engine is not ready.")
        val candidate = innerTube().createIsolatedSession(includeAccount = true)
        try {
            val info = fetchAccountInfo(candidate)
            context
                .getSharedPreferences(ACCOUNT_PREFS, Context.MODE_PRIVATE)
                .edit()
                .putString("name", info.name)
                .putString("email", info.email ?: "")
                .putString("channelHandle", info.channelHandle ?: "")
                .putString("thumbnailUrl", info.thumbnailUrl ?: "")
                .commit()
            accountState =
                accountState.copy(
                    name = info.name,
                    email = info.email,
                    channelHandle = info.channelHandle,
                    thumbnailUrl = info.thumbnailUrl,
                )
            return accountJson().toString()
        } catch (error: ApiException) {
            if (error.status == 401 || error.status == 403) signOutInternal()
            throw error
        }
    }

    private suspend fun opTokenLogin(args: JSONObject): String {
        val raw = args.optString("token", "").trim()
        if (raw.isBlank()) throw ApiException(400, "Paste a YouTube Music cookie or a Metrolist token first.")
        val fields = parseTokenInput(raw)
        return completeSignIn(fields.cookie, fields.visitorData ?: "", fields.dataSyncId ?: "", fields.authUser ?: "0").toString()
    }

    private fun parseTokenInput(raw: String): TokenFields {
        val fields = HashMap<String, String>()
        val pattern =
            Regex(
                """\*\*\*\s*(INNERTUBE COOKIE|VISITOR DATA|DATASYNC ID|AUTH USER)\s*\*\*\*\s*=?\s*(.*?)(?=\n\s*\*\*\*|$)""",
                setOf(RegexOption.IGNORE_CASE, RegexOption.DOT_MATCHES_ALL),
            )
        for (match in pattern.findAll(raw)) {
            val name = match.groupValues[1].trim().uppercase()
            val value = match.groupValues[2].trim()
            if (value.isNotEmpty()) fields[name] = value
        }
        val cookie = fields["INNERTUBE COOKIE"]?.takeIf { it.isNotBlank() } ?: raw.trim()
        return TokenFields(
            cookie = cookie,
            visitorData = fields["VISITOR DATA"]?.takeIf { it.isNotBlank() },
            dataSyncId = fields["DATASYNC ID"]?.takeIf { it.isNotBlank() },
            authUser = fields["AUTH USER"]?.takeIf { it.isNotBlank() },
        )
    }

    private suspend fun completeSignIn(
        cookieRaw: String,
        visitorRaw: String,
        dataSyncRaw: String,
        authUserRaw: String,
    ): JSONObject {
        val context = appContext ?: throw ApiException(500, "The music engine is not ready.")
        val cookie =
            try {
                sanitizeCookieString(cookieRaw)
            } catch (error: Exception) {
                throw ApiException(400, "That cookie text is not valid.")
            }
        val cookieMap = runCatching { parseCookieString(cookie) }.getOrDefault(emptyMap())
        val authCookies = listOf("SAPISID", "__Secure-3PAPISID", "__Secure-1PAPISID")
        if (cookie.isBlank() || authCookies.none { !cookieMap[it].isNullOrBlank() }) {
            throw ApiException(400, "No YouTube Music sign-in cookie was found. Try again or use Token sign-in.")
        }
        val visitor =
            visitorRaw.filterNot { it.isWhitespace() }.takeIf { it.isNotBlank() }
                ?: fetchVisitorForLogin()
                ?: throw ApiException(500, "Could not start a YouTube Music session. Check your connection and try again.")
        val authUser = authUserRaw.filter { it.isDigit() }.ifBlank { "0" }
        val initialDataSync = sanitizeDataSyncId(dataSyncRaw)
        val candidate = innerTube().createIsolatedSession(includeAccount = false)
        candidate.replaceSession(
            cookie = cookie,
            visitorData = visitor,
            dataSyncId = initialDataSync.takeIf { it.isNotBlank() },
            authUser = authUser,
            useLoginForBrowse = true,
        )
        val info =
            withTimeoutOrNull(ACCOUNT_TIMEOUT_MS) { fetchAccountInfo(candidate) }
                ?: throw ApiException(0, "YouTube Music did not answer in time. Check your connection and try again.")
        // The account list only names brand accounts; a slow or missing answer must not delay sign-in.
        val accounts =
            withTimeoutOrNull(ACCOUNT_LOOKUP_TIMEOUT_MS) { fetchAccountsList(candidate) }.orEmpty()
        Log.i(TAG, "Sign-in validation: account found, accounts=${accounts.size}")
        val active = accounts.firstOrNull { it.isSelected } ?: accounts.singleOrNull()
        var dataSyncId = initialDataSync
        var delegatedSessionId: String? = null
        if (active != null) {
            val rawSync = active.dataSyncId?.trim().orEmpty()
            if (dataSyncId.isBlank()) {
                val raw = rawSync.ifBlank { active.pageId?.trim().orEmpty() }
                if (raw.isNotBlank()) dataSyncId = sanitizeDataSyncId(raw)
            }
            delegatedSessionId =
                if ("||" in rawSync) {
                    rawSync.substringBefore("||").trim().takeIf { it.isNotEmpty() && rawSync.substringAfter("||").isNotBlank() }
                } else {
                    active.pageId?.trim()?.takeIf { it.isNotEmpty() }
                }
        }
        saveAccountSession(context, cookie, visitor, dataSyncId, authUser, delegatedSessionId, info)
        innerTube().replaceSession(
            cookie = cookie,
            visitorData = visitor,
            dataSyncId = dataSyncId.takeIf { it.isNotBlank() },
            authUser = authUser,
            useLoginForBrowse = true,
            delegatedSessionId = delegatedSessionId,
        )
        invalidateLibrary()
        return accountJson()
    }

    private suspend fun fetchVisitorForLogin(): String? =
        try {
            withTimeoutOrNull(ACCOUNT_TIMEOUT_MS) { innerTube().fetchFreshVisitorData() }
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (error: Throwable) {
            null
        }

    private suspend fun fetchAccountInfo(innerTube: InnerTube): AccountInfo {
        val response =
            try {
                innerTube.accountMenu(YouTubeClient.WEB_REMIX)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Throwable) {
                Log.w(TAG, "Account menu request failed: ${error.javaClass.simpleName}: ${error.message}")
                throw ApiException(0, "Cannot reach YouTube Music. Check your internet connection and try again.")
            }
        val status = response.status.value
        val raw = runCatching { response.bodyAsText() }.getOrDefault("")
        if (status == 401 || status == 403) throw ApiException(401, "Session expired. Sign in again.")
        if (status !in 200..299) throw ApiException(status, "YouTube Music returned an error ($status).")
        val info = parseAccountInfo(raw)
        if (info == null) {
            val signedOut = raw.contains("\"LOGGED_IN\":false") || raw.contains("loggedOut")
            Log.w(
                TAG,
                "Account menu: no active account (status=$status, bytes=${raw.length}, " +
                    "header=${raw.contains("activeAccountHeaderRenderer")}, signedOut=$signedOut)",
            )
            throw ApiException(401, "Sign-in was not accepted by YouTube Music.")
        }
        return info
    }

    private suspend fun fetchAccountsList(innerTube: InnerTube): List<ParsedAccount> {
        val response =
            try {
                innerTube.accountsList(YouTubeClient.WEB)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Throwable) {
                return emptyList()
            }
        if (response.status.value !in 200..299) {
            try {
                response.bodyAsText()
            } catch (_: Throwable) {
                // Body is not needed for a failed accounts list request.
            }
            return emptyList()
        }
        val raw = runCatching { response.bodyAsText() }.getOrDefault("")
        return parseAccounts(raw)
    }

    private fun sanitizeDataSyncId(raw: String): String {
        val trimmed = raw.trim()
        if ("||" !in trimmed) return trimmed
        val page = trimmed.substringBefore("||").trim()
        return page.ifBlank { trimmed.substringAfter("||").trim() }
    }

    private fun parseAccountInfo(raw: String): AccountInfo? {
        val root = runCatching { JSONObject(raw) }.getOrNull() ?: return null
        val header = findJsonObject(root, "activeAccountHeaderRenderer") ?: return null
        val name = runsText(header.optJSONObject("accountName")) ?: return null
        val thumbnails = header.optJSONObject("accountPhoto")?.optJSONArray("thumbnails")
        val thumbnail =
            if (thumbnails != null && thumbnails.length() > 0) {
                thumbnails.optJSONObject(thumbnails.length() - 1)?.optString("url", "")?.takeIf { it.isNotBlank() }
            } else {
                null
            }
        return AccountInfo(
            name = name,
            email = runsText(header.optJSONObject("email")),
            channelHandle = runsText(header.optJSONObject("channelHandle")),
            thumbnailUrl = thumbnail,
        )
    }

    private fun findJsonObject(element: Any?, key: String): JSONObject? {
        when (element) {
            is JSONObject -> {
                val direct = element.optJSONObject(key)
                if (direct != null) return direct
                val keys = element.keys()
                while (keys.hasNext()) {
                    val found = findJsonObject(element.opt(keys.next()), key)
                    if (found != null) return found
                }
            }
            is JSONArray -> {
                for (index in 0 until element.length()) {
                    val found = findJsonObject(element.opt(index), key)
                    if (found != null) return found
                }
            }
        }
        return null
    }

    private fun runsText(node: JSONObject?): String? {
        if (node == null) return null
        val simple = node.optString("simpleText", "").trim()
        if (simple.isNotEmpty()) return simple
        val runs = node.optJSONArray("runs") ?: return null
        val builder = StringBuilder()
        for (index in 0 until runs.length()) {
            val text = runs.optJSONObject(index)?.optString("text", "") ?: ""
            if (text.isNotEmpty()) builder.append(text)
        }
        return builder.toString().trim().takeIf { it.isNotEmpty() }
    }

    private fun parseAccounts(raw: String): List<ParsedAccount> {
        val root = runCatching { JSONObject(raw) }.getOrNull() ?: return emptyList()
        val accounts = ArrayList<ParsedAccount>()
        collectAccountItems(root, accounts)
        return accounts.distinctBy { it.dataSyncId ?: it.pageId ?: it.name }
    }

    private fun collectAccountItems(element: Any?, into: MutableList<ParsedAccount>) {
        when (element) {
            is JSONObject -> {
                val item = element.optJSONObject("accountItem") ?: element.optJSONObject("accountItemRenderer")
                if (item != null) {
                    val name =
                        runsText(item.optJSONObject("accountName"))
                            ?: runsText(item.optJSONObject("channelHandle"))
                            ?: runsText(item.optJSONObject("accountByline"))
                            ?: ""
                    var dataSync: String? = null
                    var pageId: String? = null
                    val tokens =
                        item
                            .optJSONObject("serviceEndpoint")
                            ?.optJSONObject("selectActiveIdentityEndpoint")
                            ?.optJSONArray("supportedTokens")
                    if (tokens != null) {
                        for (index in 0 until tokens.length()) {
                            val token = tokens.optJSONObject(index) ?: continue
                            val sync = token.optJSONObject("datasyncIdToken")?.optString("datasyncIdToken", "").orEmpty()
                            if (dataSync == null && sync.isNotBlank()) dataSync = sync
                            val page = token.optJSONObject("pageIdToken")?.optString("pageId", "").orEmpty()
                            if (pageId == null && page.isNotBlank()) pageId = page
                        }
                    }
                    if (name.isNotBlank() || dataSync != null || pageId != null) {
                        into.add(ParsedAccount(name, item.optBoolean("isSelected", false), dataSync, pageId))
                    }
                }
                val keys = element.keys()
                while (keys.hasNext()) collectAccountItems(element.opt(keys.next()), into)
            }
            is JSONArray -> {
                for (index in 0 until element.length()) collectAccountItems(element.opt(index), into)
            }
        }
    }

    @JvmStatic
    fun completeSignInFromLogin(cookie: String, visitorData: String, dataSyncId: String, authUser: String): String =
        try {
            val account = runBlocking { completeSignIn(cookie, visitorData, dataSyncId, authUser) }
            JSONObject().put("ok", true).put("account", account).toString()
        } catch (error: ApiException) {
            JSONObject().put("ok", false).put("error", error.message ?: "Sign-in failed.").toString()
        } catch (error: Throwable) {
            Log.w(TAG, "Sign-in failed", error)
            JSONObject().put("ok", false).put("error", "Could not sign in. Check your connection and try again.").toString()
        }

    /* ---------------- Library ---------------- */

    private suspend fun ensureLibrary(force: Boolean = false): List<PlaylistData> {
        val cached = playlists
        if (!force && cached.isNotEmpty() && System.currentTimeMillis() - libraryLoadedAt < LIBRARY_TTL_MS) {
            return cached
        }
        return libraryMutex.withLock {
            if (!force && playlists.isNotEmpty() && System.currentTimeMillis() - libraryLoadedAt < LIBRARY_TTL_MS) {
                return@withLock playlists
            }
            val fresh = fetchLibrary()
            playlists = fresh
            libraryLoadedAt = System.currentTimeMillis()
            playlistMap.clear()
            fresh.forEach { playlist ->
                playlistMap[playlist.id] = playlist
                playlist.songs.forEach { songCache[it.id] = it }
            }
            fresh
        }
    }

    private suspend fun fetchLibrary(): List<PlaylistData> = coroutineScope {
        val innerTube = innerTube()
        val signedIn = isSignedIn()
        val homeDeferred =
            async {
                try {
                    withTimeoutOrNull(PAGE_TIMEOUT_MS) { innerTube.home() }
                } catch (cancelled: CancellationException) {
                    throw cancelled
                } catch (error: Throwable) {
                    Log.w(TAG, "Home page failed: ${error.message ?: error.javaClass.simpleName}")
                    null
                }
            }
        val chartsDeferred =
            async {
                try {
                    withTimeoutOrNull(PAGE_TIMEOUT_MS) { innerTube.charts() }
                } catch (cancelled: CancellationException) {
                    throw cancelled
                } catch (error: Throwable) {
                    Log.w(TAG, "Charts page failed: ${error.message ?: error.javaClass.simpleName}")
                    null
                }
            }
        val likedDeferred =
            async {
                if (!signedIn) {
                    null
                } else {
                    try {
                        withTimeoutOrNull(PAGE_TIMEOUT_MS * 2) { fetchAccountLikedSongs(innerTube) }
                    } catch (cancelled: CancellationException) {
                        throw cancelled
                    } catch (error: Throwable) {
                        Log.w(TAG, "Account liked songs failed: ${error.message ?: error.javaClass.simpleName}")
                        null
                    }
                }
            }
        val accountPlaylistsDeferred =
            async {
                if (!signedIn) {
                    emptyList()
                } else {
                    try {
                        withTimeoutOrNull(PAGE_TIMEOUT_MS * 2) { fetchAccountPlaylists(innerTube) } ?: emptyList()
                    } catch (cancelled: CancellationException) {
                        throw cancelled
                    } catch (error: Throwable) {
                        Log.w(TAG, "Account playlists failed: ${error.message ?: error.javaClass.simpleName}")
                        emptyList()
                    }
                }
            }
        val pages: List<Pair<String, BrowsePage>> =
            listOfNotNull(
                homeDeferred.await()?.let { "home" to it },
                chartsDeferred.await()?.let { "charts" to it },
            )
        val likedSongs = likedDeferred.await()
        val accountPlaylists = accountPlaylistsDeferred.await()
        if (pages.isEmpty() && likedSongs == null && accountPlaylists.isEmpty()) {
            throw ApiException(0, "Cannot reach YouTube Music. Check your internet connection and try again.")
        }

        val result = mutableListOf<PlaylistData>()
        val usedIds = HashSet<String>()
        var totalSongs = 0

        if (likedSongs != null && likedSongs.songs.isNotEmpty() && usedIds.add(likedSongs.id)) {
            result.add(likedSongs)
            totalSongs += likedSongs.songs.size
        }
        for (playlist in accountPlaylists) {
            if (playlist.songs.isNotEmpty() && usedIds.add(playlist.id)) {
                result.add(playlist)
                totalSongs += playlist.songs.size
            }
        }

        pages.forEach { (pageKey, page) ->
            page.sections.forEachIndexed { sectionIndex, section ->
                val songs =
                    section.items
                        .filterIsInstance<SongItem>()
                        .mapNotNull { it.toTrack() }
                        .distinctBy { it.id }
                if (songs.isNotEmpty()) {
                    val id = "builtin-$pageKey-$sectionIndex"
                    if (usedIds.add(id)) {
                        val fallbackTitle = if (pageKey == "charts") "Charts" else "YouTube Music"
                        val title =
                            section.title?.trim()?.takeIf { it.isNotEmpty() } ?: fallbackTitle
                        result.add(PlaylistData(id, title, songs))
                        totalSongs += songs.size
                    }
                }
            }
        }

        // Home sections are often made of albums and playlists only. Fetch a few of them so the
        // library is never empty, even when no section lists songs directly.
        val extraTasks = mutableListOf<suspend () -> PlaylistData?>()
        val futureIds = HashSet<String>()
        outer@ for ((_, page) in pages) {
            for (section in page.sections) {
                for (item in section.items) {
                    if (futureIds.size >= 6) break@outer
                    when (item) {
                        is PlaylistItem -> {
                            val playlistId = item.playlistId
                            if (playlistId.isNotBlank() && futureIds.add("p:$playlistId")) {
                                extraTasks.add { fetchPlaylistById(playlistId, item.title) }
                            }
                        }
                        is AlbumItem -> {
                            val albumId = item.id
                            if (albumId.isNotBlank() && futureIds.add("a:$albumId")) {
                                extraTasks.add { fetchAlbumById(albumId, item.title) }
                            }
                        }
                        else -> Unit
                    }
                }
            }
        }
        if (totalSongs < 24 && extraTasks.isNotEmpty()) {
            val wanted = if (result.isEmpty()) 6 else 4
            val fetched =
                extraTasks.take(wanted).map { task ->
                    async {
                        try {
                            withTimeoutOrNull(EXTRA_TIMEOUT_MS) { task() }
                        } catch (cancelled: CancellationException) {
                            throw cancelled
                        } catch (error: Throwable) {
                            null
                        }
                    }
                }.awaitAll()
            for (playlist in fetched) {
                if (playlist != null && playlist.songs.isNotEmpty() && usedIds.add(playlist.id)) {
                    result.add(playlist)
                    totalSongs += playlist.songs.size
                }
            }
        }

        if (result.isEmpty()) {
            val fallback =
                try {
                    withTimeoutOrNull(PAGE_TIMEOUT_MS) { innerTube.searchPage("top songs", SearchFilter.SONGS) }
                } catch (cancelled: CancellationException) {
                    throw cancelled
                } catch (error: Throwable) {
                    null
                }
            val songs =
                fallback
                    ?.items
                    ?.filterIsInstance<SongItem>()
                    ?.mapNotNull { it.toTrack() }
                    ?.distinctBy { it.id }
                    .orEmpty()
            if (songs.isNotEmpty()) {
                result.add(PlaylistData("builtin-search", "Top Songs", songs))
            }
        }

        if (result.isEmpty()) {
            throw ApiException(0, "YouTube Music returned no music. Check your internet connection and try again.")
        }
        result.forEach { playlist -> playlist.songs.forEach { songCache[it.id] = it } }
        result
    }

    private fun innerTube(): InnerTube =
        innerTubeInstance ?: throw ApiException(500, "The music engine is not ready.")

    @Volatile
    private var innerTubeInstance: InnerTube? = null

    private fun addSongsFromBrowsePage(page: BrowsePage, into: LinkedHashMap<String, Track>) {
        for (section in page.sections) {
            for (item in section.items) {
                if (item !is SongItem) continue
                val track = item.toTrack() ?: continue
                if (!into.containsKey(track.id)) into[track.id] = track
            }
        }
    }

    private suspend fun fetchAccountLikedSongs(innerTube: InnerTube): PlaylistData? {
        val page =
            try {
                innerTube.browsePage("FEmusic_liked_videos", setLogin = true)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Throwable) {
                return null
            }
        val songs = LinkedHashMap<String, Track>()
        addSongsFromBrowsePage(page, songs)
        var continuation = page.continuation
        var morePages = 0
        while (continuation != null && morePages < 2 && songs.size < 120) {
            val token = continuation
            val more =
                try {
                    withTimeoutOrNull(PAGE_TIMEOUT_MS) { innerTube.moreSections(token, setLogin = true) }
                } catch (cancelled: CancellationException) {
                    throw cancelled
                } catch (error: Throwable) {
                    null
                } ?: break
            addSongsFromBrowsePage(more, songs)
            continuation = more.continuation
            morePages++
        }
        if (songs.isEmpty()) return null
        val title = page.title?.trim()?.takeIf { it.isNotEmpty() } ?: "Liked Songs"
        return PlaylistData("account-liked", title, songs.values.toList())
    }

    private suspend fun fetchAccountPlaylists(innerTube: InnerTube): List<PlaylistData> {
        val page =
            try {
                innerTube.browsePage("FEmusic_liked_playlists", setLogin = true)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Throwable) {
                return emptyList()
            }
        val items = LinkedHashMap<String, PlaylistItem>()
        fun collect(source: BrowsePage) {
            source.sections.forEach { section ->
                section.items.filterIsInstance<PlaylistItem>().forEach { item ->
                    val id = item.playlistId.trim()
                    if (id.isNotEmpty() && id != "LM" && !id.startsWith("LM") && !items.containsKey(id)) {
                        items[id] = item
                    }
                }
            }
        }
        collect(page)
        var continuation = page.continuation
        var morePages = 0
        while (continuation != null && morePages < 1 && items.size < MAX_ACCOUNT_PLAYLISTS * 2) {
            val token = continuation
            val more =
                try {
                    withTimeoutOrNull(PAGE_TIMEOUT_MS) { innerTube.moreSections(token, setLogin = true) }
                } catch (cancelled: CancellationException) {
                    throw cancelled
                } catch (error: Throwable) {
                    null
                } ?: break
            collect(more)
            continuation = more.continuation
            morePages++
        }
        if (items.isEmpty()) return emptyList()
        val selected = items.entries.take(MAX_ACCOUNT_PLAYLISTS).toList()
        return coroutineScope {
            selected
                .map { (id, item) ->
                    async {
                        val detail =
                            try {
                                withTimeoutOrNull(EXTRA_TIMEOUT_MS) { innerTube.playlistPage(id, setLogin = true) }
                            } catch (cancelled: CancellationException) {
                                throw cancelled
                            } catch (error: Throwable) {
                                null
                            } ?: return@async null
                        val songs =
                            detail.items.items
                                .filterIsInstance<SongItem>()
                                .mapNotNull { it.toTrack() }
                                .distinctBy { it.id }
                        if (songs.isEmpty()) {
                            null
                        } else {
                            val title =
                                detail.playlist.title.trim().ifEmpty {
                                    item.title.trim().ifEmpty { "Playlist" }
                                }
                            PlaylistData("pl:$id", title, songs)
                        }
                    }
                }.awaitAll().filterNotNull()
        }
    }

    private suspend fun fetchSinglePlaylist(rawId: String): PlaylistData? {
        val id = rawId.removePrefix("pl:")
        val playlist = fetchPlaylistById(id, null)
        if (playlist != null) return playlist
        val albumId = rawId.removePrefix("al:")
        return fetchAlbumById(albumId, null)
    }

    private suspend fun fetchPlaylistById(playlistId: String, fallbackTitle: String?): PlaylistData? {
        val page =
            try {
                withTimeoutOrNull(EXTRA_TIMEOUT_MS) { innerTube().playlistPage(playlistId) }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Throwable) {
                null
            } ?: return null
        val songs =
            page.items.items
                .filterIsInstance<SongItem>()
                .mapNotNull { it.toTrack() }
                .distinctBy { it.id }
        if (songs.isEmpty()) return null
        val title =
            page.playlist.title.trim().ifEmpty {
                fallbackTitle?.trim()?.takeIf { it.isNotEmpty() } ?: "Playlist"
            }
        return PlaylistData("pl:$playlistId", title, songs)
    }

    private suspend fun fetchAlbumById(browseId: String, fallbackTitle: String?): PlaylistData? {
        val page =
            try {
                withTimeoutOrNull(EXTRA_TIMEOUT_MS) { innerTube().albumPage(browseId) }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Throwable) {
                null
            } ?: return null
        val songs =
            page.songs
                .mapNotNull { it.toTrack() }
                .distinctBy { it.id }
        if (songs.isEmpty()) return null
        val title =
            page.album.title.trim().ifEmpty {
                fallbackTitle?.trim()?.takeIf { it.isNotEmpty() } ?: "Album"
            }
        return PlaylistData("al:$browseId", title, songs)
    }

    private fun SongItem.toTrack(): Track? {
        val videoId = id.trim()
        if (videoId.isEmpty()) return null
        val artistNames =
            artists
                .map { it.name.trim() }
                .filter { it.isNotEmpty() }
                .distinct()
                .joinToString(", ")
                .ifEmpty { "Unknown Artist" }
        return Track(
            id = videoId,
            title = title.trim().ifEmpty { "Unknown Title" },
            artists = artistNames,
            album = album?.name?.trim().orEmpty(),
            durationSeconds = (durationSeconds ?: 0).coerceAtLeast(0),
        )
    }

    /* ---------------- Helpers ---------------- */

    private fun parseArgs(body: String): JSONObject {
        if (body.isBlank()) return JSONObject()
        return try {
            JSONObject(body)
        } catch (error: Exception) {
            throw ApiException(400, "Invalid request body.")
        }
    }

    private fun errorJson(message: String): String = JSONObject().put("error", message).toString()

    private fun deliver(callback: Callback, callbackId: Int, ok: Boolean, status: Int, body: String) {
        try {
            callback.onResult(callbackId, ok, status, body)
        } catch (error: RuntimeException) {
            Log.w(TAG, "Could not deliver result to WebView", error)
        }
    }
}
