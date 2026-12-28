/*
 * Part of iPod Classic Launcher, licensed under GPL-3.0.
 */
package com.ipodclassic.launcher

import android.app.Service
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.ServiceConnection
import android.os.Bundle
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.Message
import android.os.Messenger
import android.util.Log
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import com.metrolist.innertubex.extraction.potoken.PageBoundPoTokenJavaScriptRuntime
import com.metrolist.innertubex.extraction.potoken.PoTokenException
import kotlinx.coroutines.CancellableContinuation
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonPrimitive
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

/**
 * PO token (BotGuard) runtime for old WebViews. InnerTubeX's own WebView runtime needs async/await
 * (Chrome 55) and globalThis (Chrome 71); the stock WebView of Android 5/6 is Chromium 37-44. The
 * BotGuard interpreter itself is ES5, so [LegacyPoTokenPage] runs the same page-bound wrapper with
 * plain promises and `window` in place of `globalThis`.
 *
 * The WebView lives in [LegacyPoTokenService] (`:potoken` process), as in InnerTubeX: a renderer
 * crash on an old WebView then restarts the token process instead of killing the launcher.
 */
class LegacyPoTokenRuntime(context: Context) : PageBoundPoTokenJavaScriptRuntime {
    private val appContext = context.applicationContext
    private val handler = Handler(Looper.getMainLooper())
    private val pending = mutableMapOf<Int, CancellableContinuation<String>>()
    private val waitingForBind = mutableListOf<Pair<String, CancellableContinuation<String>>>()
    private var connection: ServiceConnection? = null
    private var messenger: Messenger? = null
    private var nextId = 0
    private val idleUnbind = Runnable { lost(connection) }

    private val replies =
        Messenger(
            Handler(Looper.getMainLooper()) { message ->
                val continuation = pending.remove(message.arg1)
                if (continuation != null && continuation.isActive) {
                    val data = message.data
                    if (data.getBoolean(LegacyPoTokenIpc.KEY_OK, false)) {
                        continuation.resume(data.getString(LegacyPoTokenIpc.KEY_VALUE).orEmpty())
                    } else {
                        continuation.resumeWithException(
                            PoTokenException(data.getString(LegacyPoTokenIpc.KEY_ERROR) ?: "BotGuard WebView failed"),
                        )
                    }
                    if (pending.isEmpty()) handler.postDelayed(idleUnbind, IDLE_TIMEOUT_MS)
                }
                true
            },
        )

    override val available: Boolean
        get() = true

    override suspend fun evaluate(script: String): String =
        try {
            handler.removeCallbacks(idleUnbind)
            withTimeout(EVALUATE_TIMEOUT_MS) {
                suspendCancellableCoroutine { continuation -> handler.post { dispatch(script, continuation) } }
            }
        } catch (error: TimeoutCancellationException) {
            throw PoTokenException("BotGuard WebView timed out")
        }

    override suspend fun reset() {
        try {
            evaluate(RESET_SCRIPT)
        } catch (error: Exception) {
            if (error is kotlinx.coroutines.CancellationException && error !is TimeoutCancellationException) throw error
            Log.w(TAG, "BotGuard reset skipped: ${error.javaClass.simpleName}")
        }
    }

    /** Main thread only. */
    private fun dispatch(script: String, continuation: CancellableContinuation<String>) {
        if (!continuation.isActive) return
        val service = messenger
        if (service == null) {
            bind()
            waitingForBind += script to continuation
            return
        }
        send(service, script, continuation)
    }

