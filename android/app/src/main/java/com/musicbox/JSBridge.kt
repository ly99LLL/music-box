package com.musicbox

import android.util.Log
import android.webkit.JavascriptInterface
import org.json.JSONObject

/**
 * JSBridge — Bidirectional Native ↔ Web communication channel.
 *
 * Web → Native:  window.MusicBoxNative.post(jsonString)
 * Native → Web:  webView.evaluateJavascript("EventBus.publish('topic', data)")
 *
 * In Sprint 1, the bridge carries mock sensor data.
 * In Sprint 2, it carries real Android sensor readings.
 */
class JSBridge(
    private val onMessage: (topic: String, payload: JSONObject) -> Unit
) {
    companion object {
        private const val TAG = "JSBridge"
        const val BRIDGE_NAME = "MusicBoxNative"
    }

    /**
     * Called from JavaScript: MusicBoxNative.post(jsonString)
     */
    @JavascriptInterface
    fun post(json: String) {
        try {
            val msg = JSONObject(json)
            val topic = msg.optString("topic", "")
            val payload = msg.optJSONObject("payload") ?: JSONObject()

            Log.d(TAG, "Web → Native: topic=$topic payload=$payload")
            onMessage(topic, payload)
        } catch (e: Exception) {
            Log.e(TAG, "Failed to parse Web message: $json", e)
        }
    }

    /**
     * Convenience: wrap a topic+payload into JSON and send to Web.
     * The web side expects messages via EventBus.publish().
     *
     * We inject a JS call that publishes to the EventBus directly.
     */
    fun sendToWeb(webView: android.webkit.WebView, topic: String, payload: JSONObject) {
        val msg = JSONObject().apply {
            put("topic", topic)
            put("payload", payload)
        }
        val escaped = msg.toString().replace("\\", "\\\\").replace("'", "\\'")
        val js = "if(window.EventBus)window.EventBus.publish('$topic',$escaped.payload);"
        webView.post {
            webView.evaluateJavascript(js, null)
        }
        Log.d(TAG, "Native → Web: topic=$topic")
    }
}
