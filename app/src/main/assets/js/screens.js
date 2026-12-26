/* ===== iPod screen renderers: Main, Music, library lists ===== */
(function () {
  'use strict';
  var Ipod = window.Ipod, st = Ipod.state, api = Ipod.api, ui = Ipod.ui, art = Ipod.art, player = Ipod.player, $ = Ipod.$;
  var S = Ipod.screens = {};

  function nav(name, params) { if (Ipod.app) Ipod.app.navigate(name, params || {}); }
  function playingId() { return (st.playback.active && st.playback.song) ? st.playback.song.id : ''; }
  function needsConnection() {
    if (st.connected) return true;
    ui.alert('Not Connected', 'The iPod is not connected to Metrolist yet.\n\nOpen Settings > Metrolist to connect, then try again.', 'OK');
    return false;
  }
  S.needsConnection = needsConnection;

  /* ---------- doc blocks ---------- */
  S.docH = function (text) { return '<div class="doc-block h">' + text + '</div>'; };
  S.docP = function (text) { return '<div class="doc-block">' + text + '</div>'; };
  S.docLi = function (text) { return '<div class="doc-block li">' + text + '</div>'; };
  S.docStep = function (n, text) { return '<div class="doc-block step"><b>' + n + '</b>' + text + '</div>'; };
  S.docNote = function (text) { return '<div class="doc-block note">' + text + '</div>'; };

  /* ---------- generic page builders ---------- */
  S.emptyPage = function (view, title, heading, note) {
    view._rows = [];
    view._rowSelector = null;
    return { html: ui.statusbarHtml(title) + ui.emptyHtml(heading, note), cls: 'list-page', interactive: false };
  };

  S.listPage = function (view, title, rows, opts) {
    opts = opts || {};
    view._rows = rows || [];
    view._rowSelector = '.list-rows .row';
    if (opts.split) {
      var left = '<div class="list-viewport"><div class="list-rows" id="listRows">' + ui.rowsHtml(view._rows, view.cursor) + '</div>' + ui.scrollbarHtml() + '</div>';
      return {
        html: ui.splitPageHtml({ title: opts.statusTitle || title, leftHtml: left }),
        cls: 'list-page split',
        interactive: !!opts.interactive
      };
    }
    return {
      html: ui.statusbarHtml(title) + '<div class="list-viewport"><div class="list-rows" id="listRows">' +
        ui.rowsHtml(view._rows, view.cursor) + '</div>' + ui.scrollbarHtml() + '</div>',
      cls: 'list-page', interactive: !!opts.interactive
    };
  };

  S.docPage = function (view, title, blocks, opts) {
    opts = opts || {};
    view._rows = [];
    view._rowSelector = null;
    view.scrollMax = 0;
    var body = blocks.join('');
    return {
      html: ui.statusbarHtml(title) + '<div class="doc-scroll"><div class="doc-inner" id="docInner">' + body + '</div></div>' +
        (opts.noHint ? '' : '<div class="doc-hint">' + Ipod.esc(opts.hint || 'Turn the wheel to scroll  ·  MENU to go back') + '</div>'),
      cls: 'doc-page', interactive: false
    };
  };

  /* ---------- rows helpers ---------- */
  S.songRows = function (songs, onSelect) {
    var pid = playingId(), out = [];
    for (var i = 0; i < songs.length; i++) {
      (function (s, idx) {
        out.push({
          type: 'song', label: s.title,
          sub: (s.artists || '') + (s.album ? ' — ' + s.album : ''),
          playing: !!pid && s.id === pid,
          onSelect: onSelect ? function () { onSelect(s, idx); } : null
        });
      })(songs[i], i);
    }
    return out;
  };
  S.albumRows = function (albums, onPick) {
    var pid = playingId(), out = [];
    for (var i = 0; i < albums.length; i++) {
      (function (al, idx) {
        var hasPlaying = false;
        if (pid) for (var j = 0; j < al.songs.length; j++) if (al.songs[j].id === pid) { hasPlaying = true; break; }
        out.push({
          type: 'album', label: al.name,
          sub: (al.artist ? al.artist + ' · ' : '') + Ipod.plural(al.songs.length, 'Song'),
          artSrc: art.forAlbum(al), artFallback: art.fallbackFor(al.key), seed: al.key,
          playing: hasPlaying,
          onSelect: function () { onPick(al, idx); }
        });
      })(albums[i], i);
    }
    return out;
  };
  S.playSongList = function (songs, index, queueTitle) {
    if (!needsConnection()) return;
    api.playSongs(songs, { startIndex: index || 0, queueTitle: queueTitle || '' });
  };
  S.playPlaylistFrom = function (playlist, index) {
    if (!needsConnection()) return;
    var mode = (st.prefs && st.prefs.shuffle) || 'off';
    if (!index && mode === 'off') api.playPlaylist(playlist, {});
    else api.playSongs(playlist.songs, { startIndex: index || 0, queueTitle: playlist.name });
  };
  S.playAlbumFrom = function (album, index) {
    S.playSongList(album.songs, index, album.name);
  };

  /* ================= MAIN MENU ================= */
  S.buildMain = function (view) {
    var mm = st.prefs.mainMenu;
    var rows = [];
    if (mm.music) rows.push({ label: 'Music', onSelect: function () { nav('music'); } });
    if (mm.videos) rows.push({ label: 'Videos', onSelect: function () { nav('videos'); } });
    if (mm.photos) rows.push({ label: 'Photos', onSelect: function () { nav('photos'); } });
    if (mm.podcasts) rows.push({ label: 'Podcasts', onSelect: function () { nav('podcasts'); } });
    if (mm.extras) rows.push({ label: 'Extras', onSelect: function () { nav('extras'); } });
    if (mm.settings) rows.push({ label: 'Settings', onSelect: function () { nav('settings'); } });
    if (mm.shuffleSongs) rows.push({
      label: 'Shuffle Songs', onSelect: function () {
        if (!needsConnection()) return;
        if (!st.library.loaded) { ui.alert('Library', st.library.loading ? 'Your library is still loading.' : 'No library is loaded yet.', 'OK'); return; }
        if (!st.library.songs.length) { ui.alert('No Songs', 'There are no songs in your Metrolist library yet.', 'OK'); return; }
        api.playSongs(st.library.songs, { forceShuffle: true, queueTitle: '' });
      }
    });
    rows.push({ label: 'Now Playing', onSelect: function () { nav('nowPlaying'); } });
    return S.listPage(view, 'iPod', rows, { split: true, statusTitle: 'iPod' });
  };

  /* ================= MUSIC ================= */
  S.buildMusic = function (view) {
    var rows = [
      { label: 'Cover Flow', onSelect: function () { nav('coverflow'); } },
      { label: 'Playlists', onSelect: function () { nav('playlists'); } },
      { label: 'Artists', onSelect: function () { nav('artists'); } },
      { label: 'Albums', onSelect: function () { nav('albums'); } },
      { label: 'Songs', onSelect: function () { nav('songs'); } },
      { label: 'Genres', onSelect: function () { nav('genres'); } },
      { label: 'Composers', onSelect: function () { nav('composers'); } },
      { label: 'Audiobooks', onSelect: function () { nav('audiobooks'); } },
      { label: 'Search', onSelect: function () { nav('search'); } }
    ];
    return S.listPage(view, 'Music', rows, { split: true, statusTitle: 'Music' });
  };

  S.buildVideos = function (view) { return S.emptyPage(view, 'Videos', 'No Videos', 'Metrolist Remote API shares songs and playlists only. Videos are not available in this launcher.'); };
  S.buildPhotos = function (view) { return S.emptyPage(view, 'Photos', 'No Photos', 'Photos are not part of the iPod Classic launcher. Your music artwork appears on the split pane and in Cover Flow.'); };
  S.buildPodcasts = function (view) { return S.emptyPage(view, 'Podcasts', 'No Podcasts', 'Podcasts are not available through the Metrolist Remote API.'); };
  S.buildGenres = function (view) { return S.emptyPage(view, 'Genres', 'Not Available', 'The Remote API does not expose genre metadata.'); };
  S.buildComposers = function (view) { return S.emptyPage(view, 'Composers', 'Not Available', 'The Remote API does not expose composer metadata.'); };
  S.buildAudiobooks = function (view) { return S.emptyPage(view, 'Audiobooks', 'Not Available', 'Audiobooks are not available through the Metrolist Remote API.'); };

  /* ================= LIBRARY ================= */
  function loadingOrEmpty(view, title, emptyTitle, emptyNote) {
    if (st.library.loading && !st.library.loaded) {
      view._rows = []; view._rowSelector = null;
      return { html: ui.statusbarHtml(title) + ui.loadingHtml('Loading Library…'), cls: 'list-page', interactive: false };
    }
    return S.emptyPage(view, title, emptyTitle, emptyNote);
  }

  S.buildPlaylists = function (view) {
    var pls = st.library.playlists || [];
    if (!pls.length) return loadingOrEmpty(view, 'Playlists', 'No Playlists', 'Create playlists in Metrolist, then refresh your library in Settings > Metrolist.');
    var pid = playingId();
    var rows = pls.map(function (pl) {
      return {
        type: 'album', label: pl.name, sub: Ipod.plural(pl.songs.length, 'Song'),
        artSrc: art.forSong(pl.songs[0]) || art.fallbackFor(pl.id), artFallback: art.fallbackFor(pl.id), seed: pl.id,
        playing: !!pid && pl.songs.some(function (s) { return s.id === pid; }),
        onSelect: function () { nav('playlist', { id: pl.id }); }
      };
    });
    return S.listPage(view, 'Playlists', rows, {});
  };

  S.buildPlaylist = function (view) {
    var pl = null, lib = st.library;
    for (var i = 0; i < lib.playlists.length; i++) if (lib.playlists[i].id === view.params.id) { pl = lib.playlists[i]; break; }
    if (!pl) return S.emptyPage(view, 'Playlist', 'Playlist Not Found', 'It may have been removed in Metrolist. Refresh your library in Settings > Metrolist.');
    if (!pl.songs.length) return S.emptyPage(view, pl.name, 'No Songs', st.library.loading ? 'Loading your library…' : 'This playlist has no songs yet.');
    var rows = S.songRows(pl.songs, function (song, idx) { S.playPlaylistFrom(pl, idx); });
    return S.listPage(view, pl.name, rows, {});
  };

  S.buildArtists = function (view) {
    var artists = st.library.artists || [];
    if (!artists.length) return loadingOrEmpty(view, 'Artists', 'No Artists', 'Artists are built from the songs in your Metrolist playlists.');
    var rows = artists.map(function (ar) {
      return {
        label: ar.name,
        onSelect: function () { nav('artist', { key: ar.key, name: ar.name }); }
      };
    });
    return S.listPage(view, 'Artists', rows, {});
  };

  S.buildArtist = function (view) {
    var ar = st.library.artistMap ? st.library.artistMap[view.params.key] : null;
    if (!ar) return S.emptyPage(view, view.params.name || 'Artist', 'Artist Not Found', 'Refresh your library in Settings > Metrolist.');
    var rows = [{
      label: 'All Songs',
      onSelect: function () { S.playSongList(ar.songs, 0, ar.name); }
    }];
    var albumRows = S.albumRows(ar.albums || [], function (al) { nav('album', { key: al.key, name: al.name }); });
    rows = rows.concat(albumRows);
    return S.listPage(view, ar.name, rows, {});
  };

  S.buildAlbums = function (view) {
    var albums = st.library.albums || [];
    if (!albums.length) return loadingOrEmpty(view, 'Albums', 'No Albums', 'Albums are built from the album names in your Metrolist playlists.');
    var rows = S.albumRows(albums, function (al) { nav('album', { key: al.key, name: al.name }); });
    return S.listPage(view, 'Albums', rows, {});
  };

  S.buildAlbum = function (view) {
    var al = st.library.albumMap ? st.library.albumMap[view.params.key] : null;
    if (!al) return S.emptyPage(view, view.params.name || 'Album', 'Album Not Found', 'Refresh your library in Settings > Metrolist.');
    var rows = S.songRows(al.songs, function (song, idx) { S.playAlbumFrom(al, idx); });
    return S.listPage(view, al.name, rows, {});
  };

  S.buildSongs = function (view) {
    var songs = st.library.songsSorted || [];
    if (!songs.length) return loadingOrEmpty(view, 'Songs', 'No Songs', 'Add songs to your Metrolist playlists, then refresh your library in Settings > Metrolist.');
    var rows = S.songRows(songs, function (song, idx) { S.playSongList(songs, idx, 'Songs'); });
    return S.listPage(view, 'Songs', rows, {});
  };
})();
