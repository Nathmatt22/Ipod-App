/* ===== Launcher controller: navigation, Click Wheel actions, timers and glue ===== */
(function () {
  'use strict';
  var Ipod = window.Ipod, st = Ipod.state, api = Ipod.api, ui = Ipod.ui, player = Ipod.player, S = Ipod.screens, icons = Ipod.icons, $ = Ipod.$;
  var app = Ipod.app = {};
  var nav = [];
  var paneTimer = null;
  var uiTimer = null, batteryTimer = null;
  var bootTimer = null;

  function currentView() { return nav.length ? nav[nav.length - 1] : null; }
  function firstLine(s) { return String(s || '').split('\n')[0]; }

  function createView(name, params) {
    var v = { name: name, params: params || {}, cursor: 0, scroll: 0 };
    if (name === 'settingsAbout') v.page = S.aboutPage || 0;
    if (name === 'nowPlaying') v.npMode = 0;
    if (name === 'coverflow') { v.cfFlipped = false; v.cfSongCursor = 0; v.cfSongScroll = 0; }
    if (name === 'search') { v.gridIndex = 0; v.query = ''; v.mode = 'grid'; v.results = []; v.kbdActive = false; v._kbdBlurAt = 0; v.searchState = { loading: false, error: null, ranFor: '', seq: 0 }; }
    if (name === 'setup' || name === 'token' || name === 'settingsMetrolist') v.showAdv = false;
    return v;
  }

  function buildView(view) {
    switch (view.name) {
      case 'boot': return S.buildBoot(view);
      case 'connecting': return S.buildConnecting(view);
      case 'setup': return S.buildSetup(view);
      case 'token': case 'settingsMetrolist': return S.buildToken(view);
      case 'guide': return S.buildGuide(view);
      case 'connection': return S.buildConnection(view);
      case 'offline': return S.buildOffline(view);
      case 'main': return S.buildMain(view);
      case 'music': return S.buildMusic(view);
      case 'videos': return S.buildVideos(view);
      case 'photos': return S.buildPhotos(view);
      case 'podcasts': return S.buildPodcasts(view);
      case 'extras': return S.buildExtras(view);
      case 'notAvailable': return S.buildNotAvailable(view);
      case 'apps': return S.buildApps(view);
      case 'alarms': return S.buildAlarms(view);
      case 'calendar': return S.buildCalendar(view);
      case 'contacts': return S.buildContacts(view);
      case 'clocks': return S.buildClocks(view);
      case 'stopwatch': return S.buildStopwatch(view);
      case 'notes': return S.buildNotes(view);
      case 'settings': return S.buildSettings(view);
      case 'settingsShuffle': return S.buildSettingsShuffle(view);
      case 'settingsMainMenu': return S.buildSettingsMainMenu(view);
      case 'settingsBrightness': return S.buildSettingsBrightness(view);
      case 'settingsAbout': return S.buildSettingsAbout(view);
      case 'account': return S.buildAccount(view);
      case 'accountToken': return S.buildAccountToken(view);
      case 'coverflow': return S.buildCoverFlow(view);
      case 'nowPlaying': return S.buildNowPlaying(view);
      case 'playlists': return S.buildPlaylists(view);
      case 'playlist': return S.buildPlaylist(view);
      case 'artists': return S.buildArtists(view);
      case 'artist': return S.buildArtist(view);
      case 'albums': return S.buildAlbums(view);
      case 'album': return S.buildAlbum(view);
      case 'songs': return S.buildSongs(view);
      case 'genres': return S.buildGenres(view);
      case 'composers': return S.buildComposers(view);
      case 'audiobooks': return S.buildAudiobooks(view);
      case 'search': return S.buildSearch(view);
      default: return S.emptyPage(view, 'iPod', 'Not Available', 'This screen is not available.');
    }
  }

  /* ================= PANE ART SLIDESHOW ================= */
  function stopPane() {
    if (paneTimer) { clearInterval(paneTimer); paneTimer = null; }
  }
  function panePool() {
    var pool = ['img/cover-sunset.jpg', 'img/cover-ribbons.jpg', 'img/cover-night.jpg'];
    var albums = st.library.albums || [], added = 0;
    for (var i = 0; i < albums.length && added < 8; i++) {
      var u = Ipod.art.forAlbum(albums[i]);
      if (u && pool.indexOf(u) < 0) { pool.push(u); added++; }
    }
    return pool;
  }
  function applyPane(view, force) {
    var pool = view._panePool || [];
    if (!pool.length) return;
    var idx = (view._paneIdx || 0) % pool.length;
    var url = pool[idx];
    var fallback = url.indexOf('img/') === 0 ? url : Ipod.art.fallbackFor('pane' + idx);
    var paneEl = view._el ? view._el.querySelector('.pane-art') : null;
    ui.paneSetArt(url, fallback, force ? false : true, paneEl);
  }
  function startPane(view) {
    stopPane();
    view._panePool = panePool();
    view._paneIdx = 0;
    applyPane(view, true);
    if (view._panePool.length > 1) {
      paneTimer = setInterval(function () {
        if (currentView() !== view) { stopPane(); return; }
        view._paneIdx = ((view._paneIdx || 0) + 1) % view._panePool.length;
        applyPane(view, false);
      }, 8000);
    }
  }

  /* ================= DOC SCROLL ================= */
  function applyDocScroll(view) {
    if (!view._el) return;
    var inner = view._el.querySelector('#docInner');
    if (!inner) return;
    var tr = 'translate3d(0,' + (-view.scroll) + 'px,0)';
    inner.style.webkitTransform = tr; inner.style.transform = tr;
  }
  function initDoc(view) {
    var sc = view._el.querySelector('.doc-scroll'), inner = view._el.querySelector('#docInner');
    if (!sc || !inner) return;
    view.scrollMax = Math.max(0, inner.offsetHeight - sc.clientHeight + 16);
    view.scroll = Ipod.clamp(view.scroll || 0, 0, view.scrollMax);
    applyDocScroll(view);
    var hint = view._el.querySelector('.doc-hint');
    if (hint) hint.style.opacity = view.scrollMax > 0 ? '1' : '0.0';
  }
  function scrollDoc(view, dir, amount) {
    var step = amount || 44;
    var ns = Ipod.clamp((view.scroll || 0) + dir * step, 0, view.scrollMax || 0);
    if (ns !== view.scroll) {
      view.scroll = ns;
      applyDocScroll(view);
      api.haptic('tick'); Ipod.clicker.play('tick');
    } else {
      api.haptic('tick'); Ipod.clicker.play('tick');
    }
  }

  /* ================= LIST SELECTION / SCROLL ================= */
  function updateListSelection(view, silent) {
    if (!view || !view._el) return;
    var rows = view._rows || [];
    if (!rows.length) return;
    var selector = view._rowSelector || '.list-rows .row';
    var rowEls = view._el.querySelectorAll(selector);
    for (var i = 0; i < rowEls.length; i++) {
      if (i === view.cursor) Ipod.addClass(rowEls[i], 'selected');
      else Ipod.removeClass(rowEls[i], 'selected');
    }
    var rowsWrap = view._el.querySelector('[data-rows]') || view._el.querySelector('.list-rows') || view._el.querySelector('.sr-rows');
    if (!rowsWrap) return;
    var viewport = rowsWrap.parentNode;
    var viewportH = viewport.clientHeight || 220;
    if (view.scroll == null) view.scroll = 0;
    var el = rowEls[view.cursor];
    if (el) {
      var top = el.offsetTop, bottom = top + el.offsetHeight;
      if (top < view.scroll) view.scroll = top;
      else if (bottom > view.scroll + viewportH) view.scroll = bottom - viewportH;
    }
    var total = rowsWrap.offsetHeight || 0;
    if (!total && rowEls.length) {
      var lastEl = rowEls[rowEls.length - 1];
      total = lastEl.offsetTop + lastEl.offsetHeight;
    }
    var extra = (view.name === 'search') ? 15 : 0;
    var maxScroll = Math.max(0, total - viewportH + extra);
    view.scroll = Math.max(0, Math.min(view.scroll, maxScroll));
    var tr = 'translate3d(0,' + (-view.scroll) + 'px,0)';
    rowsWrap.style.webkitTransform = tr; rowsWrap.style.transform = tr;
    var sb = viewport.querySelector('.list-scrollbar');
    if (sb) {
      if (total > viewportH + 1) {
        Ipod.addClass(sb, 'show');
        var thumb = sb.querySelector('i');
        if (thumb) {
          var avail = Math.max(20, viewportH - 4);
          var th = Math.max(12, Math.round(avail * viewportH / total));
          var topPx = maxScroll > 0 ? Math.round((avail - th) * (view.scroll / maxScroll)) : 0;
          thumb.style.height = th + 'px';
          thumb.style.top = topPx + 'px';
        }
      } else Ipod.removeClass(sb, 'show');
    }
  }
  function updateRowsDom(view) {
    if (!view || !view._el) return;
    if (!view._rows || !view._rows.length) { rerenderCurrent('none'); return; }
    var wrap = view._el.querySelector('[data-rows]') || view._el.querySelector('.list-rows') || view._el.querySelector('.sr-rows');
    if (!wrap) { rerenderCurrent('none'); return; }
    wrap.innerHTML = ui.rowsHtml(view._rows, view.cursor);
    updateListSelection(view);
    ui.updateStatusBars();
  }
  function updateFormSelection(view) {
    if (!view || !view._el) return;
    var els = view._el.querySelectorAll('.form-action-row');
    for (var i = 0; i < els.length; i++) {
      if (i === view.cursor) Ipod.addClass(els[i], 'selected');
      else Ipod.removeClass(els[i], 'selected');
    }
  }

  /* ================= PRESENT / AFTER ================= */
  function afterPresent(view) {
    ui.updateStatusBars();
    if (view._isDoc) initDoc(view);
    if (view._rows && view._rows.length) updateListSelection(view);
    if (view.name === 'nowPlaying') {
      view._npActive = !!st.playback.active;
      player.afterNowPlaying(view);
    } else if (view.name === 'coverflow') {
      player.afterCoverFlow(view);
    } else if (view.name === 'clocks') {
      updateClocksDom();
    } else if (view.name === 'stopwatch') {
      updateStopwatchDom();
    } else if (view.name === 'settingsBrightness') {
      S.updateSliderDom();
    } else if (view.name === 'apps') {
      S.updateAppsPane(view);
    } else if (view._built && view._built.cls === 'list-page split') {
      startPane(view);
    }
  }
  function presentView(view, direction) {
    stopPane();
    if (document.activeElement && document.activeElement.id === 'searchInput') { try { document.activeElement.blur(); } catch (e) {} }
    api.hideKeyboard();
    var build = buildView(view);
    var pageEl = ui.presentPage(build.html, build.cls, direction || 'none', build.interactive);
    view._el = pageEl;
    view._built = build;
    view._interactive = !!build.interactive;
    view._isDoc = build.cls === 'doc-page';
    st.nav = nav;
    afterPresent(view);
  }
  function rerenderCurrent(direction) {
    var v = currentView();
    if (!v || !v._el) return;
    stopPane();
    presentView(v, direction || 'none');
  }

  /* ================= NAVIGATION ================= */
  function navigate(name, params) {
    var v = createView(name, params || {});
    if (name === 'settingsAbout') { v.page = 0; S.aboutPage = 0; }
    if (name === 'search') {
      // fresh search view, optionally resuming from a previous search view
      var cur = currentView();
      if (cur && cur.name === 'search') { v.query = cur.query; v.gridIndex = cur.gridIndex; }
    }
    nav.push(v);
    presentView(v, 'push');
  }
  function back() {
    if (st.modal) { ui.modalCancel(); return; }
    var view = currentView();
    if (!view) return;
    if (view.name === 'coverflow' && view.cfFlipped) {
      view.cfFlipped = false;
      player.showCoverFlowCard(view);
      api.haptic('tick'); Ipod.clicker.play('tick');
      return;
    }
    if (view.name === 'search') {
      if (document.activeElement && document.activeElement.id === 'searchInput') {
        closeAndroidKeyboard(view);
        api.haptic('tick'); Ipod.clicker.play('tick');
        return;
      }
      if (view.mode === 'results') {
        view.mode = 'grid'; view.cursor = 0; view.scroll = 0;
        api.haptic('tick'); Ipod.clicker.play('tick');
        rerenderCurrent('none');
        return;
      }
      if (view.query) { handleSearchDelete(view); return; }
    }
    var ae = document.activeElement;
    if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA')) { try { ae.blur(); } catch (e) {} return; }
    if (nav.length <= 1) return;
    nav.pop();
    var prev = nav[nav.length - 1];
    api.haptic('tick'); Ipod.clicker.play('tick');
    presentView(prev, 'pop');
  }
  function goRoot() {
    if (nav.length <= 1) return;
    var root = nav[0];
    nav.length = 0; nav.push(root);
    st.nav = nav;
    stopPane();
    presentView(root, 'pop');
  }
  function replaceRoot(view, direction) {
    nav.length = 0; nav.push(view); st.nav = nav;
    stopPane();
    presentView(view, direction || 'push');
  }
  function enterMain() {
    replaceRoot(createView('main'), 'push');
  }
  function enterOffline() {
    replaceRoot(createView('offline'), 'push');
  }
  function startConnecting() {
    var connecting = createView('connecting');
    connecting.hint = 'Connecting to YouTube Music…';
    replaceRoot(connecting, 'push');
    api.connect(function (err) {
      if (!err) {
        api.refreshNativeState();
        enterMain();
        return;
      }
      api.refreshNativeState();
      replaceRoot(createView('connection'), 'push');
      ui.openModal({ title: 'Could Not Connect', text: err.message || 'YouTube Music is not reachable.', buttons: [{ label: 'OK' }], cancelable: true });
      api.haptic('error'); Ipod.clicker.play('press');
    });
  }

  /* ================= BOOT ================= */
  function bootUp() {
    api.refreshNativeState();
    var boot = createView('boot');
    boot.hint = 'Starting up…';
    boot.foot = 'iPod Classic Launcher';
    nav.length = 0; nav.push(boot); st.nav = nav;
    presentView(boot, 'none');
    bootTimer = setTimeout(function () {
      bootTimer = null;
      api.refreshNativeState();
      if (!st.native.hasToken) {
        replaceRoot(createView('setup'), 'push');
        return;
      }
      var conn = createView('connecting');
      conn.hint = 'Connecting to YouTube Music…';
      replaceRoot(conn, 'push');
      api.connect(function (err) {
        if (!err) { api.refreshNativeState(); enterMain(); return; }
        api.refreshNativeState();
        replaceRoot(createView('connection'), 'push');
      });
    }, 1200);
  }

  /* ================= ROW / FORM ACTIVATION ================= */
  function activateRow(view, index) {
    if (!view._rows || !view._rows[index]) return;
    var row = view._rows[index];
    if (row.disabled) { api.haptic('error'); return; }
    api.haptic('select'); Ipod.clicker.play('press');
    if (typeof row.onSelect === 'function') row.onSelect(view, index);
  }
  function activateFormAction(view) {
    if (!view._actions || !view._actions[view.cursor]) return;
    api.haptic('select'); Ipod.clicker.play('press');
    view._actions[view.cursor].run(view);
  }
  function handleDataAct(view, act) {
    if (act === 'paste') {
      var txt = (api.pasteClipboard() || '').trim();
      var f = $('fToken');
      if (!txt) { ui.alert('Clipboard', 'No text found in the clipboard.\n\nCopy the client token from Metrolist first.', 'OK'); return; }
      if (f) { f.value = txt; try { f.focus(); } catch (e) {} }
      api.haptic('select'); Ipod.clicker.play('press');
      return;
    }
    if (act === 'toggleAdv') {
      view.showAdv = !view.showAdv;
      var adv = $('fAdv'), intro = $('fIntro');
      var sm = Ipod.$('fServerLabel');
      if (adv) adv.style.display = view.showAdv ? 'flex' : 'none';
      if (intro) intro.style.display = view.showAdv ? 'none' : 'block';
      if (view._el) {
        var link = view._el.querySelector('[data-act="toggleAdv"]');
        if (link) link.textContent = view.showAdv ? 'Hide' : 'Advanced';
      }
      api.haptic('select'); Ipod.clicker.play('press');
      return;
    }
    if (act === 'openMetrolist') {
      api.haptic('select'); Ipod.clicker.play('press');
      var r = api.openMetrolist();
      if (r === 'store') ui.alert('Metrolist', 'Metrolist is not installed. The releases page was opened in your browser. Install Metrolist 14.2 or newer, open it once, then return to the iPod.', 'OK');
      else if (r === 'none') ui.alert('Metrolist', 'Could not open Metrolist on this device.', 'OK');
      return;
    }
  }

  /* ================= CLICK WHEEL CALLBACKS ================= */
  function onWheelStep(dir) {
    if (st.modal) { ui.modalMove(dir); return; }
    var view = currentView();
    if (!view) return;
    if (view.name === 'nowPlaying') {
      if (!st.playback.active) { api.haptic('tick'); Ipod.clicker.play('tick'); return; }
      player.adjustNowPlaying(view, dir);
      if ((view.npMode || 0) === 0) { api.haptic('tick'); Ipod.clicker.play('tick'); }
      return;
    }
    if (view.name === 'search') { handleSearchWheel(view, dir); return; }
    if (view.name === 'coverflow') { handleCoverFlowWheel(view, dir); return; }
    if (view.name === 'settingsAbout') {
      var p = view.page || 0, np = (p + dir + 3) % 3;
      if (np !== p) {
        view.page = np; S.aboutPage = np;
        api.haptic('tick'); Ipod.clicker.play('tick');
        rerenderCurrent('none');
      }
      return;
    }
    if (view.name === 'settingsBrightness') {
      var b = st.prefs.brightness || 100;
      var nb = Ipod.clamp(b + dir * 5, 20, 100);
      if (nb !== b) {
        st.prefs.brightness = nb; Ipod.savePrefs();
        ui.applyBrightness(); S.updateSliderDom();
      }
      api.haptic('tick'); Ipod.clicker.play('tick');
      return;
    }
    if (view.name === 'stopwatch') { handleStopwatchWheel(dir); return; }
    if (view._isDoc) { scrollDoc(view, dir); return; }
    if (view._rows && view._rows.length) {
      var nc = view.cursor + dir;
      if (nc < 0 || nc >= view._rows.length) { api.haptic('tick'); Ipod.clicker.play('tick'); return; }
      view.cursor = nc;
      updateListSelection(view);
      if (view.name === 'apps') S.updateAppsPane(view);
      api.haptic('tick'); Ipod.clicker.play('tick');
      return;
    }
    if (view._actions && view._actions.length) {
      var f = view.cursor || 0, nf = Ipod.clamp(f + dir, 0, view._actions.length - 1);
      if (nf !== f) { view.cursor = nf; updateFormSelection(view); }
      api.haptic('tick'); Ipod.clicker.play('tick');
    }
  }

  function onCenterPress() {
    if (st.modal) { api.haptic('select'); Ipod.clicker.play('press'); ui.modalActivate(); return; }
    var view = currentView();
    if (!view || view.name === 'boot' || view.name === 'connecting') return;
    if (view.name === 'nowPlaying') {
      api.haptic('select'); Ipod.clicker.play('press');
      if (st.playback.active) { player.cycleNowPlayingMode(view); player.updateNowPlayingDom(view, false); }
      return;
    }
    if (view.name === 'coverflow') { handleCoverFlowCenter(view); return; }
    if (view.name === 'search') { handleSearchCenter(view); return; }
    if (view.name === 'stopwatch') { stopwatchToggle(); return; }
    if (view._isDoc) { api.haptic('select'); Ipod.clicker.play('press'); scrollDoc(view, 1, 96); return; }
    if (view._rows && view._rows.length) { activateRow(view, view.cursor); return; }
    if (view._actions && view._actions.length) { activateFormAction(view); return; }
    api.haptic('tick'); Ipod.clicker.play('press');
  }

  function onRingButton(sector) {
    if (st.modal) {
      if (sector === 'menu' && ui.modalCancel()) { api.haptic('tick'); Ipod.clicker.play('tick'); }
      return;
    }
    var view = currentView();
    if (!view) return;
    if (sector === 'menu') {
      if (view.name === 'setup' && nav.length <= 1) { api.haptic('tick'); Ipod.clicker.play('tick'); return; }
      back();
      return;
    }
    if (view.name === 'boot' || view.name === 'connecting' || view.name === 'setup') return;
    if (sector === 'play') {
      if (view.name === 'search' && view.mode === 'grid') { runSearch(view); return; }
      api.haptic('select'); Ipod.clicker.play('press');
      api.toggle();
      return;
    }
    if (sector === 'next') {
      if (view.name === 'search' && (view.mode === 'grid' || view.mode === 'results')) { runSearch(view); return; }
      api.haptic('select'); Ipod.clicker.play('press');
      api.control('next');
      return;
    }
    if (sector === 'prev') {
      if (view.name === 'search' && view.mode === 'grid') { handleSearchDelete(view); return; }
      api.haptic('select'); Ipod.clicker.play('press');
      api.control('previous');
      return;
    }
  }

  function onMenuLongPress() {
    if (st.modal) ui.closeModal();
    goRoot();
  }

  /* ================= SEARCH HANDLERS ================= */
  function searchInputEl(view) { return view && view._el ? view._el.querySelector('#searchInput') : null; }
  function updateSearchKbdKey(view) {
    if (!view || !view._el) return;
    var idx = S.searchKbdIndex;
    if (idx < 0) return;
    var keyEl = view._el.querySelector('.sg-key[data-key-index="' + idx + '"]');
    if (keyEl) keyEl.textContent = view.kbdActive ? 'Done' : 'Keyboard';
  }
  function updateSearchGridSelection(view) {
    if (!view._el) return;
    var keys = view._el.querySelectorAll('.sg-key');
    for (var i = 0; i < keys.length; i++) {
      if (parseInt(keys[i].getAttribute('data-key-index'), 10) === view.gridIndex) Ipod.addClass(keys[i], 'selected');
      else Ipod.removeClass(keys[i], 'selected');
    }
    updateSearchKbdKey(view);
  }
  function updateSearchDom(view) {
    if (!view || !view._el) return;
    var queryEl = view._el.querySelector('#searchQuery');
    if (queryEl) queryEl.innerHTML = S.searchQueryHtml(view, true);
    var previewEl = view._el.querySelector('#searchPreview');
    if (previewEl) previewEl.innerHTML = S.searchPreviewHtml(view);
    var input = searchInputEl(view);
    if (input && input.value !== view.query) input.value = view.query;
    updateSearchGridSelection(view);
  }
  function focusAndroidKeyboard(view) {
    var input = searchInputEl(view);
    if (!input) return;
    input.value = view.query || '';
    view.kbdActive = true;
    updateSearchKbdKey(view);
    try { input.focus(); input.setSelectionRange(input.value.length, input.value.length); } catch (e) {}
    api.showKeyboard();
  }
  function closeAndroidKeyboard(view) {
    var input = searchInputEl(view);
    if (input) {
      try { input.blur(); } catch (e) {}
      try { input.value = view ? (view.query || '') : input.value; } catch (e2) {}
    }
    if (view) { view.kbdActive = false; view._kbdBlurAt = Date.now(); updateSearchKbdKey(view); }
    api.hideKeyboard();
  }
  function toggleAndroidKeyboard(view) {
    if (view.kbdActive || (Date.now() - (view._kbdBlurAt || 0) < 400)) {
      closeAndroidKeyboard(view);
      api.haptic('tick'); Ipod.clicker.play('tick');
    } else {
      focusAndroidKeyboard(view);
      api.haptic('select'); Ipod.clicker.play('press');
    }
  }
  function handleSearchWheel(view, dir) {
    if (view.mode === 'grid') {
      var n = S.SEARCH_KEYS.length;
      var ni = (view.gridIndex + dir + n) % n;
      if (ni !== view.gridIndex) { view.gridIndex = ni; updateSearchGridSelection(view); }
      api.haptic('tick'); Ipod.clicker.play('tick');
      return;
    }
    if (view._rows && view._rows.length) {
      var nc = Ipod.clamp((view.cursor || 0) + dir, 0, view._rows.length - 1);
      if (nc !== view.cursor) { view.cursor = nc; updateListSelection(view); }
    }
    api.haptic('tick'); Ipod.clicker.play('tick');
  }
  function searchTypeKey(view, keyIndex) {
    var key = S.SEARCH_KEYS[keyIndex];
    if (!key) return;
    if (key.act === 'del') { handleSearchDelete(view); return; }
    if (key.act === 'kbd') { toggleAndroidKeyboard(view); return; }
    if (key.act === 'search') { api.haptic('select'); Ipod.clicker.play('press'); runSearch(view); return; }
    if ((view.query || '').length >= 40) { api.haptic('error'); return; }
    if (document.activeElement && document.activeElement.id === 'searchInput') {
      try { document.activeElement.blur(); } catch (e) {}
      view.kbdActive = false;
      api.hideKeyboard();
    }
    view.query = (view.query || '') + key.ch;
    view.gridIndex = keyIndex;
    api.haptic('select'); Ipod.clicker.play('press');
    updateSearchDom(view);
  }
  function handleSearchDelete(view) {
    if (!view.query) { api.haptic('tick'); Ipod.clicker.play('tick'); return; }
    view.query = view.query.slice(0, -1);
    api.haptic('select'); Ipod.clicker.play('press');
    updateSearchDom(view);
  }
  function handleSearchCenter(view) {
    if (view.mode === 'grid') { searchTypeKey(view, view.gridIndex); return; }
    if (view._rows && view._rows.length) { activateRow(view, view.cursor); return; }
    if (view.searchState && !view.searchState.loading) { runSearch(view); return; }
    api.haptic('tick'); Ipod.clicker.play('press');
  }
  function isCurrentSearch(view, seq) {
    return view.searchState && view.searchState.seq === seq;
  }
  function runSearch(view) {
    if (document.activeElement && document.activeElement.id === 'searchInput') closeAndroidKeyboard(view);
    else if (view.kbdActive) closeAndroidKeyboard(view);
    var query = (view.query || '').trim();
    if (!query) { api.haptic('error'); return; }
    view.mode = 'results';
    view.cursor = 0; view.scroll = 0;
    var local = S.localSearch(query);
    var seq = (view.searchState.seq || 0) + 1;
    view.searchState = { loading: true, error: null, ranFor: query, seq: seq };
    view.results = local;
    api.haptic('select'); Ipod.clicker.play('press');
    rerenderCurrent('none');
    if (!st.connected) {
      view.searchState.loading = false;
      view.searchState.error = 'Not connected to YouTube Music.';
      if (isCurrentSearch(view, seq) && currentView() === view) rerenderCurrent('none');
      return;
    }
    api.searchRemote(query, function (err, remote) {
      if (!isCurrentSearch(view, seq)) return;
      view.searchState.loading = false;
      if (err) {
        view.searchState.error = err.message || 'Search failed.';
        if (err.status === 0 || err.status === 401 || err.status === 403) {
          api.handleCallError(err, 'search');
          return;
        }
      } else {
        var seen = {}, merged = [];
        local.concat(remote || []).forEach(function (s) { if (s && s.id && !seen[s.id]) { seen[s.id] = 1; merged.push(s); } });
        view.results = merged;
        view.cursor = Ipod.clamp(view.cursor || 0, 0, Math.max(0, merged.length - 1));
      }
      if (currentView() === view && view.mode === 'results') rerenderCurrent('none');
    });
  }

  /* ================= COVER FLOW HANDLERS ================= */
  function handleCoverFlowWheel(view, dir) {
    var albums = st.library.albums || [];
    if (!albums.length) { api.haptic('tick'); Ipod.clicker.play('tick'); return; }
    if (view.cfFlipped) {
      var al = albums[Ipod.clamp(view.cursor || 0, 0, albums.length - 1)];
      var n = al.songs.length || 1;
      var nc = Ipod.clamp((view.cfSongCursor || 0) + dir, 0, n - 1);
      if (nc !== view.cfSongCursor) { view.cfSongCursor = nc; player.updateCoverFlowCardRows(view); }
    } else {
      var nc2 = Ipod.clamp((view.cursor || 0) + dir, 0, albums.length - 1);
      if (nc2 !== view.cursor) {
        view.cursor = nc2; view.cfSongCursor = 0; view.cfSongScroll = 0;
        player.updateCoverFlow(view);
      }
    }
    api.haptic('tick'); Ipod.clicker.play('tick');
  }
  function handleCoverFlowCenter(view) {
    var albums = st.library.albums || [];
    if (!albums.length) { api.haptic('tick'); Ipod.clicker.play('tick'); return; }
    if (!view.cfFlipped) {
      view.cfFlipped = true; view.cfSongCursor = 0; view.cfSongScroll = 0;
      api.haptic('select'); Ipod.clicker.play('press');
      player.showCoverFlowCard(view);
      return;
    }
    var al = albums[Ipod.clamp(view.cursor || 0, 0, albums.length - 1)];
    var idx = Ipod.clamp(view.cfSongCursor || 0, 0, Math.max(0, al.songs.length - 1));
    if (!S.needsConnection()) return;
    view.cfFlipped = false;
    api.haptic('select'); Ipod.clicker.play('press');
    player.showCoverFlowCard(view);
    S.playAlbumFrom(al, idx);
  }

  /* ================= CLOCKS / STOPWATCH / NOTES ================= */
  var WD = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var MO = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function updateClocksDom() {
    var hEl = $('clockHour');
    if (!hEl) return;
    var now = new Date();
    var ms = now.getMilliseconds();
    var s = now.getSeconds() + ms / 1000;
    var m = now.getMinutes() + s / 60;
    var h = (now.getHours() % 12) + m / 60;
    var set = function (el, deg) { if (el) { el.style.webkitTransform = 'rotate(' + deg + 'deg)'; el.style.transform = 'rotate(' + deg + 'deg)'; } };
    set(hEl, h * 30); set($('clockMinute'), m * 6); set($('clockSecond'), s * 6);
    var d = $('clockDigital'); if (d) d.textContent = pad2(now.getHours()) + ':' + pad2(now.getMinutes());
    var dt = $('clockDate');
    if (dt) dt.textContent = (WD[now.getDay()] + ', ' + MO[now.getMonth()] + ' ' + now.getDate()).toUpperCase();
  }
  function swElapsed() {
    var sw = st.stopwatch;
    return sw.elapsed + (sw.running ? (Date.now() - sw.startedAt) : 0);
  }
  function stopwatchToggle() {
    var sw = st.stopwatch;
    if (sw.running) { sw.elapsed = swElapsed(); sw.running = false; }
    else { sw.startedAt = Date.now(); sw.running = true; }
    api.haptic('select'); Ipod.clicker.play('press');
    updateStopwatchDom();
  }
  function stopwatchReset() {
    var sw = st.stopwatch;
    sw.running = false; sw.elapsed = 0; sw.nextLap = 1; sw.laps = [];
    updateStopwatchDom();
  }
  function stopwatchLap() {
    var sw = st.stopwatch;
    if (!sw.running) return;
    sw.laps.unshift({ n: sw.nextLap++, t: swElapsed() });
    if (sw.laps.length > 40) sw.laps.pop();
    api.haptic('select'); Ipod.clicker.play('press');
    updateStopwatchDom();
  }
  function handleStopwatchWheel(dir) {
    var sw = st.stopwatch;
    if (sw.running) { stopwatchLap(); return; }
    if (swElapsed() > 0) {
      stopwatchReset();
      api.haptic('select'); Ipod.clicker.play('press');
    } else { api.haptic('tick'); Ipod.clicker.play('tick'); }
  }
  function updateStopwatchDom() {
    var t = $('swTime');
    if (!t) return;
    var sw = st.stopwatch;
    var str = Ipod.fmtStopwatch(swElapsed());
    var dot = str.lastIndexOf('.');
    t.innerHTML = escTime(str.slice(0, dot)) + '<span class="cs">' + escTime(str.slice(dot)) + '</span>';
    var s = $('swState');
    if (s) s.textContent = sw.running ? 'Running' : (sw.elapsed > 0 ? 'Paused' : 'Stopped');
    var laps = $('swLaps');
    if (laps) {
      var out = '';
      if (!sw.laps.length) {
        out = '<div class="sw-lap" style="border-bottom:0"><span class="lbl">No laps recorded</span></div>';
      } else {
        for (var i = 0; i < Math.min(3, sw.laps.length); i++) {
          out += '<div class="sw-lap"><span class="lbl">Lap ' + sw.laps[i].n + '</span><span>' + Ipod.fmtStopwatch(sw.laps[i].t) + '</span></div>';
        }
      }
      laps.innerHTML = out;
    }
    var hint = $('swHint');
    if (hint) hint.textContent = sw.running ? 'Center: Stop  ·  Wheel: Lap' : (swElapsed() > 0 ? 'Center: Start  ·  Wheel: Reset' : 'Center: Start');
  }
  function escTime(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'); }

  /* ================= PERIODIC UI TICK ================= */
  function uiTick() {
    var v = currentView();
    if (!v) return;
    if (v.name === 'nowPlaying') player.tickNowPlaying(v);
    if (v.name === 'clocks') updateClocksDom();
    if (v.name === 'stopwatch' || st.stopwatch.running) updateStopwatchDom();
  }

  /* ================= API / PLAYBACK EVENTS ================= */
  var LIB_VIEWS = { coverflow: 1, playlists: 1, playlist: 1, artists: 1, artist: 1, albums: 1, album: 1, songs: 1, settingsAbout: 1 };
  Ipod.onLibraryUpdated = function () {
    var v = currentView();
    if (!v) return;
    if (st.modal) return;
    if (LIB_VIEWS[v.name]) {
      if (v.name === 'coverflow') {
        var albums = st.library.albums || [];
        v.cursor = Ipod.clamp(v.cursor || 0, 0, Math.max(0, albums.length - 1));
        v.cfSongCursor = 0; v.cfSongScroll = 0;
        if (v.cfFlipped) v.cfFlipped = false;
      }
      rerenderCurrent('none');
    } else if (v.name === 'main' || v.name === 'music') {
      v._panePool = panePool();
      if ((v._paneIdx || 0) >= v._panePool.length) v._paneIdx = 0;
    }
  };
  Ipod.onPlaybackUpdate = function (trackChanged) {
    ui.updateStatusBars();
    var v = currentView();
    if (!v) return;
    if (v.name === 'nowPlaying') {
      if (!st.playback.active) {
        if (v._npActive !== false) rerenderCurrent('none');
        return;
      }
      if (v._npActive === false || trackChanged) { rerenderCurrent('none'); return; }
      player.updateNowPlayingDom(v, false);
      return;
    }
    if (v.name === 'coverflow') {
      if (v.cfFlipped && trackChanged) player.updateCoverFlowCardRows(v);
      return;
    }
    var PLAY_MARK_VIEWS = { playlists: 1, playlist: 1, artist: 1, album: 1, songs: 1 };
    if (trackChanged && !st.modal) {
      if (PLAY_MARK_VIEWS[v.name] || (v.name === 'search' && v.mode === 'results')) rerenderCurrent('none');
    }
  };
  Ipod.onPlaybackStarted = function () {};
  Ipod.onConnectionLost = function (err) {
    ui.closeModal();
    if (!st.library.loaded) api.loadCache();
    st.offlineMode = false;
    replaceRoot(createView('connection'), 'push');
    api.haptic('error');
    ui.openModal({
      title: 'Connection Lost', text: (err && err.message) || 'YouTube Music is not reachable.', buttons: [{ label: 'OK' }], cancelable: true
    });
  };
  Ipod.onApiError = function (err, context) {
    if (st.modal) return;
    api.haptic('error');
    ui.openModal({ title: 'Music Engine', text: (err && err.message) || 'The operation failed.', buttons: [{ label: 'OK' }] });
  };

  /* ================= CONFIRM RESET ================= */
  app.confirmResetSettings = function (view) {
    ui.openModal({
      title: 'Reset Settings',
      text: 'Reset Clicker, Wheel Haptics, Shuffle, Brightness and Main Menu to their defaults?\n\nYour library cache and song ratings are kept.',
      cursor: 0,
      buttons: [
        { label: 'Cancel' },
        {
          label: 'Reset', style: 'danger', action: function () {
            Ipod.resetPrefs();
            ui.applyBrightness(); ui.updateStatusBars();
            api.haptic('select'); Ipod.clicker.play('press');
            if (currentView() === view) { view.cursor = 0; updateRowsDom(view); }
            if (currentView() && currentView().name === 'settingsAbout') rerenderCurrent('none');
          }
        }
      ]
    });
  };

  /* ================= EVENTS ================= */
  function closestData(el, attr) {
    while (el && el.getAttribute) {
      var v = el.getAttribute(attr);
      if (v !== null && v !== undefined) return v;
      el = el.parentNode;
    }
    return null;
  }
  function bindEvents() {
    window.addEventListener('resize', ui.fitStage, false);
    window.addEventListener('orientationchange', function () { setTimeout(ui.fitStage, 60); }, false);
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) { ui.fitStage(); api.refreshNativeState(); if (st.connected) api.pollNow(); }
    }, false);

    $('pageHost').addEventListener('click', function (e) {
      var view = currentView();
      if (!view || !view._interactive || st.modal) return;
      var t = e.target;
      var act = closestData(t, 'data-act');
      if (act) { handleDataAct(view, act); return; }
      var fi = closestData(t, 'data-form-index');
      if (fi !== null) {
        var idx = parseInt(fi, 10);
        if (view._actions && view._actions[idx]) {
          view.cursor = idx; updateFormSelection(view);
          activateFormAction(view);
        }
        return;
      }
      var ki = closestData(t, 'data-key-index');
      if (ki !== null && view.name === 'search' && view.mode === 'grid') {
        view.gridIndex = parseInt(ki, 10);
        searchTypeKey(view, view.gridIndex);
        return;
      }
      var ri = closestData(t, 'data-index');
      if (ri !== null) {
        var ridx = parseInt(ri, 10);
        if (view._rows && view._rows[ridx]) {
          view.cursor = ridx;
          if (view.name === 'search') { /* results row */ }
          updateListSelection(view);
          activateRow(view, ridx);
        }
        return;
      }
    }, false);

    $('pageHost').addEventListener('input', function (e) {
      var t = e.target;
      if (!t || t.id !== 'searchInput') return;
      var view = currentView();
      if (!view || view.name !== 'search' || view.mode !== 'grid') return;
      var val = String(t.value || '');
      if (val.length > 40) { val = val.slice(0, 40); t.value = val; }
      view.query = val;
      updateSearchDom(view);
    }, false);
    $('pageHost').addEventListener('focusin', function (e) {
      var t = e.target;
      if (!t || t.id !== 'searchInput') return;
      var view = currentView();
      if (!view || view.name !== 'search' || view.mode !== 'grid') return;
      view.kbdActive = true; view._kbdBlurAt = 0;
      updateSearchKbdKey(view);
      api.showKeyboard();
    }, false);
    $('pageHost').addEventListener('focusout', function (e) {
      var t = e.target;
      if (!t || t.id !== 'searchInput') return;
      var view = currentView();
      if (view && view.name === 'search') {
        view.kbdActive = false; view._kbdBlurAt = Date.now();
        updateSearchKbdKey(view);
      }
      api.hideKeyboard();
    }, false);

    $('modalHost').addEventListener('click', function (e) {
      if (e.target && e.target.className === 'modal-backdrop') {
        if (st.modal && st.modal.cancelable) { api.haptic('tick'); ui.modalCancel(); }
      }
    }, false);

    document.addEventListener('keydown', function (e) {
      var view = currentView();
      var key = e.key || '';
      var tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
      var typing = (tag === 'input' || tag === 'textarea');
      if (st.modal) {
        if (key === 'ArrowUp' || key === 'ArrowDown') {
          e.preventDefault(); ui.modalMove(key === 'ArrowUp' ? -1 : 1);
        } else if (key === 'Enter' || key === ' ') {
          e.preventDefault(); api.haptic('select'); Ipod.clicker.play('press'); ui.modalActivate();
        } else if (key === 'Escape') {
          e.preventDefault(); ui.modalCancel();
        }
        return;
      }
      if (typing) {
        if (key === 'Escape') { e.preventDefault(); try { e.target.blur(); } catch (err) {} return; }
        if (tag === 'input' && e.target.id === 'searchInput' && view && view.name === 'search' && view.mode === 'grid') {
          if (key === 'Enter') {
            e.preventDefault();
            view.query = String(e.target.value || '').slice(0, 40);
            closeAndroidKeyboard(view);
            runSearch(view);
          }
          return;
        }
        if (key === 'Enter' && tag === 'input' && view && (view.name === 'setup' || view.name === 'token' || view.name === 'settingsMetrolist')) {
          e.preventDefault();
          try { e.target.blur(); } catch (err2) {}
          S.submitConnectForm(view, view.name === 'setup');
          return;
        }
        return;
      }
      if (!view) return;
      if (key === 'ArrowUp') { e.preventDefault(); onWheelStep(-1); }
      else if (key === 'ArrowDown') { e.preventDefault(); onWheelStep(1); }
      else if (key === 'ArrowLeft') { e.preventDefault(); onRingButton('prev'); }
      else if (key === 'ArrowRight') { e.preventDefault(); onRingButton('next'); }
      else if (key === 'Enter' || key === 'c' || key === 'C') { e.preventDefault(); onCenterPress(); }
      else if (key === 'Backspace' || key === 'Escape' || key === 'm' || key === 'M') { e.preventDefault(); onRingButton('menu'); }
      else if (key === ' ' || key === 'p' || key === 'P') { e.preventDefault(); onRingButton('play'); }
      else if (key === 'Home' || key === 'h' || key === 'H') {
        e.preventDefault(); api.haptic('press'); Ipod.clicker.play('press'); onMenuLongPress();
      }
    }, false);
  }

  /* ================= PUBLIC HELPERS ================= */
  app.navigate = navigate;
  app.back = back;
  app.currentView = currentView;
  app.onWheelStep = onWheelStep;
  app.onCenterPress = onCenterPress;
  app.onRingButton = onRingButton;
  app.onMenuLongPress = onMenuLongPress;
  app.updateRowsDom = updateRowsDom;
  app.rerenderCurrent = rerenderCurrent;
  app.enterMain = enterMain;
  app.enterOffline = enterOffline;
  app.startConnecting = startConnecting;
  app.confirmResetSettings = app.confirmResetSettings;
  app.searchTypeKey = function (index) { var v = currentView(); if (v && v.name === 'search' && v.mode === 'grid') searchTypeKey(v, index); };
  app.runSearch = function () { var v = currentView(); if (v && v.name === 'search') runSearch(v); };
  app.getState = function () { return { nav: nav, st: st }; };

  app.onNativeReady = function () { api.refreshNativeState(); };

  window.iPodApp = {
    onHardwareBack: function () {
      api.haptic('tick'); Ipod.clicker.play('tick');
      back();
      return true;
    },
    onHomePressed: function () {
      if (st.modal) ui.closeModal();
      if (nav.length > 1) goRoot();
    },
    onResume: function () {
      ui.fitStage();
      api.refreshNativeState();
      if (st.connected) api.pollNow();
      api.refreshAccount(function () {
        var v = currentView();
        if (v && (v.name === 'account' || v.name === 'settings') && !st.modal) rerenderCurrent('none');
      });
    },
    onPause: function () {},
    onAccountChanged: function () { api.handleAccountChanged(); },
    onNativePermission: function (kind, granted) { api.onNativePermission(kind, granted); }
  };
  window.__iPodNativeReady = function () {
    if (Ipod.app && Ipod.app.onNativeReady) Ipod.app.onNativeReady();
  };

  app.init = function () {
    Ipod.loadPrefs();
    ui.fitStage();
    ui.applyBrightness();
    Ipod.wheel.init();
    bindEvents();
    ui.updateStatusBars();
    api.refreshAccount();
    bootUp();
    uiTimer = setInterval(uiTick, 350);
    batteryTimer = setInterval(function () {
      api.refreshNativeState();
      var v = currentView();
      if (v && v.name === 'nowPlaying') player.updateNowPlayingDom(v, false);
    }, 20000);
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', app.init, false);
  else app.init();
})();
