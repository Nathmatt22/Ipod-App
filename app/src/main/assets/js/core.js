/* ===== Shared state, settings, helpers and icons ===== */
(function () {
  'use strict';
  var Ipod = window.Ipod = window.Ipod || {};

  var DEFAULT_PREFS = {
    clicker: true,
    haptics: true,
    shuffle: 'off',
    brightness: 100,
    mainMenu: {
      music: true,
      videos: true,
      photos: true,
      podcasts: true,
      extras: true,
      settings: true,
      shuffleSongs: true
    },
    ratings: {}
  };

  var state = Ipod.state = {
    native: {
      hasToken: true,
      host: 'On-device',
      port: 0,
      engine: 'embedded',
      metrolistInstalled: false,
      isDefaultLauncher: false,
      volume: { percent: 50, step: 7, max: 15 },
      battery: { percent: 100, charging: false },
      sdkInt: 24,
      appVersion: '2.0.0',
      model: ''
    },
    hasNative: !!window.IpodNative,
    prefs: null,
    connected: false,
    connecting: false,
    connectionError: '',
    offlineMode: false,
    library: {
      loaded: false, loading: false, fromCache: false,
      playlists: [], songs: [], songsSorted: [], artists: [], albums: [],
      songById: {}, loadedAt: 0
    },
    playback: {
      active: false, song: null, isPlaying: false, position: 0, duration: 0,
      queueLength: 0, queueIndex: -1, queueTitle: '', syncedAt: 0
    },
    pendingPlay: null,
    account: { loaded: false, signedIn: false, name: '', email: '', channelHandle: '', thumbnailUrl: '', authUser: '0' },
    volumeHudUntil: 0,
    nav: [],
    modal: null,
    stopwatch: { running: false, startedAt: 0, elapsed: 0, nextLap: 1, laps: [] },
    search: { seq: 0, timer: null, remote: [], loading: false, error: null, forQuery: '' },
    booted: false,
    bootStartedAt: 0,
    _libWaiters: [],
    _connectWaiters: []
  };

  function extend(target) {
    for (var i = 1; i < arguments.length; i++) {
      var src = arguments[i];
      if (!src) continue;
      for (var k in src) if (Object.prototype.hasOwnProperty.call(src, k)) target[k] = src[k];
    }
    return target;
  }
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function norm(s) {
    s = String(s == null ? '' : s).toLowerCase();
    try { s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch (e) {}
    return s;
  }
  function byName(a, b) {
    var an = String(a.name || '').replace(/^the\s+/i, '').toLowerCase();
    var bn = String(b.name || '').replace(/^the\s+/i, '').toLowerCase();
    if (an < bn) return -1;
    if (an > bn) return 1;
    return 0;
  }
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function fmtTime(sec) {
    sec = Math.max(0, Math.floor(Number(sec) || 0));
    var m = Math.floor(sec / 60), s = sec % 60;
    return m + ':' + pad2(s);
  }
  function fmtRemain(pos, dur) {
    dur = Math.max(0, Number(dur) || 0);
    pos = clamp(Number(pos) || 0, 0, dur);
    return '-' + fmtTime(Math.max(0, dur - pos));
  }
  function fmtStopwatch(ms) {
    ms = Math.max(0, Math.floor(ms));
    var cs = Math.floor(ms / 10) % 100, sec = Math.floor(ms / 1000) % 60, min = Math.floor(ms / 60000);
    return (min < 10 ? '0' + min : '' + min) + ':' + pad2(sec) + '.' + pad2(cs);
  }
  function hashStr(str) {
    var h = 5381; str = String(str || 'ipod');
    for (var i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0;
    return Math.abs(h);
  }
  function plural(n, word) { return n + ' ' + word + (n === 1 ? '' : 's'); }
  function $(id) { return document.getElementById(id); }
  function hasClass(el, c) { return el && (' ' + el.className + ' ').indexOf(' ' + c + ' ') >= 0; }
  function addClass(el, c) { if (el && !hasClass(el, c)) el.className = (el.className ? el.className + ' ' : '') + c; }
  function removeClass(el, c) {
    if (!el) return;
    el.className = (' ' + el.className + ' ').replace(' ' + c + ' ', ' ').replace(/^\s+|\s+$/g, '');
  }
  function debounce(fn, ms) {
    var t = null;
    return function () {
      var args = arguments, self = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(self, args); }, ms);
    };
  }

  Ipod.extend = extend;
  Ipod.clamp = clamp;
  Ipod.esc = esc;
  Ipod.norm = norm;
  Ipod.byName = byName;
  Ipod.fmtTime = fmtTime;
  Ipod.fmtRemain = fmtRemain;
  Ipod.fmtStopwatch = fmtStopwatch;
  Ipod.hashStr = hashStr;
  Ipod.plural = plural;
  Ipod.$ = $;
  Ipod.hasClass = hasClass;
  Ipod.addClass = addClass;
  Ipod.removeClass = removeClass;
  Ipod.debounce = debounce;

  /* ---------- Preferences ---------- */
  var PREFS_KEY = 'ipodclassic.prefs.v1';
  function normalizePrefs(raw) {
    var p = extend({}, DEFAULT_PREFS);
    p.mainMenu = extend({}, DEFAULT_PREFS.mainMenu);
    p.ratings = {};
    if (raw && typeof raw === 'object') {
      if (typeof raw.clicker === 'boolean') p.clicker = raw.clicker;
      if (typeof raw.haptics === 'boolean') p.haptics = raw.haptics;
      if (raw.shuffle === 'off' || raw.shuffle === 'songs' || raw.shuffle === 'albums') p.shuffle = raw.shuffle;
      if (typeof raw.brightness === 'number') p.brightness = clamp(Math.round(raw.brightness), 20, 100);
      if (raw.mainMenu && typeof raw.mainMenu === 'object') {
        for (var k in DEFAULT_PREFS.mainMenu) {
          if (typeof raw.mainMenu[k] === 'boolean') p.mainMenu[k] = raw.mainMenu[k];
        }
      }
      if (raw.ratings && typeof raw.ratings === 'object') {
        for (var id in raw.ratings) if (typeof raw.ratings[id] === 'number') p.ratings[id] = clamp(Math.round(raw.ratings[id]), 0, 5);
      }
    }
    return p;
  }
  Ipod.loadPrefs = function () {
    var raw = null;
    try { raw = JSON.parse(window.localStorage.getItem(PREFS_KEY) || 'null'); } catch (e) {}
    state.prefs = normalizePrefs(raw);
    return state.prefs;
  };
  Ipod.savePrefs = function () {
    try { window.localStorage.setItem(PREFS_KEY, JSON.stringify(state.prefs)); } catch (e) {}
  };
  Ipod.resetPrefs = function () {
    var keepRatings = state.prefs && state.prefs.ratings ? state.prefs.ratings : {};
    state.prefs = extend({}, DEFAULT_PREFS);
    state.prefs.mainMenu = extend({}, DEFAULT_PREFS.mainMenu);
    state.prefs.ratings = keepRatings;
    Ipod.savePrefs();
  };
  Ipod.shuffleLabel = function (v) {
    return v === 'songs' ? 'Songs' : (v === 'albums' ? 'Albums' : 'Off');
  };

  /* ---------- Artwork helpers ---------- */
  var FALLBACK_COVERS = ['img/cover-sunset.jpg', 'img/cover-ribbons.jpg', 'img/cover-night.jpg'];
  var art = Ipod.art = {
    fallbacks: FALLBACK_COVERS,
    youtube: function (videoId) {
      if (!videoId || !/^[A-Za-z0-9_-]{6,}$/.test(videoId)) return '';
      return 'https://i.ytimg.com/vi/' + videoId + '/mqdefault.jpg';
    },
    fallbackFor: function (seed) {
      return FALLBACK_COVERS[hashStr(seed || 'ipod') % FALLBACK_COVERS.length];
    },
    forSong: function (song) {
      if (!song) return FALLBACK_COVERS[0];
      return art.youtube(song.id) || art.fallbackFor(song.id || song.title);
    },
    forAlbum: function (album) {
      if (!album) return FALLBACK_COVERS[0];
      var s = album.artSong || (album.songs && album.songs[0]);
      return art.forSong(s);
    }
  };
  window.iPodImgFail = function (img) {
    if (!img) return;
    var fb = img.getAttribute('data-fb');
    if (fb && !img.getAttribute('data-fbTried')) {
      img.setAttribute('data-fbTried', '1');
      img.src = fb;
      return;
    }
    img.style.display = 'none';
    img.setAttribute('data-failed', '1');
    var p = img.parentNode;
    if (p) addClass(p, 'art-missing');
  };

  /* ---------- Inline SVG library ---------- */
  var icons = Ipod.icons = {
    note: function (cls) {
      return '<svg class="' + (cls || '') + '" viewBox="0 0 24 24" aria-hidden="true"><path d="M19.6 2.4L8.7 5.9v10.6c-.6-.3-1.3-.5-2-.5-2 0-3.7 1.2-3.7 2.8s1.7 2.8 3.7 2.8 3.7-1.2 3.7-2.8V8.3l7.4-2.3v7.6c-.6-.3-1.3-.5-2-.5-2 0-3.7 1.2-3.7 2.8s1.7 2.8 3.7 2.8 3.7-1.2 3.7-2.8V2.4h-.2z"/></svg>';
    },
    play: '<svg viewBox="0 0 12 12" aria-hidden="true" style="fill:#1a8cd9"><path d="M2.2 1.1v9.8L11 6z"/></svg>',
    pause: '<svg viewBox="0 0 12 12" aria-hidden="true" style="fill:#1a8cd9"><path d="M2 1.1h3v9.8H2zM7 1.1h3v9.8H7z"/></svg>',
    playWhite: '<svg viewBox="0 0 12 12" aria-hidden="true" style="fill:#fff"><path d="M2.2 1.1v9.8L11 6z"/></svg>',
    star: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.4l3 6.1 6.7.9-4.9 4.7 1.2 6.6L12 17.7l-6 3 1.2-6.6L2.3 9.4l6.7-.9z"/></svg>',
    bolt: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M9.6 1L3 9.2h4.2L6 15l6.8-8.5H8.5z"/></svg>',
    check: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.4 8.6l3.5 3.5 7.7-8.2"/></svg>',
    speakerQuiet: '<svg viewBox="0 0 24 20" aria-hidden="true"><path d="M3 7h4l5-4.2v14.4L7 13H3zM15.4 7.2c1.3 1.4 1.3 4.2 0 5.6l1.2 1.2c2-2.2 2-5.8 0-8z"/></svg>',
    speakerLoud: '<svg viewBox="0 0 24 20" aria-hidden="true"><path d="M2 7h3.6l4.6-4.2v14.4L5.6 13H2zM13.2 6.2c1.7 1.7 1.7 5.9 0 7.6l1.2 1.2c2.6-2.8 2.6-7.2 0-10zM16.2 3.2c3.8 3.8 3.8 9.8 0 13.6l1.2 1.2c4.7-4.8 4.7-11.2 0-16z"/></svg>',
    shuffle: '<svg viewBox="0 0 24 24" aria-hidden="true" style="fill:none;stroke:#303338;stroke-width:2.5;stroke-linecap:round;stroke-linejoin:round"><polyline points="16 3 21 3 21 8"/><line x1="4" y1="20" x2="21" y2="3"/><polyline points="21 16 21 21 16 21"/><line x1="15" y1="15" x2="21" y2="21"/><line x1="4" y1="4" x2="9" y2="9"/></svg>',
    shuffleWhite: '<svg viewBox="0 0 24 24" aria-hidden="true" style="fill:none;stroke:#fff;stroke-width:2.5;stroke-linecap:round;stroke-linejoin:round"><polyline points="16 3 21 3 21 8"/><line x1="4" y1="20" x2="21" y2="3"/><polyline points="21 16 21 21 16 21"/><line x1="15" y1="15" x2="21" y2="21"/><line x1="4" y1="4" x2="9" y2="9"/></svg>',
    sunSmall: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.2"/><g stroke="#5d6065" stroke-width="1.8" stroke-linecap="round"><line x1="12" y1="2.4" x2="12" y2="5"/><line x1="12" y1="19" x2="12" y2="21.6"/><line x1="2.4" y1="12" x2="5" y2="12"/><line x1="19" y1="12" x2="21.6" y2="12"/><line x1="5.2" y1="5.2" x2="7" y2="7"/><line x1="17" y1="17" x2="18.8" y2="18.8"/><line x1="18.8" y1="5.2" x2="17" y2="7"/><line x1="7" y1="17" x2="5.2" y2="18.8"/></g></svg>',
    sunBig: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="5"/><g stroke="#5d6065" stroke-width="2.2" stroke-linecap="round"><line x1="12" y1="1.5" x2="12" y2="4.4"/><line x1="12" y1="19.6" x2="12" y2="22.5"/><line x1="1.5" y1="12" x2="4.4" y2="12"/><line x1="19.6" y1="12" x2="22.5" y2="12"/><line x1="4.6" y1="4.6" x2="6.6" y2="6.6"/><line x1="17.4" y1="17.4" x2="19.4" y2="19.4"/><line x1="19.4" y1="4.6" x2="17.4" y2="6.6"/><line x1="6.6" y1="17.4" x2="4.6" y2="19.4"/></g></svg>',
    bluetooth: '<svg viewBox="0 0 16 16"><path d="M4.2 1.8l4.6 3.7L4.2 9V1.8zM4.2 14.2v-7.2l4.6 3.5z"/></svg>'
  };
})();
