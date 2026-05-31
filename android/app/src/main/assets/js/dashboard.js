/**
 * Dashboard Controller — Geek Dashboard UI
 *
 * Layout:
 *   Header:  State machine indicator (Sensing → Computing → Generating → Playing)
 *   Left:    Motion waveform + decibel bar (Canvas)
 *   Center:  Matrix computation white-box visualization
 *   Right:   Terminal-style bus log console
 */
class Dashboard {
  constructor() {
    this._state = 'idle';
    this._stateTimers = {};

    // Motion waveform history (rolling, 60 samples = 60 seconds at 1Hz)
    this._motionHistory = [];
    this._decibelHistory = [];
    this._maxSamples = 60;

    // Latest data cache
    this._latestComputation = null;
    this._latestPrompt = null;

    // Canvas elements
    this._motionCanvas = null;
    this._decibelCanvas = null;
    this._motionCtx = null;
    this._decibelCtx = null;

    // Auto-scroll state for terminal
    this._userScrolledUp = false;

    this._init();
  }

  _init() {
    // Grab DOM refs
    this._stateIndicator = document.getElementById('state-indicator');
    this._stateLabel = document.getElementById('state-label');
    this._motionCanvas = document.getElementById('motion-canvas');
    this._decibelCanvas = document.getElementById('decibel-canvas');
    this._matrixEq = document.getElementById('matrix-equation');
    this._vMusicDisplay = document.getElementById('vmusic-display');
    this._promptDisplay = document.getElementById('prompt-display');
    this._terminal = document.getElementById('terminal-output');
    this._terminalContainer = document.getElementById('terminal-container');
    this._probabilityBar = document.getElementById('probability-bar');
    this._probabilityValue = document.getElementById('probability-value');

    // Setup canvases
    if (this._motionCanvas) {
      this._motionCtx = this._motionCanvas.getContext('2d');
    }
    if (this._decibelCanvas) {
      this._decibelCtx = this._decibelCanvas.getContext('2d');
    }

    // Terminal scroll detection
    if (this._terminalContainer) {
      this._terminalContainer.addEventListener('scroll', () => {
        const el = this._terminalContainer;
        this._userScrolledUp = el.scrollTop + el.clientHeight < el.scrollHeight - 10;
      });
    }

    // Subscribe to bus events
    EventBus.subscribe('*', (msg) => this._onBusMessage(msg));
    EventBus.subscribe('math_computation', (msg) => this._onMathComputation(msg));
    EventBus.subscribe('math_result', (msg) => this._onMathResult(msg));
    EventBus.subscribe('music_prompt', (msg) => this._onMusicPrompt(msg));
    EventBus.subscribe('sensor_stream', (msg) => this._onSensorStream(msg));

    // Start render loop
    this._renderLoop();
  }

  // ── State Machine ──────────────────────────────────────────

  setState(newState) {
    const states = ['idle', 'sensing', 'computing', 'generating', 'playing'];
    if (!states.includes(newState)) return;
    this._state = newState;

    if (this._stateIndicator && this._stateLabel) {
      this._stateIndicator.className = 'state-dot ' + newState;
      const labels = {
        idle: '空闲 Idle',
        sensing: '感知中 Sensing',
        computing: '推导中 Computing',
        generating: '云端生音中 Generating',
        playing: '渲染中 Playing',
      };
      this._stateLabel.textContent = labels[newState] || newState;
    }
  }

  // ── Event Handlers ─────────────────────────────────────────

  _onBusMessage(msg) {
    if (msg.topic === 'bus_log') {
      this._appendTerminal(msg.payload.agent, msg.payload.message);
      return;
    }

    // Log generic messages to terminal
    const topicLabels = {
      sensor_stream: { agent: 'Native', text: `Sensor data → motion=${msg.payload.motion_index}, dB=${msg.payload.decibel_level}, weather=${msg.payload.weather}` },
      math_result: { agent: 'MathAgent', text: `V_music → [Energy=${(msg.payload.v_music.energy*100).toFixed(0)}%, Valence=${(msg.payload.v_music.valence*100).toFixed(0)}%, BPM=${(msg.payload.v_music.bpm*100).toFixed(0)}%] reason=${msg.payload.reason}` },
      music_prompt: { agent: 'MusicAgent', text: `Prompt → bpm=${msg.payload.bpm} style="${msg.payload.style}" instrument="${msg.payload.instrument}" mood="${msg.payload.mood}"` },
      audio_control: { agent: 'Native', text: `crossfade("${msg.payload.stream_url?.slice(0,30)}...", ${msg.payload.fade_duration_ms}ms)` },
    };

    const label = topicLabels[msg.topic];
    if (label) {
      this._appendTerminal(label.agent, label.text);
    }
  }

  _onSensorStream(msg) {
    this.setState('sensing');
    this._motionHistory.push(msg.payload.motion_index);
    this._decibelHistory.push(msg.payload.decibel_level / 100); // normalize to ~[0,1] for bar

    if (this._motionHistory.length > this._maxSamples) this._motionHistory.shift();
    if (this._decibelHistory.length > this._maxSamples) this._decibelHistory.shift();
  }

