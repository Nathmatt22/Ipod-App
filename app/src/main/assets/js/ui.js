/* ===== Shared UI rendering: pages, rows, split-pane art, modals, status bars ===== */
(function () {
  'use strict';
  var Ipod = window.Ipod, st = Ipod.state, api = Ipod.api, art = Ipod.art, icons = Ipod.icons;
  var ui = Ipod.ui = {};
  var $ = Ipod.$, esc = Ipod.esc;

  /* ---------- Full-screen layout and brightness ---------- */
  ui.fitStage = function () {
    var screenEl = $('screen'), lcd = $('lcd'), wheel = $('wheel'), face = $('wheelFace');
    if (!screenEl || !lcd || !wheel || !face) return;
    var w = window.innerWidth || document.documentElement.clientWidth || 360;
    var h = window.innerHeight || document.documentElement.clientHeight || 640;
    var wide = (w > h && w >= 600);
    var scale, lcdW, lcdH, d, wx, wy;
    if (!wide) {
      // Portrait: the LCD sits inside a small bezel margin, the wheel sits in the rest of the screen.
      var mx = Math.round(w * 0.052);
      var topPad = Math.round(Math.max(10, Math.min(h * 0.024, w * 0.05)));
      lcdW = Math.floor(w - mx * 2);
      scale = lcdW / 320;
      lcdH = 240 * scale;
      var avail = h - topPad - lcdH;
      d = Math.floor(Math.min(lcdW * 0.86, avail * 0.75));
      if (d < 90) d = Math.max(70, Math.floor(Math.min(lcdW * 0.9, avail * 0.86)));
      wx = Math.round((w - d) / 2);
      wy = Math.round(topPad + lcdH + (avail - d) / 2);
      screenEl.style.left = Math.round((w - lcdW) / 2) + 'px';
      screenEl.style.top = topPad + 'px';
      screenEl.style.width = lcdW + 'px';
      screenEl.style.height = Math.floor(lcdH) + 'px';
    } else {
      // Wide window (desktop preview): LCD on the left, wheel on the right, both slightly reduced.
      var pad = Math.max(12, Math.round(h * 0.045));
      d = Math.floor(Math.min(h - pad * 2, w * 0.42) * 0.9);
      var areaW = w - d - pad * 3;
      scale = Math.min(areaW / 320, (h - pad * 2) / 240) * 0.9;
      lcdW = 320 * scale;
      lcdH = 240 * scale;
      wx = w - pad - d;
      wy = Math.round((h - d) / 2);
      screenEl.style.left = Math.round(pad + Math.max(0, (areaW - lcdW) / 2)) + 'px';
      screenEl.style.top = Math.round((h - lcdH) / 2) + 'px';
      screenEl.style.width = Math.floor(lcdW) + 'px';
      screenEl.style.height = Math.floor(lcdH) + 'px';
    }
    var tr = 'scale(' + scale + ')';
    lcd.style.webkitTransform = tr;
    lcd.style.transform = tr;
    wheel.style.left = wx + 'px';
    wheel.style.top = wy + 'px';
    wheel.style.width = d + 'px';
    wheel.style.height = d + 'px';
    var ftr = 'scale(' + (d / 292) + ')';
    face.style.webkitTransform = ftr;
    face.style.transform = ftr;
  };
  ui.applyBrightness = function () {
    var dim = $('dim');
    if (!dim) return;
    var b = (st.prefs && st.prefs.brightness) || 100;
    dim.style.opacity = String((100 - b) / 100 * 0.62);
  };

  /* ---------- Status bar ---------- */
  ui.statusbarHtml = function (title) {
    return '<div class="statusbar"><span class="sb-title">' + esc(title) + '</span>' +
      '<span class="sb-right"><span class="sb-play" style="display:none"></span>' +
      '<span class="sb-bat"><span class="sb-bat-fill"></span><span class="sb-bolt">' + icons.bolt + '</span></span></span></div>';
  };
  ui.updateStatusBars = function () {
    var bars = document.querySelectorAll('.statusbar');
    if (!bars.length) return;
    var active = !!(st.connected && st.playback.active);
    var playHtml = active ? (st.playback.isPlaying ? icons.play : icons.pause) : '';
    var bat = (st.native && st.native.battery) || { percent: 100, charging: false };
    for (var i = 0; i < bars.length; i++) {
      var bar = bars[i];
      var play = bar.querySelector('.sb-play');
      if (play) {
        if (active) { play.innerHTML = playHtml; play.style.display = 'inline-block'; }
        else { play.innerHTML = ''; play.style.display = 'none'; }
      }
      var batEl = bar.querySelector('.sb-bat');
      if (batEl) {
        var fill = batEl.querySelector('.sb-bat-fill');
        var pct = Ipod.clamp(Number(bat.percent) || 0, 0, 100);
        if (fill) fill.style.width = Math.max(8, pct) + '%';
        Ipod.removeClass(batEl, 'low'); Ipod.removeClass(batEl, 'charging');
        if (bat.charging) Ipod.addClass(batEl, 'charging');
        else if (pct <= 20) Ipod.addClass(batEl, 'low');
      }
    }
  };

  /* ---------- Page transitions ---------- */
  var transitionSeq = 0;
  ui.presentPage = function (html, cls, direction, interactive) {
    var host = $('pageHost');
    var oldPages = host.querySelectorAll('.page.current');
    var oldPage = oldPages.length ? oldPages[0] : null;
    // Any leftover current markers are cleared immediately.
    for (var i = 1; i < oldPages.length; i++) Ipod.removeClass(oldPages[i], 'current');
    var page = document.createElement('div');
    page.className = 'page current ' + (cls || '') + (interactive ? ' interactive' : '');
    page.innerHTML = html;
    var seq = ++transitionSeq;
    if (!oldPage || !direction || direction === 'none') {
      host.innerHTML = '';
      host.appendChild(page);
    } else if (direction === 'push') {
      Ipod.removeClass(oldPage, 'current');
      Ipod.addClass(oldPage, 'under-left');
      Ipod.addClass(page, 'slide-in');
      host.appendChild(page);
      setTimeout(function () {
        if (oldPage.parentNode === host) host.removeChild(oldPage);
      }, 270);
    } else { // pop
      Ipod.removeClass(oldPage, 'current');
      Ipod.addClass(oldPage, 'slide-out');
      host.insertBefore(page, oldPage);
      setTimeout(function () {
        if (oldPage.parentNode === host) host.removeChild(oldPage);
      }, 250);
    }
    return page;
  };

  /* ---------- Rows ---------- */
  function noteSvg() {
    return '<svg viewBox="0 0 24 24" aria-hidden="true" style="fill:#fff"><path d="M19.6 2.4L8.7 5.9v10.6c-.6-.3-1.3-.5-2-.5-2 0-3.7 1.2-3.7 2.8s1.7 2.8 3.7 2.8 3.7-1.2 3.7-2.8V8.3l7.4-2.3v7.6c-.6-.3-1.3-.5-2-.5-2 0-3.7 1.2-3.7 2.8s1.7 2.8 3.7 2.8 3.7-1.2 3.7-2.8V2.4h-.2z"/></svg>';
  }
  var playMarkSvg = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.2 1.1v9.8L11 6z"/></svg>';
  ui.noteSvg = noteSvg;

  ui.rowHtml = function (item, index, selected) {
    var cls = 'row';
    if (selected) cls += ' selected';
    var html;
    if (item.type === 'song') {
      cls += ' song-row' + (item.playing ? ' playing' : '') + (item.disabled ? ' disabled' : '');
      html = '<div class="' + cls + '" data-index="' + index + '">' +
        '<div class="song-title">' + esc(item.label) + '</div>' +
        '<div class="song-sub">' + esc(item.sub || '') + '</div>' +
        '<span class="play-mark">' + playMarkSvg + '</span></div>';
      return html;
    }
    if (item.type === 'result') {
      cls += ' result-row' + (item.playing ? ' playing' : '');
      html = '<div class="' + cls + '" data-index="' + index + '">' +
        '<div class="rr-title">' + esc(item.label) + '</div>' +
        '<div class="rr-sub">' + esc(item.sub || '') + '</div>' +
        '<span class="play-mark">' + playMarkSvg + '</span></div>';
      return html;
    }
    if (item.type === 'event') {
      cls += ' song-row event-row' + (item.disabled ? ' disabled' : '');
      html = '<div class="' + cls + '" data-index="' + index + '">' +
        '<div class="song-title">' + esc(item.label) + '</div>' +
        '<div class="song-sub">' + esc(item.sub || '') + '</div></div>';
      return html;
    }
    if (item.type === 'album') {
      cls += ' cover-row' + (item.playing ? ' playing' : '');
      var src = item.artSrc || art.fallbackFor(item.seed || item.label);
      var fb = item.artFallback || art.fallbackFor(item.seed || item.label);
      html = '<div class="' + cls + '" data-index="' + index + '">' +
        '<div class="art-thumb"><img src="' + esc(src) + '" data-fb="' + esc(fb) + '" onerror="iPodImgFail(this)" alt=""><div class="ph">' + noteSvg() + '</div></div>' +
        '<div class="cr-text"><div class="cr-title">' + esc(item.label) + '</div><div class="cr-sub">' + esc(item.sub || '') + '</div></div>' +
        (item.playing ? '<span class="play-mark">' + playMarkSvg + '</span>' : '') +
        (item.chevron === false ? '' : '<span class="chev"></span>') + '</div>';
      return html;
    }
    if (item.value !== undefined) cls += ' value-row';
    if (item.checked !== undefined) cls += ' check-row';
    if (item.disabled) cls += ' disabled';
    html = '<div class="' + cls + '" data-index="' + index + '">' +
      '<span class="row-label">' + esc(item.label) + '</span>';
    if (item.value !== undefined) html += '<span class="row-value">' + esc(item.value) + '</span>';
    if (item.checked !== undefined) html += '<span class="check' + (item.checked ? ' show' : '') + '">' + icons.check + '</span>';
    if (item.chevron !== false && item.value === undefined && item.checked === undefined) html += '<span class="chev"></span>';
    html += '</div>';
    return html;
  };

  ui.rowsHtml = function (items, cursor) {
    var out = [];
    for (var i = 0; i < items.length; i++) out.push(ui.rowHtml(items[i], i, i === cursor));
    return out.join('');
  };

  ui.emptyHtml = function (title, note) {
    return '<div class="empty-state"><div class="empty-inner"><div class="empty-title">' + esc(title) + '</div>' +
      (note ? '<div class="empty-note">' + esc(note) + '</div>' : '') + '</div></div>';
  };
  ui.loadingHtml = function (text) {
    return '<div class="empty-state"><div class="empty-inner"><div class="loading-title">' + esc(text || 'Loading…') + '</div>' +
      '<div class="loading-bar"><i></i></div></div></div>';
  };

  ui.scrollbarHtml = function () {
    return '<div class="list-scrollbar"><i></i></div>';
  };

  /* ---------- Split-pane artwork ---------- */
  var paneToken = 0, paneFlip = false;
  ui.paneSetArt = function (url, fallback, animate, paneEl) {
    var pane = paneEl || $('paneArt');
    if (!pane) return;
    var layers = pane.querySelectorAll('.pane-art-layer');
    var fbEl = pane.querySelector('.pane-fallback');
    if (layers.length < 2) return;
    var curIdx = pane.getAttribute('data-cur') === 'b' ? 1 : 0;
    var cur = layers[curIdx], next = layers[1 - curIdx];
    var token = ++paneToken;
    function showFallback() {
      if (token !== paneToken) return;
      if (fbEl) fbEl.style.display = 'block';
      for (var i = 0; i < layers.length; i++) Ipod.removeClass(layers[i], 'show');
      pane.setAttribute('data-url', '');
    }
    function apply(u) {
      if (token !== paneToken) return;
      var current = layers[pane.getAttribute('data-cur') === 'b' ? 1 : 0];
      if (current && current.getAttribute('data-url') === u && Ipod.hasClass(current, 'show')) {
        if (fbEl) fbEl.style.display = 'none';
        return;
      }
      if (fbEl) fbEl.style.display = 'none';
      paneFlip = !paneFlip;
      next.className = 'pane-art-layer kb-' + (paneFlip ? 'a' : 'b');
      next.style.backgroundImage = 'url("' + u.replace(/"/g, '%22') + '")';
      next.setAttribute('data-url', u);
      // restart Ken Burns animation
      next.style.webkitAnimation = 'none'; next.style.animation = 'none';
      /* jshint expr:true */
      next.offsetHeight;
      next.style.webkitAnimation = ''; next.style.animation = '';
      if (animate === false) {
        next.className = 'pane-art-layer show';
        if (current) Ipod.removeClass(current, 'show');
      } else {
        setTimeout(function () {
          if (token !== paneToken) return;
          Ipod.addClass(next, 'show');
          Ipod.removeClass(current, 'show');
        }, 30);
      }
      pane.setAttribute('data-cur', (1 - curIdx) === 1 ? 'b' : 'a');
      pane.setAttribute('data-url', u);
    }
    if (!url) {
      if (fallback) {
        var fimg = new Image();
        fimg.onload = function () { apply(fallback); };
        fimg.onerror = function () { showFallback(); };
        fimg.src = fallback;
      } else showFallback();
      return;
    }
    var img = new Image();
    img.onload = function () { apply(url); };
    img.onerror = function () {
      if (fallback && fallback !== url) {
        var img2 = new Image();
        img2.onload = function () { apply(fallback); };
        img2.onerror = function () { showFallback(); };
        img2.src = fallback;
      } else {
        showFallback();
      }
    };
    img.src = url;
  };

  /* ---------- Modal dialogs ---------- */
  ui.openModal = function (opts) {
    opts = opts || {};
    var buttons = opts.buttons && opts.buttons.length ? opts.buttons : [{ label: 'OK' }];
    st.modal = {
      title: opts.title || 'iPod',
      text: opts.text || '',
      buttons: buttons,
      cursor: opts.cursor || 0,
      cancelable: opts.cancelable !== false
    };
    if (st.modal.cursor >= buttons.length) st.modal.cursor = 0;
    ui.renderModal();
  };
  ui.renderModal = function () {
    var host = $('modalHost');
    if (!st.modal) { host.innerHTML = ''; Ipod.removeClass(host, 'open'); return; }
    var m = st.modal;
    var btns = [];
    for (var i = 0; i < m.buttons.length; i++) {
      var b = m.buttons[i];
      btns.push('<div class="modal-btn' + (i === m.cursor ? ' selected' : '') + (b.style === 'danger' ? ' danger' : '') + '" data-modal-index="' + i + '">' + esc(b.label) + '</div>');
    }
    host.innerHTML = '<div class="modal-backdrop"></div><div class="modal-card">' +
      '<div class="modal-title">' + esc(m.title) + '</div>' +
      '<div class="modal-body">' + esc(m.text) + '</div>' +
      '<div class="modal-buttons">' + btns.join('') + '</div></div>';
    Ipod.addClass(host, 'open');
  };
  ui.updateModalSelection = function () {
    if (!st.modal) return;
    var btns = document.querySelectorAll('#modalHost .modal-btn');
    for (var i = 0; i < btns.length; i++) {
      if (i === st.modal.cursor) Ipod.addClass(btns[i], 'selected');
      else Ipod.removeClass(btns[i], 'selected');
    }
  };
  ui.modalMove = function (delta) {
    if (!st.modal) return;
    var n = st.modal.buttons.length;
    var c = Ipod.clamp(st.modal.cursor + delta, 0, n - 1);
    if (c !== st.modal.cursor) {
      st.modal.cursor = c;
      ui.updateModalSelection();
      api.haptic('tick'); Ipod.clicker.play('tick');
    }
  };
  ui.closeModal = function () {
    st.modal = null;
    ui.renderModal();
  };
  ui.modalActivate = function (index) {
    if (!st.modal) return;
    var m = st.modal;
    var idx = (typeof index === 'number') ? index : m.cursor;
    var b = m.buttons[idx];
    if (!b) return;
    st.modal = null;
    ui.renderModal();
    if (typeof b.action === 'function') {
      try { b.action(); } catch (e) {}
    }
  };
  ui.modalCancel = function () {
    if (!st.modal) return false;
    if (st.modal.cancelable) { ui.closeModal(); return true; }
    return false;
  };
  ui.alert = function (title, text, label) {
    ui.openModal({ title: title, text: text, buttons: [{ label: label || 'OK' }], cancelable: true });
  };

  // Clicking modal buttons is allowed as a convenience (the Click Wheel also works).
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.getAttribute) return;
    if (t.getAttribute('data-modal-index') !== null && st.modal) {
      ui.modalActivate(parseInt(t.getAttribute('data-modal-index'), 10));
    }
  }, false);

  /* ---------- Small shared pieces ---------- */
  ui.splitPageHtml = function (opts) {
    // opts: title, leftHtml, hasInfo(optional), paneUrl, paneFallback
    var fb = opts.paneFallback || 'img/cover-sunset.jpg';
    return '<div class="pane-right"><div class="pane-art" id="paneArt" data-cur="a">' +
      '<div class="pane-art-layer" data-url=""></div><div class="pane-art-layer" data-url=""></div>' +
      '<div class="pane-fallback">' + noteSvg() + '</div><div class="pane-vignette"></div></div></div>' +
      '<div class="pane-left"><div class="pane-left-clip">' + ui.statusbarHtml(opts.title) + (opts.leftHtml || '') + '</div></div>' +
      '<div class="split-shadow"></div>';
  };

  ui.paneArtHtml = function (fallback) {
    return '<div class="pane-art" id="paneArt" data-cur="a">' +
      '<div class="pane-art-layer" style="background-image:url(\'' + (fallback || 'img/cover-sunset.jpg') + '\');opacity:1" data-url="' + esc(fallback || 'img/cover-sunset.jpg') + '"></div>' +
      '<div class="pane-art-layer" data-url=""></div>' +
      '<div class="pane-fallback" style="display:none">' + noteSvg() + '</div><div class="pane-vignette"></div></div>';
  };
})();
