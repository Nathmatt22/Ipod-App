/* ===== Embedded Metrolist engine client, library cache and playback state ===== */
(function () {
  'use strict';
  var Ipod = window.Ipod, st = Ipod.state, api = Ipod.api = {};
  var callbacks = {}, nextId = 1;
  var pollTimer = null, pollInFlight = false, pollAgain = false, pollGen = 0, failCount = 0;
  var CACHE_KEY = 'ipodclassic.library.v2';
  var MAX_QUEUE_IDS = 3000;

  function nativeBridge() { return window.IpodNative || null; }

  window.__iPodNativeResponse = function (id, ok, status, body) {
    var cb = callbacks[id];
    if (!cb) return;
    delete callbacks[id];
    var data = null;
    if (body) { try { data = JSON.parse(body); } catch (e) { data = null; } }
    if (ok) { cb(null, data, status); return; }
    var msg;
    if (data && data.error) msg = data.error;
    else if (status === 0) msg = 'Cannot reach YouTube Music. Check your internet connection.';
    else msg = 'The music engine returned an error (' + status + ').';
    cb({ status: status, message: msg, data: data, offline: status === 0 }, data, status);
  };

  function nativeCall(method, operation, args, cb) {
    var b = nativeBridge();
    if (!b || typeof b.api !== 'function') {
      setTimeout(function () { cb({ status: 0, offline: true, message: 'Native bridge unavailable.', data: null }); }, 0);
      return;
    }
    var id = nextId++;
    callbacks[id] = cb || function () {};
    try {
      b.api(String(id), method, operation, args ? JSON.stringify(args) : '');
    } catch (e) {
      delete callbacks[id];
      setTimeout(function () { cb({ status: 0, offline: true, message: 'Native bridge error.', data: null }); }, 0);
    }
  }

  /* ---------- Native helpers ---------- */
  api.refreshNativeState = function (cb) {
    var b = nativeBridge(), parsed = null;
    if (b && typeof b.getState === 'function') {
      try { parsed = JSON.parse(b.getState()); } catch (e) { parsed = null; }
    }
    if (parsed) {
      Ipod.extend(st.native, parsed);
      st.hasNative = true;
      if (Ipod.ui) { Ipod.ui.updateStatusBars(); Ipod.ui.applyBrightness(); }
    }
    if (cb) cb(st.native);
    return st.native;
  };
  api.changeVolume = function (delta) {
    var b = nativeBridge();
    if (!b || typeof b.changeVolume !== 'function') return null;
    try {
      var v = JSON.parse(b.changeVolume(delta));
      st.native.volume = v;
      return v;
    } catch (e) { return null; }
  };
  api.haptic = function (kind) {
    if (!st.prefs || !st.prefs.haptics) return;
    var b = nativeBridge();
    if (b && typeof b.haptic === 'function') {
      try { b.haptic(kind); return; } catch (e) {}
    }
    if (navigator.vibrate) { try { navigator.vibrate(kind === 'error' ? [25, 35, 25] : 12); } catch (e2) {} }
  };
  api.saveConfig = function (host, port, token) {
    var b = nativeBridge();
    if (!b || typeof b.saveConfig !== 'function') return { ok: false, error: 'Native bridge unavailable.' };
    try { return JSON.parse(b.saveConfig(host, port, token == null ? '' : token)); }
    catch (e) { return { ok: false, error: 'Could not save settings.' }; }
  };
  api.clearConfig = function () {
    var b = nativeBridge();
    if (b && typeof b.clearConfig === 'function') { try { b.clearConfig(); } catch (e) {} }
  };
  api.pasteClipboard = function () {
    var b = nativeBridge();
    if (b && typeof b.pasteClipboard === 'function') { try { return String(b.pasteClipboard() || ''); } catch (e) {} }
    return '';
  };
  api.openMetrolist = function () {
    var b = nativeBridge();
    if (b && typeof b.openMetrolist === 'function') { try { return String(b.openMetrolist() || 'none'); } catch (e) {} }
    return 'none';
  };
  api.openHomeSettings = function () {
    var b = nativeBridge();
    if (b && typeof b.openHomeSettings === 'function') { try { return String(b.openHomeSettings() || 'none'); } catch (e) {} }
    return 'none';
  };
  api.showKeyboard = function () {
    var b = nativeBridge();
    if (b && typeof b.showKeyboard === 'function') { try { b.showKeyboard(); } catch (e) {} }
  };
  api.hideKeyboard = function () {
    var b = nativeBridge();
    if (b && typeof b.hideKeyboard === 'function') { try { b.hideKeyboard(); } catch (e) {} }
  };
  api.openGoogleSignIn = function () {
    var b = nativeBridge();
    if (b && typeof b.openGoogleSignIn === 'function') { try { return String(b.openGoogleSignIn() || 'none'); } catch (e) {} }
    return 'none';
  };
  api.listApps = function () {
    var b = nativeBridge();
    if (!b || typeof b.listApps !== 'function') return null;
    try {
      var list = JSON.parse(b.listApps());
      return Array.isArray(list) ? list : null;
    } catch (e) { return null; }
  };
  api.appIcon = function (pkg) {
    var b = nativeBridge();
    if (!b || typeof b.getAppIcon !== 'function') return '';
    try { return String(b.getAppIcon(pkg) || ''); } catch (e) { return ''; }
  };
  api.launchApp = function (pkg) {
    var b = nativeBridge();
    if (!b || typeof b.launchApp !== 'function') return 'none';
    try { return String(b.launchApp(pkg) || 'none'); } catch (e) { return 'none'; }
  };
  api.openAlarmClock = function () {
    var b = nativeBridge();
    if (b && typeof b.openAlarmClock === 'function') { try { return String(b.openAlarmClock() || 'none'); } catch (e) {} }
    return 'none';
  };
  api.calendarEvents = function () {
    var b = nativeBridge();
    if (b && typeof b.calendarEvents === 'function') {
      try {
        var data = JSON.parse(b.calendarEvents());
        if (data && (data.status === 'ok' || data.status === 'error' || data.status === 'permission')) {
          return { status: data.status, events: Array.isArray(data.events) ? data.events : [] };
        }
      } catch (e) {}
    }
    return { status: 'error', events: [] };
  };
  api.openCalendar = function (timeMillis) {
    var b = nativeBridge();
    if (b && typeof b.openCalendar === 'function') {
      try { return String(b.openCalendar(String(timeMillis || 0)) || 'none'); } catch (e) {}
    }
    return 'none';
  };
  api.listContacts = function () {
    var b = nativeBridge();
    if (b && typeof b.listContacts === 'function') {
      try {
        var data = JSON.parse(b.listContacts());
        if (data && (data.status === 'ok' || data.status === 'error' || data.status === 'permission')) {
          return { status: data.status, contacts: Array.isArray(data.contacts) ? data.contacts : [] };
        }
      } catch (e) {}
    }
    return { status: 'error', contacts: [] };
  };
  api.dial = function (number) {
    var b = nativeBridge();
    if (b && typeof b.dial === 'function') { try { return String(b.dial(String(number || '')) || 'none'); } catch (e) {} }
    return 'none';
  };
  api.openContactsApp = function () {
    var b = nativeBridge();
    if (b && typeof b.openContactsApp === 'function') { try { return String(b.openContactsApp() || 'none'); } catch (e) {} }
    return 'none';
  };
  api.onNativePermission = function (kind, granted) {
    if (kind !== 'calendar' && kind !== 'contacts') return;
    var app = Ipod.app, v = app && app.currentView ? app.currentView() : null;
    if (!v) return;
    if (kind === 'calendar' && v.name === 'calendar') {
      v._cal = granted ? null : { status: 'denied', events: [] };
      if (!st.modal) app.rerenderCurrent('none');
    } else if (kind === 'contacts' && v.name === 'contacts') {
      v._contacts = granted ? null : { status: 'denied', contacts: [] };
      if (!st.modal) app.rerenderCurrent('none');
    }
  };

  /* ---------- Connection ---------- */
  function friendlyConnectError(err) {
    if (err && err.message) return err.message;
    if (err && err.status === 0) {
      return 'Cannot reach YouTube Music. Check your internet connection and try again.';
    }
    return 'The music engine returned an error.';
  }
  api.friendlyConnectError = friendlyConnectError;

  var REQUIRED_OPS = ['list_playlists', 'get_playlist', 'search_songs', 'play', 'playback_control', 'now_playing'];
  api.ping = function (cb) {
    nativeCall('GET', 'operations', null, function (err, data) {
      if (err) { cb({ message: friendlyConnectError(err), status: err.status, raw: err }); return; }
      var names = [];
      if (Array.isArray(data)) {
        data.forEach(function (o) { if (o && o.name) names.push(o.name); });
      }
      var missing = REQUIRED_OPS.filter(function (n) { return names.indexOf(n) < 0; });
      if (missing.length) {
        cb({ message: 'The on-device music engine is incomplete.', status: 0, code: 'outdated' });
        return;
      }
      cb(null, { operations: names });
    });
  };

  api.connect = function (cb) {
    if (cb) st._connectWaiters.push(cb);
    if (st.connecting) return;
    st.connecting = true;
    api.ping(function (err) {
      st.connecting = false;
      var waiters = st._connectWaiters || [];
      st._connectWaiters = [];
      if (err) {
        st.connected = false;
        st.connectionError = err.message;
        waiters.forEach(function (w) { try { w(err); } catch (e) {} });
        return;
      }
      st.connected = true;
      st.connectionError = '';
      st.offlineMode = false;
      failCount = 0;
      if (!st.library.loaded) api.loadCache();
      waiters.forEach(function (w) { try { w(null); } catch (e) {} });
      api.refreshLibrary(function () {});
      api.pollNow();
    });
  };

  api.stopPolling = function () {
    if (pollTimer) { clearTimeout(pollTimer); pollTimer = null; }
    pollGen++;
  };

  function loseConnection(err, immediate) {
    st.connected = false;
    st.connectionError = friendlyConnectError(err);
    st.pendingPlay = null;
    if (st.playback.active) { st.playback.isPlaying = false; }
    api.stopPolling();
    if (Ipod.onConnectionLost) Ipod.onConnectionLost({ message: st.connectionError, status: err && err.status, raw: err });
  }
  function isLossError(err) {
    return !err || err.status === 0 || err.status === 401 || err.status === 403;
  }
  api.handleCallError = function (err, context) {
    if (!err) return;
    if (isLossError(err) && st.connected) loseConnection(err);
    else if (Ipod.onApiError) Ipod.onApiError(err, context || 'operation');
  };

  /* ---------- Library ---------- */
  function normalizeSong(s) {
    if (!s) return null;
    var id = s.video_id || s.id || '';
    if (!id) return null;
    var artists = s.artists || s.artist || 'Unknown Artist';
    return {
      id: id,
      title: s.title || 'Unknown Title',
      artists: artists,
      artist: artists,
      album: s.album || '',
      duration: Math.max(0, Number(s.duration_seconds != null ? s.duration_seconds : s.duration) || 0)
    };
  }
  api.normalizeSong = normalizeSong;
  function normalizePlaylist(p) {
    if (!p) return null;
    var id = p.playlist_id || p.id || '';
    if (!id) return null;
    return {
      id: id,
      name: p.name || 'Untitled Playlist',
      editable: !!p.editable,
      songCount: Number(p.song_count) || 0,
      songs: []
    };
  }
  function mapLimit(items, limit, iterator, done) {
    var results = new Array(items.length), next = 0, active = 0, doneCount = 0, finished = false;
    if (!items.length) { done(null, results); return; }
    function launch() {
      while (active < limit && next < items.length) start(next++);
    }
    function start(i) {
      active++;
      iterator(items[i], i, function (err, res) {
        active--;
        doneCount++;
        if (finished) return;
        if (err) { finished = true; done(err); return; }
        results[i] = res;
        if (doneCount === items.length) { finished = true; done(null, results); return; }
        launch();
      });
    }
    launch();
  }
  api.mapLimit = mapLimit;

  api.buildLibraryFromPlaylists = function (playlists, opts) {
    opts = opts || {};
    var lib = st.library;
    lib.playlists = [];
    lib.songs = [];
    lib.songsSorted = [];
    lib.artists = [];
    lib.albums = [];
    lib.songById = {};
    lib.loaded = true;
    lib.loading = false;
    lib.fromCache = !!opts.fromCache;
    lib.loadedAt = opts.loadedAt || Date.now();
    var seen = {}, albumMap = {}, artistMap = {}, albumOrder = [], artistOrder = [];
    (playlists || []).forEach(function (raw) {
      var pl = normalizePlaylist(raw);
      if (!pl) return;
      pl.songs = [];
      (raw.songs || []).forEach(function (rs) {
        var s = normalizeSong(rs);
        if (!s) return;
        pl.songs.push(s);
        if (!seen[s.id]) {
          seen[s.id] = 1;
          lib.songs.push(s);
          lib.songById[s.id] = s;
        }
        var alName = (s.album || '').trim() || 'Unknown Album';
        var alKey = 'al:' + Ipod.norm(alName);
        if (!albumMap[alKey]) {
          albumMap[alKey] = { key: alKey, name: alName, artist: s.artists, songs: [], artSong: s };
          albumOrder.push(alKey);
        }
        albumMap[alKey].songs.push(s);
        if (!albumMap[alKey].artSong || (!albumMap[alKey].artSong.album && s.album)) albumMap[alKey].artSong = s;
        var arName = (s.artists || '').trim() || 'Unknown Artist';
        var arKey = 'ar:' + Ipod.norm(arName);
        if (!artistMap[arKey]) {
          artistMap[arKey] = { key: arKey, name: arName, songs: [], albumKeys: [], _albumSet: {} };
          artistOrder.push(arKey);
        }
        var A = artistMap[arKey];
        A.songs.push(s);
        if (!A._albumSet[alKey]) { A._albumSet[alKey] = 1; A.albumKeys.push(alKey); }
      });
      pl.songCount = pl.songs.length;
      lib.playlists.push(pl);
    });
    lib.songsSorted = lib.songs.slice().sort(function (a, b) {
      var x = a.title.toLowerCase(), y = b.title.toLowerCase();
      return x < y ? -1 : (x > y ? 1 : 0);
    });
    lib.albums = albumOrder.map(function (k) { return albumMap[k]; }).sort(Ipod.byName);
    lib.albums.forEach(function (al) { al.artist = (al.artSong && al.artSong.artists) || (al.songs[0] && al.songs[0].artists) || ''; });
    lib.artists = artistOrder.map(function (k) { return artistMap[k]; }).sort(Ipod.byName);
    lib.artists.forEach(function (ar) {
      ar.albums = ar.albumKeys.map(function (k) { return albumMap[k]; }).filter(Boolean).sort(Ipod.byName);
      ar.songCount = ar.songs.length;
      delete ar._albumSet;
    });
    // extras used by Artist > All Songs
    lib.albumMap = albumMap;
    lib.artistMap = artistMap;
  };

  api.loadCache = function () {
    if (st.library.loaded) return true;
    var raw = null;
    try { raw = JSON.parse(window.localStorage.getItem(CACHE_KEY) || 'null'); } catch (e) { raw = null; }
    if (!raw || !Array.isArray(raw.playlists)) return false;
    api.buildLibraryFromPlaylists(raw.playlists, { fromCache: true, loadedAt: raw.savedAt || Date.now() });
    return true;
  };
  api.hasCache = function () {
    if (st.library.loaded) return true;
    try { return !!window.localStorage.getItem(CACHE_KEY); } catch (e) { return false; }
  };
  function saveCache() {
    var lib = st.library;
    var payload = {
      v: 2, savedAt: lib.loadedAt || Date.now(),
      playlists: lib.playlists.map(function (pl) {
        return {
          id: pl.id, name: pl.name, editable: pl.editable,
          songs: pl.songs.slice(0, 2000).map(function (s) {
            return { id: s.id, title: s.title, artists: s.artists, album: s.album, duration: s.duration };
          })
        };
      })
    };
    try { window.localStorage.setItem(CACHE_KEY, JSON.stringify(payload)); } catch (e) {}
  }
  api.clearCache = function () {
    try { window.localStorage.removeItem(CACHE_KEY); } catch (e) {}
    st.library.loaded = false; st.library.fromCache = false;
    st.library.playlists = []; st.library.songs = []; st.library.songsSorted = [];
    st.library.artists = []; st.library.albums = []; st.library.songById = {};
  };

  api.refreshLibrary = function (cb, force) {
    if (cb) st._libWaiters.push(cb);
    if (st.library.loading) return;
    if (!st.connected) {
      var waiters = st._libWaiters; st._libWaiters = [];
      waiters.forEach(function (w) { try { w({ status: 0, message: st.connectionError || 'Offline' }); } catch (e) {} });
      return;
    }
    st.library.loading = true;
    if (!st.library.loaded && Ipod.onLibraryUpdated) Ipod.onLibraryUpdated();
    nativeCall('POST', 'list_playlists', { force: !!force }, function (err, data) {
      if (err) { finishLibrary(err); return; }
      var list = (Array.isArray(data) ? data : []).map(normalizePlaylist).filter(Boolean);
      mapLimit(list, 3, function (pl, idx, next) {
        nativeCall('POST', 'get_playlist', { playlist_id: pl.id }, function (e2, d2) {
          if (e2) { pl.songs = []; pl.error = e2.message || 'Unavailable'; next(null, pl); return; }
          pl.songs = (d2 && Array.isArray(d2.songs)) ? d2.songs.map(normalizeSong).filter(Boolean) : [];
          if (d2 && d2.playlist && d2.playlist.name) pl.name = d2.playlist.name;
          next(null, pl);
        });
      }, function (e3, pls) {
        if (e3) { finishLibrary(e3); return; }
        api.buildLibraryFromPlaylists(pls, { fromCache: false });
        saveCache();
        finishLibrary(null);
      });
    });
    function finishLibrary(err) {
      st.library.loading = false;
      var ws = st._libWaiters || []; st._libWaiters = [];
      if (err) {
        if (isLossError(err) && st.connected) loseConnection(err);
        ws.forEach(function (w) { try { w(err); } catch (e) {} });
      } else {
        ws.forEach(function (w) { try { w(null); } catch (e) {} });
      }
      if (Ipod.onLibraryUpdated) Ipod.onLibraryUpdated();
    }
  };

  /* ---------- Playback ---------- */
  function snapshotPlayback() { return Ipod.extend({}, st.playback); }
  function shuffled(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  Ipod.shuffled = shuffled;
  function groupByAlbum(songs) {
    var groups = {}, order = [];
    songs.forEach(function (s) {
      var k = Ipod.norm((s.album || '').trim()) || '_unknown';
      if (!groups[k]) { groups[k] = []; order.push(k); }
      groups[k].push(s);
    });
    order = shuffled(order);
    var out = [];
    order.forEach(function (k) { out = out.concat(groups[k]); });
    return out;
  }
  function buildOrder(songs, mode, startIndex) {
    if (!songs.length) return [];
    var rotated = startIndex > 0 ? songs.slice(startIndex).concat(songs.slice(0, startIndex)) : songs.slice();
    if (mode === 'songs') {
      if (startIndex > 0) return [rotated[0]].concat(shuffled(rotated.slice(1)));
      return shuffled(rotated);
    }
    if (mode === 'albums') {
      if (startIndex > 0) return [rotated[0]].concat(groupByAlbum(rotated.slice(1)));
      // start with a random album, keep each album's internal order
      return groupByAlbum(rotated);
    }
    return rotated;
  }
  api.buildOrder = buildOrder;

  function optimisticPlay(song, info) {
    info = info || {};
    st.pendingPlay = { videoId: song.id, until: Date.now() + 5200 };
    st.playback = Ipod.extend({}, st.playback, {
      active: true, song: song, isPlaying: true, position: 0,
      duration: Number(song.duration) || 0,
      queueLength: info.queueLength || 0, queueIndex: info.queueIndex || 0,
      queueTitle: info.queueTitle || '', syncedAt: Date.now()
    });
    if (Ipod.onPlaybackUpdate) Ipod.onPlaybackUpdate(true);
  }
  function sendPlay(args, optimisticSong, info, cb) {
    var before = snapshotPlayback();
    optimisticPlay(optimisticSong, info);
    nativeCall('POST', 'play', args, function (err, data) {
      if (err) {
        if (st.pendingPlay && st.pendingPlay.videoId === optimisticSong.id) {
          st.pendingPlay = null;
          st.playback = before;
          if (Ipod.onPlaybackUpdate) Ipod.onPlaybackUpdate(true);
        }
        if (isLossError(err)) {
          if (st.connected) loseConnection(err);
          else if (cb) cb(err);
          return;
        }
        if (cb) cb(err);
        if (Ipod.onApiError) Ipod.onApiError(err, 'play');
        return;
      }
      if (cb) cb(null, data);
      if (Ipod.onPlaybackStarted) Ipod.onPlaybackStarted();
      setTimeout(function () { api.pollNow(); }, 420);
      setTimeout(function () { api.pollNow(); }, 1150);
    });
  }

  api.playSongs = function (songs, opts) {
    opts = opts || {};
    var clean = (songs || []).filter(function (s) { return s && s.id; });
    var mode = opts.forceShuffle ? 'songs' : (opts.mode || (st.prefs && st.prefs.shuffle) || 'off');
    if (!clean.length) {
      if (Ipod.onApiError) Ipod.onApiError({ message: 'There are no songs to play.' }, 'play');
      return;
    }
    var order = buildOrder(clean, mode, opts.startIndex || 0);
    var queue = order.slice(0, MAX_QUEUE_IDS);
    sendPlay({ video_ids: queue.map(function (s) { return s.id; }), shuffle: false }, queue[0], {
      queueLength: queue.length, queueTitle: opts.queueTitle || '', queueIndex: 0
    }, opts.cb);
  };

  api.playPlaylist = function (playlist, opts) {
    opts = opts || {};
    var songs = (playlist && playlist.songs ? playlist.songs : []).filter(function (s) { return s && s.id; });
    var mode = opts.mode || (st.prefs && st.prefs.shuffle) || 'off';
    var startIndex = opts.startIndex || 0;
    if (!songs.length) {
      if (Ipod.onApiError) Ipod.onApiError({ message: 'This playlist has no songs.' }, 'play');
      return;
    }
    if (startIndex === 0 && mode === 'off' && songs.length <= MAX_QUEUE_IDS) {
      sendPlay({ playlist_id: playlist.id, shuffle: false }, songs[0], {
        queueLength: songs.length, queueTitle: playlist.name, queueIndex: 0
      }, opts.cb);
      return;
    }
    api.playSongs(songs, { mode: mode, startIndex: startIndex, queueTitle: playlist.name, cb: opts.cb });
  };

  api.toggle = function () {
    if (st.playback.active) {
      if (!st.connected) { api.handleCallError({ status: 0, offline: true, message: 'The music engine is not connected.' }, 'playback'); return; }
      var prev = st.playback.isPlaying;
      st.playback.isPlaying = !prev;
      if (st.playback.isPlaying) st.playback.syncedAt = Date.now();
      if (Ipod.onPlaybackUpdate) Ipod.onPlaybackUpdate(false);
      nativeCall('POST', 'playback_control', { action: 'toggle' }, function (err, data) {
        if (err) {
          st.playback.isPlaying = prev;
          if (Ipod.onPlaybackUpdate) Ipod.onPlaybackUpdate(false);
          if (isLossError(err) && st.connected) loseConnection(err);
          else if (Ipod.onApiError) Ipod.onApiError(err, 'playback');
          return;
        }
        if (data) api.applyNowPlaying(data, false);
      });
      return;
    }
    var lib = st.library;
    if (!lib.loaded) {
      if (Ipod.onApiError) Ipod.onApiError({ message: lib.loading ? 'Your library is still loading.' : 'No library is loaded yet.' }, 'play');
      return;
    }
    if (!lib.songs.length) {
      if (Ipod.onApiError) Ipod.onApiError({ message: 'There are no songs in the library yet. Refresh the library in Settings.' }, 'play');
      return;
    }
    api.playSongs(lib.songs, { mode: st.prefs.shuffle, queueTitle: '' });
  };

  api.control = function (action, cb) {
    if (!st.connected) {
      api.handleCallError({ status: 0, offline: true, message: 'The music engine is not connected.' }, 'playback');
      if (cb) cb({ status: 0, message: 'The music engine is not connected.' });
      return;
    }
    nativeCall('POST', 'playback_control', { action: action }, function (err, data) {
      if (err) {
        if (isLossError(err) && st.connected) loseConnection(err);
        else if (Ipod.onApiError) Ipod.onApiError(err, 'playback');
        if (cb) cb(err);
        return;
      }
      st.pendingPlay = null;
      if (data) api.applyNowPlaying(data, true);
      setTimeout(function () { api.pollNow(); }, 600);
      if (cb) cb(null, data);
    });
  };

  api.applyNowPlaying = function (data, force) {
    data = data || {};
    var now = Date.now();
    if (!force && st.pendingPlay && now < st.pendingPlay.until) {
      if (!data.song || data.song.video_id !== st.pendingPlay.videoId) return;
    }
    if (st.pendingPlay && now >= st.pendingPlay.until) st.pendingPlay = null;
    if (!data.song) {
      if (st.pendingPlay) return;
      var wasActive = st.playback.active;
      st.playback.active = false;
      st.playback.song = null;
      st.playback.isPlaying = false;
      st.playback.position = 0;
      st.playback.duration = 0;
      st.playback.queueLength = 0;
      st.playback.queueIndex = -1;
      st.playback.queueTitle = '';
      if (Ipod.onPlaybackUpdate) Ipod.onPlaybackUpdate(wasActive);
      return;
    }
    var song = normalizeSong(data.song);
    if (!song) return;
    var prevId = st.playback.song ? st.playback.song.id : null;
    var wasActive = st.playback.active;
    st.pendingPlay = null;
    st.playback.active = true;
    st.playback.song = song;
    st.playback.isPlaying = !!data.is_playing;
    st.playback.position = Math.max(0, Number(data.position_seconds) || 0);
    st.playback.duration = Math.max(0, Number(data.duration_seconds) || Number(song.duration) || 0);
    st.playback.queueLength = Math.max(0, Number(data.queue_length) || 0);
    st.playback.queueIndex = (typeof data.queue_index === 'number') ? data.queue_index : -1;
    st.playback.queueTitle = data.queue_title || '';
    st.playback.syncedAt = now;
    if (Ipod.onPlaybackUpdate) Ipod.onPlaybackUpdate(prevId !== song.id || !wasActive);
  };

  function schedulePoll(delay) {
    if (!st.connected) return;
    if (pollTimer) clearTimeout(pollTimer);
    pollTimer = setTimeout(api.pollNow, delay);
  }
  api.pollNow = function () {
    if (!st.connected) return;
    if (pollInFlight) { pollAgain = true; return; }
    if (pollTimer) { clearTimeout(pollTimer); pollTimer = null; }
    pollInFlight = true;
    var gen = pollGen;
    nativeCall('POST', 'now_playing', {}, function (err, data) {
      pollInFlight = false;
      var wasCurrent = (gen === pollGen) && st.connected;
      if (wasCurrent) {
        if (err) {
          if (err.status === 401 || err.status === 403) { loseConnection(err); return; }
          failCount++;
          if (failCount >= 2) { loseConnection(err); return; }
        } else {
          failCount = 0;
          api.applyNowPlaying(data, false);
        }
      }
      if (pollAgain) {
        pollAgain = false;
        if (st.connected) pollTimer = setTimeout(api.pollNow, 30);
      } else if (wasCurrent) {
        schedulePoll(st.playback.isPlaying ? 1000 : 2200);
      }
    });
  };
  api.resetPolling = function () {
    if (pollTimer) { clearTimeout(pollTimer); pollTimer = null; }
    pollAgain = false;
    pollGen++;
    pollInFlight = false;
    failCount = 0;
  };
  api.disconnectLocal = function (message) {
    st.connected = false;
    st.connectionError = message || '';
    st.pendingPlay = null;
    st.playback.active = false;
    st.playback.isPlaying = false;
    st.playback.song = null;
    api.stopPolling();
    if (Ipod.onPlaybackUpdate) Ipod.onPlaybackUpdate(true);
  };

  /* ---------- Account ---------- */
  function applyAccountData(data) {
    st.account = st.account || { loaded: false, signedIn: false, name: '', email: '', channelHandle: '', thumbnailUrl: '', authUser: '0' };
    st.account.loaded = true;
    st.account.signedIn = !!(data && data.signedIn);
    st.account.name = (data && data.name) || '';
    st.account.email = (data && data.email) || '';
    st.account.channelHandle = (data && data.channelHandle) || '';
    st.account.thumbnailUrl = (data && data.thumbnailUrl) || '';
    st.account.authUser = (data && data.authUser) || '0';
  }
  api.applyAccountData = applyAccountData;
  api.refreshAccount = function (cb) {
    nativeCall('GET', 'account_status', null, function (err, data) {
      if (!err && data) applyAccountData(data);
      else if (err && (err.status === 0 || err.status === 404)) st.account.loaded = true;
      if (cb) cb(err, st.account);
    });
  };
  api.refreshAccountRemote = function (cb) {
    nativeCall('POST', 'account_refresh', {}, function (err, data) {
      if (err) {
        if (err.status === 401 || err.status === 403) {
          applyAccountData(null);
          api.onAccountSessionChanged();
        }
        if (cb) cb(err, st.account);
        return;
      }
      applyAccountData(data);
      if (cb) cb(null, st.account);
    });
  };
  api.onAccountSessionChanged = function (cb) {
    api.refreshAccount(function () {
      api.clearCache();
      if (st.connected) api.refreshLibrary(function () {}, true);
      if (cb) cb();
    });
  };
  api.signInWithToken = function (token, cb) {
    nativeCall('POST', 'account_token_login', { token: token }, function (err, data) {
      if (err) { if (cb) cb(err); return; }
      applyAccountData(data);
      api.onAccountSessionChanged();
      if (cb) cb(null, st.account);
    });
  };
  api.signOut = function (cb) {
    nativeCall('POST', 'account_signout', {}, function (err, data) {
      if (err) { if (cb) cb(err); return; }
      applyAccountData(data || null);
      api.onAccountSessionChanged();
      if (cb) cb(null, st.account);
    });
  };
  api.handleAccountChanged = function () {
    api.onAccountSessionChanged(function () {
      var app = Ipod.app, v = app && app.currentView ? app.currentView() : null;
      if (v && (v.name === 'account' || v.name === 'settings') && !st.modal) app.rerenderCurrent('none');
    });
  };

  /* ---------- Search ---------- */
  api.searchRemote = function (query, cb) {
    nativeCall('POST', 'search_songs', { query: query, limit: 30 }, function (err, data) {
      if (err) { cb(err); return; }
      var songs = (Array.isArray(data) ? data : []).map(normalizeSong).filter(Boolean);
      cb(null, songs);
    });
  };

  api.nowPlayingInterpolated = function () {
    var p = st.playback;
    if (!p.active) return 0;
    var pos = p.position;
    if (p.isPlaying) pos += (Date.now() - p.syncedAt) / 1000;
    if (p.duration > 0) pos = Math.min(pos, p.duration);
    return Math.max(0, pos);
  };
})();