  _onMathComputation(msg) {
    this.setState('computing');
    this._latestComputation = msg.payload;

    // Update probability bar
    if (this._probabilityBar && this._probabilityValue) {
      const pct = (msg.payload.joint_probability * 100).toFixed(1);
      this._probabilityBar.style.width = Math.max(2, parseFloat(pct)) + '%';
      this._probabilityValue.textContent = pct + '%';
    }

    this._renderMatrixEquation(msg.payload);
    this._renderVMusic(msg.payload.v_music);
  }

  _onMathResult(msg) {
    // Transition toward generating state
    this.setState('generating');
  }

  _onMusicPrompt(msg) {
    this._latestPrompt = msg.payload;
    this.setState('playing');
    this._renderPrompt(msg.payload);
  }

  // ── Terminal ───────────────────────────────────────────────

  _appendTerminal(agent, text) {
    if (!this._terminal) return;
    const line = document.createElement('div');
    line.className = 'terminal-line';

    const timestamp = new Date().toLocaleTimeString('en-US', { hour12: false });
    const agentClass = 'agent-' + (agent || 'System').toLowerCase();

    line.innerHTML =
      `<span class="terminal-time">[${timestamp}]</span> ` +
      `<span class="terminal-agent ${agentClass}">[BUS] ${agent}:</span> ` +
      `<span class="terminal-msg">${this._escapeHtml(text)}</span>`;

    this._terminal.appendChild(line);

    // Prune old lines
    while (this._terminal.children.length > 200) {
      this._terminal.firstChild.remove();
    }

    // Auto-scroll
    if (!this._userScrolledUp && this._terminalContainer) {
      requestAnimationFrame(() => {
        this._terminalContainer.scrollTop = this._terminalContainer.scrollHeight;
      });
    }
  }

  _escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  // ── Matrix Equation Rendering ──────────────────────────────

  _renderMatrixEquation(data) {
    if (!this._matrixEq) return;

    const W = data.weight_matrix;
    const S = data.state_vector;
    const raw = data.raw_dot_product;

    this._matrixEq.innerHTML = `
      <div class="matrix-block">
        <div class="matrix-label">W (3×3)</div>
        <div class="matrix-grid">
          ${W.map(row =>
            '<div class="matrix-row">' +
            row.map(v => `<span>${v.toFixed(1)}</span>`).join('') +
            '</div>'
          ).join('')}
        </div>
      </div>
      <div class="matrix-op">·</div>
      <div class="matrix-block">
        <div class="matrix-label">S (3×1)</div>
        <div class="matrix-col">
          <span>${S.s_motion.toFixed(2)}</span>
          <span>${S.s_decibel.toFixed(2)}</span>
          <span>${S.s_weather.toFixed(2)}</span>
        </div>
      </div>
      <div class="matrix-op">+</div>
      <div class="matrix-block">
        <div class="matrix-label">B</div>
        <div class="matrix-col">
          ${data.bias_vector.map(v => `<span>${v.toFixed(1)}</span>`).join('')}
        </div>
      </div>
      <div class="matrix-op">→</div>
      <div class="matrix-block">
        <div class="matrix-label">W·S+B</div>
        <div class="matrix-col highlight">
          ${raw.map(v => `<span>${v.toFixed(3)}</span>`).join('')}
        </div>
      </div>
      <div class="matrix-op">σ→</div>
      <div class="matrix-block">
        <div class="matrix-label">V_music</div>
        <div class="matrix-col accent">
          <span>E: ${(data.v_music.energy*100).toFixed(0)}%</span>
          <span>V: ${(data.v_music.valence*100).toFixed(0)}%</span>
          <span>BPM: ${(data.v_music.bpm*100).toFixed(0)}%</span>
        </div>
      </div>
    `;
  }

  _renderVMusic(v_music) {
    if (!this._vMusicDisplay) return;
    this._vMusicDisplay.innerHTML = `
      <div class="vmusic-row">
        <span class="vmusic-label">Energy</span>
        <span class="vmusic-bar-container">
          <span class="vmusic-bar energy" style="width:${(v_music.energy*100).toFixed(1)}%"></span>
        </span>
        <span class="vmusic-val">${(v_music.energy*100).toFixed(1)}%</span>
      </div>
      <div class="vmusic-row">
        <span class="vmusic-label">Valence</span>
        <span class="vmusic-bar-container">
          <span class="vmusic-bar valence" style="width:${(v_music.valence*100).toFixed(1)}%"></span>
        </span>
        <span class="vmusic-val">${(v_music.valence*100).toFixed(1)}%</span>
      </div>
      <div class="vmusic-row">
        <span class="vmusic-label">BPM</span>
        <span class="vmusic-bar-container">
          <span class="vmusic-bar bpm" style="width:${(v_music.bpm*100).toFixed(1)}%"></span>
        </span>
        <span class="vmusic-val">${(v_music.bpm*100).toFixed(1)}%</span>
      </div>
    `;
  }

