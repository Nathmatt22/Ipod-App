/* ===== Click Wheel touch/mouse controller and piezo clicker ===== */
(function () {
  'use strict';
  var Ipod = window.Ipod, api = Ipod.api, st = Ipod.state;

  /* Synthetic piezo tick through Web Audio, only when Clicker is On. */
  var audioCtx = null, lastClickAt = 0;
  function ensureAudio() {
    if (audioCtx) {
      if (audioCtx.state === 'suspended' && audioCtx.resume) {
        try { audioCtx.resume(); } catch (e) {}
      }
      return audioCtx;
    }
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    } catch (e) { audioCtx = null; }
    return audioCtx;
  }
  function click(kind) {
    if (!st.prefs || !st.prefs.clicker) return;
    var now = Date.now();
    if (now - lastClickAt < 22) return;
    lastClickAt = now;
    var ctx = ensureAudio();
    if (!ctx) return;
    var t = ctx.currentTime;
    var long = kind === 'press';
    try {
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      var osc2 = ctx.createOscillator();
      var gain2 = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(long ? 1180 : 1250, t);
      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(long ? 2400 : 2520, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(long ? 0.055 : 0.042, t + 0.0008);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + (long ? 0.012 : 0.007));
      gain2.gain.setValueAtTime(0.0001, t);
      gain2.gain.linearRampToValueAtTime(long ? 0.026 : 0.018, t + 0.0006);
      gain2.gain.exponentialRampToValueAtTime(0.0001, t + (long ? 0.008 : 0.0045));
      osc.connect(gain); gain.connect(ctx.destination);
      osc2.connect(gain2); gain2.connect(ctx.destination);
      osc.start(t); osc.stop(t + 0.016);
      osc2.start(t); osc2.stop(t + 0.011);
    } catch (e) {}
  }
  Ipod.clicker = { play: click, unlock: ensureAudio };

  function initWheel() {
    var wheel = document.getElementById('wheel');
    if (!wheel) return;

    var active = false, isTouch = false, pointerId = null;
    var rect = null, cx = 0, cy = 0, radius = 0;
    var mode = null, startSector = null;
    var startX = 0, startY = 0, moved = 0, rotated = false, longFired = false;
    var lastAngle = 0, accum = 0, lastSign = 0;
    var longTimer = null;
    var lastTouchAt = 0;

    var supportsPassive = false;
    try {
      var probe = Object.defineProperty({}, 'passive', { get: function () { supportsPassive = true; return true; } });
      window.addEventListener('ipodPassiveProbe', null, probe);
      window.removeEventListener('ipodPassiveProbe', null, probe);
    } catch (e) {}
    var activeOpts = supportsPassive ? { passive: false } : false;

    function refreshRect() {
      rect = wheel.getBoundingClientRect();
      cx = rect.left + rect.width / 2;
      cy = rect.top + rect.height / 2;
      radius = rect.width / 2;
    }
    function sectorFor(dx, dy) {
      var ang = Math.atan2(dy, dx) * 180 / Math.PI;
      if (ang >= -135 && ang < -45) return 'menu';
      if (ang >= -45 && ang < 45) return 'next';
      if (ang >= 45 && ang < 135) return 'play';
      return 'prev';
    }
    function visual(name, on) {
      if (on) wheel.setAttribute('data-pressed', name);
      else if (wheel.getAttribute('data-pressed') === name) wheel.removeAttribute('data-pressed');
    }
    function clearLong() {
      if (longTimer) { clearTimeout(longTimer); longTimer = null; }
    }

    function begin(x, y, touch) {
      if (active) return;
      refreshRect();
      active = true;
      isTouch = !!touch;
      startX = x; startY = y;
      moved = 0; rotated = false; longFired = false;
      accum = 0; lastSign = 0; longTargetClear();
      var dx = x - cx, dy = y - cy;
      var r = Math.sqrt(dx * dx + dy * dy);
      if (r > radius * 1.06) { active = false; mode = null; return; }
      ensureAudio();
      if (r <= radius * 0.355) {
        mode = 'center';
        visual('center', true);
        return;
      }
      mode = 'ring';
      startSector = sectorFor(dx, dy);
      visual(startSector, true);
      lastAngle = Math.atan2(dy, dx) * 180 / Math.PI;
      if (startSector === 'menu') {
        longTimer = setTimeout(function () {
          longTimer = null;
          if (active && mode === 'ring' && !rotated && !longFired) {
            longFired = true;
            visual('menu', false);
            api.haptic('press');
            click('press');
            if (Ipod.app && Ipod.app.onMenuLongPress) Ipod.app.onMenuLongPress();
          }
        }, 560);
      } else if (startSector === 'play') {
        longTimer = setTimeout(function () {
          longTimer = null;
          if (active && mode === 'ring' && !rotated) longFired = true;
        }, 900);
      }
    }
    function longTargetClear() { clearLong(); }

    function move(x, y) {
      if (!active) return;
      var sdx = x - startX, sdy = y - startY;
      moved = Math.sqrt(sdx * sdx + sdy * sdy);
      if (mode !== 'ring') return;
      var dx = x - cx, dy = y - cy;
      var r = Math.sqrt(dx * dx + dy * dy);
      if (r < radius * 0.26) return; // chord dead zone close to the centre button
      var ang = Math.atan2(dy, dx) * 180 / Math.PI;
      var delta = ang - lastAngle;
      if (delta > 180) delta -= 360;
      if (delta < -180) delta += 360;
      lastAngle = ang;
      if (Math.abs(delta) > 75) return;
      if (delta === 0) return;
      var sign = delta > 0 ? 1 : -1;
      if (lastSign !== 0 && sign !== lastSign) accum = sign * -5; // 5 degrees of reversal hysteresis
      lastSign = sign;
      accum += delta;
      while (Math.abs(accum) >= 15) {
        var dir = accum > 0 ? 1 : -1;
        accum -= dir * 15;
        if (!rotated) {
          rotated = true;
          clearLong();
          visual(startSector, false);
        }
        if (Ipod.app && Ipod.app.onWheelStep) Ipod.app.onWheelStep(dir);
      }
    }

    function finish(cancelled) {
      if (!active) return;
      active = false;
      clearLong();
      visual(mode === 'center' ? 'center' : startSector, false);
      var wasMode = mode;
      mode = null;
      if (longFired || cancelled) return;
      if (wasMode === 'center') {
        if (Ipod.app && Ipod.app.onCenterPress) Ipod.app.onCenterPress();
      } else if (wasMode === 'ring' && !rotated && moved < 18) {
        if (Ipod.app && Ipod.app.onRingButton) Ipod.app.onRingButton(startSector);
      }
    }

    function findTouch(list, id) {
      if (!list) return null;
      for (var i = 0; i < list.length; i++) if (list[i].identifier === id) return list[i];
      return null;
    }

    wheel.addEventListener('touchstart', function (e) {
      e.preventDefault();
      if (active) return;
      lastTouchAt = Date.now();
      var t = e.changedTouches[0];
      if (!t) return;
      pointerId = t.identifier;
      begin(t.clientX, t.clientY, true);
    }, activeOpts);

    window.addEventListener('touchmove', function (e) {
      if (!active || !isTouch) return;
      var t = findTouch(e.touches, pointerId) || findTouch(e.changedTouches, pointerId);
      if (!t) return;
      if (e.cancelable) e.preventDefault();
      move(t.clientX, t.clientY);
    }, activeOpts);

    function onTouchDone(e) {
      if (!active || !isTouch) return;
      var t = findTouch(e.changedTouches, pointerId);
      if (!t) return;
      if (e.cancelable) e.preventDefault();
      lastTouchAt = Date.now();
      pointerId = null;
      finish(e.type === 'touchcancel');
    }
    window.addEventListener('touchend', onTouchDone, activeOpts);
    window.addEventListener('touchcancel', onTouchDone, activeOpts);

    wheel.addEventListener('mousedown', function (e) {
      if (Date.now() - lastTouchAt < 700) return;
      if (e.button !== 0) return;
      e.preventDefault();
      begin(e.clientX, e.clientY, false);
    }, false);
    window.addEventListener('mousemove', function (e) {
      if (!active || isTouch) return;
      move(e.clientX, e.clientY);
    }, false);
    window.addEventListener('mouseup', function (e) {
      if (!active || isTouch) return;
      finish(false);
    }, false);
  }

  Ipod.wheel = { init: initWheel };
})();