    /** Main thread only. */
    private fun bind() {
        if (connection != null) return
        val conn =
            object : ServiceConnection {
                override fun onServiceConnected(name: ComponentName, service: IBinder) {
                    if (connection !== this) return
                    val bound = Messenger(service)
                    messenger = bound
                    val queued = waitingForBind.toList()
                    waitingForBind.clear()
                    for ((script, continuation) in queued) {
                        if (continuation.isActive) send(bound, script, continuation)
                    }
                }

                // Also called when the token process dies.
                override fun onServiceDisconnected(name: ComponentName) = lost(this)

                override fun onBindingDied(name: ComponentName) = lost(this)

                override fun onNullBinding(name: ComponentName) = lost(this)
            }
        connection = conn
        val bound = try {
            appContext.bindService(Intent(appContext, LegacyPoTokenService::class.java), conn, Context.BIND_AUTO_CREATE)
        } catch (error: Throwable) {
            Log.w(TAG, "Could not bind the token service", error)
            false
        }
        if (!bound) lost(conn)
    }

    /** Main thread only. */
    private fun send(service: Messenger, script: String, continuation: CancellableContinuation<String>) {
        val id = ++nextId
        pending[id] = continuation
        continuation.invokeOnCancellation { handler.post { pending.remove(id) } }
        try {
            service.send(
                Message.obtain(null, LegacyPoTokenIpc.MSG_EVALUATE, id, 0).apply {
                    replyTo = replies
                    data = Bundle().apply { putString(LegacyPoTokenIpc.KEY_SCRIPT, script) }
                },
            )
        } catch (error: Throwable) {
            pending.remove(id)
            continuation.resumeWithException(PoTokenException("PO token service is not reachable: ${error.message}"))
            lost(connection)
        }
    }

    /** Main thread only. Drops the binding; the next request starts a fresh token process. */
    private fun lost(conn: ServiceConnection?) {
        if (conn != null && connection !== conn) return
        handler.removeCallbacks(idleUnbind)
        val previous = connection
        connection = null
        messenger = null
        if (previous != null) {
            try {
                appContext.unbindService(previous)
            } catch (_: IllegalArgumentException) {
                // bindService can fail before Android registers the connection.
            }
        }
        val queued = waitingForBind.toList()
        waitingForBind.clear()
        for ((_, continuation) in queued) {
            if (continuation.isActive) continuation.resumeWithException(PoTokenException("PO token service is unavailable"))
        }
        val error = PoTokenException("PO token service disconnected")
        for (continuation in pending.values.toList()) {
            if (continuation.isActive) continuation.resumeWithException(error)
        }
        pending.clear()
    }

    private companion object {
        const val TAG = "iPodPoToken"
        const val EVALUATE_TIMEOUT_MS = 15_000L
        const val IDLE_TIMEOUT_MS = 6 * 60 * 1000L
        const val RESET_SCRIPT =
            "(function(){window.bgVmFunctions=null;window.poTokenMinter=null;" +
                "try{delete window.__innertubexSignalOutput;delete window.__innertubexSnapshot;" +
                "delete window.__innertubexMinter;delete window.__innertubexToken;}catch(e){}return 'reset';})();"
    }
}

/** Main-process side of the token WebView IPC. */
internal object LegacyPoTokenIpc {
    const val MSG_EVALUATE = 11
    const val MSG_REPLY = 12
    const val KEY_SCRIPT = "script"
    const val KEY_OK = "ok"
    const val KEY_VALUE = "value"
    const val KEY_ERROR = "error"
}

/** Runs the offline BotGuard WebView in the `:potoken` process. */
class LegacyPoTokenService : Service() {
    private val handler = Handler(Looper.getMainLooper())
    private var page: LegacyPoTokenPage? = null
    private var messenger: Messenger? = null

    override fun onCreate() {
        super.onCreate()
        messenger =
            Messenger(
                Handler(Looper.getMainLooper()) { message ->
                    handle(message)
                    true
                },
            )
    }

    override fun onBind(intent: Intent): IBinder? = messenger?.binder

    override fun onDestroy() {
        page?.close()
        page = null
        super.onDestroy()
    }

