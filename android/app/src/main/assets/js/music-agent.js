/**
 * Music Agent — Prompt Assembler & Cloud API Scheduler
 *
 * Responsibilities:
 * 1. Subscribe to Math Agent's V_music output
 * 2. Map V_music (Energy, Valence, BPM) → structured music prompt
 * 3. In Sprint 1: output the prompt to dashboard (cloud API integration in Sprint 3)
 */
class MusicAgent {
  constructor() {
    this._lastPrompt = null;

    EventBus.subscribe('math_result', (msg) => this._onMathResult(msg));
  }

  /**
   * Map V_music to a structured music generation prompt.
   *
   * Mapping logic:
   *   Energy  ∈ [0,1] → intensity of the music
   *   Valence ∈ [0,1] → emotional tone (0=sad, 1=happy)
   *   BPM     ∈ [0,1] → normalized tempo
   */
  _assemblePrompt(v_music) {
    const energy = v_music.energy;
    const valence = v_music.valence;
    const bpm_norm = v_music.bpm;

    // BPM mapping: [0,1] → [40, 180]
    const bpm = Math.round(40 + bpm_norm * 140);

    // Style selection
    let style;
    if (energy < 0.3) {
      style = 'ambient';
    } else if (energy < 0.6) {
      style = valence > 0.5 ? 'chill-hop' : 'lo-fi ambient';
    } else {
      style = valence > 0.5 ? 'upbeat electronic' : 'cinematic tension';
    }

    // Instrument selection
    let instrument;
    if (valence < 0.3) {
      instrument = energy < 0.5 ? 'cello' : 'dark synth pad';
    } else if (valence < 0.6) {
      instrument = energy < 0.5 ? 'piano' : 'acoustic guitar';
    } else {
      instrument = energy < 0.5 ? 'harp' : 'bright synth lead';
    }

    // Mood
    let mood;
    if (valence < 0.25) mood = 'melancholic';
    else if (valence < 0.5) mood = 'contemplative';
    else if (valence < 0.75) mood = 'warm';
    else mood = 'euphoric';

    // FX layer
    const fx = [];
    if (energy < 0.3) fx.push('soft pad');
    if (energy > 0.7) fx.push('rhythmic pulse');
    if (bpm < 60) fx.push('slow swell');
    if (bpm > 140) fx.push('fast arpeggio');

    return {
      bpm,
      style,
      instrument,
      mood,
      fx: fx.length > 0 ? fx : ['light reverb'],
      energy_level: energy < 0.3 ? 'low' : energy < 0.7 ? 'medium' : 'high',
      valence_level: valence < 0.3 ? 'low' : valence < 0.7 ? 'medium' : 'high',
    };
  }

  _onMathResult(msg) {
    const v_music = msg.payload.v_music;

    EventBus.publish('bus_log', {
      agent: 'MusicAgent',
      message: 'Assembling prompt from V_music...',
    });

    const prompt = this._assemblePrompt(v_music);

    // Avoid duplicate prompts
    if (this._lastPrompt &&
        this._lastPrompt.bpm === prompt.bpm &&
        this._lastPrompt.style === prompt.style &&
        this._lastPrompt.instrument === prompt.instrument) {
      return;
    }
    this._lastPrompt = prompt;

    EventBus.publish('music_prompt', prompt);

    EventBus.publish('bus_log', {
      agent: 'MusicAgent',
      message: `Prompt assembled: bpm=${prompt.bpm} style="${prompt.style}" instrument="${prompt.instrument}" mood="${prompt.mood}"`,
    });

    // Simulate cloud API call (Sprint 3 will replace with real HTTP)
    EventBus.publish('bus_log', {
      agent: 'MusicAgent',
      message: '[API] Mock streaming... 200 OK (Sprint 3: real cloud API).',
    });

    EventBus.publish('bus_log', {
      agent: 'Native',
      message: `Executing crossfade("mock_stream_url", ${2000}ms).`,
    });
  }
}

window.MusicAgent = MusicAgent;
