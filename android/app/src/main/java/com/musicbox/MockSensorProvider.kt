package com.musicbox

import android.os.Handler
import android.os.Looper
import android.util.Log
import org.json.JSONObject
import kotlin.random.Random

/**
 * Mock sensor data pump — simulates physical sensors on Android side.
 *
 * Generates realistic motion_index, decibel_level, and weather strings
 * at 1 Hz and pushes them to the JSBridge.
 *
 * In Sprint 2, this is replaced by real Android SensorManager + AudioRecord.
 */
class MockSensorProvider(
    private val onData: (JSONObject) -> Unit
) {
    companion object {
        private const val TAG = "MockSensor"
        private const val INTERVAL_MS = 1000L // 1 Hz
    }

    private val handler = Handler(Looper.getMainLooper())
    private var running = false

    private val weatherOptions = listOf("clear", "cloudy", "rainy", "night", "windy")
    private var currentWeather = "clear"
    private var weatherTick = 0

    // Base values for slow drift
    private var motionBase = 0.15
    private var decibelBase = 45.0

    private val tick = object : Runnable {
        override fun run() {
            if (!running) return

            val data = generateReading()
            Log.d(TAG, "Publishing: $data")
            onData(data)

            handler.postDelayed(this, INTERVAL_MS)
        }
    }

    fun start() {
        if (running) return
        running = true
        Log.i(TAG, "Mock sensor pump started @ 1Hz")
        handler.post(tick)
    }

    fun stop() {
        running = false
        handler.removeCallbacks(tick)
        Log.i(TAG, "Mock sensor pump stopped")
    }

    private fun generateReading(): JSONObject {
        val motion = clamp(
            motionBase + (Random.nextDouble() - 0.5) * 0.2 + occasionalBurst(0.05, 0.7),
            0.0, 1.0
        )
        val decibel = clamp(
            decibelBase + (Random.nextDouble() - 0.5) * 20 + occasionalBurst(0.03, 40.0),
            20.0, 100.0
        )

        // Slow drift
        motionBase = clamp(motionBase + (Random.nextDouble() - 0.5) * 0.02, 0.0, 0.5)
        decibelBase = clamp(decibelBase + (Random.nextDouble() - 0.5) * 2.0, 30.0, 80.0)

        // Periodic weather change
        weatherTick++
        if (weatherTick > 10 + Random.nextInt(20)) {
            weatherTick = 0
            currentWeather = weatherOptions[Random.nextInt(weatherOptions.size)]
        }

        return JSONObject().apply {
            put("motion_index", Math.round(motion * 100) / 100.0)
            put("decibel_level", Math.round(decibel))
            put("weather", currentWeather)
        }
    }

    private fun occasionalBurst(probability: Double, maxMagnitude: Double): Double {
        return if (Random.nextDouble() < probability) Random.nextDouble() * maxMagnitude else 0.0
    }

    private fun clamp(value: Double, min: Double, max: Double): Double {
        return value.coerceIn(min, max)
    }
}
