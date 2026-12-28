/* ===== Extras and Settings screens ===== */
(function () {
  'use strict';
  var Ipod = window.Ipod, st = Ipod.state, api = Ipod.api, ui = Ipod.ui, icons = Ipod.icons, $ = Ipod.$;
  var S = Ipod.screens, esc = Ipod.esc;

  function nav(name, params) { if (Ipod.app) Ipod.app.navigate(name, params || {}); }
  S.aboutPage = 0;

  /* ================= EXTRAS ================= */
  S.buildExtras = function (view) {
    var rows = [
      { label: 'Alarms', onSelect: function () { nav('alarms'); } },
      { label: 'Calendars', onSelect: function () { nav('calendar'); } },
      { label: 'Clocks', onSelect: function () { nav('clocks'); } },
      { label: 'Contacts', onSelect: function () { nav('contacts'); } },
      { label: 'Apps', onSelect: function () { nav('apps'); } },
      { label: 'Notes', onSelect: function () { nav('notes'); } },
      { label: 'Stopwatch', onSelect: function () { nav('stopwatch'); } }
    ];
    return S.listPage(view, 'Extras', rows, { split: true, statusTitle: 'Extras' });
  };

  S.buildNotAvailable = function (view) {
    return S.emptyPage(view, view.params.title || 'Extras', 'Not Available', view.params.note || 'This extra is not available.');
  };

  /* ================= APPS / ALARMS / CALENDAR / CONTACTS ================= */
  function openClockApp() {
    var r = api.openAlarmClock();
    if (r !== 'opened') ui.alert('Alarms', 'Could not open the Clock app on this device.', 'OK');
  }
  function openCalendarApp(timeMillis) {
    var r = api.openCalendar(timeMillis || 0);
    if (r !== 'opened') ui.alert('Calendars', 'Could not open the Calendar app on this device.', 'OK');
  }
  function openContactsApp() {
    var r = api.openContactsApp();
    if (r !== 'opened') ui.alert('Contacts', 'Could not open the Contacts app on this device.', 'OK');
  }

  // List page with a two-line info strip: head + small note above the rows.
  function infoListPage(view, title, head, small, rows) {
    view._rows = rows;
    view._rowSelector = '.list-rows .row';
    view.cursor = Ipod.clamp(view.cursor || 0, 0, Math.max(0, rows.length - 1));
    var ellipsis = 'white-space:nowrap;overflow:hidden;text-overflow:ellipsis';
    var strip = '<div class="info-strip" style="height:34px;padding-bottom:3px"><b style="display:block;' + ellipsis + '">' + esc(head) + '</b>' +
      (small ? '<span class="info-small" style="' + ellipsis + '">' + esc(small) + '</span>' : '') + '</div>';
    return {
      html: ui.statusbarHtml(title) + strip +
        '<div class="list-viewport" style="top:54px"><div class="list-rows" data-rows="1" id="listRows">' +
        ui.rowsHtml(rows, view.cursor) + '</div>' + ui.scrollbarHtml() + '</div>',
      cls: 'list-page has-info', interactive: true
    };
  }

  S.buildApps = function (view) {
    var apps = api.listApps();
    if (!apps || !apps.length) {
      view._rows = []; view._rowSelector = null;
      return S.emptyPage(view, 'Apps', 'No Apps Found', 'No installed apps are available on this device, or the app list cannot be read.');
    }
    var rows = [];
    for (var i = 0; i < apps.length; i++) {
      (function (app) {
        var label = app.label || app.package;
        rows.push({
          label: label,
          appPackage: app.package,
          onSelect: function () {
            var r = api.launchApp(app.package);
            if (r !== 'opened') ui.alert('Apps', 'Could not open ' + label + '.', 'OK');
          }
        });
      })(apps[i]);
    }
    view._rows = rows;
    view._rowSelector = '.list-rows .row';
    view.cursor = Ipod.clamp(view.cursor || 0, 0, rows.length - 1);
    var left = '<div class="list-viewport"><div class="list-rows" data-rows="1" id="listRows">' +
      ui.rowsHtml(view._rows, view.cursor) + '</div>' + ui.scrollbarHtml() + '</div>';
    return {
      html: ui.splitPageHtml({ title: 'Apps', leftHtml: left }),
      cls: 'list-page split apps-page', interactive: true
    };
  };

  // Right pane: icon of the selected app (size contain, no slideshow).
  S.updateAppsPane = function (view) {
    if (!view || view.name !== 'apps' || !view._rows || !view._rows.length) return;
    var row = view._rows[Ipod.clamp(view.cursor || 0, 0, view._rows.length - 1)];
    if (!row || !row.appPackage) return;
    var paneEl = view._el ? view._el.querySelector('.pane-art') : null;
    if (!paneEl) return;
    if (view._panePkg === row.appPackage && view._paneEl === paneEl) return;
    view._panePkg = row.appPackage;
    view._paneEl = paneEl;
    ui.paneSetArt(api.appIcon(row.appPackage) || '', '', false, paneEl);
  };

  S.buildAlarms = function (view) {
    api.refreshNativeState();
    var next = (st.native && st.native.nextAlarm) || '';
    var rows = [{ label: 'Open Clock', onSelect: openClockApp }];
    return infoListPage(view, 'Alarms', 'Alarms',
      next ? ('Next alarm: ' + next) : 'No scheduled alarm was found on this device.', rows);
  };

  var CAL_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var CAL_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  function calPad2(n) { return n < 10 ? '0' + n : '' + n; }
  function eventWhen(ev) {
    var d = new Date(Number(ev.begin) || 0);
    var day = CAL_DAYS[d.getDay()] + ', ' + CAL_MONTHS[d.getMonth()] + ' ' + d.getDate();
    if (ev.allDay) return day + ' · All day';
    var e = new Date(Number(ev.end) || 0);
    var sameDay = e.getFullYear() === d.getFullYear() && e.getMonth() === d.getMonth() && e.getDate() === d.getDate();
    var end = sameDay ? (calPad2(e.getHours()) + ':' + calPad2(e.getMinutes())) : (CAL_MONTHS[e.getMonth()] + ' ' + e.getDate());
    return day + ' · ' + calPad2(d.getHours()) + ':' + calPad2(d.getMinutes()) + '–' + end;
  }

  S.buildCalendar = function (view) {
    if (!view._cal) view._cal = api.calendarEvents();
    var cal = view._cal || { status: 'error', events: [] };
    if (cal.status === 'permission') {
      view._rows = []; view._rowSelector = null;
      return { html: ui.statusbarHtml('Calendars') + ui.loadingHtml('Waiting for calendar access…'), cls: 'list-page', interactive: false };
    }
    var rows = [];
    var head = 'Calendars', small = '';
    if (cal.status === 'ok') {
      var events = cal.events || [];
      if (!events.length) {
        head = 'No upcoming events';
        small = 'Nothing in the next 30 days.';
      } else {
        head = events.length + ' upcoming event' + (events.length === 1 ? '' : 's');
        small = 'Next 30 days';
        for (var i = 0; i < events.length; i++) {
          (function (ev) {
            rows.push({
              type: 'event',
              label: ev.title || '(No title)',
              sub: eventWhen(ev) + (ev.calendar ? ' · ' + ev.calendar : ''),
              onSelect: function () { openCalendarApp(ev.begin); }
            });
          })(events[i]);
        }
      }
    } else if (cal.status === 'denied') {
      head = 'Calendar access denied';
      small = 'Allow calendar access in Android settings to see events here.';
    } else {
      head = 'Calendar data unavailable';
      small = 'The calendar could not be read on this device.';
    }
    rows.push({ label: 'Open Calendar', onSelect: function () { openCalendarApp(0); } });
    return infoListPage(view, 'Calendars', head, small, rows);
  };

  S.buildContacts = function (view) {
    if (!view._contacts) view._contacts = api.listContacts();
    var data = view._contacts || { status: 'error', contacts: [] };
    if (data.status === 'permission') {
      view._rows = []; view._rowSelector = null;
      return { html: ui.statusbarHtml('Contacts') + ui.loadingHtml('Waiting for contacts access…'), cls: 'list-page', interactive: false };
    }
    var rows = [];
    var head = 'Contacts', small = '';
    if (data.status === 'ok') {
      var list = data.contacts || [];
      if (!list.length) {
        head = 'No contacts found';
        small = 'This device has no contacts with a phone number.';
      } else {
        head = list.length + ' contact' + (list.length === 1 ? '' : 's');
        small = 'Select a contact to open the dialer.';
        for (var i = 0; i < list.length; i++) {
          (function (c) {
            rows.push({
              type: 'event',
              label: c.name, sub: c.number,
              onSelect: function () {
                var r = api.dial(c.number);
                if (r !== 'opened') ui.alert('Contacts', 'Could not open the dialer on this device.', 'OK');
              }
            });
          })(list[i]);
        }
      }
    } else if (data.status === 'denied') {
      head = 'Contacts access denied';
      small = 'Allow contacts access in Android settings to see contacts here.';
    } else {
      head = 'Contacts unavailable';
      small = 'Contacts could not be read on this device.';
    }
    rows.push({ label: 'Open Contacts', onSelect: function () { openContactsApp(); } });
    return infoListPage(view, 'Contacts', head, small, rows);
  };

  S.buildClocks = function (view) {
    view._rows = []; view._rowSelector = null;
    var marks = '';
    for (var i = 0; i < 60; i++) {
      var major = i % 5 === 0;
      marks += '<div class="clock-mark' + (major ? '' : ' minor') + '" style="-webkit-transform:rotate(' + (i * 6) + 'deg);transform:rotate(' + (i * 6) + 'deg)"><i></i></div>';
    }
    return {
      html: ui.statusbarHtml('Clocks') +
        '<div class="clock-wrap"><div class="clock-face">' + marks +
        '<div class="clock-hand hour" id="clockHour"></div><div class="clock-hand minute" id="clockMinute"></div>' +
        '<div class="clock-hand second" id="clockSecond"></div><div class="clock-cap"></div></div>' +
        '<div class="clock-digital" id="clockDigital">--:--</div><div class="clock-date" id="clockDate"></div></div>',
      cls: 'clock-page', interactive: false
    };
  };

  S.buildStopwatch = function (view) {
    view._rows = []; view._rowSelector = null;
    return {
      html: ui.statusbarHtml('Stopwatch') +
        '<div class="sw-body"><div class="sw-time" id="swTime">00:00.00</div>' +
        '<div class="sw-state" id="swState">Stopped</div>' +
        '<div class="sw-laps" id="swLaps"></div>' +
        '<div class="sw-hint" id="swHint">Center: Start  ·  Wheel: Reset</div></div>',
      cls: 'sw-page', interactive: false
    };
  };

  var NOTE_KEY = 'ipodclassic.note.v1';
  S.getNote = function () {
    try { return window.localStorage.getItem(NOTE_KEY) || ''; } catch (e) { return ''; }
  };
  S.setNote = function (text) {
    try { window.localStorage.setItem(NOTE_KEY, text || ''); } catch (e) {}
  };
  S.buildNotes = function (view) {
    view._rows = []; view._rowSelector = null;
    view._actions = [
      {
        label: 'Save Note', run: function (v) {
          var ta = $('noteText'); if (!ta) return;
          S.setNote(ta.value);
          api.haptic('select');
          ui.openModal({ title: 'Notes', text: 'Note saved on this iPod.', buttons: [{ label: 'OK' }] });
        }
      },
      {
        label: 'Clear Note', run: function (v) {
          var ta = $('noteText'); if (!ta) return;
          ta.value = ''; S.setNote('');
          api.haptic('select');
        }
      },
      { label: 'Done', run: function () { Ipod.app.back(); } }
    ];
    var actionsHtml = '';
    for (var i = 0; i < view._actions.length; i++) {
      actionsHtml += '<div class="form-action-row' + (i === 0 ? ' primary' : '') + (i === (view.cursor || 0) ? ' selected' : '') + '" data-form-index="' + i + '">' + esc(view._actions[i].label) + '</div>';
    }
    return {
      html: ui.statusbarHtml('Notes') +
        '<div class="form-body" style="top:23px;bottom:0">' +
        '<div class="form-intro">Quick Note  ·  saved on this device</div>' +
        '<textarea id="noteText" class="form-input" spellcheck="false" placeholder="Write a note with the keyboard…" style="height:96px;padding:5px 7px;line-height:17px;resize:none;overflow:auto">' + esc(S.getNote()) + '</textarea>' +
        '<div class="form-actions">' + actionsHtml + '</div>' +
        '<div class="form-note">Touch the note to type. Turn the wheel to choose an action, then press Center.</div></div>',
      cls: 'form-page', interactive: true
    };
  };

  /* ================= ACCOUNT ================= */
  S.buildAccount = function (view) {
    var acc = st.account || {};
    var signedIn = !!acc.signedIn;
    view._rowSelector = '.list-rows .row';
    var rows, strip;
    if (signedIn) {
      rows = [
        { label: 'Refresh Account', onSelect: function () {
            api.haptic('select'); Ipod.clicker.play('press');
            api.refreshAccountRemote(function (err) {
              var v = Ipod.app.currentView();
              if (v && v.name === 'account') Ipod.app.rerenderCurrent('none');
              if (err) ui.alert('Account', err.message || 'Could not refresh the account.', 'OK');
              else ui.alert('Account', 'Account updated.', 'OK');
            });
          } },
        { label: 'Sign Out', onSelect: function () {
            ui.openModal({ title: 'Sign Out', text: 'Sign out of YouTube Music?\n\nLiked Songs and account playlists will be removed from this iPod until you sign in again.', cursor: 0, buttons: [
              { label: 'Cancel' },
              { label: 'Sign Out', style: 'danger', action: function () {
                  api.signOut(function (err) {
                    var v = Ipod.app.currentView();
                    if (v && v.name === 'account') Ipod.app.rerenderCurrent('none');
                    if (err) { ui.alert('Sign Out', err.message || 'Could not sign out.', 'OK'); return; }
                    api.haptic('select'); Ipod.clicker.play('press');
                    ui.alert('Signed Out', 'You are now signed out.', 'OK');
                  });
                } }
            ]});
          } }
      ];
      strip = '<div class="info-strip account-strip" style="height:34px;padding-bottom:3px"><b>' + esc(acc.name || 'YouTube Music') + '</b>' +
        '<span class="info-small">' + esc(acc.email || acc.channelHandle || 'Signed in') + '</span></div>';
    } else {
      rows = [
        { label: 'Sign in with Google', onSelect: function () {
            var r = api.openGoogleSignIn();
            if (r !== 'opened') ui.alert('Sign In', 'Could not open Google sign-in on this device.', 'OK');
          } },
        { label: 'Sign in with Token', onSelect: function () { nav('accountToken'); } }
      ];
      strip = '<div class="info-strip account-strip" style="height:34px;padding-bottom:3px"><b>Not signed in</b>' +
        '<span class="info-small">Sign in to sync Liked Songs and playlists</span></div>';
    }
    view._rows = rows;
    view.cursor = Ipod.clamp(view.cursor || 0, 0, Math.max(0, rows.length - 1));
    return {
      html: ui.statusbarHtml('Account') + strip +
        '<div class="list-viewport" style="top:54px"><div class="list-rows" data-rows="1" id="listRows">' +
        ui.rowsHtml(rows, view.cursor) + '</div>' + ui.scrollbarHtml() + '</div>',
      cls: 'list-page account-page', interactive: true
    };
  };

  S.buildAccountToken = function (view) {
    view._rows = []; view._rowSelector = null;
    if (!view._actions) {
      view._actions = [
        { label: 'Sign In', primary: true, run: function (v) { S.submitAccountToken(v); } },
        { label: 'Paste', run: function (v) {
            var ta = $('accountTokenInput');
            var txt = (api.pasteClipboard() || '').trim();
            if (!txt) { ui.alert('Clipboard', 'No text found in the clipboard.', 'OK'); return; }
            if (ta) { ta.value = txt; try { ta.focus(); } catch (e) {} }
            api.haptic('select'); Ipod.clicker.play('press');
          } },
        { label: 'Cancel', run: function () { Ipod.app.back(); } }
      ];
    }
    view.cursor = Ipod.clamp(view.cursor || 0, 0, view._actions.length - 1);
    var actHtml = '';
    for (var i = 0; i < view._actions.length; i++) {
      actHtml += '<div class="form-action-row' + (view._actions[i].primary ? ' primary' : '') + (i === view.cursor ? ' selected' : '') + '" data-form-index="' + i + '">' + esc(view._actions[i].label) + '</div>';
    }
    return {
      html: ui.statusbarHtml('Sign In') +
        '<div class="form-body" style="top:20px;padding-top:5px">' +
        '<div class="form-intro">Paste a YouTube Music cookie (with SAPISID) or a Metrolist token.</div>' +
        '<textarea id="accountTokenInput" class="form-input" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Cookie: SAPISID=…  or  Metrolist token" style="height:64px;padding:4px 6px;line-height:14px;font-size:12px;resize:none;overflow:auto"></textarea>' +
        '<div class="form-actions">' + actHtml + '</div>' +
        '<div class="form-note">This signs in the embedded YouTube Music engine. Your password is never stored.</div></div>',
      cls: 'form-page', interactive: true
    };
  };

  S.submitAccountToken = function (view) {
    var ta = $('accountTokenInput');
    var token = ta ? String(ta.value || '').trim() : '';
    if (!token) { ui.alert('Token Required', 'Paste a YouTube Music cookie or a Metrolist token first.', 'OK'); return; }
    if (view._submitting) return;
    view._submitting = true;
    api.haptic('select'); Ipod.clicker.play('press');
    api.signInWithToken(token, function (err) {
      view._submitting = false;
      if (err) { api.haptic('error'); ui.alert('Sign-In Failed', err.message || 'Could not sign in with this token.', 'OK'); return; }
      if (ta) { try { ta.blur(); } catch (e) {} }
      api.hideKeyboard();
      api.haptic('select'); Ipod.clicker.play('press');
      if (Ipod.app.currentView() === view) Ipod.app.back();
      ui.alert('Signed In', 'Signed in as ' + ((st.account && st.account.name) || 'YouTube Music') + '.', 'OK');
    });
  };

  /* ================= SETTINGS ================= */
  S.buildSettings = function (view) {
    var p = st.prefs;
    var clickerRow = {
      label: 'Clicker', value: p.clicker ? 'On' : 'Off', onSelect: function () {
        p.clicker = !p.clicker; Ipod.savePrefs();
        clickerRow.value = p.clicker ? 'On' : 'Off';
        api.haptic('select');
        if (p.clicker) Ipod.clicker.play('press');
        Ipod.app.updateRowsDom(view);
      }
    };
    var hapticsRow = {
      label: 'Wheel Haptics', value: p.haptics ? 'On' : 'Off', onSelect: function () {
        p.haptics = !p.haptics; Ipod.savePrefs();
        hapticsRow.value = p.haptics ? 'On' : 'Off';
        Ipod.app.updateRowsDom(view);
        if (p.haptics) api.haptic('select');
      }
    };
    var refreshRow = {
      label: 'Refresh Library', onSelect: function () {
        if (!st.connected) { ui.alert('Not Connected', 'Retry the connection from the Connection screen first.', 'OK'); return; }
        if (st.library.loading) return;
        api.haptic('select');
        api.refreshLibrary(function (err) {
          if (err) ui.alert('Refresh Failed', err.message || 'Could not refresh the library.', 'OK');
          else ui.alert('Library', 'Library updated from YouTube Music.', 'OK');
        }, true);
      }
    };
    var accountRow = {
      label: 'Account',
      value: (st.account && st.account.signedIn) ? (st.account.name || 'Signed In') : 'Sign In',
      onSelect: function () {
        nav('account');
        api.refreshAccount(function () {
          var v = Ipod.app.currentView();
          if (v && v.name === 'account' && !st.modal) Ipod.app.rerenderCurrent('none');
        });
      }
    };
    var rows = [
      { label: 'About', onSelect: function () { S.aboutPage = 0; nav('settingsAbout'); } },
      accountRow,
      refreshRow,
      { label: 'Shuffle', value: Ipod.shuffleLabel(p.shuffle), onSelect: function () { nav('settingsShuffle'); } },
      clickerRow,
      hapticsRow,
      { label: 'Brightness', value: p.brightness + '%', onSelect: function () { nav('settingsBrightness'); } },
      { label: 'Main Menu', onSelect: function () { nav('settingsMainMenu'); } },
      { label: 'Reset Settings', onSelect: function () { Ipod.app.confirmResetSettings(view); } }
    ];
    return S.listPage(view, 'Settings', rows, { split: true, statusTitle: 'Settings' });
  };

  S.buildSettingsShuffle = function (view) {
    var opts = [['off', 'Off'], ['songs', 'Songs'], ['albums', 'Albums']];
    var rows = [];
    for (var i = 0; i < opts.length; i++) {
      (function (val, label) {
        rows.push({
          label: label, checked: (st.prefs.shuffle || 'off') === val,
          onSelect: function () {
            st.prefs.shuffle = val; Ipod.savePrefs();
            for (var j = 0; j < rows.length; j++) rows[j].checked = (opts[j][0] === val);
            api.haptic('select');
            Ipod.app.updateRowsDom(view);
          }
        });
      })(opts[i][0], opts[i][1]);
    }
    return S.listPage(view, 'Shuffle', rows, {});
  };

  S.buildSettingsMainMenu = function (view) {
    var keys = [['music', 'Music'], ['videos', 'Videos'], ['photos', 'Photos'], ['podcasts', 'Podcasts'], ['extras', 'Extras'], ['settings', 'Settings'], ['shuffleSongs', 'Shuffle Songs']];
    var rows = [];
    for (var i = 0; i < keys.length; i++) {
      (function (key, label) {
        var row = {
          label: label, checked: !!st.prefs.mainMenu[key],
          onSelect: function () {
            st.prefs.mainMenu[key] = !st.prefs.mainMenu[key];
            Ipod.savePrefs();
            row.checked = !!st.prefs.mainMenu[key];
            api.haptic('select');
            Ipod.app.updateRowsDom(view);
          }
        };
        rows.push(row);
      })(keys[i][0], keys[i][1]);
    }
    rows.push({ label: 'Done', chevron: false, onSelect: function () { Ipod.app.back(); } });
    return S.listPage(view, 'Main Menu', rows, {});
  };

  S.buildSettingsBrightness = function (view) {
    view._rows = []; view._rowSelector = null;
    return {
      html: ui.statusbarHtml('Brightness') +
        '<div class="slider-body"><div class="slider-desc">Turn the wheel to adjust the screen brightness.</div>' +
        '<div class="slider-row"><span class="slider-sun small">' + icons.sunSmall + '</span>' +
        '<div class="slider-track"><div class="slider-fill" id="sliderFill"></div><div class="slider-thumb" id="sliderThumb"></div></div>' +
        '<span class="slider-sun big">' + icons.sunBig + '</span></div>' +
        '<div class="slider-value" id="sliderValue"></div>' +
        '<div class="slider-hint">Wheel: adjust  ·  MENU: back</div></div>',
      cls: 'slider-page', interactive: false
    };
  };

  S.buildSettingsAbout = function (view) {
    view._rows = []; view._rowSelector = null;
    var lib = st.library, page = Ipod.clamp(view.page || 0, 0, 2);
    var inner = '';
    if (page === 0) {
      inner = '<div class="about-head">iPod Classic Launcher</div>' +
        '<div class="about-row">Songs<span>' + lib.songs.length + '</span></div>' +
        '<div class="about-row">Playlists<span>' + lib.playlists.length + '</span></div>' +
        '<div class="about-row">Artists<span>' + lib.artists.length + '</span></div>' +
        '<div class="about-row">Albums<span>' + lib.albums.length + '</span></div>' +
        '<div class="about-row">Music Library<span class="' + (st.connected ? 'good' : '') + '">' + (st.connected ? 'Connected' : 'Not Connected') + '</span></div>' +
        '<div class="about-row">Player<span>On-device</span></div>' +
        '<div class="about-row">Version<span>' + esc(st.native.appVersion || '2.0.0') + '</span></div>';
    } else if (page === 1) {
      var savedAt = lib.loadedAt ? new Date(lib.loadedAt) : null;
      var when = savedAt ? (savedAt.toLocaleDateString() + ' ' + savedAt.toLocaleTimeString().replace(/:\d\d$/, '')) : 'Never';
      var bytes = 0;
      try { bytes = (window.localStorage.getItem('ipodclassic.library.v2') || '').length; } catch (e) {}
      inner = '<div class="about-head">Library &amp; Device</div>' +
        '<div class="about-row">Library Source<span>' + (lib.fromCache ? 'Cached Library' : (st.connected ? 'YouTube Music' : 'None')) + '</span></div>' +
        '<div class="about-row">Last Update<span>' + esc(when) + '</span></div>' +
        '<div class="about-row">Cache Size<span>' + Math.max(1, Math.round(bytes / 1024)) + ' KB</span></div>' +
        '<div class="about-row">Android SDK<span>' + (st.native.sdkInt || '—') + '</span></div>' +
        '<div class="about-row">Device<span>' + esc(st.native.model || 'Android') + '</span></div>' +
        '<div class="about-row">Engine Needs<span>Android 5.0+</span></div>' +
        '<div class="about-row">Launcher Needs<span>Android 5.0+</span></div>';
    } else {
      inner = '<div class="about-head">Credits &amp; Legal</div>' +
        '<div class="about-row">Project<span>Fan-made launcher</span></div>' +
        '<div class="about-row">Apple / iPod<span>Not affiliated</span></div>' +
        '<div class="about-row">InnerTubeX (Metrolist)<span>GPL-3.0</span></div>' +
        '<div class="about-row">Music Library<span>YouTube Music</span></div>' +
        '<div class="about-row">Media3 ExoPlayer<span>Apache-2.0</span></div>' +
        '<div class="about-row">Open Sans<span>SIL OFL 1.1</span></div>' +
        '<div class="about-row">Artwork<span>Generated / YouTube</span></div>' +
        '<div class="about-row">Source Code<span>Nathmatt22/Ipod-App</span></div>';
    }
    return {
      html: ui.statusbarHtml('About') + '<div class="about-body">' + inner + '</div>' +
        '<div class="about-hint">Page ' + (page + 1) + ' of 3  ·  Turn the wheel to change page</div>',
      cls: 'about-page', interactive: false
    };
  };

  S.updateSliderDom = function () {
    var b = (st.prefs && st.prefs.brightness) || 100;
    var pct = (b - 20) / 80 * 100;
    var fill = $('sliderFill'), thumb = $('sliderThumb'), val = $('sliderValue');
    if (fill) fill.style.width = pct + '%';
    if (thumb) thumb.style.left = pct + '%';
    if (val) val.innerHTML = b + '<small>%</small>';
  };
})();
