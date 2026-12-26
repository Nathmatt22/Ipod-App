/*
 * Part of iPod Classic Launcher, licensed under GPL-3.0.
 * Uses InnerTubeX, the YouTube Music engine from Metrolist (GPL-3.0).
 */
package com.ipodclassic.launcher

import android.content.Context
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.util.Log
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.datasource.DataSource
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.hls.HlsMediaSource
import androidx.media3.exoplayer.source.MediaSource
import androidx.media3.exoplayer.source.ProgressiveMediaSource
import com.metrolist.innertubex.extraction.PlayableStream
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject

/**
 * Queue and ExoPlayer state. Lives in the main process; the ExoPlayer instance is owned by
 * [PlaybackService]. All state changes happen on the main thread.
 */
object PlaybackManager {
    private const val TAG = "iPodPlayback"

    private val mainHandler = Handler(Looper.getMainLooper())
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    private var appContext: Context? = null
    private var player: ExoPlayer? = null
    private var queue: List<Track> = emptyList()
    private var index = -1
    private var queueTitle = ""
    private var wantPlaying = false
    private var preparing = false
    private var pendingStart = false
    private var generation = 0
    private var consecutiveFailures = 0
    private var errorRetries = 0
    private var currentPlayable: PlayableStream? = null

    private val listener =
        object : Player.Listener {
            override fun onPlaybackStateChanged(playbackState: Int) {
                if (playbackState == Player.STATE_ENDED) {
                    mainHandler.post { onTrackEnded() }
                }
                PlaybackService.instance?.updateNotification()
            }

            override fun onIsPlayingChanged(isPlaying: Boolean) {
                PlaybackService.instance?.updateNotification()
            }

            override fun onPlayerError(error: PlaybackException) {
                Log.w(TAG, "Player error", error)
                mainHandler.post { onPlaybackError(error) }
            }
        }

    fun setContext(context: Context) {
        appContext = context.applicationContext
    }

    /** Called by [PlaybackService] when its ExoPlayer is ready. */
    fun attach(context: Context, exoPlayer: ExoPlayer) {
        appContext = context.applicationContext
        player = exoPlayer
        exoPlayer.addListener(listener)
        if (pendingStart && queue.isNotEmpty()) {
            pendingStart = false
            startTrack(index.coerceAtLeast(0))
        }
    }

    /** Called by [PlaybackService] before its ExoPlayer is released. */
    fun detach(exoPlayer: ExoPlayer) {
        exoPlayer.removeListener(listener)
        if (player === exoPlayer) {
            player = null
            queue = emptyList()
            index = -1
            queueTitle = ""
            wantPlaying = false
            preparing = false
            pendingStart = false
            currentPlayable = null
            generation++
        }
    }

    /** Starts a new queue at its first track. May be called from any thread. */
    fun play(context: Context, tracks: List<Track>, title: String) {
        mainHandler.post {
            if (tracks.isEmpty()) return@post
            appContext = context.applicationContext
            queue = tracks
            index = 0
            queueTitle = title
            wantPlaying = true
            preparing = true
            consecutiveFailures = 0
            errorRetries = 0
            val exo = player
            if (exo == null) {
                pendingStart = true
                PlaybackService.ensureStarted(context)
            } else {
                pendingStart = false
                startTrack(0)
            }
        }
    }

    /** Applies pause / resume / toggle / next / previous. Must be called on the main thread. */
    fun control(action: String) {
        if (queue.isEmpty()) {
            when (action) {
                "pause", "resume", "toggle", "next", "previous" -> return
                else -> throw ApiException(400, "Unknown playback action: $action")
            }
        }
        when (action) {
            "pause" -> {
                wantPlaying = false
                player?.playWhenReady = false
            }
            "resume" -> {
                wantPlaying = true
                val exo = player
                if (exo != null) {
                    if (!preparing && exo.playbackState == Player.STATE_ENDED) {
                        startTrack(index)
                    } else {
                        exo.playWhenReady = true
                    }
                }
            }
            "toggle" -> {
                if (wantPlaying) {
                    wantPlaying = false
                    player?.playWhenReady = false
                } else {
                    wantPlaying = true
                    val exo = player
                    if (exo != null) {
                        if (!preparing && exo.playbackState == Player.STATE_ENDED) {
                            startTrack(index)
                        } else {
                            exo.playWhenReady = true
                        }
                    }
                }
            }
            "next" -> {
                wantPlaying = true
                errorRetries = 0
                consecutiveFailures = 0
                startTrack((index + 1) % queue.size)
            }
            "previous" -> {
                val exo = player
                if (exo != null && !preparing && currentPlayable !is PlayableStream.Sabr && exo.currentPosition > 3000) {
                    exo.seekTo(0)
                } else {
                    wantPlaying = true
                    errorRetries = 0
                    consecutiveFailures = 0
                    startTrack((index - 1 + queue.size) % queue.size)
                }
            }
            else -> throw ApiException(400, "Unknown playback action: $action")
        }
        PlaybackService.instance?.updateNotification()
    }

    /** Title shown in the foreground notification. */
    fun notificationTitle(): String = queue.getOrNull(index)?.title.orEmpty()

