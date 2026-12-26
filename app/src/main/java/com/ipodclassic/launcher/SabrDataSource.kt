/*
 * Part of iPod Classic Launcher, licensed under GPL-3.0.
 * Uses InnerTubeX, the YouTube Music engine from Metrolist (GPL-3.0).
 */
package com.ipodclassic.launcher

import android.net.Uri
import androidx.media3.common.C
import androidx.media3.datasource.DataSource
import androidx.media3.datasource.DataSpec
import androidx.media3.datasource.TransferListener
import com.metrolist.innertubex.extraction.PlayableStream
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import java.io.IOException
import java.io.InterruptedIOException
import java.util.concurrent.LinkedBlockingQueue

/**
 * Media3 DataSource that feeds SABR chunks from InnerTubeX into ExoPlayer's progressive
 * extractor. Playback starts at the beginning of the track; seeking is handled by
 * restarting the stream in [PlaybackManager].
 */
class SabrDataSource(
    private val sabr: PlayableStream.Sabr,
    private val scope: CoroutineScope,
    private val uri: Uri,
    private val playbackPositionMs: () -> Long,
) : DataSource {

    private val queue = LinkedBlockingQueue<Any>()
    private var job: Job? = null
    private var current: ByteArray? = null
    private var offset = 0
    @Volatile
    private var closed = false

    override fun addTransferListener(transferListener: TransferListener) = Unit

    override fun open(dataSpec: DataSpec): Long {
        closed = false
        queue.clear()
        current = null
        offset = 0
        job =
            scope.launch {
                try {
                    sabr.audio(
                        startMs = 0L,
                        playbackPositionMs = playbackPositionMs,
                    ).collect { chunk ->
                        if (!closed) {
                            queue.put(chunk.data)
                        }
                    }
                    queue.offer(END)
                } catch (cancelled: CancellationException) {
                    queue.offer(END)
                    throw cancelled
                } catch (error: Throwable) {
                    queue.offer(error)
                }
            }
        return C.LENGTH_UNSET.toLong()
    }

    override fun read(buffer: ByteArray, offset: Int, length: Int): Int {
        if (length == 0) {
            return 0
        }
        while (true) {
            val chunk = current
            if (chunk != null) {
                val remaining = chunk.size - this.offset
                if (remaining > 0) {
                    val count = minOf(length, remaining)
                    System.arraycopy(chunk, this.offset, buffer, offset, count)
                    this.offset += count
                    return count
                }
                current = null
            }
            val item =
                try {
                    queue.take()
                } catch (interrupted: InterruptedException) {
                    Thread.currentThread().interrupt()
                    throw InterruptedIOException("Interrupted while reading SABR stream")
                }
            when (item) {
                END -> return C.RESULT_END_OF_INPUT
                is Throwable -> throw IOException("SABR stream failed", item)
                is ByteArray -> {
                    if (item.isNotEmpty()) {
                        current = item
                        this.offset = 0
                    }
                }
            }
        }
    }

    override fun close() {
        closed = true
        job?.cancel()
        job = null
        current = null
        queue.clear()
        queue.offer(END)
    }

    override fun getUri(): Uri = uri

    override fun getResponseHeaders(): Map<String, List<String>> = emptyMap()

    private companion object {
        val END = Any()
    }
}
