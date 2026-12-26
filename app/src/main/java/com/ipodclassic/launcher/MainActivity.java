package com.ipodclassic.launcher;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.content.res.Configuration;
import android.graphics.Color;
import android.media.AudioManager;
import android.net.Uri;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.provider.Settings;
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

import org.json.JSONException;
import org.json.JSONObject;

/**
 * Full-screen home launcher that draws an iPod Classic. Music comes from the embedded
 * Metrolist engine (InnerTubeX + Media3 ExoPlayer); no separate app or server is needed.
 */
public class MainActivity extends Activity {
    private static final String TAG = "iPodLauncher";
    private static final String ASSET_URL = "file:///android_asset/index.html";
    private static final int REQUEST_GOOGLE_SIGN_IN = 4217;

    private WebView webView;
    private Vibrator vibrator;
    private AudioManager audioManager;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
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
            return "2.1.0";
        }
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
    }
}
