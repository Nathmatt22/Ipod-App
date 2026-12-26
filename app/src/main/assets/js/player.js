/* ===== Now Playing screen, tilted cover canvas and Cover Flow ===== */
(function () {
  'use strict';
  var Ipod = window.Ipod, st = Ipod.state, api = Ipod.api, ui = Ipod.ui, art = Ipod.art, icons = Ipod.icons, $ = Ipod.$;
  var esc = Ipod.esc;
  var player = Ipod.player = {};
  var artToken = 0;

  /* ================= NOW PLAYING ================= */
  function ratingOf(songId) {
    return (st.prefs && st.prefs.ratings && st.prefs.ratings[songId]) || 0;
  }
  function starsHtml(rating, cls) {
    var out = '';
    for (var i = 1; i <= 5; i++) out += icons.star.replace('<svg ', '<svg class="' + (i <= rating ? cls : '') + '" ');
    return out;
  }

  player.buildNowPlayingHtml = function (view) {
    var p = st.playback;
    var html = ui.statusbarHtml('Now Playing');
    if (!p.active || !p.song) {
      return html + '<div class="np-page"><div class="np-empty"><div class="inner">Not Playing' +
        '<div class="small">Choose a song in Music to start listening.</div></div></div></div>';
    }
    var s = p.song;
    var title = s.title || 'Unknown Title';
    var two = title.length > 22;
    var count = (p.queueIndex >= 0 && p.queueLength > 0) ? ((p.queueIndex + 1) + ' / ' + p.queueLength) : '';
    var mode = view.npMode || 0;
    var shuf = st.prefs.shuffle || 'off';
    html += '<div class="np-page">' +
      '<canvas class="np-canvas" id="npCanvas" width="640" height="410"></canvas>' +
      '<div class="np-art-fallback" id="npArtFallback"><img src="' + esc(art.forSong(s)) + '" data-fb="' + esc(art.fallbackFor(s.id)) + '" onerror="iPodImgFail(this)" alt=""></div>' +
      '<div class="np-mode" id="npMode"></div>' +
      '<div class="np-meta' + (two ? ' two-line' : '') + '" id="npMeta">' +
        '<div class="np-title" id="npTitle">' + esc(title) + '</div>' +
        '<div class="np-artist">' + esc(s.artists || 'Unknown Artist') + '</div>' +
        '<div class="np-album">' + esc(s.album || '') + '</div>' +
        '<div class="np-count">' + esc(count) + '</div>' +
        '<div class="np-rating-row" id="npRatingRow">' + starsHtml(ratingOf(s.id), 'on') + '</div>' +
      '</div>' +
      '<div class="np-bottom" id="npBottom">' +
        '<div class="np-strip np-progress" id="npProgressStrip">' +
          '<div class="np-bar"><div class="np-fill" id="npFill"></div></div>' +
          '<div class="np-bar-refl" id="npBarRefl"></div>' +
          '<span class="np-time elapsed" id="npElapsed">0:00</span>' +
          '<span class="np-time remain" id="npRemain">-0:00</span>' +
        '</div>' +
        '<div class="np-strip np-volume" id="npVolumeStrip">' +
          '<span class="np-vol-icon small">' + icons.speakerQuiet + '</span>' +
          '<div class="np-bar"><div class="np-fill" id="npVolFill"></div></div>' +
          '<span class="np-vol-icon large">' + icons.speakerLoud + '</span>' +
          '<span class="np-vol-pct" id="npVolPct">50%</span>' +
        '</div>' +
        '<div class="np-strip np-shuffle" id="npShuffleStrip">' +
          '<span class="np-shuffle-icon">' + icons.shuffle + '</span>' +
          '<div class="np-shuf-labels" id="npShufLabels"><span data-shuf="off">Off</span><span data-shuf="songs">Songs</span><span data-shuf="albums">Albums</span></div>' +
          '<div class="np-shuf-rail"><div class="np-shuf-thumb" id="npShufThumb"></div></div>' +
        '</div>' +
        '<div class="np-strip np-rating" id="npRatingStrip">' +
          '<div class="np-rating-strip" id="npRatingStars"></div>' +
          '<div class="np-rating-label" id="npRatingLabel">Turn the wheel to rate this song</div>' +
        '</div>' +
      '</div>' +
      '</div>';
    return html;
  };

  function drawPlaceholderOnCanvas() {
    var canvas = $('npCanvas');
    if (!canvas || !canvas.getContext) return;
    var ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 640, 410);
    try {
      var g = ctx.createLinearGradient(20, 70, 288, 338);
      g.addColorStop(0, '#565b64'); g.addColorStop(0.55, '#2e3239'); g.addColorStop(1, '#17191d');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(20, 70); ctx.lineTo(288, 88); ctx.lineTo(288, 318); ctx.lineTo(20, 338); ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.62)';
      ctx.beginPath();
      ctx.arc(148, 246, 24, 0, Math.PI * 2);
      ctx.arc(220, 236, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(166, 244); ctx.lineTo(166, 132); ctx.lineTo(238, 120); ctx.lineTo(238, 234); ctx.lineTo(224, 234); ctx.lineTo(224, 142); ctx.lineTo(180, 150); ctx.lineTo(180, 244); ctx.closePath();
      ctx.fill();
    } catch (e) {}
  }

  player.drawNowPlayingArt = function (url, fallback) {
    var canvas = $('npCanvas');
    if (!canvas || !canvas.getContext) return;
    var token = ++artToken;
    var ctx = canvas.getContext('2d');
    var W = 640, H = 410;

    function paint(img) {
      if (token !== artToken) return;
      var iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
      if (!iw || !ih) { drawFallbackDom(); return; }
      try {
        ctx.clearRect(0, 0, W, H);
        if (ctx.imageSmoothingEnabled !== undefined) ctx.imageSmoothingEnabled = true;
        try { if (ctx.imageSmoothingQuality) ctx.imageSmoothingQuality = 'high'; } catch (e) {}
        var s = Math.min(iw, ih);
        var sx0 = (iw - s) / 2, sy0 = (ih - s) / 2;
        var N = 134, dx0 = 20;
        var i, t, x, top, bottom, sxi, sw, rh, rtop;
        ctx.save();
        for (i = 0; i < N; i++) {
          t = i / (N - 1);
          top = (35 + 9 * t) * 2;
          bottom = (169 - 10 * t) * 2;
          x = dx0 + i * 2;
          sxi = sx0 + (i / N) * s;
          sw = Math.max(1, s / N);
          ctx.drawImage(img, sxi, sy0, sw, s, x, top, 2.14, bottom - top);
        }
        ctx.restore();
        // mirrored reflection, shorter towards the far edge
        ctx.save();
        for (i = 0; i < N; i++) {
          t = i / (N - 1);
          bottom = (169 - 10 * t) * 2;
          rtop = bottom + 4;
          rh = (38 - 10 * t) * 2;
          x = dx0 + i * 2;
          sxi = sx0 + (i / N) * s;
          sw = Math.max(1, s / N);
          ctx.save();
          ctx.translate(0, rtop + rh);
          ctx.scale(1, -1);
          ctx.drawImage(img, sxi, sy0, sw, s, x, 0, 2.14, rh);
          ctx.restore();
        }
        ctx.restore();
        // fade the reflection into the white display
        ctx.save();
        ctx.globalCompositeOperation = 'destination-out';
        var g = ctx.createLinearGradient(0, 338, 0, 410);
        g.addColorStop(0, 'rgba(0,0,0,0)');
        g.addColorStop(0.42, 'rgba(0,0,0,0.52)');
        g.addColorStop(1, 'rgba(0,0,0,1)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 338, W, H - 338);
        ctx.restore();
        var fb = $('npArtFallback');
        if (fb) fb.style.display = 'none';
        canvas.style.display = 'block';
      } catch (e) {
        drawFallbackDom();
      }
    }
    function drawFallbackDom() {
      if (token !== artToken) return;
      var cv = $('npCanvas'); if (cv) cv.style.display = 'none';
      var fb = $('npArtFallback');
      if (fb) {
        fb.style.display = 'block';
        var im = fb.querySelector('img');
        if (im) { im.setAttribute('data-fbTried', ''); im.removeAttribute('data-fbTried'); im.src = url || fallback || art.fallbacks[0]; im.setAttribute('data-fb', fallback || art.fallbacks[0]); }
      }
    }
    if (!url) { drawFallbackDom(); return; }
    var img = new Image();
    img.onload = function () { paint(img); };
    img.onerror = function () {
      if (token !== artToken) return;
      if (fallback && fallback !== url) {
        var img2 = new Image();
        img2.onload = function () { paint(img2); };
        img2.onerror = function () { if (token === artToken) drawPlaceholderOnCanvas(); };
        img2.src = fallback;
      } else {
        drawPlaceholderOnCanvas();
      }
    };
    img.src = url;
  };

  function setStripState(view) {
    var el = function (id) { return $(id); };
    var mode = view.npMode || 0;
    var now = Date.now();
    var showVol = mode === 0 && now < st.volumeHudUntil;
    var prog = el('npProgressStrip'), vol = el('npVolumeStrip'), shuf = el('npShuffleStrip'), rat = el('npRatingStrip');
    if (!prog) return;
    function state(node, active, leftOut) {
      if (!node) return;
      Ipod.removeClass(node, 'active');
      Ipod.removeClass(node, 'left-out');
      if (active) Ipod.addClass(node, 'active');
      else if (leftOut) Ipod.addClass(node, 'left-out');
    }
    state(prog, mode === 0 && !showVol, mode === 0 && showVol);
    state(vol, showVol, false);
    state(shuf, mode === 1, false);
    state(rat, mode === 2, false);
    view._volShown = showVol;
  }

  player.updateNowPlayingDom = function (view, forceArt) {
    var p = st.playback;
    if (!p.active || !p.song) return;
    var s = p.song;
    var titleEl = $('npTitle');
    if (!titleEl) return;
    // Artwork
    if (forceArt || view._npArtSong !== s.id) {
      view._npArtSong = s.id;
      player.drawNowPlayingArt(art.forSong(s), art.fallbackFor(s.id));
    }
    // Mode icon (shuffle mode indicator)
    var modeEl = $('npMode');
    if (modeEl) {
      modeEl.innerHTML = (st.prefs.shuffle && st.prefs.shuffle !== 'off') ? icons.shuffle : '';
    }
    // Rating stars in the metadata column
    var rating = ratingOf(s.id);
    var row = $('npRatingRow');
    if (row) row.innerHTML = rating > 0 ? starsHtml(rating, 'on') : '';
    // Progress
    var pos = api.nowPlayingInterpolated();
    var dur = p.duration || 0;
    var pct = dur > 0 ? Ipod.clamp(pos / dur * 100, 0, 100) : 0;
    var fill = $('npFill'), refl = $('npBarRefl');
    if (fill) fill.style.width = pct.toFixed(2) + '%';
    if (refl) refl.style.width = pct.toFixed(2) + '%';
    var elEl = $('npElapsed'), remEl = $('npRemain');
    if (elEl) elEl.textContent = Ipod.fmtTime(pos);
    if (remEl) remEl.textContent = Ipod.fmtRemain(pos, dur);
    // Volume strip
    var vol = (st.native && st.native.volume) || { percent: 50 };
    var vp = Ipod.clamp(Number(vol.percent) || 0, 0, 100);
    var vfill = $('npVolFill'); if (vfill) vfill.style.width = vp + '%';
    var vpct = $('npVolPct'); if (vpct) vpct.textContent = Math.round(vp) + '%';
    // Shuffle strip
    var shuf = st.prefs.shuffle || 'off';
    var labels = $('npShufLabels');
    if (labels) {
      var spans = labels.querySelectorAll('span');
      for (var i = 0; i < spans.length; i++) {
        if (spans[i].getAttribute('data-shuf') === shuf) Ipod.addClass(spans[i], 'on');
        else Ipod.removeClass(spans[i], 'on');
      }
    }
    var thumb = $('npShufThumb');
    if (thumb) thumb.style.left = (shuf === 'songs' ? 68 : (shuf === 'albums' ? 136 : 0)) + 'px';
    // Rating strip
    var rstars = $('npRatingStars');
    if (rstars) rstars.innerHTML = starsHtml(rating, 'on');
    var rlabel = $('npRatingLabel');
    if (rlabel) rlabel.textContent = rating > 0 ? (rating + ' of 5 stars') : 'Turn the wheel to rate this song';
    setStripState(view);
  };

  player.afterNowPlaying = function (view) {
    var meta = $('npMeta');
    if (!meta) return;
    // Decide between one-line and two-line title from the real rendered width.
    var hadTwo = Ipod.hasClass(meta, 'two-line');
    Ipod.removeClass(meta, 'two-line');
    var t = $('npTitle');
    if (t && t.scrollWidth > 158) Ipod.addClass(meta, 'two-line');
    view._npArtSong = null;
    view._volShown = false;
    player.updateNowPlayingDom(view, true);
  };

  player.tickNowPlaying = function (view) {
    if (!view || view.name !== 'nowPlaying') return;
    if (!st.playback.active) return;
    var showVol = (view.npMode || 0) === 0 && Date.now() < st.volumeHudUntil;
    if (!!view._volShown !== showVol) setStripState(view);
    player.updateNowPlayingDom(view, false);
  };

  player.adjustNowPlaying = function (view, dir) {
    if (!st.playback.active) return;
    var mode = view.npMode || 0;
    if (mode === 0) {
      var v = api.changeVolume(dir);
      st.volumeHudUntil = Date.now() + 1700;
      setStripState(view);
      if (!v) { var vol = (st.native && st.native.volume) || null; }
      player.updateNowPlayingDom(view, false);
    } else if (mode === 1) {
      var order = ['off', 'songs', 'albums'];
      var cur = order.indexOf(st.prefs.shuffle || 'off');
      var nxt = Ipod.clamp(cur + dir, 0, 2);
      if (nxt !== cur) {
        st.prefs.shuffle = order[nxt];
        Ipod.savePrefs();
        player.updateNowPlayingDom(view, false);
        api.haptic('tick'); Ipod.clicker.play('tick');
      }
    } else if (mode === 2) {
      var s = st.playback.song; if (!s) return;
      var r = Ipod.clamp(ratingOf(s.id) + dir, 0, 5);
      if (r !== ratingOf(s.id)) {
        st.prefs.ratings[s.id] = r;
        Ipod.savePrefs();
        player.updateNowPlayingDom(view, false);
        api.haptic('tick'); Ipod.clicker.play('tick');
      }
    }
  };

  player.cycleNowPlayingMode = function (view) {
    view.npMode = ((view.npMode || 0) + 1) % 3;
    view._volShown = false;
    setStripState(view);
    player.updateNowPlayingDom(view, false);
  };

  /* ================= COVER FLOW ================= */
  function cfAlbumAt(view) {
    var albums = st.library.albums || [];
    if (!albums.length) return null;
    view.cursor = Ipod.clamp(view.cursor || 0, 0, albums.length - 1);
    return albums[view.cursor];
  }

  player.buildCoverFlowHtml = function (view) {
    var albums = st.library.albums || [];
    var html = ui.statusbarHtml('Cover Flow') + '<div class="cf-page"><div class="cf-stage" id="cfStage">';
    if (!albums.length) {
      html += '<div class="cf-empty"><div class="empty-inner"><div class="empty-title">' + (st.library.loading ? 'Loading…' : 'No Albums') + '</div>' +
        '<div class="empty-note">' + (st.library.loading ? '' : 'Add music in Metrolist to fill Cover Flow.') + '</div></div></div>';
      html += '</div></div>';
      return html;
    }
    html += '<div class="cf-shelf" id="cfShelf">';
    for (var k = -3; k <= 3; k++) {
      html += '<div class="cf-slide" data-offset="' + k + '">' +
        '<div class="cf-face"><img src="" alt=""><div class="ph">' + ui.noteSvg() + '</div></div>' +
        '<div class="cf-reflect"><img src="" alt=""></div></div>';
    }
    html += '</div>' +
      '<div class="cf-captions" id="cfCaptions"><div class="cf-title" id="cfTitle"></div><div class="cf-artist" id="cfArtist"></div></div>' +
      '<div id="cfCardHost"></div>' +
      '</div></div>';
    return html;
  };

  player.updateCoverFlow = function (view) {
    var albums = st.library.albums || [];
    var shelf = $('cfShelf');
    if (!shelf || !albums.length) return;
    view.cursor = Ipod.clamp(view.cursor || 0, 0, albums.length - 1);
    var slides = shelf.querySelectorAll('.cf-slide');
    for (var i = 0; i < slides.length; i++) {
      var el = slides[i];
      var k = parseInt(el.getAttribute('data-offset'), 10);
      var idx = view.cursor + k;
      var album = (idx >= 0 && idx < albums.length) ? albums[idx] : null;
      if (!album) {
        el.style.opacity = '0';
        el.style.zIndex = '0';
        continue;
      }
      var abs = Math.abs(k);
      var TX = [0, 92, 150, 187], TZ = [0, -40, -78, -108];
      var tx = k < 0 ? -TX[abs] : TX[abs];
      var tz = TZ[abs];
      var ry = k > 0 ? 72 : (k < 0 ? -72 : 0);
      el.style.webkitTransform = 'translate3d(' + tx + 'px,0,' + tz + 'px) rotateY(' + ry + 'deg)';
      el.style.transform = 'translate3d(' + tx + 'px,0,' + tz + 'px) rotateY(' + ry + 'deg)';
      el.style.zIndex = String(20 - abs);
      el.style.opacity = k === 0 ? '1' : (abs === 1 ? '0.96' : (abs === 2 ? '0.84' : '0.64'));
      if (el.getAttribute('data-album') !== album.key) {
        el.setAttribute('data-album', album.key);
        var src = art.forAlbum(album);
        var fb = art.fallbackFor(album.key);
        var face = el.querySelector('.cf-face');
        var reflect = el.querySelector('.cf-reflect');
        var img = face.querySelector('img'), rimg = reflect.querySelector('img');
        Ipod.removeClass(face, 'art-missing');
        img.setAttribute('data-fbTried', ''); img.removeAttribute('data-fbTried');
        img.setAttribute('data-fb', fb);
        img.src = src;
        rimg.src = src;
        rimg.onerror = function () { this.style.opacity = '0'; };
      }
    }
    var al = albums[view.cursor];
    var tEl = $('cfTitle'), aEl = $('cfArtist');
    if (tEl) tEl.textContent = al.name;
    if (aEl) aEl.textContent = al.artist || '';
  };

  player.buildCoverFlowCard = function (view) {
    var album = cfAlbumAt(view);
    if (!album) return '';
    var artist = album.artist || '';
    return '<div class="cf-card" id="cfCard">' +
      '<div class="cf-card-head"><div class="cf-card-title">' + esc(album.name) + '</div>' +
      '<div class="cf-card-artist">' + esc(artist + (artist ? ' · ' : '') + Ipod.plural(album.songs.length, 'Song')) + '</div></div>' +
      '<div class="cf-card-rows" id="cfCardRows"></div></div>';
  };

  player.updateCoverFlowCardRows = function (view) {
    var album = cfAlbumAt(view);
    var rowsEl = $('cfCardRows');
    if (!album || !rowsEl) return;
    var songs = album.songs || [];
    var cursor = Ipod.clamp(view.cfSongCursor || 0, 0, Math.max(0, songs.length - 1));
    view.cfSongCursor = cursor;
    var visible = 7;
    if (view.cfSongScroll == null) view.cfSongScroll = 0;
    if (cursor < view.cfSongScroll) view.cfSongScroll = cursor;
    if (cursor >= view.cfSongScroll + visible) view.cfSongScroll = cursor - visible + 1;
    view.cfSongScroll = Ipod.clamp(view.cfSongScroll, 0, Math.max(0, songs.length - visible));
    var out = [];
    var playingId = st.playback.active && st.playback.song ? st.playback.song.id : '';
    for (var i = view.cfSongScroll; i < Math.min(songs.length, view.cfSongScroll + visible); i++) {
      var s = songs[i];
      var cls = 'cf-song' + (i === cursor ? ' selected' : '') + (i % 2 ? ' odd' : '') + (s.id === playingId ? ' playing' : '');
      out.push('<div class="' + cls + '">' + esc(s.title) + '<span class="cf-note">' +
        '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.2 1.1v9.8L11 6z"/></svg></span></div>');
    }
    rowsEl.innerHTML = out.join('');
  };

  player.showCoverFlowCard = function (view) {
    var host = $('cfCardHost');
    if (!host) return;
    var stage = $('cfStage');
    if (stage) { if (view.cfFlipped) Ipod.addClass(stage, 'flipped'); else Ipod.removeClass(stage, 'flipped'); }
    if (view.cfFlipped) {
      host.innerHTML = player.buildCoverFlowCard(view);
      view.cfSongCursor = Ipod.clamp(view.cfSongCursor || 0, 0, Math.max(0, (cfAlbumAt(view).songs.length || 1) - 1));
      view.cfSongScroll = 0;
      player.updateCoverFlowCardRows(view);
    } else {
      host.innerHTML = '';
    }
  };

  player.afterCoverFlow = function (view) {
    player.updateCoverFlow(view);
    player.showCoverFlowCard(view);
  };

  player.coverFlowAlbum = cfAlbumAt;
})();
