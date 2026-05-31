/**
 * Mock Sensor Provider — simulates Native sensor data stream at 1 Hz.
 * Generates realistic environmental data for driving Math Agent without real hardware.
 */
class MockSensorProvider {
  constructor() {
    this._timer = null;
    this._weatherOptions = ['clear', 'cloudy', 'rainy', 'night', 'windy'];
    this._currentWeather = 'clear';
    this._weatherChangeCounter = 0;

    // Base values for slow drift simulation
    this._motionBase = 0.15;
    this._decibelBase = 45;
  }

  start() {
    console.log('[MockSensor] Starting 1Hz data pump...');
    this._tick();
    this._timer = setInterval(() => this._tick(), 1000);
  }

  stop() {
    if (this._timer) {
      clearInterval(this._timer);
      this._timer = null;
    }
  }

  _tick() {
    // Simulate natural environmental drift with occasional bursts
    const motion = this._clamp(
      this._motionBase + (Math.random() - 0.5) * 0.2 + this._occasionalBurst(0.05, 0.7),
      0, 1
    );
    const decibel = this._clamp(
      this._decibelBase + (Math.random() - 0.5) * 20 + this._occasionalBurst(0.03, 40),
      20, 100
    );

    // Slowly drift base values
    this._motionBase = this._clamp(this._motionBase + (Math.random() - 0.5) * 0.02, 0, 0.5);
    this._decibelBase = this._clamp(this._decibelBase + (Math.random() - 0.5) * 2, 30, 80);

    // Periodically change weather
    this._weatherChangeCounter++;
    if (this._weatherChangeCounter > 10 + Math.floor(Math.random() * 20)) {
      this._weatherChangeCounter = 0;
      this._currentWeather = this._weatherOptions[
        Math.floor(Math.random() * this._weatherOptions.length)
      ];
    }

    EventBus.publish('sensor_stream', {
      motion_index: Math.round(motion * 100) / 100,
      decibel_level: Math.round(decibel),
      weather: this._currentWeather
    });
  }

  _occasionalBurst(probability, maxMagnitude) {
    return Math.random() < probability ? Math.random() * maxMagnitude : 0;
  }

  _clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  /** Manually inject a sensor reading (for testing / JSBridge passthrough) */
  inject(data) {
    EventBus.publish('sensor_stream', {
      motion_index: data.motion_index ?? 0,
      decibel_level: data.decibel_level ?? 40,
      weather: data.weather ?? 'clear'
    });
  }
}

window.MockSensorProvider = MockSensorProvider;
