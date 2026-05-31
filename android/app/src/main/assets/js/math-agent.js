/**
 * Math Agent — "World Translator"
 *
 * Responsibilities:
 * 1. Normalize raw sensor data into state vector S = [s_motion, s_decibel, s_weather]ᵀ
 * 2. Compute music feature vector V_music = σ(W·S + B)
 * 3. Apply joint probability smoothing to prevent oscillation
 * 4. Publish math_result when a significant, sustained state shift is detected
 */
class MathAgent {
  constructor() {
    // Weight matrix W (3×3): maps [motion, decibel, weather] → [Energy, Valence, BPM]
    this.W = [
      [0.8, 0.5, 0.0],  // Energy ← motion*0.8 + decibel*0.5 + weather*0.0
      [0.2, -0.3, 0.6], // Valence ← motion*0.2 + decibel*(-0.3) + weather*0.6
      [0.7, 0.4, 0.0],  // BPM    ← motion*0.7 + decibel*0.4 + weather*0.0
    ];

    // Bias vector B
    this.B = [-0.3, 0.1, -0.5];

    // Weather → numerical mapping (normalized to [0,1])
    this.weatherMap = {
      'clear': 0.5,
      'cloudy': 0.4,
      'rainy': 0.2,
      'night': 0.3,
      'windy': 0.6,
      'snow': 0.1,
      'fog': 0.25,
    };

    // History ring buffer for probability smoothing
    this._history = [];
    this._maxHistory = 30; // 30 seconds

    // Current stable state for change detection
    this._stableState = null;
    this._stableCount = 0;
    this._transitionThreshold = 0.15; // minimum V_music vector distance to trigger
    this._confidenceRequired = 5; // consecutive consistent readings required

    // Subscribe to sensor stream
    EventBus.subscribe('sensor_stream', (msg) => this._onSensorData(msg));
  }

  /** Normalize raw sensor values into state vector S (all values in [0,1]) */
  _normalize(data) {
    const s_motion = data.motion_index; // already in [0,1]
    const s_decibel = Math.min(1, Math.max(0, (data.decibel_level - 20) / 80)); // map 20-100 dB → [0,1]
    const s_weather = this.weatherMap[data.weather] ?? 0.5;
    return [s_motion, s_decibel, s_weather];
  }

  /** Sigmoid activation: σ(x) = 1/(1+e^(-x)) */
  _sigmoid(x) {
    return 1 / (1 + Math.exp(-x));
  }

  /** Matrix-vector multiplication: result = W · S */
  _matVecMul(W, S) {
    return W.map(row => row.reduce((sum, w, j) => sum + w * S[j], 0));
  }

  /** Vector addition: result = V + B */
  _vecAdd(V, B) {
    return V.map((v, i) => v + B[i]);
  }

  /** Compute V_music = σ(W·S + B) */
  computeFeatures(S) {
    const raw = this._vecAdd(this._matVecMul(this.W, S), this.B);
    return raw.map(v => this._sigmoid(v));
  }

  /** Euclidean distance between two vectors */
  _vecDistance(a, b) {
    return Math.sqrt(a.reduce((sum, ai, i) => sum + (ai - b[i]) ** 2, 0));
  }

  /**
   * Joint Probability Smoothing (anti-oscillation mechanism).
   *
   * P(S_t ∩ S_{t-1}) = P(S_t | S_{t-1}) · P(S_{t-1})
   *
   * - P(S_t | S_{t-1}) modeled as Gaussian kernel: exp(-||S_t - S_{t-1}||² / (2σ²))
   * - P(S_{t-1}) estimated from recent history frequency
   * - Low joint probability → significant environmental shift
   */
  _computeJointProbability(currentS, previousS, historyWindow) {
    if (!previousS) return 1.0;

    // Transition probability: how likely S_t given S_{t-1}
    const dist = this._vecDistance(currentS, previousS);
    const sigma = 0.3; // smoothness parameter
    const transitionProb = Math.exp(-(dist * dist) / (2 * sigma * sigma));

    // Prior: count similar states in history / total
    const threshold = 0.1;
    let similarCount = 0;
    for (const h of historyWindow) {
      if (this._vecDistance(previousS, h) < threshold) similarCount++;
    }
    const prior = Math.max(0.01, similarCount / Math.max(1, historyWindow.length));

    return transitionProb * prior;
  }

  _onSensorData(msg) {
    const raw = msg.payload;
    const S = this._normalize(raw);

    // Push to history ring buffer
    this._history.push(S);
    if (this._history.length > this._maxHistory) this._history.shift();

    const previousS = this._history.length >= 2 ? this._history[this._history.length - 2] : null;
    const jointProb = this._computeJointProbability(S, previousS, this._history);

    // Compute V_music from current state
    const V_music = this.computeFeatures(S);

    // Publish intermediate computation for dashboard visualization
    EventBus.publish('math_computation', {
      state_vector: {
        s_motion: S[0],
        s_decibel: S[1],
        s_weather: S[2],
        weather_label: raw.weather,
      },
      weight_matrix: this.W,
      bias_vector: this.B,
      raw_dot_product: this._vecAdd(this._matVecMul(this.W, S), this.B),
      v_music: {
        energy: V_music[0],
        valence: V_music[1],
        bpm: V_music[2],
      },
      joint_probability: jointProb,
    });

    // ---- Oscillation guard using joint probability ----
    const probThreshold = 0.3;
    const isSignificantShift = jointProb < probThreshold;

    if (isSignificantShift) {
      // Environment has shifted significantly — check if sustained
      if (this._stableState && this._vecDistance(V_music, this._stableState) > this._transitionThreshold) {
        this._stableCount++;
        if (this._stableCount >= this._confidenceRequired) {
          // Confirmed sustained shift → broadcast
          this._stableState = V_music;
          this._stableCount = 0;
          EventBus.publish('math_result', {
            v_music: {
              energy: V_music[0],
              valence: V_music[1],
              bpm: V_music[2],
            },
            joint_probability: jointProb,
            reason: 'significant_shift',
          });
          EventBus.publish('bus_log', {
            agent: 'MathAgent',
            message: `Joint probability shift detected (P=${(jointProb*100).toFixed(1)}%). New context generated.`,
          });
        }
      } else if (!this._stableState) {
        // First stabilization
        this._stableState = V_music;
        this._stableCount = 0;
        EventBus.publish('math_result', {
          v_music: {
            energy: V_music[0],
            valence: V_music[1],
            bpm: V_music[2],
          },
          joint_probability: jointProb,
          reason: 'initial_stabilization',
        });
        EventBus.publish('bus_log', {
          agent: 'MathAgent',
          message: `Initial state stabilized. Broadcasting feature vector.`,
        });
      }
    } else {
      // Environment is stable — maintain current
      this._stableCount = Math.max(0, this._stableCount - 1);
      if (this._stableState) {
        this._stableState = this._stableState.map(
          (v, i) => v * 0.9 + V_music[i] * 0.1 // EMA toward current
        );
      }
    }
  }

  /** Handle sensor timeout (no data for 5+ seconds) */
  _onSensorTimeout() {
    // Output default baseline vector
    EventBus.publish('math_result', {
      v_music: { energy: 0.3, valence: 0.4, bpm: 0.3 },
      joint_probability: 0,
      reason: 'sensor_timeout',
    });
    EventBus.publish('bus_log', {
      agent: 'MathAgent',
      message: 'Sensor timeout detected. Falling back to default baseline V_default.',
    });
  }
}

window.MathAgent = MathAgent;
