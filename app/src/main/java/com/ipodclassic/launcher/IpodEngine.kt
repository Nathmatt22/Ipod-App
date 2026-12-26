/*
 * Part of iPod Classic Launcher, licensed under GPL-3.0.
 * Uses InnerTubeX, the YouTube Music engine from Metrolist (GPL-3.0).
 */
package com.ipodclassic.launcher

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.util.Log
import com.metrolist.innertubex.InnerTube
import com.metrolist.innertubex.extraction.AudioQuality
import com.metrolist.innertubex.extraction.ContentHints
import com.metrolist.innertubex.extraction.PlayableStream
import com.metrolist.innertubex.extraction.YouTubeStreams
import com.metrolist.innertubex.extraction.potoken.WebViewTokenProvider
import com.metrolist.innertubex.pages.AlbumItem
import com.metrolist.innertubex.pages.BrowsePage
import com.metrolist.innertubex.pages.PlaylistItem
import com.metrolist.innertubex.pages.SearchFilter
import com.metrolist.innertubex.pages.SongItem
import com.metrolist.innertubex.pages.albumPage
import com.metrolist.innertubex.pages.charts
import com.metrolist.innertubex.pages.home
import com.metrolist.innertubex.pages.playlistPage
import com.metrolist.innertubex.pages.searchPage
import io.ktor.client.HttpClient
import io.ktor.client.engine.okhttp.OkHttp
import io.ktor.client.plugins.HttpTimeout
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch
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

    /** Callback used by the Java WebView bridge. */
    fun interface Callback {
        fun onResult(callbackId: Int, ok: Boolean, status: Int, body: String)
    }

    private data class CachedStream(val at: Long, val playable: PlayableStream)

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

    private val playlistMap = ConcurrentHashMap<String, PlaylistData>()
    private val songCache = ConcurrentHashMap<String, Track>()
    private val streamCache = ConcurrentHashMap<String, CachedStream>()

    /** Initializes the engine on the main thread (safe to call more than once). */
    @JvmStatic
    fun init(context: Context) {
        val app = context.applicationContext
        appContext = app
        PlaybackManager.setContext(app)
        if (streams != null) return
        synchronized(this) {
            if (streams != null) return
            val httpClient =
                HttpClient(OkHttp) {
                    expectSuccess = false
                    install(HttpTimeout) {
                        requestTimeoutMillis = 45_000
                        connectTimeoutMillis = 15_000
                        socketTimeoutMillis = 30_000
                    }
                }
            val innerTube = InnerTube(httpClient)
            innerTubeInstance = innerTube
            val tokenProvider = WebViewTokenProvider(app)
            val youTubeStreams = YouTubeStreams(innerTube, tokenProvider)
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
                val playable =
                    withTimeoutOrNull(RESOLVE_TIMEOUT_MS) {
                        youTubeStreams.resolve(videoId, hints, AudioQuality.AUTO)
                    }
                if (playable != null) {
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
            }
        }
        throw ApiException(
            500,
            "Could not play this song: ${lastError?.message ?: "stream unavailable"}",
        )
    }

    fun evictStream(videoId: String) {
        streamCache.remove(videoId)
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
        val pages: List<Pair<String, BrowsePage>> =
            listOfNotNull(
                homeDeferred.await()?.let { "home" to it },
                chartsDeferred.await()?.let { "charts" to it },
            )
        if (pages.isEmpty()) {
            throw ApiException(0, "Cannot reach YouTube Music. Check your internet connection and try again.")
        }

        val result = mutableListOf<PlaylistData>()
        val usedIds = HashSet<String>()
        var totalSongs = 0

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
