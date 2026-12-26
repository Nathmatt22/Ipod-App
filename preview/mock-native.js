/* Browser-only mock of the Android bridge and Metrolist Remote API (never shipped in the APK). */
(function () {
  'use strict';
  var CATALOG = [
    { id: 'm01', title: 'Neon Horizon', artists: 'Neon Harbor', album: 'Neon Horizon', duration_seconds: 214 },
    { id: 'm02', title: 'Afterglow Drive', artists: 'Neon Harbor', album: 'Neon Horizon', duration_seconds: 198 },
    { id: 'm03', title: 'Satellite Hearts', artists: 'Neon Harbor', album: 'Neon Horizon', duration_seconds: 241 },
    { id: 'm04', title: 'Paper Lanterns', artists: 'Mira Vale', album: 'Paper Lanterns', duration_seconds: 187 },
    { id: 'm05', title: 'Slow Morning', artists: 'Mira Vale', album: 'Paper Lanterns', duration_seconds: 203 },
    { id: 'm06', title: 'Harbor Lights', artists: 'Mira Vale', album: 'Paper Lanterns', duration_seconds: 226 },
    { id: 'm07', title: 'Static Bloom', artists: 'The Glass Arcade', album: 'Static Bloom', duration_seconds: 231 },
    { id: 'm08', title: 'Glass Cathedral', artists: 'The Glass Arcade', album: 'Static Bloom', duration_seconds: 256 },
    { id: 'm09', title: 'Echo Chamber', artists: 'The Glass Arcade', album: 'Static Bloom', duration_seconds: 172 },
    { id: 'm10', title: 'Midnight Transit', artists: 'Kite Theory', album: 'Midnight Transit', duration_seconds: 205 },
    { id: 'm11', title: 'Last Train Home', artists: 'Kite Theory', album: 'Midnight Transit', duration_seconds: 238 },
    { id: 'm12', title: 'Platform Nine', artists: 'Kite Theory', album: 'Midnight Transit', duration_seconds: 191 },
    { id: 'm13', title: 'Golden Hour', artists: 'Sable & Stone', album: 'Golden Hour', duration_seconds: 219 },
    { id: 'm14', title: 'Copper Sky', artists: 'Sable & Stone', album: 'Golden Hour', duration_seconds: 183 },
    { id: 'm15', title: 'Tangerine', artists: 'Sable & Stone', album: 'Golden Hour', duration_seconds: 207 },
    { id: 'm16', title: 'Northern Lines', artists: 'Aster Row', album: 'Northern Lines', duration_seconds: 194 },
    { id: 'm17', title: 'Winter Radio', artists: 'Aster Row', album: 'Northern Lines', duration_seconds: 223 },
    { id: 'm18', title: 'Signals in the Rain', artists: 'Aster Row', album: 'Northern Lines', duration_seconds: 212 },
    { id: 'm19', title: 'Velvet Frequency', artists: 'Nova Kite', album: 'Single', duration_seconds: 201 },
    { id: 'm20', title: 'Cloud Atlas', artists: 'Nova Kite', album: 'Single', duration_seconds: 236 }
  ];
  var REMOTE_ONLY = [
    { id: 'r1', title: 'Distant Echoes', artists: 'Lumen Field', album: 'Distant Echoes', duration_seconds: 208 },
    { id: 'r2', title: 'Silver Coast', artists: 'Lumen Field', album: 'Distant Echoes', duration_seconds: 225 },
    { id: 'r3', title: 'Neon Tide', artists: 'Harbor Lights Club', album: 'Night Swim', duration_seconds: 189 }
  ];
  var PLAYLISTS = [
    { id: 'pl-road', name: 'Road Trip', editable: true, songs: ['m01', 'm02', 'm03', 'm13', 'm14', 'm15', 'm10', 'm11'] },
    { id: 'pl-late', name: 'Late Night Coding', editable: true, songs: ['m07', 'm08', 'm09', 'm10', 'm11', 'm12', 'm20'] },
    { id: 'pl-sunday', name: 'Sunday Coffee', editable: true, songs: ['m04', 'm05', 'm06', 'm16', 'm17', 'm18'] },
    { id: 'pl-focus', name: 'Deep Focus', editable: false, songs: ['m01', 'm04', 'm07', 'm13', 'm19', 'm20'] }
  ];
  var ACCOUNT_PLAYLISTS = [
    { id: 'account-liked', name: 'Liked Songs', editable: false, songs: ['r1', 'm01', 'm13', 'm19', 'r2', 'm08'] },
    { id: 'account-mix', name: 'My Mix', editable: false, songs: ['m02', 'm08', 'm14', 'r3'] }
  ];
  function account() {
    try { return JSON.parse(localStorage.getItem('mock.account') || 'null'); } catch (e) { return null; }
  }
  function allPlaylists() {
    return account() ? ACCOUNT_PLAYLISTS.concat(PLAYLISTS) : PLAYLISTS;
  }
  function accountStatusPayload() {
    var a = account();
    if (!a) return { signedIn: false, name: '', email: '', channelHandle: '', thumbnailUrl: '', authUser: '0' };
    return { signedIn: true, name: a.name || 'Preview Listener', email: a.email || '', channelHandle: a.channelHandle || '', thumbnailUrl: '', authUser: '0' };
  }
  function norm(s) { s = String(s || '').toLowerCase(); try { s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch (e) {} return s; }
  function byId(id) {
    for (var i = 0; i < CATALOG.length; i++) if (CATALOG[i].id === id) return CATALOG[i];
    for (var j = 0; j < REMOTE_ONLY.length; j++) if (REMOTE_ONLY[j].id === id) return REMOTE_ONLY[j];
    return null;
  }
  function config() {
    var c = { host: '127.0.0.1', port: 8765, token: 'mock-token' };
    try {
      var saved = JSON.parse(localStorage.getItem('mock.config') || 'null');
      if (saved) { if (saved.host) c.host = saved.host; if (saved.port) c.port = saved.port; if (saved.token) c.token = saved.token; }
    } catch (e) {}
    if (!localStorage.getItem('mock.config') && localStorage.getItem('mock.noToken') === '1') c.token = '';
    return c;
  }
  var APPS = [
    { package: 'com.spotify.music', label: 'Spotify', color: '#1db954' },
    { package: 'com.google.android.apps.youtube.music', label: 'YouTube Music', color: '#ff0033' },
    { package: 'com.android.chrome', label: 'Chrome', color: '#4285f4' },
    { package: 'com.google.android.apps.maps', label: 'Maps', color: '#34a853' },
    { package: 'com.google.android.gm', label: 'Gmail', color: '#ea4335' },
    { package: 'com.google.android.apps.photos', label: 'Photos', color: '#f06292' },
    { package: 'com.google.android.apps.docs', label: 'Files', color: '#ffb300' },
    { package: 'com.android.camera2', label: 'Camera', color: '#5f6368' },
    { package: 'com.android.calculator2', label: 'Calculator', color: '#3f51b5' },
    { package: 'com.android.deskclock', label: 'Clock', color: '#607d8b' },
    { package: 'com.android.calendar', label: 'Calendar', color: '#039be5' },
    { package: 'com.android.contacts', label: 'Contacts', color: '#00897b' },
    { package: 'com.google.android.dialer', label: 'Phone', color: '#43a047' },
    { package: 'com.android.notes', label: 'Notes', color: '#fbc02d' },
    { package: 'com.miui.weather2', label: 'Weather', color: '#03a9f4' },
    { package: 'org.telegram.messenger', label: 'Telegram', color: '#229ed9' },
    { package: 'com.whatsapp', label: 'WhatsApp', color: '#25d366' }
  ];
  var CONTACTS = [
    { name: 'Alex Martin', number: '+33 6 12 34 56 78' },
    { name: 'Camille Dubois', number: '+33 6 98 76 54 32' },
    { name: 'Jordan Lee', number: '+1 555 010 2030' },
    { name: 'Mum', number: '+33 6 11 22 33 44' },
    { name: 'Sam Taylor', number: '+44 7700 900123' }
  ];
  function mockIcon(label, color) {
    var letter = String(label || '?').charAt(0).toUpperCase();
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">' +
      '<rect x="8" y="8" width="112" height="112" rx="26" fill="' + color + '"/>' +
      '<text x="64" y="84" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-size="58" font-weight="700" fill="#ffffff">' + letter + '</text></svg>';
    return 'data:image/svg+xml;base64,' + btoa(svg);
  }
  function mockDay(daysFromNow, hours, minutes) {
    var d = new Date();
    d.setDate(d.getDate() + daysFromNow);
    d.setHours(hours, minutes || 0, 0, 0);
    return d.getTime();
  }
  function mockCalendarEvents() {
    return [
      { title: 'Design Review', begin: mockDay(0, 16, 0), end: mockDay(0, 17, 0), allDay: false, location: 'Room 4', calendar: 'Work' },
      { title: 'Team Standup', begin: mockDay(1, 9, 0), end: mockDay(1, 9, 30), allDay: false, location: '', calendar: 'Work' },
      { title: 'Dentist', begin: mockDay(1, 14, 30), end: mockDay(1, 15, 15), allDay: false, location: 'Dental Clinic', calendar: 'Personal' },
      { title: 'Weekend Trip', begin: mockDay(3, 0, 0), end: mockDay(5, 0, 0), allDay: true, location: '', calendar: 'Family' },
      { title: 'Birthday Party', begin: mockDay(6, 19, 0), end: mockDay(6, 23, 0), allDay: false, location: '', calendar: 'Family' }
    ];
  }
  var play = { queue: [], index: -1, isPlaying: false, position: 0, startedAt: 0, queueTitle: '' };
  var volume = { percent: 55, step: 8, max: 15 };
  function curPos() {
    if (play.index < 0 || !play.queue.length) return 0;
    var p = play.position + (play.isPlaying ? (Date.now() - play.startedAt) / 1000 : 0);
    var song = play.queue[play.index];
    return Math.min(p, song.duration_seconds || 1e9);
  }
  function advanceIfNeeded() {
    if (!play.queue.length || play.index < 0) return;
    var song = play.queue[play.index];
    if (curPos() >= (song.duration_seconds || 0)) {
      play.index = (play.index + 1) % play.queue.length;
      play.position = 0; play.startedAt = Date.now();
    }
  }
  function nowPayload() {
    advanceIfNeeded();
    if (play.index < 0 || !play.queue.length) return { is_playing: false, position_seconds: 0, queue_length: 0, queue_index: -1 };
    var s = play.queue[play.index];
    return {
      song: { video_id: s.id, title: s.title, artists: s.artists, album: s.album, duration_seconds: s.duration_seconds },
      is_playing: play.isPlaying, position_seconds: curPos(), duration_seconds: s.duration_seconds,
      queue_length: play.queue.length, queue_index: play.index, queue_title: play.queueTitle
    };
  }
  function publicPlaylist(p) {
    return { playlist_id: p.id, name: p.name, song_count: p.songs.length, editable: p.editable };
  }
  function respond(id, ok, status, body) {
    setTimeout(function () {
      var cb = window.__iPodNativeResponse;
      if (cb) cb(id, ok, status, JSON.stringify(body));
    }, 90);
  }
  function handle(id, method, op, bodyStr) {
    var body = {};
    try { body = bodyStr ? JSON.parse(bodyStr) : {}; } catch (e) {}
    var c = config();
    setTimeout(function () {
      if (localStorage.getItem('mock.offline') === '1') { respond(id, false, 0, { error: 'Cannot reach Metrolist: connection refused' }); return; }
      if (localStorage.getItem('mock.slow') === '1') { /* extra latency experiments */ }
      if (c.token === 'bad-token') { respond(id, false, 401, { error: 'Invalid client token' }); return; }
      if (!c.token) { respond(id, false, 401, { error: 'No client token' }); return; }
      if (op === 'operations') {
        respond(id, true, 200, ['search_songs', 'list_playlists', 'get_playlist', 'create_playlist', 'add_to_playlist', 'play', 'playback_control', 'now_playing', 'account_status', 'account_refresh', 'account_token_login', 'account_signout'].map(function (n) { return { name: n, description: n, input_schema: {} }; }));
        return;
      }
      if (op === 'account_status' || op === 'account_refresh') { respond(id, true, 200, accountStatusPayload()); return; }
      if (op === 'account_token_login') {
        var token = String(body.token || '').trim();
        if (!token) { respond(id, false, 400, { error: 'Paste a YouTube Music cookie or a Metrolist token first.' }); return; }
        try { localStorage.setItem('mock.account', JSON.stringify({ name: 'Token Listener', email: 'listener@example.com', channelHandle: '@listener' })); } catch (e) {}
        respond(id, true, 200, accountStatusPayload());
        return;
      }
      if (op === 'account_signout') {
        try { localStorage.removeItem('mock.account'); } catch (e) {}
        respond(id, true, 200, accountStatusPayload());
        return;
      }
      if (op === 'list_playlists') { respond(id, true, 200, allPlaylists().map(publicPlaylist)); return; }
      if (op === 'get_playlist') {
        var pls = allPlaylists(), p = null;
        for (var i = 0; i < pls.length; i++) if (pls[i].id === body.playlist_id) p = pls[i];
        if (!p) { respond(id, false, 404, { error: 'Playlist not found' }); return; }
        respond(id, true, 200, { playlist: publicPlaylist(p), songs: p.songs.map(byId).filter(Boolean) });
        return;
      }
      if (op === 'now_playing') { respond(id, true, 200, nowPayload()); return; }
      if (op === 'play') {
        var q = [], title = '';
        if (body.playlist_id) {
          var pls2 = allPlaylists(), pl = null;
          for (var k = 0; k < pls2.length; k++) if (pls2[k].id === body.playlist_id) pl = pls2[k];
          if (!pl) { respond(id, false, 404, { error: 'Playlist not found' }); return; }
          q = pl.songs.map(byId).filter(Boolean); title = pl.name;
        } else if (Object.prototype.toString.call(body.video_ids) === '[object Array]') {
          q = body.video_ids.map(byId).filter(Boolean);
        }
        if (body.shuffle === true && q.length > 1) q = IpodShuffle(q);
        if (!q.length) { respond(id, false, 400, { error: 'No playable songs' }); return; }
        play.queue = q; play.index = 0; play.position = 0; play.startedAt = Date.now(); play.isPlaying = true; play.queueTitle = title;
        respond(id, true, 200, { queued_songs: q.length });
        return;
      }
      if (op === 'playback_control') {
        var action = body.action;
        if (play.queue.length) {
          if (action === 'pause') { if (play.isPlaying) { play.position = curPos(); play.isPlaying = false; } }
          else if (action === 'resume') { if (!play.isPlaying) { play.startedAt = Date.now(); play.isPlaying = true; } }
          else if (action === 'toggle') { if (play.isPlaying) { play.position = curPos(); play.isPlaying = false; } else { play.startedAt = Date.now(); play.isPlaying = true; } }
          else if (action === 'next') { play.index = (play.index + 1) % play.queue.length; play.position = 0; play.startedAt = Date.now(); }
          else if (action === 'previous') {
            if (curPos() > 3) { play.position = 0; play.startedAt = Date.now(); }
            else { play.index = (play.index - 1 + play.queue.length) % play.queue.length; play.position = 0; play.startedAt = Date.now(); }
          }
        }
        respond(id, true, 200, nowPayload());
        return;
      }
      if (op === 'search_songs') {
        var qn = norm(body.query || '').trim();
        setTimeout(function () {
          var all = CATALOG.concat(REMOTE_ONLY), out = [];
          for (var i = 0; i < all.length; i++) {
            var s = all[i];
            if (norm(s.title + ' ' + s.artists + ' ' + s.album).indexOf(qn) >= 0) out.push(s);
          }
          respond(id, true, 200, out.slice(0, Math.min(50, Number(body.limit) || 30)));
        }, 320);
        return;
      }
      respond(id, false, 404, { error: 'Unknown operation' });
    }, 40);
  }
  function IpodShuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }

  window.__hapticLog = [];
  window.__mockClipboard = 'mock-pasted-token-abc123';
  var bridge = {
    getState: function () {
      var c = config();
      return JSON.stringify({
        hasToken: !!c.token, host: c.host, port: c.port, metrolistInstalled: true, isDefaultLauncher: false,
        volume: volume, battery: { percent: 78, charging: false }, sdkInt: 33, appVersion: '2.2.1', model: 'Preview Mock',
        nextAlarm: localStorage.getItem('mock.noAlarm') === '1' ? '' : '7:30 AM'
      });
    },
    saveConfig: function (host, port, token) {
      var c = config();
      c.host = host || c.host; c.port = port || c.port; if (token && String(token).trim()) c.token = String(token).trim();
      try { localStorage.setItem('mock.config', JSON.stringify(c)); localStorage.removeItem('mock.noToken'); } catch (e) {}
      return JSON.stringify({ ok: true });
    },
    clearConfig: function () {
      try { localStorage.removeItem('mock.config'); localStorage.removeItem('mock.noToken'); } catch (e) {}
      return JSON.stringify({ ok: true });
    },
    api: function (callbackId, method, operation, body) { handle(parseInt(callbackId, 10), method, operation, body); },
    haptic: function (kind) { window.__hapticLog.push(kind); },
    changeVolume: function (delta) {
      volume.step = Math.max(0, Math.min(volume.max, volume.step + (delta > 0 ? 1 : (delta < 0 ? -1 : 0))));
      volume.percent = Math.round(volume.step * 100 / volume.max);
      return JSON.stringify(volume);
    },
    getVolume: function () { return JSON.stringify(volume); },
    pasteClipboard: function () { return window.__mockClipboard || ''; },
    openMetrolist: function () { return 'opened'; },
    openHomeSettings: function () { return 'opened'; },
    showKeyboard: function () { window.__kbdShows = (window.__kbdShows || 0) + 1; },
    hideKeyboard: function () { window.__kbdHides = (window.__kbdHides || 0) + 1; },
    openGoogleSignIn: function () {
      try { localStorage.setItem('mock.account', JSON.stringify({ name: 'Preview Listener', email: 'preview@example.com', channelHandle: '@preview' })); } catch (e) {}
      setTimeout(function () { if (window.iPodApp && window.iPodApp.onAccountChanged) window.iPodApp.onAccountChanged(); }, 120);
      return 'opened';
    },
    refreshState: function () { return bridge.getState(); },
    listApps: function () {
      return JSON.stringify(APPS.map(function (a) { return { package: a.package, label: a.label }; }));
    },
    getAppIcon: function (pkg) {
      for (var i = 0; i < APPS.length; i++) if (APPS[i].package === pkg) return mockIcon(APPS[i].label, APPS[i].color);
      return '';
    },
    launchApp: function (pkg) {
      for (var i = 0; i < APPS.length; i++) if (APPS[i].package === pkg) { window.__lastLaunchedApp = pkg; return 'opened'; }
      return 'none';
    },
    openAlarmClock: function () { window.__alarmClockOpened = (window.__alarmClockOpened || 0) + 1; return 'opened'; },
    calendarEvents: function () {
      if (localStorage.getItem('mock.calendarDenied') === '1') {
        setTimeout(function () { if (window.iPodApp && window.iPodApp.onNativePermission) window.iPodApp.onNativePermission('calendar', false); }, 180);
        return JSON.stringify({ status: 'permission', events: [] });
      }
      return JSON.stringify({ status: 'ok', events: mockCalendarEvents() });
    },
    openCalendar: function (timeMillis) { window.__lastOpenedCalendar = Number(timeMillis) || 0; return 'opened'; },
    listContacts: function () {
      if (localStorage.getItem('mock.contactsDenied') === '1') {
        setTimeout(function () { if (window.iPodApp && window.iPodApp.onNativePermission) window.iPodApp.onNativePermission('contacts', false); }, 180);
        return JSON.stringify({ status: 'permission', contacts: [] });
      }
      return JSON.stringify({ status: 'ok', contacts: CONTACTS });
    },
    dial: function (number) { window.__lastDialed = String(number || ''); return 'opened'; },
    openContactsApp: function () { window.__contactsAppOpened = (window.__contactsAppOpened || 0) + 1; return 'opened'; }
  };
  window.IpodNative = bridge;
})();
