/*
 * Part of iPod Classic Launcher, licensed under GPL-3.0.
 * Uses InnerTubeX, the YouTube Music engine from Metrolist (GPL-3.0).
 */
package com.ipodclassic.launcher

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.util.Log
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.exoplayer.ExoPlayer

/** Foreground service that owns the ExoPlayer instance for background playback. */
class PlaybackService : Service() {

    lateinit var player: ExoPlayer
        private set

    override fun onCreate() {
        super.onCreate()
        instance = this
        createChannel()
        startForegroundCompat(buildNotification())
        val attributes =
            AudioAttributes.Builder()
                .setUsage(C.USAGE_MEDIA)
                .setContentType(C.AUDIO_CONTENT_TYPE_MUSIC)
                .build()
        player = ExoPlayer.Builder(this).build()
        player.setAudioAttributes(attributes, true)
        PlaybackManager.attach(this, player)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int = START_STICKY

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onDestroy() {
        PlaybackManager.detach(player)
        player.release()
        if (instance === this) {
            instance = null
        }
        super.onDestroy()
    }

    private fun notificationManager(): NotificationManager? =
        getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager

    private fun createChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val manager = notificationManager()
            if (manager != null && manager.getNotificationChannel(CHANNEL_ID) == null) {
                val channel =
                    NotificationChannel(CHANNEL_ID, "Playback", NotificationManager.IMPORTANCE_LOW)
                channel.setShowBadge(false)
                manager.createNotificationChannel(channel)
            }
        }
    }

    private fun buildNotification(): Notification {
        val builder =
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                Notification.Builder(this, CHANNEL_ID)
            } else {
                @Suppress("DEPRECATION")
                Notification.Builder(this)
            }
        val title = PlaybackManager.notificationTitle().ifBlank { "iPod Classic" }
        return builder
            .setContentTitle(title)
            .setContentText("On-device player · YouTube Music")
            .setSmallIcon(android.R.drawable.ic_media_play)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .build()
    }

    private fun startForegroundCompat(notification: Notification) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(
                NOTIFICATION_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK,
            )
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }
    }

    fun updateNotification() {
        if (!::player.isInitialized) return
        try {
            notificationManager()?.notify(NOTIFICATION_ID, buildNotification())
        } catch (error: RuntimeException) {
            Log.w(TAG, "Could not update playback notification", error)
        }
    }

    companion object {
        private const val TAG = "iPodPlayback"
        private const val CHANNEL_ID = "ipod_playback"
        private const val NOTIFICATION_ID = 1001

        @Volatile
        var instance: PlaybackService? = null
            private set

        /** Starts the foreground service if it is not running yet. Must be called on the main thread. */
        fun ensureStarted(context: Context) {
            if (instance != null) return
            val appContext = context.applicationContext
            val intent = Intent(appContext, PlaybackService::class.java)
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    appContext.startForegroundService(intent)
                } else {
                    appContext.startService(intent)
                }
            } catch (error: RuntimeException) {
                Log.w(TAG, "Could not start playback service", error)
            }
        }
    }
}
