/**
 * Event Bus — Pub/Sub hub for inter-agent communication.
 * Topics: sensor_stream, math_result, music_prompt, audio_control, system_state
 */
class EventBus {
  constructor() {
    this._listeners = {};
    this._history = []; // rolling log for dashboard console
  }

  subscribe(topic, callback) {
    if (!this._listeners[topic]) this._listeners[topic] = [];
    this._listeners[topic].push(callback);
    return () => this.unsubscribe(topic, callback);
  }

  unsubscribe(topic, callback) {
    if (!this._listeners[topic]) return;
    this._listeners[topic] = this._listeners[topic].filter(cb => cb !== callback);
  }

  publish(topic, data) {
    const msg = {
      msg_id: 'evt_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      topic,
      timestamp: Date.now(),
      payload: data
    };
    this._history.push(msg);
    if (this._history.length > 500) this._history.shift();

    if (this._listeners[topic]) {
      this._listeners[topic].forEach(cb => cb(msg));
    }
    // also publish to wildcard "*" listeners (used by dashboard logger)
    if (topic !== '*' && this._listeners['*']) {
      this._listeners['*'].forEach(cb => cb(msg));
    }
  }

  getHistory() {
    return this._history;
  }
}

// Singleton
window.EventBus = new EventBus();
