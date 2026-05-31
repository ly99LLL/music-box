package com.musicbox

import android.content.Intent
import android.os.Bundle
import android.util.Log
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.appcompat.app.AppCompatActivity
import org.json.JSONObject

/**
 * Main Activity — hosts the WebView that runs the Dashboard, Math Agent, and Music Agent.
 *
 * Architecture (Sprint 1):
 *   MockSensorProvider (Native) → JSBridge → Web EventBus → MathAgent → MusicAgent → Dashboard
 *
 * The Web assets (index.html + js/css) are loaded from the assets/ directory.
 */
class MainActivity : AppCompatActivity() {

    companion object {
        private const val TAG = "MainActivity"
    }

    private lateinit var webView: WebView
    private lateinit var jsBridge: JSBridge
    private var mockSensor: MockSensorProvider? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        Log.i(TAG, "MainActivity onCreate")

        // Setup JSBridge
        jsBridge = JSBridge { topic, payload ->
            handleWebMessage(topic, payload)
        }

        // Setup WebView
        webView = WebView(this).apply {
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                allowFileAccess = true
                // Allow mixed content for dev
                if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.LOLLIPOP) {
                    mixedContentMode = android.webkit.WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
                }
            }
            addJavascriptInterface(jsBridge, JSBridge.BRIDGE_NAME)
            webViewClient = WebViewClient()
            webChromeClient = WebChromeClient()

            // Load the dashboard from assets
            loadUrl("file:///android_asset/index.html")
        }
        setContentView(webView)

        // Start Foreground Service for keep-alive
        startService(Intent(this, MusicBoxService::class.java))

        // Start mock sensor pump — pushes data into Web via JSBridge
        mockSensor = MockSensorProvider { data ->
            jsBridge.sendToWeb(webView, "sensor_stream", data)
        }.also { it.start() }
    }

    /**
     * Handle messages from Web → Native.
     * In Sprint 1, we mainly log them. In Sprint 3, audio_control commands
     * will trigger ExoPlayer crossfade.
     */
    private fun handleWebMessage(topic: String, payload: JSONObject) {
        Log.d(TAG, "Web → Native: topic=$topic")
        when (topic) {
            "audio_control" -> {
                val command = payload.optString("command", "")
                val streamUrl = payload.optString("stream_url", "")
                val fadeMs = payload.optInt("fade_duration_ms", 2000)
                Log.i(TAG, "Audio control: $command url=$streamUrl fade=$fadeMs ms")
                // Sprint 3: ExoPlayer crossfade implementation
            }
            "bus_log" -> {
                // Already handled on Web side; native just logs
            }
            else -> {
                Log.d(TAG, "Unhandled Web topic: $topic")
            }
        }
    }

    override fun onDestroy() {
        mockSensor?.stop()
        super.onDestroy()
    }
}
