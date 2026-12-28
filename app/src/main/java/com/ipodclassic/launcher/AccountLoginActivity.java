package com.ipodclassic.launcher;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Google sign-in screen for the embedded YouTube Music engine.
 * Loads the Google login page in a WebView, then reads the YouTube Music cookies and page
 * config (visitor data, data sync id, auth user) and hands them to IpodEngine.
 *
 * The sign-in check does not rely on a single page-load event: Google can return to
 * YouTube Music through an in-page navigation that never reports a finished page load.
 * The screen polls while the WebView is on YouTube Music, and the top bar offers a
 * "Complete" button to finish sign-in on demand.
 */
public class AccountLoginActivity extends Activity {
    private static final String TAG = "iPodLogin";
    private static final String LOGIN_URL =
            "https://accounts.google.com/ServiceLogin?continue=https%3A%2F%2Fmusic.youtube.com%2F";
    private static final String CONFIG_JS =
            "(function(){try{var c=(window.yt&&window.yt.config_)||{};"
                    + "var d=(window.ytcfg&&window.ytcfg.data_)||{};"
                    + "function pick(k){var v=c[k];if(v===undefined||v===null||v===''){v=d[k];}"
                    + "return (v===undefined||v===null)?'':String(v);}"
                    + "return JSON.stringify({visitor:pick('VISITOR_DATA'),"
                    + "dataSyncId:pick('DATASYNC_ID'),"
                    + "authUser:pick('SESSION_INDEX')});"
                    + "}catch(e){return '';}})()";
    private static final String[] COOKIE_URLS = {
            "https://music.youtube.com",
            "https://www.youtube.com",
            "https://youtube.com",
            "https://m.youtube.com"
    };
    private static final long POLL_INTERVAL_MS = 1200L;
    private static final long CONFIG_RETRY_MS = 600L;
    private static final int CONFIG_ATTEMPTS = 5;
    private static final int VALIDATION_RETRIES = 2;

    private WebView webView;
    private View overlay;
    private ProgressBar progressBar;
    private TextView statusView;
    private TextView retryView;
    private TextView completeView;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private boolean extracting = false;
    private boolean done = false;
    private int attempts = 0;
    private String currentUrl = "";