  _renderPrompt(prompt) {
    if (!this._promptDisplay) return;
    this._promptDisplay.innerHTML = `
      <div class="prompt-card">
        <div class="prompt-field"><span class="prompt-key">BPM</span><span class="prompt-val">${prompt.bpm}</span></div>
        <div class="prompt-field"><span class="prompt-key">Style</span><span class="prompt-val">${prompt.style}</span></div>
        <div class="prompt-field"><span class="prompt-key">Instrument</span><span class="prompt-val">${prompt.instrument}</span></div>
        <div class="prompt-field"><span class="prompt-key">Mood</span><span class="prompt-val">${prompt.mood}</span></div>
        <div class="prompt-field"><span class="prompt-key">Energy</span><span class="prompt-val">${prompt.energy_level}</span></div>
        <div class="prompt-field"><span class="prompt-key">Valence</span><span class="prompt-val">${prompt.valence_level}</span></div>
        <div class="prompt-field"><span class="prompt-key">FX</span><span class="prompt-val">${(prompt.fx||[]).join(', ')}</span></div>
      </div>
    `;
  }

  // ── Canvas Charts ──────────────────────────────────────────

  _renderLoop() {
    this._drawMotionWaveform();
    this._drawDecibelBar();
    requestAnimationFrame(() => this._renderLoop());
  }

  _drawMotionWaveform() {
    const canvas = this._motionCanvas;
    const ctx = this._motionCtx;
    if (!canvas || !ctx) return;

    const w = canvas.width = canvas.clientWidth * (window.devicePixelRatio || 1);
    const h = canvas.height = canvas.clientHeight * (window.devicePixelRatio || 1);
    ctx.clearRect(0, 0, w, h);

    const history = this._motionHistory;
    if (history.length < 2) return;

    const padding = { top: 10, right: 10, bottom: 20, left: 40 };
    const plotW = w - padding.left - padding.right;
    const plotH = h - padding.top - padding.bottom;

    // Grid
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const y = padding.top + (plotH / 4) * i;
      ctx.beginPath();
      ctx.moveTo(padding.left, y);
      ctx.lineTo(w - padding.right, y);
      ctx.stroke();
    }

    // Y axis labels
    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    ctx.font = `${10 * (window.devicePixelRatio || 1)}px monospace`;
    ctx.textAlign = 'right';
    for (let i = 0; i <= 4; i++) {
      const val = (1 - i / 4).toFixed(1);
      const y = padding.top + (plotH / 4) * i;
      ctx.fillText(val, padding.left - 6, y + 4);
    }

    // Waveform path
    ctx.beginPath();
    ctx.strokeStyle = '#00e5ff';
    ctx.lineWidth = 2 * (window.devicePixelRatio || 1);
    ctx.lineJoin = 'round';

    const stepX = plotW / Math.max(1, history.length - 1);
    history.forEach((val, i) => {
      const x = padding.left + i * stepX;
      const y = padding.top + plotH * (1 - val);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    // Glow effect
    ctx.shadowColor = '#00e5ff';
    ctx.shadowBlur = 8;
    ctx.stroke();
    ctx.shadowBlur = 0;
  }

  _drawDecibelBar() {
    const canvas = this._decibelCanvas;
    const ctx = this._decibelCtx;
    if (!canvas || !ctx) return;

    const w = canvas.width = canvas.clientWidth * (window.devicePixelRatio || 1);
    const h = canvas.height = canvas.clientHeight * (window.devicePixelRatio || 1);
    ctx.clearRect(0, 0, w, h);

    const history = this._decibelHistory;
    if (history.length === 0) return;

    const current = history[history.length - 1];
    const padding = { left: 8, right: 8, top: 4, bottom: 20 };
    const barW = (w - padding.left - padding.right) / Math.max(1, history.length);
    const plotH = h - padding.top - padding.bottom;

    history.forEach((val, i) => {
      const x = padding.left + i * barW;
      const barH = plotH * val;
      const y = padding.top + plotH - barH;

      // Color gradient: green (quiet) → yellow → red (loud)
      const hue = 120 * (1 - val); // 120° green → 0° red
      ctx.fillStyle = `hsl(${hue}, 80%, ${40 + val * 20}%)`;
      ctx.fillRect(x, y, Math.max(1, barW - 1), barH);
    });

    // dB label
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.font = `${10 * (window.devicePixelRatio || 1)}px monospace`;
    ctx.textAlign = 'center';
    const lastVal = this._decibelHistory.length > 0
      ? Math.round((this._decibelHistory[this._decibelHistory.length - 1] || 0) * 100)
      : 0;
    ctx.fillText(`${lastVal} dB`, w / 2, h - 4);
  }
}

window.Dashboard = Dashboard;
