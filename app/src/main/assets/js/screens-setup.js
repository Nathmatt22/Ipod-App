/* ===== Setup, connection, offline, boot, Search and player view wrappers ===== */
(function () {
  'use strict';
  var Ipod = window.Ipod, st = Ipod.state, api = Ipod.api, ui = Ipod.ui, icons = Ipod.icons, player = Ipod.player, $ = Ipod.$;
  var S = Ipod.screens, esc = Ipod.esc;

  function nav(name, params) { if (Ipod.app) Ipod.app.navigate(name, params || {}); }

  /* ================= BOOT / CONNECTING ================= */
  S.buildBoot = function (view) {
    view._rows = []; view._rowSelector = null;
    return {
      html: '<div class="boot-logo">iPod' + (view.small ? '' : '<span class="sub">Classic</span>') + '</div>' +
        '<div class="boot-hint">' + esc(view.hint || 'Starting up…') + '</div>' +
        (view.bar === false ? '' : '<div class="boot-bar"><i></i></div>') +
        (view.foot ? '<div class="boot-foot">' + esc(view.foot) + '</div>' : ''),
      cls: 'boot-page' + (view.small ? ' small' : ''), interactive: false
    };
  };
  S.buildConnecting = function (view) {
    return S.buildBoot({ params: {}, hint: view.hint || 'Connecting to YouTube Music…', small: true, bar: true, foot: '', _rows: [], _rowSelector: null });
  };

  /* ================= SETUP / TOKEN FORM ================= */
  function buildConnectForm(view, mode) {
    var isSetup = mode === 'setup';
    var n = st.native;
    var host = n.host || '127.0.0.1';
    var port = n.port || 8765;
    var actions = [];
    actions.push({
      label: isSetup ? 'Connect' : 'Save & Connect', primary: true, run: function (v) {
        S.submitConnectForm(v, isSetup);
      }
    });
    if (!isSetup) {
      actions.push({
        label: 'Refresh Library', run: function () {
          if (!st.connected) { ui.alert('Not Connected', 'Save & Connect first to reach Metrolist.', 'OK'); return; }
          if (st.library.loading) return;
          api.haptic('select');
          api.refreshLibrary(function (err) {
            if (err) ui.alert('Refresh Failed', err.message || 'Could not refresh your library.', 'OK');
            else ui.alert('Library', 'Library updated from Metrolist.', 'OK');
          });
        }
      });
    } else {
      actions.push({
        label: 'Open Metrolist', run: function () {
          var r = api.openMetrolist();
          if (r === 'store') ui.alert('Metrolist', 'Metrolist is not installed. The releases page was opened in your browser. Install Metrolist 14.2 or newer, open it once, then return to the iPod.', 'OK');
          else if (r === 'none') ui.alert('Metrolist', 'Could not open Metrolist on this device.', 'OK');
        }
      });
    }
    actions.push({ label: 'Setup Guide', run: function () { nav('guide'); } });
    if (!isSetup) actions.push({ label: 'Cancel', run: function () { Ipod.app.back(); } });
    view._actions = actions;
    view.cursor = Ipod.clamp(view.cursor || 0, 0, actions.length - 1);
    view._rows = []; view._rowSelector = null;
    var actHtml = '';
    for (var i = 0; i < actions.length; i++) {
      actHtml += '<div class="form-action-row' + (actions[i].primary ? ' primary' : '') + (i === view.cursor ? ' selected' : '') + '" data-form-index="' + i + '">' + esc(actions[i].label) + '</div>';
    }
    var tokenPlaceholder = isSetup ? 'Paste client token from Metrolist' : 'Paste new token (empty keeps current)';
    var html = ui.statusbarHtml('Metrolist') +
      '<div class="form-body" style="top:20px;padding-top:5px">' +
      '<div class="form-intro" id="fIntro">Token: Metrolist › Settings › Integrations › Remote API.</div>' +
      '<div class="form-label-row">Client Token' +
        '<span class="toggle-link" style="right:48px" data-act="openMetrolist">Open App</span>' +
        '<span class="toggle-link" data-act="paste">Paste</span></div>' +
      '<input id="fToken" class="form-input" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="' + esc(tokenPlaceholder) + '">' +
      '<div class="form-label-row form-label">Server' +
        '<span class="toggle-link" data-act="toggleAdv">' + (view.showAdv ? 'Hide' : 'Advanced') + '</span></div>' +
      '<div class="form-advanced" id="fAdv" style="display:' + (view.showAdv ? 'flex' : 'none') + '">' +
        '<div class="form-adv-col"><input id="fHost" class="form-input" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="127.0.0.1" value="' + esc(host) + '"></div>' +
        '<div class="form-adv-col port"><input id="fPort" class="form-input" type="tel" autocomplete="off" placeholder="8765" value="' + esc(port) + '"></div>' +
      '</div>' +
      '<div class="form-actions" id="fActions">' + actHtml + '</div>' +
      '</div>';
    view._formHtml = html;
    return { html: html, cls: 'form-page', interactive: true };
  }
  S.buildSetup = function (view) { return buildConnectForm(view, 'setup'); };
  S.buildToken = function (view) { return buildConnectForm(view, 'settings'); };

  S.submitConnectForm = function (view, isSetup) {
    var tokenEl = $('fToken'), hostEl = $('fHost'), portEl = $('fPort');
    var token = tokenEl ? tokenEl.value.replace(/\s+/g, '') : '';
    if (!token && (isSetup || !st.native.hasToken)) {
      ui.alert('Token Required', 'Paste the client token from Metrolist first.\n\nTap Paste, or follow the Setup Guide.', 'OK');
      return;
    }
    var host = hostEl ? hostEl.value.trim() : (st.native.host || '127.0.0.1');
    var port = portEl ? parseInt(portEl.value, 10) : (st.native.port || 8765);
    if (!host) host = '127.0.0.1';
    if (!(port >= 1 && port <= 65535)) {
      ui.alert('Invalid Port', 'Enter a port between 1 and 65535.\n\nThe Metrolist default is 8765.', 'OK');
      return;
    }
    var res = api.saveConfig(host, port, token);
    if (!res || !res.ok) {
      ui.alert('Could Not Save', (res && res.error) || 'Could not save Metrolist settings.', 'OK');
      return;
    }
    api.refreshNativeState();
    if (!st.native.hasToken) {
      ui.alert('Token Required', 'Paste the client token from Metrolist first.', 'OK');
      return;
    }
    api.haptic('select');
    Ipod.clicker.play('press');
    Ipod.app.startConnecting(isSetup);
  };

  /* ================= GUIDE ================= */
  S.guideBlocks = function () {
    return [
      S.docH('Connect Metrolist'),
      S.docP('This launcher uses the official <b class="inline">Metrolist Remote API</b> on this device. Requests go to <code>127.0.0.1:8765</code>; nothing leaves your phone.'),
      S.docStep(1, 'Update <b class="inline">Metrolist</b> to version 14.2 or newer.'),
      S.docStep(2, 'Open Metrolist and go to <b class="inline">Settings › Integrations › Remote API</b>.'),
      S.docStep(3, 'Turn on <b class="inline">Remote API</b> and keep it on this device.'),
      S.docStep(4, 'Open <b class="inline">Clients</b> and add a client named <b class="inline">iPod Classic</b>.'),
      S.docStep(5, 'Copy the client token that Metrolist shows.'),
      S.docStep(6, 'Return to the iPod: <b class="inline">Settings › Metrolist</b>, tap <b class="inline">Paste</b>, then <b class="inline">Save &amp; Connect</b>.'),
      S.docH('Good to Know'),
      S.docLi('Keep Metrolist installed and running in the background. Do not swipe it away from Recents while listening.'),
      S.docLi('Metrolist 14.2+ requires <b class="inline">Android 7.0+</b>. This launcher runs on Android 6.0+, but the Metrolist link needs Android 7.0 or newer.'),
      S.docLi('Metrolist plays the music. The launcher never shows the Metrolist interface.'),
      S.docNote('401: the token is wrong or revoked. 403: Remote API refused this device or address. No response: Metrolist or Remote API is not running.')
    ];
  };
  S.buildGuide = function (view) {
    return S.docPage(view, 'Setup Guide', S.guideBlocks());
  };

  /* ================= CONNECTION ================= */
  function retryConnect() {
    api.haptic('select');
    api.connect(function (err) {
      var app = Ipod.app;
      if (!err) { app.enterMain(); return; }
      if (app.currentView() && app.currentView().name === 'connection') {
        ui.openModal({
          title: 'Connection Failed', text: err.message || 'YouTube Music is not reachable.', buttons: [{ label: 'OK' }]
        });
        app.rerenderCurrent('none');
      } else if (app.currentView() && app.currentView().name === 'offline') {
        ui.openModal({ title: 'Still Offline', text: err.message || 'YouTube Music is not reachable.', buttons: [{ label: 'OK' }] });
      }
    });
  }
  S.retryConnect = retryConnect;

  S.buildConnection = function (view) {
    var first = String(st.connectionError || '').split('\n')[0];
    var rows = [
      { label: 'Retry Connection', onSelect: retryConnect }
    ];
    if (api.hasCache()) {
      rows.push({
        label: 'Use Cached Library', onSelect: function () {
          if (!st.library.loaded) api.loadCache();
          st.offlineMode = true;
          Ipod.app.enterOffline();
        }
      });
    }
    rows.push({ label: 'Home Settings', onSelect: function () { api.openHomeSettings(); } });
    view._rows = rows;
    view._rowSelector = '.list-rows .row';
    var status = st.connected ? 'Connected' : (st.connecting ? 'Connecting…' : 'Not Connected');
    var detail = st.connected ? 'Metrolist engine is ready.' : (first || 'YouTube Music is not reachable.');
    var html = ui.statusbarHtml('Connection') +
      '<div class="info-strip" style="height:38px;padding-bottom:3px">' +
        '<b><span style="display:inline-block;width:7px;height:7px;border-radius:50%;margin-right:5px;background:' + (st.connected ? '#35b34a' : '#d9482f') + '"></span>' + status + '</b> · On-device' +
        '<span class="info-small">' + esc(detail) + '</span>' +
      '</div>' +
      '<div class="list-viewport" style="top:58px"><div class="list-rows" data-rows="1" id="listRows">' +
        ui.rowsHtml(rows, view.cursor) + '</div>' + ui.scrollbarHtml() + '</div>';
    return { html: html, cls: 'list-page conn-page', interactive: true };
  };

  S.buildOffline = function (view) {
    var lib = st.library;
    if (!lib.loaded || !lib.playlists.length) {
      return S.emptyPage(view, 'Offline', 'No Cached Library', 'Load music once while online to store your library on this device. Then your menus work offline.');
    }
    var rows = [
      { label: 'Browse Music', onSelect: function () { nav('music'); } },
      { label: 'Playlists', onSelect: function () { nav('playlists'); } },
      { label: 'Artists', onSelect: function () { nav('artists'); } },
      { label: 'Albums', onSelect: function () { nav('albums'); } },
      { label: 'Songs', onSelect: function () { nav('songs'); } },
      { label: 'Cover Flow', onSelect: function () { nav('coverflow'); } },
      { label: 'Retry Connection', onSelect: retryConnect }
    ];
    view._rows = rows;
    view._rowSelector = '.list-rows .row';
    var savedAt = lib.loadedAt ? new Date(lib.loadedAt) : null;
    var when = savedAt ? ((savedAt.getMonth() + 1) + '/' + savedAt.getDate() + ' ' + (savedAt.getHours() < 10 ? '0' : '') + savedAt.getHours() + ':' + (savedAt.getMinutes() < 10 ? '0' : '') + savedAt.getMinutes()) : '—';
    var html = ui.statusbarHtml('Offline') +
      '<div class="info-strip" style="height:24px;padding:4px 8px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' +
        '<b><span style="display:inline-block;width:7px;height:7px;border-radius:50%;margin-right:5px;background:#e39a1b"></span>Offline Library</b>' +
        '<span class="info-small" style="display:inline;margin-left:5px;font-size:10px">Cached ' + esc(when) + ' · ' + lib.songs.length + ' songs</span>' +
      '</div>' +
      '<div class="list-viewport" style="top:44px"><div class="list-rows" data-rows="1" id="listRows">' +
        ui.rowsHtml(rows, view.cursor) + '</div>' + ui.scrollbarHtml() + '</div>';
    return { html: html, cls: 'list-page conn-page', interactive: true };
  };

  /* ================= SEARCH ================= */
  S.SEARCH_KEYS = (function () {
    var keys = [], rows = [];
    var layout = [
      { cls: 'r1', letters: 'QWERTYUIOP' },
      { cls: 'r2', letters: 'ASDFGHJKL' },
      { cls: 'r3', letters: 'ZXCVBNM' }
    ];
    for (var r = 0; r < layout.length; r++) {
      var indices = [];
      for (var c = 0; c < layout[r].letters.length; c++) {
        var ch = layout[r].letters.charAt(c);
        indices.push(keys.length);
        keys.push({ ch: ch, label: ch, special: false, act: '', cls: '' });
      }
      if (r === 2) {
        indices.push(keys.length);
        keys.push({ ch: '', label: 'del', special: true, act: 'del', cls: 'del' });
      }
      rows.push({ cls: layout[r].cls, indices: indices });
    }
    var last = [];
    function addSpecial(label, ch, act, cls) {
      last.push(keys.length);
      keys.push({ ch: ch || '', label: label, special: true, act: act || '', cls: cls || '' });
    }
    addSpecial('space', ' ', '', 'wide');
    addSpecial('Keyboard', '', 'kbd', 'kbd');
    addSpecial('Search', '', 'search', 'go');
    rows.push({ cls: 'r4', indices: last });
    S.SEARCH_ROWS = rows;
    return keys;
  })();
  S.searchKbdIndex = (function () {
    for (var i = 0; i < S.SEARCH_KEYS.length; i++) if (S.SEARCH_KEYS[i].act === 'kbd') return i;
    return -1;
  })();
  S.searchQueryHtml = function (view, withCaret) {
    var q = view.query || '';
    var shown = q;
    if (shown.length > 25) shown = '…' + shown.slice(shown.length - 24);
    return (q ? esc(shown) : '<span class="q-ph">Search songs</span>') + (withCaret ? '<span class="search-caret"></span>' : '');
  };
  S.searchPreviewHtml = function (view) {
    var local = S.localSearch(view.query || '');
    if (!view.query) {
      return '<div class="sp-placeholder">Turn the wheel for letters, press Center to type.<br>Tap Keyboard for the Android keyboard.</div>';
    }
    if (!local.length) {
      return '<div class="sp-placeholder">No local match. Press Search to look on YouTube Music.</div>';
    }
    var ph = '';
    for (var i = 0; i < Math.min(3, local.length); i++) {
      var s = local[i];
      ph += '<div class="sp-row">' + icons.note('') + esc(s.title) + ' <span class="sp-artist">— ' + esc(s.artists) + '</span></div>';
    }
    return ph;
  };
  function searchKeysHtml(view) {
    var grid = '<div class="search-grid" id="searchGrid">';
    for (var r = 0; r < S.SEARCH_ROWS.length; r++) {
      var row = S.SEARCH_ROWS[r];
      grid += '<div class="sg-row ' + row.cls + '">';
      for (var c = 0; c < row.indices.length; c++) {
        var idx = row.indices[c];
        var key = S.SEARCH_KEYS[idx];
        var label = (key.act === 'kbd' && view.kbdActive) ? 'Done' : key.label;
        grid += '<span class="sg-key' + (key.special ? ' special' : '') + (key.cls ? ' ' + key.cls : '') +
          (idx === view.gridIndex ? ' selected' : '') + '" data-key-index="' + idx + '">' + esc(label) + '</span>';
      }
      grid += '</div>';
    }
    return grid + '</div>';
  }

  S.localSearch = function (query) {
    var q = Ipod.norm(query).trim();
    if (!q) return [];
    var songs = st.library.songsSorted || [];
    var starts = [], has = [];
    for (var i = 0; i < songs.length; i++) {
      var s = songs[i];
      var title = Ipod.norm(s.title), hay = title + ' ' + Ipod.norm(s.artists) + ' ' + Ipod.norm(s.album);
      if (hay.indexOf(q) < 0) continue;
      if (title.indexOf(q) === 0) starts.push(s); else has.push(s);
      if (starts.length + has.length >= 60) break;
    }
    return starts.concat(has).slice(0, 40);
  };

  function resultRows(view) {
    var pid = st.playback.active && st.playback.song ? st.playback.song.id : '';
    var out = [];
    for (var i = 0; i < view.results.length; i++) {
      (function (s, idx) {
        out.push({
          type: 'result', label: s.title,
          sub: (s.artists || '') + (s.album ? ' — ' + s.album : ''),
          playing: !!pid && s.id === pid,
          onSelect: function () {
            if (!S.needsConnection()) return;
            api.playSongs(view.results, { startIndex: idx, queueTitle: 'Search' });
          }
        });
      })(view.results[i], i);
    }
    return out;
  }

  S.buildSearch = function (view) {
    if (typeof view.gridIndex !== 'number') view.gridIndex = 0;
    if (typeof view.query !== 'string') view.query = '';
    if (!view.mode) view.mode = 'grid';
    if (!view.results) view.results = [];
    if (!view.searchState) view.searchState = { loading: false, error: null, ranFor: '', seq: 0 };
    if (view.gridIndex < 0 || view.gridIndex >= S.SEARCH_KEYS.length) view.gridIndex = 0;

    if (view.mode === 'results') {
      var rows = resultRows(view);
      view._rows = rows;
      view.cursor = Ipod.clamp(view.cursor || 0, 0, Math.max(0, rows.length - 1));
      view._rowSelector = '.search-results-list .row';
      var stt = view.searchState;
      var top = '<div class="search-top" style="pointer-events:none"><div class="search-q">' + S.searchQueryHtml(view, false) + '</div></div>';
      var area;
      if (stt.loading && !rows.length) {
        area = '<div class="sr-msg"><div class="loading-title">Searching YouTube Music…</div><div class="loading-bar"><i></i></div></div>';
      } else if (!rows.length) {
        area = '<div class="sr-msg">' + (stt.error ? ('Search failed.<br><span>' + esc(stt.error) + '</span>') : ('No Results<br><span>No songs match “' + esc(view.query) + '”.</span>')) + '</div>';
      } else {
        area = '<div class="sr-rows" data-rows="1" id="srRows">' + ui.rowsHtml(rows, view.cursor) + '</div><div class="list-scrollbar"><i></i></div>';
      }
      var hintText = stt.loading ? 'Searching YouTube Music…' : (rows.length ? 'Center: Play  ·  MENU: Edit search' : 'Center: Retry search  ·  MENU: Edit search');
      return {
        html: ui.statusbarHtml('Search') + top + '<div class="search-results-list" style="top:45px">' + area + '<div class="sr-hint">' + hintText + '</div></div>',
        cls: 'search-page', interactive: true
      };
    }

    view._rows = []; view._rowSelector = null;
    return {
      html: ui.statusbarHtml('Search') +
        '<div class="search-top">' +
          '<div class="search-q" id="searchQuery" style="pointer-events:none">' + S.searchQueryHtml(view, true) + '</div>' +
          '<input id="searchInput" class="search-input" type="text" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" enterkeyhint="search" aria-label="Search songs" value="' + esc(view.query) + '">' +
        '</div>' +
        '<div class="search-preview" id="searchPreview">' + S.searchPreviewHtml(view) + '</div>' + searchKeysHtml(view),
      cls: 'search-page', interactive: true
    };
  };

  /* ================= PLAYER VIEW WRAPPERS ================= */
  S.buildNowPlaying = function (view) {
    view._rows = []; view._rowSelector = null;
    return { html: player.buildNowPlayingHtml(view), cls: 'nowplaying-page', interactive: false };
  };
  S.buildCoverFlow = function (view) {
    view._rows = []; view._rowSelector = null;
    return { html: player.buildCoverFlowHtml(view), cls: 'coverflow-page', interactive: false };
  };
})();