    private final Runnable poller = new Runnable() {
        @Override
        public void run() {
            if (done) {
                return;
            }
            if (!extracting && isMusicUrl(currentUrl)) {
                String cookie = collectCookies();
                if (hasAuthCookie(cookie)) {
                    maybeExtract(false);
                }
            }
            mainHandler.postDelayed(this, POLL_INTERVAL_MS);
        }
    };

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.WHITE);

        LinearLayout bar = new LinearLayout(this);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setBackgroundColor(Color.rgb(31, 139, 216));
        bar.setPadding(dp(4), 0, dp(4), 0);

        TextView cancel = new TextView(this);
        cancel.setText("Cancel");
        cancel.setTextColor(Color.WHITE);
        cancel.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        cancel.setPadding(dp(10), dp(11), dp(10), dp(11));
        cancel.setOnClickListener(v -> {
            if (!done) {
                setResult(RESULT_CANCELED);
                finish();
            }
        });
        bar.addView(cancel);

        TextView title = new TextView(this);
        title.setText("Sign in with Google");
        title.setTextColor(Color.WHITE);
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        title.setGravity(Gravity.CENTER);
        bar.addView(title, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        completeView = new TextView(this);
        completeView.setText("Complete");
        completeView.setTextColor(Color.WHITE);
        completeView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        completeView.setPadding(dp(10), dp(11), dp(10), dp(11));
        completeView.setVisibility(View.INVISIBLE);
        completeView.setOnClickListener(v -> {
            if (done || extracting) {
                return;
            }
            attempts = 0;
            maybeExtract(true);
        });
        bar.addView(completeView);
        root.addView(bar, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        FrameLayout content = new FrameLayout(this);
        root.addView(content, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));

        webView = new WebView(this);
        webView.setBackgroundColor(Color.WHITE);
        configureWebView(webView);
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int newProgress) {
                if (newProgress >= 85 && overlay != null && overlay.getVisibility() == View.VISIBLE
                        && !extracting && retryView.getVisibility() != View.VISIBLE) {
                    overlay.setVisibility(View.GONE);
                }
            }
        });
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageStarted(WebView view, String url, Bitmap favicon) {
                if (url != null) {
                    currentUrl = url;
                    updateCompleteButton();
                }
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                if (url != null) {
                    currentUrl = url;
                    updateCompleteButton();
                }
                if (isMusicUrl(currentUrl)) {
                    maybeExtract(false);
                } else if (!extracting && retryView.getVisibility() != View.VISIBLE) {
                    hideOverlay();
                }
            }

            @Override
            public void doUpdateVisitedHistory(WebView view, String url, boolean isReload) {
                if (url == null) {
                    return;
                }
                currentUrl = url;
                updateCompleteButton();
                if (isMusicUrl(url)) {
                    maybeExtract(false);
                }
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return blockNonHttps(request.getUrl());
            }

            @SuppressWarnings("deprecation")
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return blockNonHttps(Uri.parse(url));
            }
        });
        content.addView(webView, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        buildOverlay();
        content.addView(overlay, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        setContentView(root);
        webView.loadUrl(LOGIN_URL);
        mainHandler.postDelayed(poller, POLL_INTERVAL_MS);
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private void buildOverlay() {
        FrameLayout box = new FrameLayout(this);
        box.setBackgroundColor(Color.argb(238, 255, 255, 255));
        LinearLayout column = new LinearLayout(this);
        column.setOrientation(LinearLayout.VERTICAL);
        column.setGravity(Gravity.CENTER_HORIZONTAL);
        column.setPadding(dp(24), dp(24), dp(24), dp(24));
        progressBar = new ProgressBar(this);
        column.addView(progressBar);
        statusView = new TextView(this);
        statusView.setTextColor(Color.rgb(40, 42, 46));
        statusView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        statusView.setGravity(Gravity.CENTER);
        statusView.setPadding(0, dp(14), 0, dp(6));
        column.addView(statusView);
        retryView = new TextView(this);
        retryView.setText("Try Again");
        retryView.setTextColor(Color.rgb(23, 118, 196));
        retryView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        retryView.setPadding(dp(14), dp(10), dp(14), dp(10));
        retryView.setVisibility(View.GONE);
        retryView.setOnClickListener(v -> retry());
        column.addView(retryView);
        box.addView(column, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER));
        overlay = box;
        showLoading("Loading Google sign-in…");
    }

    private void retry() {
        attempts = 0;
        extracting = false;
        done = false;
        if (isMusicUrl(currentUrl)) {
            showLoading("Checking YouTube Music sign-in…");
            if (hasAuthCookie(collectCookies())) {
                maybeExtract(false);
            } else {
                mainHandler.postDelayed(() -> {
                    if (!done && !extracting && retryView.getVisibility() != View.VISIBLE) {
                        hideOverlay();
                    }
                }, 2500);
            }
            return;
        }
        showLoading("Loading Google sign-in…");
        if (webView != null) {
            webView.loadUrl(LOGIN_URL);
        }
    }

    private void showLoading(String message) {
        if (overlay == null) {
            return;
        }
        overlay.setVisibility(View.VISIBLE);
        progressBar.setVisibility(View.VISIBLE);
        retryView.setVisibility(View.GONE);
        statusView.setText(message);
    }

    private void showError(String message) {
        if (overlay == null) {
            return;
        }
        overlay.setVisibility(View.VISIBLE);
        progressBar.setVisibility(View.GONE);
        retryView.setVisibility(View.VISIBLE);
        statusView.setText(message + "\n\nWhen YouTube Music is open, tap Complete at the top. You can also press Cancel and use Token sign-in.");
    }

    private void hideOverlay() {
        if (overlay != null) {
            overlay.setVisibility(View.GONE);
        }
    }

    private void updateCompleteButton() {
        if (completeView == null) {
            return;
        }
        boolean show = !done && isMusicUrl(currentUrl);
        completeView.setVisibility(show ? View.VISIBLE : View.INVISIBLE);
        completeView.setEnabled(show);
    }

    private void configureWebView(WebView view) {
        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setJavaScriptCanOpenWindowsAutomatically(true);
        settings.setSupportMultipleWindows(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setSupportZoom(true);
        settings.setBuiltInZoomControls(true);
        settings.setDisplayZoomControls(false);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setUserAgentString(WebSettings.getDefaultUserAgent(this));
        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(true);
        cookies.setAcceptThirdPartyCookies(view, true);
    }

    private static boolean blockNonHttps(Uri uri) {
        if (uri == null) {
            return true;
        }
        return !"https".equalsIgnoreCase(uri.getScheme());
    }

    private static boolean isMusicUrl(String url) {
        if (url == null) {
            return false;
        }
        Uri uri = Uri.parse(url);
        return "https".equalsIgnoreCase(uri.getScheme())
                && "music.youtube.com".equalsIgnoreCase(uri.getHost());
    }

    private static String hostOf(String url) {
        if (url == null) {
            return "";
        }
        try {
            String host = Uri.parse(url).getHost();
            return host == null ? "" : host;
        } catch (RuntimeException error) {
            return "";
        }
    }

    /** Merges the cookies of the YouTube hosts so no sign-in cookie is left out. */
    private static String collectCookies() {
        CookieManager cookies = CookieManager.getInstance();
        Map<String, String> merged = new LinkedHashMap<>();
        for (String url : COOKIE_URLS) {
            String raw;
            try {
                raw = cookies.getCookie(url);
            } catch (RuntimeException error) {
                continue;
            }
            if (raw == null || raw.isEmpty()) {
                continue;
            }
            for (String part : raw.split(";")) {
                String item = part.trim();
                int eq = item.indexOf('=');
                if (eq <= 0) {
                    continue;
                }
                String name = item.substring(0, eq).trim();
                if (!name.isEmpty() && !merged.containsKey(name)) {
                    merged.put(name, item);
                }
            }
        }
        StringBuilder builder = new StringBuilder();
        for (String item : merged.values()) {
            if (builder.length() > 0) {
                builder.append("; ");
            }
            builder.append(item);
        }
        return builder.toString();
    }

    private static boolean hasAuthCookie(String cookie) {
        if (cookie == null || cookie.isEmpty()) {
            return false;
        }
        for (String part : cookie.split(";")) {
            int eq = part.indexOf('=');
            if (eq <= 0) {
                continue;
            }
            String name = part.substring(0, eq).trim();
            String value = part.substring(eq + 1).trim();
            if (value.isEmpty()) {
                continue;
            }
            if ("SAPISID".equals(name)
                    || "__Secure-3PAPISID".equals(name)
                    || "__Secure-1PAPISID".equals(name)) {
                return true;
            }
        }
        return false;
    }

    private void maybeExtract(boolean manual) {
        if (done || extracting) {
            return;
        }
        String cookie = collectCookies();
        if (!hasAuthCookie(cookie)) {
            Log.i(TAG, "Sign-in not ready: host=" + hostOf(currentUrl) + " authCookie=false");
            if (manual) {
                Toast.makeText(this, "Still waiting for Google sign-in to finish.", Toast.LENGTH_SHORT).show();
            } else if (overlay != null && overlay.getVisibility() == View.VISIBLE
                    && retryView.getVisibility() != View.VISIBLE) {
                hideOverlay();
            }
            return;
        }
        extracting = true;
        showLoading("Signing in to YouTube Music…");
        Log.i(TAG, "Sign-in page ready: host=" + hostOf(currentUrl) + " authCookie=true");
        final String finalCookie = cookie;
        mainHandler.postDelayed(() -> readConfigAndValidate(finalCookie, 0), CONFIG_RETRY_MS);
    }

    private void readConfigAndValidate(String cookie, int configAttempt) {
        if (done || isFinishing()) {
            extracting = false;
            return;
        }
        if (webView == null) {
            extracting = false;
            showError("Sign-in failed.");
            return;
        }
        webView.evaluateJavascript(CONFIG_JS, value -> {
            if (done || isFinishing()) {
                extracting = false;
                return;
            }
            JSONObject config = parseConfigResult(value);
            String visitor = config.optString("visitor", "");
            String dataSyncId = config.optString("dataSyncId", "");
            String authUser = config.optString("authUser", "");
            if (visitor.isEmpty() && configAttempt + 1 < CONFIG_ATTEMPTS) {
                mainHandler.postDelayed(() -> readConfigAndValidate(cookie, configAttempt + 1), CONFIG_RETRY_MS);
                return;
            }
            Log.i(TAG, "Sign-in config: visitor=" + !visitor.isEmpty()
                    + " dataSync=" + !dataSyncId.isEmpty()
                    + " authUser=" + !authUser.isEmpty());
            validateInBackground(cookie, visitor, dataSyncId, authUser);
        });
    }

    private static JSONObject parseConfigResult(String value) {
        if (value == null || value.isEmpty() || "null".equals(value)) {
            return new JSONObject();
        }
        String decoded = value;
        try {
            JSONArray wrapper = new JSONArray("[" + value + "]");
            decoded = wrapper.optString(0, "");
        } catch (Exception ignored) {
            // Value was not a JSON string.
        }
        try {
            return new JSONObject(decoded);
        } catch (Exception ignored) {
            return new JSONObject();
        }
    }

    private void validateInBackground(String cookie, String visitor, String dataSyncId, String authUser) {
        new Thread(() -> {
            String result = IpodEngine.completeSignInFromLogin(cookie, visitor, dataSyncId, authUser);
            mainHandler.post(() -> onValidationResult(result));
        }, "iPodSignIn").start();
    }

    private void onValidationResult(String result) {
        if (done) {
            return;
        }
        extracting = false;
        String error = "Sign-in failed.";
        String name = "YouTube Music";
        boolean ok = false;
        try {
            JSONObject json = new JSONObject(result);
            ok = json.optBoolean("ok", false);
            if (ok) {
                JSONObject account = json.optJSONObject("account");
                if (account != null) {
                    name = account.optString("name", name);
                }
            } else {
                error = json.optString("error", error);
            }
        } catch (Exception ignored) {
            // Keep defaults.
        }
        if (ok) {
            done = true;
            updateCompleteButton();
            Log.i(TAG, "Sign-in accepted");
            showLoading("Signed in as " + name + "…");
            final String signedInName = name;
            mainHandler.postDelayed(() -> {
                if (isFinishing()) {
                    return;
                }
                setResult(RESULT_OK, new Intent().putExtra("accountName", signedInName));
                finish();
            }, 450);
            return;
        }
        Log.w(TAG, "Sign-in validation failed: " + error);
        attempts++;
        if (attempts <= VALIDATION_RETRIES && isMusicUrl(currentUrl) && hasAuthCookie(collectCookies())) {
            showLoading("Waiting for YouTube Music sign-in…");
            mainHandler.postDelayed(() -> {
                if (done || isFinishing()) {
                    return;
                }
                if (hasAuthCookie(collectCookies())) {
                    maybeExtract(false);
                } else {
                    extracting = false;
                    hideOverlay();
                }
            }, 1500);
        } else {
            showError(error);
        }
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
            return;
        }
        setResult(RESULT_CANCELED);
        super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        mainHandler.removeCallbacksAndMessages(null);
        if (webView != null) {
            webView.stopLoading();
            webView.setWebChromeClient(null);
            webView.setWebViewClient(null);
            webView.removeAllViews();
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
