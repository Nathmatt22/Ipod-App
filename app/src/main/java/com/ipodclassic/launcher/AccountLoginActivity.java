package com.ipodclassic.launcher;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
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

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Google sign-in screen for the embedded YouTube Music engine.
 * Loads the Google login page in a WebView, then reads the YouTube Music cookies and page
 * config (visitor data, data sync id, auth user) and hands them to IpodEngine.
 */
public class AccountLoginActivity extends Activity {
    private static final String LOGIN_URL =
            "https://accounts.google.com/ServiceLogin?continue=https%3A%2F%2Fmusic.youtube.com%2F";
    private static final String CONFIG_JS =
            "(function(){try{var c=(window.yt&&window.yt.config_)||{};"
                    + "return JSON.stringify({visitor:c.VISITOR_DATA||'',"
                    + "dataSyncId:c.DATASYNC_ID||'',"
                    + "authUser:(c.SESSION_INDEX===undefined||c.SESSION_INDEX===null)?'':String(c.SESSION_INDEX)});"
                    + "}catch(e){return '';}})()";

    private WebView webView;
    private View overlay;
    private ProgressBar progressBar;
    private TextView statusView;
    private TextView retryView;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private boolean extracting = false;
    private boolean done = false;
    private int attempts = 0;
    private String lastUrl = "";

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

        TextView spacer = new TextView(this);
        spacer.setText("Cancel");
        spacer.setTextColor(Color.TRANSPARENT);
        spacer.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        spacer.setPadding(dp(10), dp(11), dp(10), dp(11));
        bar.addView(spacer);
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
            public void onPageFinished(WebView view, String url) {
                lastUrl = url == null ? "" : url;
                if (isMusicUrl(lastUrl)) {
                    maybeExtract();
                } else if (!extracting && retryView.getVisibility() != View.VISIBLE) {
                    hideOverlay();
                }
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri == null) {
                    return true;
                }
                return !"https".equalsIgnoreCase(uri.getScheme());
            }
        });
        content.addView(webView, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        buildOverlay();
        content.addView(overlay, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        setContentView(root);
        webView.loadUrl(LOGIN_URL);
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
        retryView.setOnClickListener(v -> {
            attempts = 0;
            extracting = false;
            done = false;
            showLoading("Loading Google sign-in…");
            if (webView != null) {
                webView.loadUrl(LOGIN_URL);
            }
        });
        column.addView(retryView);
        box.addView(column, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER));
        overlay = box;
        showLoading("Loading Google sign-in…");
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
        statusView.setText(message + "\n\nYou can also press Cancel and use Token sign-in.");
    }

    private void hideOverlay() {
        if (overlay != null) {
            overlay.setVisibility(View.GONE);
        }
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

    private static boolean isMusicUrl(String url) {
        if (url == null) {
            return false;
        }
        Uri uri = Uri.parse(url);
        return "https".equalsIgnoreCase(uri.getScheme())
                && "music.youtube.com".equalsIgnoreCase(uri.getHost());
    }

    private static boolean hasAuthCookie(String cookie) {
        if (cookie == null || cookie.isEmpty()) {
            return false;
        }
        return cookie.contains("SAPISID=")
                || cookie.contains("__Secure-3PAPISID=")
                || cookie.contains("__Secure-1PAPISID=");
    }

    private void maybeExtract() {
        if (done) {
            return;
        }
        String cookie = CookieManager.getInstance().getCookie("https://music.youtube.com");
        if (!hasAuthCookie(cookie)) {
            if (!extracting) {
                hideOverlay();
            }
            return;
        }
        if (extracting) {
            return;
        }
        extracting = true;
        showLoading("Signing in to YouTube Music…");
        final String finalCookie = cookie;
        mainHandler.postDelayed(() -> {
            if (done || webView == null) {
                extracting = false;
                return;
            }
            webView.evaluateJavascript(CONFIG_JS, value -> {
                if (done) {
                    extracting = false;
                    return;
                }
                JSONObject config = parseConfigResult(value);
                validateInBackground(
                        finalCookie,
                        config.optString("visitor", ""),
                        config.optString("dataSyncId", ""),
                        config.optString("authUser", ""));
            });
        }, 800);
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
        attempts++;
        if (attempts <= 2 && isMusicUrl(lastUrl)) {
            showLoading("Waiting for YouTube Music sign-in…");
            mainHandler.postDelayed(() -> {
                if (!done && !isFinishing()) {
                    maybeExtract();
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