    private fun handle(message: Message) {
        if (message.what != LegacyPoTokenIpc.MSG_EVALUATE) return
        val replyTo = message.replyTo ?: return
        val requestId = message.arg1
        val script = message.data.getString(LegacyPoTokenIpc.KEY_SCRIPT)
        if (script == null) {
            reply(replyTo, requestId, null, "Missing script")
            return
        }
        val active =
            page ?: try {
                LegacyPoTokenPage(this).also { page = it }
            } catch (error: Throwable) {
                reply(replyTo, requestId, null, "BotGuard WebView unavailable: ${error.message}")
                return
            }
        handler.post {
            active.evaluate(script) { value, error -> reply(replyTo, requestId, value, error) }
        }
    }

    private fun reply(replyTo: Messenger, requestId: Int, value: String?, error: String?) {
        val data =
            Bundle().apply {
                putBoolean(LegacyPoTokenIpc.KEY_OK, error == null)
                if (error == null) putString(LegacyPoTokenIpc.KEY_VALUE, value.orEmpty())
                else putString(LegacyPoTokenIpc.KEY_ERROR, error)
            }
        try {
            replyTo.send(Message.obtain(null, LegacyPoTokenIpc.MSG_REPLY, requestId, 0).apply { this.data = data })
        } catch (_: Throwable) {
            // The launcher is gone; nobody needs the answer.
        }
    }
}

/**
 * Offline WebView on YouTube's origin with an ES5-compatible BotGuard wrapper.
 * Main thread only.
 */
internal class LegacyPoTokenPage(context: Context) {
    private val loaded = CompletableDeferred<Unit>()
    private var closed = false
    private val webView = WebView(context.applicationContext)

