/*
 * Part of iPod Classic Launcher, licensed under GPL-3.0.
 * Uses InnerTubeX, the YouTube Music engine from Metrolist (GPL-3.0).
 */
package com.ipodclassic.launcher

import org.json.JSONObject

/** One playable YouTube Music song. */
data class Track(
    val id: String,
    val title: String,
    val artists: String,
    val album: String,
    val durationSeconds: Int,
) {
    fun toJson(): JSONObject =
        JSONObject()
            .put("video_id", id)
            .put("title", title)
            .put("artists", artists)
            .put("artist", artists)
            .put("album", album)
            .put("duration_seconds", durationSeconds)
}

/** A playlist shown in the launcher library (built from YouTube Music home/charts). */
data class PlaylistData(
    val id: String,
    val name: String,
    val songs: List<Track>,
)