    /** JSON body for the `now_playing` operation of the launcher bridge. */
    fun snapshotJson(): JSONObject {
        val track = queue.getOrNull(index)
        if (track == null) {
            return JSONObject()
                .put("is_playing", false)
                .put("position_seconds", 0.0)
                .put("duration_seconds", 0)
                .put("queue_length", 0)
                .put("queue_index", -1)
                .put("queue_title", "")
        }
        val exo = player
        val onCurrentTrack =
            exo != null &&
                !preparing &&
                exo.currentMediaItem?.mediaId == track.id &&
                exo.playbackState != Player.STATE_IDLE
        val positionMs = if (onCurrentTrack && exo != null) exo.currentPosition.coerceAtLeast(0L) else 0L
        val reportedDurationMs = if (onCurrentTrack && exo != null) exo.duration else C.TIME_UNSET
        val durationMs =
            if (reportedDurationMs != C.TIME_UNSET && reportedDurationMs > 0L) {
                reportedDurationMs
            } else {
                track.durationSeconds * 1000L
            }
        val playing =
            wantPlaying &&
                (
                    preparing ||
                        (
                            exo != null &&
                                exo.playbackState != Player.STATE_IDLE &&
                                exo.playbackState != Player.STATE_ENDED
                        )
                )
        return JSONObject()
            .put("song", track.toJson())
            .put("is_playing", playing)
            .put("position_seconds", positionMs / 1000.0)
            .put("duration_seconds", Math.round(durationMs / 1000.0))
            .put("queue_length", queue.size)
            .put("queue_index", index)
            .put("queue_title", queueTitle)
    }

    private fun startTrack(newIndex: Int, keepErrorRetries: Boolean = false) {
        if (queue.isEmpty()) return
        index = newIndex.coerceIn(0, queue.size - 1)
        preparing = true
        if (!keepErrorRetries) {
            errorRetries = 0
        }
        currentPlayable = null
        generation++
        val gen = generation
        val track = queue[index]
        player?.stop()
        scope.launch {
            try {
                val playable = IpodEngine.resolvePlayable(track.id)
                withContext(Dispatchers.Main) {
                    if (gen != generation) return@withContext
                    prepareAndPlay(track, playable)
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Throwable) {
                withContext(Dispatchers.Main) {
                    if (gen == generation) {
                        onResolveFailed(error)
                    }
                }
            }
        }
    }

    private fun prepareAndPlay(track: Track, playable: PlayableStream) {
        val exo = player ?: return
        preparing = false
        consecutiveFailures = 0
        errorRetries = 0
        currentPlayable = playable
        val stream = playable.stream
        val builder = MediaItem.Builder().setMediaId(track.id)
        stream.mimeType?.takeIf { it.isNotBlank() }?.let { builder.setMimeType(it) }
        val mediaSource: MediaSource =
            when (playable) {
                is PlayableStream.Direct -> {
                    builder.setUri(Uri.parse(playable.audioUrl))
                    ProgressiveMediaSource.Factory(httpDataSourceFactory(stream.headers))
                        .createMediaSource(builder.build())
                }
                is PlayableStream.Hls -> {
                    builder.setUri(Uri.parse(playable.url))
                    HlsMediaSource.Factory(httpDataSourceFactory(stream.headers))
                        .createMediaSource(builder.build())
                }
                is PlayableStream.Sabr -> {
                    builder.setUri(Uri.parse("https://sabr.youtube.com/${track.id}"))
                    val sabr = playable
                    val dataSourceFactory =
                        object : DataSource.Factory {
                            override fun createDataSource(): DataSource =
                                SabrDataSource(
                                    sabr = sabr,
                                    scope = scope,
                                    uri = Uri.parse("https://sabr.youtube.com/${track.id}"),
                                    playbackPositionMs = { this@PlaybackManager.player?.currentPosition ?: 0L },
                                )
                        }
                    ProgressiveMediaSource.Factory(dataSourceFactory)
                        .createMediaSource(builder.build())
                }
            }
        exo.setMediaSource(mediaSource, true)
        exo.prepare()
        exo.playWhenReady = wantPlaying
        PlaybackService.instance?.updateNotification()
    }

    private fun httpDataSourceFactory(headers: Map<String, String>): DefaultHttpDataSource.Factory {
        val factory =
            DefaultHttpDataSource.Factory()
                .setConnectTimeoutMs(15_000)
                .setReadTimeoutMs(30_000)
                .setAllowCrossProtocolRedirects(true)
        if (headers.isNotEmpty()) {
            factory.setDefaultRequestProperties(headers)
        }
        return factory
    }

    private fun onTrackEnded() {
        if (preparing || queue.isEmpty()) return
        if (index + 1 < queue.size) {
            startTrack(index + 1)
        } else {
            wantPlaying = false
            PlaybackService.instance?.updateNotification()
        }
    }

    private fun onPlaybackError(error: PlaybackException) {
        if (preparing || queue.isEmpty()) return
        val track = queue.getOrNull(index) ?: return
        Log.w(TAG, "Playback failed for ${track.id}: ${error.errorCodeName}")
        IpodEngine.evictStream(track.id)
        if (errorRetries < 2) {
            errorRetries++
            startTrack(index, keepErrorRetries = true)
        } else {
            onResolveFailed(error)
        }
    }

    private fun onResolveFailed(error: Throwable) {
        preparing = false
        consecutiveFailures++
        val track = queue.getOrNull(index)
        Log.w(TAG, "Could not play ${track?.id}: ${error.message ?: error.javaClass.simpleName}")
        PlaybackService.instance?.updateNotification()
        if (wantPlaying && queue.size > 1 && consecutiveFailures < minOf(queue.size, 3)) {
            startTrack((index + 1) % queue.size)
        } else {
            wantPlaying = false
            player?.stop()
        }
    }
}

/** Error with an HTTP-like status understood by the web UI bridge. */
class ApiException(val status: Int, message: String) : Exception(message)
