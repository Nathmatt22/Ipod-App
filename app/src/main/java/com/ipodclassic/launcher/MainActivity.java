package com.ipodclassic.launcher;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentUris;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.content.res.Configuration;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.drawable.Drawable;
import android.media.AudioManager;
import android.net.Uri;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.provider.AlarmClock;
import android.provider.CalendarContract;
import android.provider.ContactsContract;
import android.provider.Settings;
import android.util.Base64;
import android.util.Log;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.view.inputmethod.InputMethodManager;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Full-screen home launcher that draws an iPod Classic. The music library comes from the
 * embedded InnerTubeX library and audio is played by our own engine (Media3 ExoPlayer);
 * no separate app or server is needed.
 */
public class MainActivity extends Activity {
    private static final String TAG = "iPodLauncher";
    private static final String ASSET_URL = "file:///android_asset/index.html";
    private static final int REQUEST_GOOGLE_SIGN_IN = 4217;
    private static final int REQUEST_CALENDAR_PERMISSION = 5301;
    private static final int REQUEST_CONTACTS_PERMISSION = 5302;

    private WebView webView;
    private Vibrator vibrator;
    private AudioManager audioManager;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final Map<String, String> iconCache = new HashMap<>();
    private volatile boolean pageReady = false;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        IpodEngine.init(getApplicationContext());
        vibrator = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
        audioManager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);

        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
                | WindowManager.LayoutParams.FLAG_FULLSCREEN);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams lp = getWindow().getAttributes();
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(lp);
        }

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.rgb(42, 44, 47));
        webView = new WebView(this);
        webView.setBackgroundColor(Color.rgb(42, 44, 47));
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.setVerticalScrollBarEnabled(false);
        webView.setHorizontalScrollBarEnabled(false);
        webView.setLongClickable(false);
        webView.setHapticFeedbackEnabled(false);
        webView.setOnLongClickListener(v -> true);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setLoadWithOverviewMode(false);
        settings.setUseWideViewPort(false);
        settings.setTextZoom(100);
        settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setAllowFileAccessFromFileURLs(false);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            settings.setSafeBrowsingEnabled(false);
        }

        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
            // Debug builds only: lets adb / Chrome inspect the page and drive tests.
            WebView.setWebContentsDebuggingEnabled(true);
        }
        webView.addJavascriptInterface(new Bridge(), "IpodNative");
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(ConsoleMessage message) {
                Log.d(TAG, "JS " + message.message() + " (" + message.sourceId() + ":" + message.lineNumber() + ")");
                return true;
            }
        });
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return handleExternalUrl(request.getUrl());
            }

            @SuppressWarnings("deprecation")
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return handleExternalUrl(Uri.parse(url));
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                pageReady = true;
                dispatchToJs("window.__iPodNativeReady && window.__iPodNativeReady();");
            }
        });

        root.addView(webView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        setContentView(root);
        applyImmersiveMode();
        webView.loadUrl(ASSET_URL);
    }

    private boolean handleExternalUrl(Uri uri) {
        if (uri == null) {
            return true;
        }
        String scheme = uri.getScheme();
        if ("file".equals(scheme)) {
            return false;
        }
        if ("http".equals(scheme) || "https".equals(scheme)) {
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, uri));
            } catch (ActivityNotFoundException ignored) {
                // Nothing can open the link.
            }
        }
        return true;
    }

    private void applyImmersiveMode() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            getWindow().setDecorFitsSystemWindows(false);
            WindowInsetsController controller = getWindow().getInsetsController();
            if (controller != null) {
                controller.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
                controller.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            }
        } else {
            @SuppressWarnings("deprecation")
            int flags = View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY;
            getWindow().getDecorView().setSystemUiVisibility(flags);
        }
    }

    private void dispatchToJs(final String script) {
        if (webView == null) {
            return;
        }
        mainHandler.post(() -> {
            if (webView != null) {
                webView.evaluateJavascript(script, null);
            }
        });
    }

    private void deliverApiResult(final int callbackId, final boolean ok, final int status, final String body) {
        final String safeBody = body == null ? "" : body;
        final String script = "window.__iPodNativeResponse && window.__iPodNativeResponse("
                + callbackId + "," + (ok ? "true" : "false") + "," + status + "," + JSONObject.quote(safeBody) + ");";
        dispatchToJs(script);
    }

    @Override
    protected void onResume() {
        super.onResume();
        applyImmersiveMode();
        if (pageReady) {
            dispatchToJs("window.iPodApp && window.iPodApp.onResume && window.iPodApp.onResume();");
        }
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (pageReady) {
            dispatchToJs("window.iPodApp && window.iPodApp.onPause && window.iPodApp.onPause();");
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        applyImmersiveMode();
        if (pageReady) {
            dispatchToJs("window.iPodApp && window.iPodApp.onHomePressed && window.iPodApp.onHomePressed();");
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQUEST_GOOGLE_SIGN_IN && resultCode == RESULT_OK) {
            dispatchToJs("window.iPodApp && window.iPodApp.onAccountChanged && window.iPodApp.onAccountChanged();");
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        boolean granted = grantResults != null && grantResults.length > 0
                && grantResults[0] == PackageManager.PERMISSION_GRANTED;
        if (requestCode == REQUEST_CALENDAR_PERMISSION) {
            dispatchToJs("window.iPodApp && window.iPodApp.onNativePermission && window.iPodApp.onNativePermission('calendar', "
                    + (granted ? "true" : "false") + ");");
        } else if (requestCode == REQUEST_CONTACTS_PERMISSION) {
            dispatchToJs("window.iPodApp && window.iPodApp.onNativePermission && window.iPodApp.onNativePermission('contacts', "
                    + (granted ? "true" : "false") + ");");
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            applyImmersiveMode();
        }
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        applyImmersiveMode();
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        // A home launcher stays open: the hardware Back key acts as the iPod Menu button.
        dispatchToJs("window.iPodApp && window.iPodApp.onHardwareBack && window.iPodApp.onHardwareBack();");
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.removeJavascriptInterface("IpodNative");
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    private boolean isDefaultLauncher() {
        try {
            Intent homeIntent = new Intent(Intent.ACTION_MAIN);
            homeIntent.addCategory(Intent.CATEGORY_HOME);
            ResolveInfo resolved = getPackageManager().resolveActivity(homeIntent, PackageManager.MATCH_DEFAULT_ONLY);
            return resolved != null
                    && resolved.activityInfo != null
                    && getPackageName().equals(resolved.activityInfo.packageName);
        } catch (RuntimeException e) {
            return false;
        }
    }

    private JSONObject volumeJson() {
        JSONObject volume = new JSONObject();
        if (audioManager == null) {
            return volume;
        }
        int current = audioManager.getStreamVolume(AudioManager.STREAM_MUSIC);
        int max = Math.max(1, audioManager.getStreamMaxVolume(AudioManager.STREAM_MUSIC));
        int percent = (int) Math.round(current * 100.0 / max);
        try {
            volume.put("percent", percent);
            volume.put("step", current);
            volume.put("max", max);
        } catch (JSONException ignored) {
            // Never happens for plain numbers.
        }
        return volume;
    }

    private JSONObject batteryJson() {
        JSONObject battery = new JSONObject();
        int percent = 100;
        boolean charging = false;
        try {
            Intent status = registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
            if (status != null) {
                int level = status.getIntExtra(BatteryManager.EXTRA_LEVEL, -1);
                int scale = status.getIntExtra(BatteryManager.EXTRA_SCALE, -1);
                if (level >= 0 && scale > 0) {
                    percent = Math.max(0, Math.min(100, Math.round(level * 100f / scale)));
                }
                int plugged = status.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0);
                int chargeState = status.getIntExtra(BatteryManager.EXTRA_STATUS, -1);
                charging = plugged != 0
                        || chargeState == BatteryManager.BATTERY_STATUS_CHARGING
                        || chargeState == BatteryManager.BATTERY_STATUS_FULL;
            }
            battery.put("percent", percent);
            battery.put("charging", charging);
        } catch (Exception ignored) {
            // Fall back to a full battery when the device has no battery broadcast.
        }
        return battery;
    }

    private JSONObject stateJson() {
        JSONObject state = new JSONObject();
        try {
            state.put("hasToken", true);
            state.put("host", "On-device");
            state.put("port", 0);
            state.put("engine", "embedded");
            state.put("isDefaultLauncher", isDefaultLauncher());
            state.put("volume", volumeJson());
            state.put("battery", batteryJson());
            state.put("sdkInt", Build.VERSION.SDK_INT);
            state.put("appVersion", getVersionName());
            state.put("nextAlarm", nextAlarmFormatted());
            state.put("model", (Build.MANUFACTURER + " " + Build.MODEL).trim());
        } catch (JSONException ignored) {
            // Never happens for plain values.
        }
        return state;
    }

    @SuppressWarnings("deprecation")
    private String getVersionName() {
        try {
            return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
        } catch (Exception e) {
            return "2.3.1";
        }
    }

    /* ---------- Extras: installed apps, alarms, calendar and contacts ---------- */

    private String nextAlarmFormatted() {
        try {
            String value = Settings.System.getString(getContentResolver(), "next_alarm_formatted");
            return value == null ? "" : value.trim();
        } catch (RuntimeException e) {
            return "";
        }
    }

    private boolean canHandle(Intent intent) {
        if (intent == null) {
            return false;
        }
        try {
            return !getPackageManager().queryIntentActivities(intent, 0).isEmpty();
        } catch (RuntimeException e) {
            return false;
        }
    }

    private String startExternal(Intent intent) {
        if (!canHandle(intent)) {
            return "none";
        }
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED);
        mainHandler.post(() -> {
            try {
                startActivity(intent);
            } catch (RuntimeException e) {
                Log.w(TAG, "Could not open " + intent, e);
            }
        });
        return "opened";
    }

    private String appsJson() {
        JSONArray out = new JSONArray();
        try {
            Intent intent = new Intent(Intent.ACTION_MAIN);
            intent.addCategory(Intent.CATEGORY_LAUNCHER);
            PackageManager pm = getPackageManager();
            List<ResolveInfo> resolved = pm.queryIntentActivities(intent, 0);
            Set<String> seen = new HashSet<>();
            List<JSONObject> apps = new ArrayList<>();
            for (ResolveInfo ri : resolved) {
                if (ri == null || ri.activityInfo == null || ri.activityInfo.applicationInfo == null) {
                    continue;
                }
                String pkg = ri.activityInfo.packageName;
                if (pkg == null || pkg.equals(getPackageName()) || !seen.add(pkg)) {
                    continue;
                }
                int flags = ri.activityInfo.applicationInfo.flags;
                boolean system = (flags & ApplicationInfo.FLAG_SYSTEM) != 0
                        && (flags & ApplicationInfo.FLAG_UPDATED_SYSTEM_APP) == 0;
                if (system) {
                    continue;
                }
                CharSequence label = ri.loadLabel(pm);
                String name = label == null ? "" : label.toString().trim();
                if (name.isEmpty()) {
                    name = pkg;
                }
                try {
                    JSONObject app = new JSONObject();
                    app.put("package", pkg);
                    app.put("label", name);
                    apps.add(app);
                } catch (JSONException ignored) {
                    // Never happens for plain strings.
                }
            }
            Collections.sort(apps, (a, b) -> a.optString("label").compareToIgnoreCase(b.optString("label")));
            for (JSONObject app : apps) {
                out.put(app);
            }
        } catch (RuntimeException e) {
            Log.w(TAG, "Could not list the installed apps", e);
        }
        return out.toString();
    }

    private String iconDataUrl(String packageName) {
        if (packageName == null || packageName.isEmpty()) {
            return "";
        }
        synchronized (iconCache) {
            String cached = iconCache.get(packageName);
            if (cached != null) {
                return cached;
            }
        }
        String url = "";
        try {
            Drawable drawable = getPackageManager().getApplicationIcon(packageName);
            int size = 128;
            Bitmap bitmap = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
            Canvas canvas = new Canvas(bitmap);
            drawable.setBounds(0, 0, size, size);
            drawable.draw(canvas);
            ByteArrayOutputStream bytes = new ByteArrayOutputStream();
            bitmap.compress(Bitmap.CompressFormat.PNG, 100, bytes);
            bitmap.recycle();
            url = "data:image/png;base64," + Base64.encodeToString(bytes.toByteArray(), Base64.NO_WRAP);
        } catch (Exception e) {
            Log.w(TAG, "Could not load the icon of " + packageName, e);
        }
        synchronized (iconCache) {
            iconCache.put(packageName, url);
        }
        return url;
    }

    private String openAlarmClockApp() {
        Intent show = new Intent(AlarmClock.ACTION_SHOW_ALARMS);
        if (canHandle(show)) {
            return startExternal(show);
        }
        String[] candidates = {
                "com.google.android.deskclock", "com.android.deskclock", "com.sec.android.app.clockpackage",
                "com.oplus.alarmclock", "com.coloros.alarmclock"
        };
        for (String pkg : candidates) {
            Intent launch = getPackageManager().getLaunchIntentForPackage(pkg);
            if (launch != null) {
                return startExternal(launch);
            }
        }
        return "none";
    }

    private String openCalendarApp(long timeMillis) {
        try {
            Uri.Builder builder = CalendarContract.CONTENT_URI.buildUpon();
            if (timeMillis > 0) {
                builder.appendPath(String.valueOf(timeMillis));
            }
            Intent view = new Intent(Intent.ACTION_VIEW, builder.build());
            if (canHandle(view)) {
                return startExternal(view);
            }
        } catch (RuntimeException ignored) {
            // Fall through to the Calendar app intent.
        }
        Intent app = new Intent(Intent.ACTION_MAIN);
        app.addCategory(Intent.CATEGORY_APP_CALENDAR);
        if (canHandle(app)) {
            return startExternal(app);
        }
        return "none";
    }

    private String openContactsApp() {
        Intent app = new Intent(Intent.ACTION_MAIN);
        app.addCategory(Intent.CATEGORY_APP_CONTACTS);
        if (canHandle(app)) {
            return startExternal(app);
        }
        Intent view = new Intent(Intent.ACTION_VIEW, ContactsContract.Contacts.CONTENT_URI);
        if (canHandle(view)) {
            return startExternal(view);
        }
        return "none";
    }

    private String dialNumber(String number) {
        if (number == null || number.trim().isEmpty()) {
            return "none";
        }
        Intent dial = new Intent(Intent.ACTION_DIAL, Uri.fromParts("tel", number.trim(), null));
        if (canHandle(dial)) {
            return startExternal(dial);
        }
        return "none";
    }

    private boolean ensurePermission(String permission, int requestCode) {
        boolean granted;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            granted = checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED;
        } else {
            // Android 5.x grants manifest permissions at install time.
            granted = checkPermission(permission, android.os.Process.myPid(), android.os.Process.myUid())
                    == PackageManager.PERMISSION_GRANTED;
        }
        if (granted) {
            return true;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            mainHandler.post(() -> {
                try {
                    requestPermissions(new String[]{permission}, requestCode);
                } catch (RuntimeException e) {
                    Log.w(TAG, "Could not request " + permission, e);
                }
            });
        }
        return false;
    }

    private String calendarEventsJson() {
        JSONObject out = new JSONObject();
        if (!ensurePermission(Manifest.permission.READ_CALENDAR, REQUEST_CALENDAR_PERMISSION)) {
            try {
                out.put("status", Build.VERSION.SDK_INT >= Build.VERSION_CODES.M ? "permission" : "denied");
                out.put("events", new JSONArray());
            } catch (JSONException ignored) {
                // Never happens for plain values.
            }
            return out.toString();
        }
        JSONArray events = new JSONArray();
        long now = System.currentTimeMillis();
        long end = now + 30L * 24L * 60L * 60L * 1000L;
        Cursor cursor = null;
        try {
            Uri.Builder builder = CalendarContract.Instances.CONTENT_URI.buildUpon();
            ContentUris.appendId(builder, now);
            ContentUris.appendId(builder, end);
            String[] projection = {
                    CalendarContract.Instances.TITLE,
                    CalendarContract.Instances.BEGIN,
                    CalendarContract.Instances.END,
                    CalendarContract.Instances.ALL_DAY,
                    CalendarContract.Instances.EVENT_LOCATION,
                    CalendarContract.Instances.CALENDAR_DISPLAY_NAME
            };
            cursor = getContentResolver().query(builder.build(), projection, null, null,
                    CalendarContract.Instances.BEGIN + " ASC");
            while (cursor != null && cursor.moveToNext() && events.length() < 60) {
                try {
                    String title = cursor.getString(0);
                    String location = cursor.getString(4);
                    String calendar = cursor.getString(5);
                    JSONObject event = new JSONObject();
                    event.put("title", title == null || title.trim().isEmpty() ? "(No title)" : title.trim());
                    event.put("begin", cursor.getLong(1));
                    event.put("end", cursor.getLong(2));
                    event.put("allDay", cursor.getInt(3) == 1);
                    event.put("location", location == null ? "" : location.trim());
                    event.put("calendar", calendar == null ? "" : calendar.trim());
                    events.put(event);
                } catch (JSONException ignored) {
                    // Skip a malformed event.
                }
            }
            out.put("status", "ok");
            out.put("events", events);
        } catch (Exception e) {
            Log.w(TAG, "Could not read the calendar", e);
            try {
                out.put("status", "error");
                out.put("events", new JSONArray());
            } catch (JSONException ignored) {
                // Never happens for plain values.
            }
        } finally {
            if (cursor != null) {
                try {
                    cursor.close();
                } catch (RuntimeException ignored) {
                    // Nothing to do.
                }
            }
        }
        return out.toString();
    }

    private String contactsJson() {
        JSONObject out = new JSONObject();
        if (!ensurePermission(Manifest.permission.READ_CONTACTS, REQUEST_CONTACTS_PERMISSION)) {
            try {
                out.put("status", Build.VERSION.SDK_INT >= Build.VERSION_CODES.M ? "permission" : "denied");
                out.put("contacts", new JSONArray());
            } catch (JSONException ignored) {
                // Never happens for plain values.
            }
            return out.toString();
        }
        JSONArray contacts = new JSONArray();
        Cursor cursor = null;
        Set<String> seen = new HashSet<>();
        try {
            String[] projection = {
                    ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,
                    ContactsContract.CommonDataKinds.Phone.NUMBER
            };
            cursor = getContentResolver().query(ContactsContract.CommonDataKinds.Phone.CONTENT_URI, projection,
                    null, null, ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME + " ASC");
            while (cursor != null && cursor.moveToNext() && contacts.length() < 250) {
                String name = cursor.getString(0);
                String number = cursor.getString(1);
                if (name == null || name.trim().isEmpty() || number == null || number.trim().isEmpty()) {
                    continue;
                }
                if (!seen.add(name.trim() + "\u0000" + number.trim())) {
                    continue;
                }
                try {
                    JSONObject contact = new JSONObject();
                    contact.put("name", name.trim());
                    contact.put("number", number.trim());
                    contacts.put(contact);
                } catch (JSONException ignored) {
                    // Skip a malformed contact.
                }
            }
            out.put("status", "ok");
            out.put("contacts", contacts);
        } catch (Exception e) {
            Log.w(TAG, "Could not read the contacts", e);
            try {
                out.put("status", "error");
                out.put("contacts", new JSONArray());
            } catch (JSONException ignored) {
                // Never happens for plain values.
            }
        } finally {
            if (cursor != null) {
                try {
                    cursor.close();
                } catch (RuntimeException ignored) {
                    // Nothing to do.
                }
            }
        }
        return out.toString();
    }

    /** Methods exposed to the WebView as window.IpodNative. */
    public class Bridge {
        @JavascriptInterface
        public String getState() {
            return stateJson().toString();
        }

        @JavascriptInterface
        public void api(String callbackId, String method, String operation, String body) {
            int id;
            try {
                id = Integer.parseInt(callbackId);
            } catch (NumberFormatException e) {
                return;
            }
            IpodEngine.dispatch(id, method == null ? "GET" : method, operation == null ? "" : operation,
                    body == null ? "" : body,
                    (resultId, ok, status, responseBody) -> deliverApiResult(resultId, ok, status, responseBody));
        }

        @JavascriptInterface
        public void haptic(String kind) {
            if (vibrator == null || !vibrator.hasVibrator()) {
                return;
            }
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    VibrationEffect effect;
                    boolean amplitude = vibrator.hasAmplitudeControl();
                    if ("error".equals(kind)) {
                        long[] timings = {0, 28, 40, 28};
                        int[] amps = {0, 150, 0, 150};
                        effect = amplitude
                                ? VibrationEffect.createWaveform(timings, amps, -1)
                                : VibrationEffect.createWaveform(timings, -1);
                    } else {
                        long duration;
                        int amp;
                        if ("tick".equals(kind)) {
                            duration = 9;
                            amp = 90;
                        } else if ("select".equals(kind)) {
                            duration = 24;
                            amp = 200;
                        } else {
                            duration = 16;
                            amp = 145;
                        }
                        effect = amplitude
                                ? VibrationEffect.createOneShot(duration, amp)
                                : VibrationEffect.createOneShot(duration, VibrationEffect.DEFAULT_AMPLITUDE);
                    }
                    vibrator.vibrate(effect);
                } else {
                    if ("error".equals(kind)) {
                        vibrator.vibrate(new long[]{0, 28, 40, 28}, -1);
                    } else if ("tick".equals(kind)) {
                        vibrator.vibrate(10);
                    } else if ("select".equals(kind)) {
                        vibrator.vibrate(24);
                    } else {
                        vibrator.vibrate(16);
                    }
                }
            } catch (RuntimeException e) {
                Log.w(TAG, "Haptic feedback failed", e);
            }
        }

        @JavascriptInterface
        public String changeVolume(int delta) {
            if (audioManager != null && delta != 0) {
                try {
                    audioManager.adjustStreamVolume(AudioManager.STREAM_MUSIC,
                            delta > 0 ? AudioManager.ADJUST_RAISE : AudioManager.ADJUST_LOWER, 0);
                } catch (RuntimeException e) {
                    Log.w(TAG, "Volume change failed", e);
                }
            }
            return volumeJson().toString();
        }

        @JavascriptInterface
        public String getVolume() {
            return volumeJson().toString();
        }

        @JavascriptInterface
        public String pasteClipboard() {
            try {
                ClipboardManager clipboard = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                if (clipboard != null && clipboard.hasPrimaryClip()) {
                    ClipData clip = clipboard.getPrimaryClip();
                    if (clip != null && clip.getItemCount() > 0) {
                        CharSequence text = clip.getItemAt(0).coerceToText(MainActivity.this);
                        return text == null ? "" : text.toString().trim();
                    }
                }
            } catch (RuntimeException e) {
                Log.w(TAG, "Clipboard read failed", e);
            }
            return "";
        }

        @JavascriptInterface
        public String openHomeSettings() {
            try {
                Intent intent;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                    intent = new Intent(Settings.ACTION_HOME_SETTINGS);
                } else {
                    intent = new Intent(Settings.ACTION_SETTINGS);
                }
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(intent);
                return "opened";
            } catch (RuntimeException e) {
                try {
                    Intent fallback = new Intent(Settings.ACTION_SETTINGS);
                    fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(fallback);
                    return "opened";
                } catch (RuntimeException ignored) {
                    return "none";
                }
            }
        }

        @JavascriptInterface
        public void showKeyboard() {
            mainHandler.post(() -> {
                if (webView == null) {
                    return;
                }
                try {
                    webView.requestFocus();
                    InputMethodManager imm = (InputMethodManager) getSystemService(Context.INPUT_METHOD_SERVICE);
                    if (imm != null) {
                        imm.showSoftInput(webView, InputMethodManager.SHOW_IMPLICIT);
                    }
                } catch (RuntimeException e) {
                    Log.w(TAG, "Could not show the keyboard", e);
                }
            });
        }

        @JavascriptInterface
        public void hideKeyboard() {
            mainHandler.post(() -> {
                try {
                    InputMethodManager imm = (InputMethodManager) getSystemService(Context.INPUT_METHOD_SERVICE);
                    if (imm != null && webView != null) {
                        imm.hideSoftInputFromWindow(webView.getWindowToken(), 0);
                    }
                } catch (RuntimeException e) {
                    Log.w(TAG, "Could not hide the keyboard", e);
                }
            });
        }

        @JavascriptInterface
        public String openGoogleSignIn() {
            mainHandler.post(() -> {
                try {
                    startActivityForResult(new Intent(MainActivity.this, AccountLoginActivity.class), REQUEST_GOOGLE_SIGN_IN);
                } catch (RuntimeException e) {
                    Log.w(TAG, "Could not open Google sign-in", e);
                }
            });
            return "opened";
        }

        @JavascriptInterface
        public String refreshState() {
            return stateJson().toString();
        }

        @JavascriptInterface
        public String listApps() {
            return appsJson();
        }

        @JavascriptInterface
        public String getAppIcon(String packageName) {
            return iconDataUrl(packageName);
        }

        @JavascriptInterface
        public String launchApp(String packageName) {
            if (packageName == null || packageName.trim().isEmpty()) {
                return "none";
            }
            return startExternal(getPackageManager().getLaunchIntentForPackage(packageName.trim()));
        }

        @JavascriptInterface
        public String openAlarmClock() {
            return openAlarmClockApp();
        }

        @JavascriptInterface
        public String calendarEvents() {
            return calendarEventsJson();
        }

        @JavascriptInterface
        public String openCalendar(String timeMillis) {
            long time = 0;
            try {
                time = Long.parseLong(timeMillis == null ? "" : timeMillis.trim());
            } catch (NumberFormatException ignored) {
                // Open the calendar without a date.
            }
            return openCalendarApp(time);
        }

        @JavascriptInterface
        public String listContacts() {
            return contactsJson();
        }

        @JavascriptInterface
        public String dial(String number) {
            return dialNumber(number);
        }

        @JavascriptInterface
        public String openContactsApp() {
            return MainActivity.this.openContactsApp();
        }
    }
}