    init {
        @Suppress("SetJavaScriptEnabled")
        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = false
            blockNetworkLoads = true
            allowFileAccess = false
            allowContentAccess = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            javaScriptCanOpenWindowsAutomatically = false
            setSupportMultipleWindows(false)
            cacheMode = WebSettings.LOAD_NO_CACHE
        }
        webView.webViewClient =
            object : WebViewClient() {
                override fun onPageFinished(view: WebView, url: String) {
                    loaded.complete(Unit)
                }
            }
        webView.loadDataWithBaseURL(ORIGIN, PAGE_HTML, "text/html", "utf-8", null)
    }

    /** Runs [script] and calls [onResult] on the main thread. */
    fun evaluate(script: String, onResult: (String?, String?) -> Unit) {
        if (closed) {
            onResult(null, "BotGuard WebView is closed")
            return
        }
        val run = Runnable {
            if (closed) {
                onResult(null, "BotGuard WebView is closed")
                return@Runnable
            }
            try {
                webView.evaluateJavascript(adapt(script)) { json -> onResult(decode(json), null) }
            } catch (error: Throwable) {
                onResult(null, "BotGuard WebView failed: ${error.message}")
            }
        }
        if (loaded.isCompleted) {
            run.run()
            return
        }
        Thread {
            val ready =
                try {
                    kotlinx.coroutines.runBlocking { withTimeout(LOAD_TIMEOUT_MS) { loaded.await() } }
                    true
                } catch (_: Throwable) {
                    false
                }
            if (!ready) {
                onResult(null, "BotGuard page did not load")
            } else {
                Handler(Looper.getMainLooper()).post(run)
            }
        }.start()
    }

    fun close() {
        if (closed) return
        closed = true
        loaded.completeExceptionally(PoTokenException("BotGuard WebView is closed"))
        try {
            webView.destroy()
        } catch (_: Throwable) {
            // Already gone.
        }
    }

    private fun adapt(script: String): String {
        // The wrapper uses globalThis and `const` in sloppy mode, which Chromium 37-44 lack.
        val withWindow = script.replace("globalThis", "window")
        return if (withWindow.contains("const result =")) {
            withWindow.replace("const result =", "var result =")
        } else {
            withWindow
        }
    }

    private fun decode(json: String?): String =
        runCatching { Json.parseToJsonElement(json.orEmpty()) as? JsonPrimitive }
            .getOrNull()
            ?.takeUnless { it is JsonNull }
            ?.content
            .orEmpty()

    private companion object {
        const val ORIGIN = "https://www.youtube.com"
        const val LOAD_TIMEOUT_MS = 10_000L

        /** Same page-bound functions as InnerTubeX's PAGE_BOUND_PO_TOKEN_SCRIPT, written for ES5. */
        val ES5_WRAPPER =
            """
            (function () {
              if (!window.globalThis) { window.globalThis = window; }
              if (!Array.from) {
                Array.from = function (list) {
                  var out = [];
                  if (list && typeof list.length === 'number') {
                    for (var i = 0; i < list.length; i++) out.push(list[i]);
                  }
                  return out;
                };
              }
              window.bgVmFunctions = null;
              window.poTokenMinter = null;
              window.loadBotGuard = function (challengeData) {
                var bgVm = window[challengeData.globalName];
                window.bgVmFunctions = null;
                if (!bgVm || !bgVm.a) throw new Error('BotGuard VM is unavailable');
                var vmLoad = bgVm.a(challengeData.program, function (asyncSnapshotFunction, shutdownFunction, passEventFunction, checkCameraFunction) {
                  window.bgVmFunctions = { asyncSnapshotFunction: asyncSnapshotFunction, shutdownFunction: shutdownFunction, passEventFunction: passEventFunction, checkCameraFunction: checkCameraFunction };
                }, true, undefined, function () {}, [[], []], undefined, false,
                  [function () {}, function () {}, function () {}, function () {}, function () {}]);
                return Promise.resolve(vmLoad).then(function () {
                  return new Promise(function (resolve, reject) {
                    var attempts = 0;
                    var interval = setInterval(function () {
                      if (window.bgVmFunctions && window.bgVmFunctions.asyncSnapshotFunction) { clearInterval(interval); resolve(window.bgVmFunctions); }
                      else if (++attempts >= 10000) { clearInterval(interval); reject(new Error('Timed out waiting for BotGuard snapshot')); }
                    }, 1);
                  });
                });
              };
              window.snapshot = function (vmFunctions, webPoSignalOutput) {
                return new Promise(function (resolve, reject) {
                  try { vmFunctions.asyncSnapshotFunction(function (response) { resolve(response); },
                    [undefined, undefined, webPoSignalOutput, undefined]); } catch (error) { reject(error); }
                });
              };
              window.runBotGuard = function (challengeData) {
                var interpreter = challengeData.interpreterJavascript.privateDoNotAccessOrElseSafeScriptWrappedValue;
                if (!interpreter) throw new Error('BotGuard interpreter is unavailable');
                new Function(interpreter)();
                var webPoSignalOutput = [];
                return window.loadBotGuard({ globalName: challengeData.globalName, program: challengeData.program })
                  .then(function (vmFunctions) { return window.snapshot(vmFunctions, webPoSignalOutput); })
                  .then(function (response) { return { webPoSignalOutput: webPoSignalOutput, botguardResponse: response }; });
              };
              window.createPoTokenMinter = function (webPoSignalOutput, integrityToken) {
                var getMinter = webPoSignalOutput[0];
                if (typeof getMinter !== 'function') throw new Error('BotGuard minter factory is unavailable');
                return Promise.resolve(getMinter(integrityToken)).then(function (minter) {
                  if (typeof minter !== 'function') throw new Error('BotGuard minter is unavailable');
                  window.poTokenMinter = minter;
                  return 'ready';
                });
              };
              window.obtainPoToken = function (identifier) {
                if (!window.poTokenMinter) throw new Error('BotGuard minter has not been initialized');
                return Promise.resolve(window.poTokenMinter(identifier)).then(function (result) {
                  if (!(result instanceof Uint8Array)) throw new Error('BotGuard returned an invalid token');
                  return result;
                });
              };
            })();
            """.trimIndent()

        val PAGE_HTML =
            "<!DOCTYPE html><html><head><title></title><script>" + ES5_WRAPPER + "</script></head><body></body></html>"
    }
}
