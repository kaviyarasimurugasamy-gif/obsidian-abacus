const AUDIO_SCENES = Object.freeze({
  menu: Object.freeze({
    music: 0.2,
    ambience: 0.28,
    root: 110,
    notes: Object.freeze([146.83, 220, 293.66, 349.23, 293.66, 220, 174.61]),
  }),
  quarry: Object.freeze({
    music: 0.17,
    ambience: 0.4,
    root: 82.41,
    notes: Object.freeze([110, 164.81, 220, 164.81, 130.81, 196]),
  }),
  depths: Object.freeze({
    music: 0.2,
    ambience: 0.48,
    root: 73.42,
    notes: Object.freeze([73.42, 110, 146.83, 110, 82.41, 123.47]),
  }),
  paused: Object.freeze({
    music: 0.035,
    ambience: 0.09,
    root: 73.42,
    notes: Object.freeze([]),
  }),
  victory: Object.freeze({
    music: 0.14,
    ambience: 0.12,
    root: 110,
    notes: Object.freeze([220, 293.66, 349.23, 440]),
  }),
});

const MUSIC_NOTE_INTERVAL_MS = 2600;

export class AudioController {
  constructor(volume = 0.65) {
    this.validateVolume(volume);
    this.volume = volume;
    this.scene = "menu";
    this.context = null;
    this.masterGain = null;
    this.musicGain = null;
    this.ambienceGain = null;
    this.effectsGain = null;
    this.ambientOscillators = [];
    this.musicTimer = null;
    this.musicNoteIndex = 0;
  }

  setVolume(volume) {
    this.validateVolume(volume);
    this.volume = volume;
    if (this.masterGain && this.context) {
      this.masterGain.gain.setTargetAtTime(volume, this.context.currentTime, 0.025);
      if (volume > 0 && this.context.state === "suspended") {
        this.resumeContext();
      }
      if (volume === 0) {
        this.stopMusicClock();
      } else {
        this.startMusicClock();
      }
    }
  }

  setScene(scene) {
    if (!Object.prototype.hasOwnProperty.call(AUDIO_SCENES, scene)) {
      throw new RangeError(`Unknown audio scene "${scene}".`);
    }
    this.scene = scene;
    if (!this.ensureAudioGraph()) {
      return false;
    }
    this.applyScene();
    return true;
  }

  unlock() {
    if (!this.ensureAudioGraph()) {
      return false;
    }
    this.resumeContext();
    this.applyScene();
    this.startMusicClock();
    return true;
  }

  playCue(frequency = 440, duration = 0.12) {
    if (this.volume === 0) {
      return true;
    }
    if (!this.unlock()) {
      return false;
    }
    this.scheduleTone(frequency, duration, { amplitude: 0.14 });
    return true;
  }

  playBeadSlide(value = 1, direction = 1) {
    if (!this.prepareEffect()) {
      return this.volume === 0;
    }
    const frequency = 350 + Math.min(Math.max(value, 1), 12) * 42;
    this.scheduleTone(
      frequency + (direction < 0 ? -55 : 35),
      0.11,
      { amplitude: 0.11, type: "triangle", endFrequency: frequency },
    );
    this.scheduleTone(frequency * 2.01, 0.045, {
      amplitude: 0.035,
      offset: 0.008,
      type: "sine",
    });
    return true;
  }

  playCrystalShatter() {
    if (!this.prepareEffect()) {
      return this.volume === 0;
    }
    this.scheduleNoiseBurst(0.52, 1250, 230, 0.16);
    this.scheduleTone(205, 0.42, {
      amplitude: 0.075,
      type: "sawtooth",
      endFrequency: 68,
    });
    this.scheduleTone(308, 0.24, {
      amplitude: 0.04,
      offset: 0.035,
      type: "triangle",
      endFrequency: 105,
    });
    return true;
  }

  playHazardWarning() {
    if (!this.prepareEffect()) {
      return this.volume === 0;
    }
    this.scheduleTone(184, 0.17, { amplitude: 0.09, type: "triangle", endFrequency: 145 });
    this.scheduleTone(138, 0.19, {
      amplitude: 0.08,
      offset: 0.12,
      type: "triangle",
      endFrequency: 104,
    });
    return true;
  }

  playShadowWarning() {
    if (!this.prepareEffect()) {
      return this.volume === 0;
    }
    this.scheduleTone(164.81, 0.24, { amplitude: 0.11, type: "sine", endFrequency: 146.83 });
    this.scheduleTone(110, 0.32, {
      amplitude: 0.1,
      offset: 0.19,
      type: "triangle",
      endFrequency: 82.41,
    });
    return true;
  }

  playShadowCatch() {
    if (!this.prepareEffect()) {
      return this.volume === 0;
    }
    this.scheduleNoiseBurst(0.34, 520, 95, 0.12);
    this.scheduleTone(123.47, 0.38, {
      amplitude: 0.13,
      type: "sawtooth",
      endFrequency: 55,
    });
    return true;
  }

  playNodeSeal() {
    if (!this.prepareEffect()) {
      return this.volume === 0;
    }
    this.scheduleTone(440, 0.25, { amplitude: 0.11, type: "sine" });
    this.scheduleTone(659.25, 0.34, {
      amplitude: 0.095,
      offset: 0.09,
      type: "sine",
    });
    return true;
  }

  playVictory() {
    if (!this.prepareEffect()) {
      return this.volume === 0;
    }
    [523.25, 659.25, 783.99, 1046.5].forEach((frequency, index) => {
      this.scheduleTone(frequency, 0.9, {
        amplitude: 0.13,
        offset: index * 0.12,
        type: "sine",
      });
      this.scheduleTone(frequency * 2, 0.48, {
        amplitude: 0.025,
        offset: index * 0.12 + 0.015,
        type: "sine",
      });
    });
    return true;
  }

  playIncorrect() {
    if (!this.prepareEffect()) {
      return this.volume === 0;
    }
    this.scheduleTone(220, 0.24, { amplitude: 0.1, type: "triangle", endFrequency: 174.61 });
    this.scheduleTone(207.65, 0.2, { amplitude: 0.045, offset: 0.025, type: "sine" });
    return true;
  }

  prepareEffect() {
    if (this.volume === 0) {
      return false;
    }
    return this.unlock();
  }

  ensureAudioGraph() {
    if (this.context) {
      return true;
    }
    const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextConstructor) {
      return false;
    }

    try {
      this.context = new AudioContextConstructor();
    } catch (error) {
      console.error("Could not initialize the audio context.", error);
      return false;
    }

    const compressor = this.context.createDynamicsCompressor();
    this.masterGain = this.context.createGain();
    this.musicGain = this.context.createGain();
    this.ambienceGain = this.context.createGain();
    this.effectsGain = this.context.createGain();
    this.masterGain.gain.value = this.volume;
    this.musicGain.gain.value = 0;
    this.ambienceGain.gain.value = 0;
    this.effectsGain.gain.value = 0.72;
    this.musicGain.connect(this.masterGain);
    this.ambienceGain.connect(this.masterGain);
    this.effectsGain.connect(this.masterGain);
    this.masterGain.connect(compressor);
    compressor.connect(this.context.destination);
    compressor.threshold.value = -18;
    compressor.knee.value = 18;
    compressor.ratio.value = 5;
    compressor.attack.value = 0.012;
    compressor.release.value = 0.24;
    this.createAmbientBed();
    return true;
  }

  createAmbientBed() {
    const sampleRate = this.context.sampleRate;
    const buffer = this.context.createBuffer(1, sampleRate * 2, sampleRate);
    const samples = buffer.getChannelData(0);
    let brown = 0;
    for (let index = 0; index < samples.length; index += 1) {
      brown = (brown + 0.018 * (Math.random() * 2 - 1)) / 1.018;
      samples[index] = brown * 3.2;
    }

    const noise = this.context.createBufferSource();
    const lowPass = this.context.createBiquadFilter();
    const noiseGain = this.context.createGain();
    noise.buffer = buffer;
    noise.loop = true;
    lowPass.type = "lowpass";
    lowPass.frequency.value = 330;
    noiseGain.gain.value = 0.34;
    noise.connect(lowPass);
    lowPass.connect(noiseGain);
    noiseGain.connect(this.ambienceGain);
    noise.start();

    const wind = this.context.createOscillator();
    const windGain = this.context.createGain();
    const windFilter = this.context.createBiquadFilter();
    wind.type = "sine";
    wind.frequency.value = 58;
    windFilter.type = "lowpass";
    windFilter.frequency.value = 125;
    windGain.gain.value = 0.18;
    wind.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(this.ambienceGain);
    wind.start();

    const slowPulse = this.context.createOscillator();
    const pulseDepth = this.context.createGain();
    slowPulse.type = "sine";
    slowPulse.frequency.value = 0.07;
    pulseDepth.gain.value = 0.035;
    slowPulse.connect(pulseDepth);
    pulseDepth.connect(noiseGain.gain);
    slowPulse.start();

    const drone = this.context.createOscillator();
    const fifth = this.context.createOscillator();
    const droneFilter = this.context.createBiquadFilter();
    const droneLevel = this.context.createGain();
    drone.type = "sine";
    fifth.type = "sine";
    drone.frequency.value = 55;
    fifth.frequency.value = 82.5;
    droneFilter.type = "lowpass";
    droneFilter.frequency.value = 540;
    droneLevel.gain.value = 0.09;
    drone.connect(droneFilter);
    fifth.connect(droneFilter);
    droneFilter.connect(droneLevel);
    droneLevel.connect(this.musicGain);
    drone.start();
    fifth.start();
    this.ambientOscillators = [drone, fifth];
  }

  applyScene() {
    const scene = AUDIO_SCENES[this.scene];
    const now = this.context.currentTime;
    this.musicGain.gain.setTargetAtTime(scene.music, now, 0.8);
    this.ambienceGain.gain.setTargetAtTime(scene.ambience, now, 1.1);
    this.ambientOscillators[0].frequency.setTargetAtTime(scene.root / 2, now, 0.9);
    this.ambientOscillators[1].frequency.setTargetAtTime(scene.root * 0.75, now, 0.9);
  }

  startMusicClock() {
    if (this.volume === 0 || this.musicTimer !== null) {
      return;
    }
    this.musicTimer = window.setInterval(() => {
      const scene = AUDIO_SCENES[this.scene];
      if (
        this.volume === 0
        || !scene.notes.length
        || this.context.state !== "running"
      ) {
        return;
      }
      const frequency = scene.notes[this.musicNoteIndex % scene.notes.length];
      this.musicNoteIndex += 1;
      this.scheduleMusicNote(frequency);
    }, MUSIC_NOTE_INTERVAL_MS);
  }

  stopMusicClock() {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  scheduleMusicNote(frequency) {
    const now = this.context.currentTime;
    const oscillator = this.context.createOscillator();
    const envelope = this.context.createGain();
    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(frequency, now);
    envelope.gain.setValueAtTime(0.0001, now);
    envelope.gain.exponentialRampToValueAtTime(0.12, now + 0.08);
    envelope.gain.exponentialRampToValueAtTime(0.0001, now + 1.75);
    oscillator.connect(envelope);
    envelope.connect(this.musicGain);
    oscillator.start(now);
    oscillator.stop(now + 1.8);
  }

  scheduleTone(
    frequency,
    duration,
    { amplitude = 0.12, offset = 0, type = "sine", endFrequency = frequency } = {},
  ) {
    const now = this.context.currentTime + offset;
    const oscillator = this.context.createOscillator();
    const envelope = this.context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, now);
    if (endFrequency !== frequency) {
      oscillator.frequency.exponentialRampToValueAtTime(
        Math.max(1, endFrequency),
        now + Math.max(0.02, duration),
      );
    }
    envelope.gain.setValueAtTime(0.0001, now);
    envelope.gain.exponentialRampToValueAtTime(amplitude, now + 0.012);
    envelope.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    oscillator.connect(envelope);
    envelope.connect(this.effectsGain);
    oscillator.start(now);
    oscillator.stop(now + duration + 0.02);
  }

  scheduleNoiseBurst(duration, startFrequency, endFrequency, amplitude) {
    const now = this.context.currentTime;
    const sampleCount = Math.ceil(this.context.sampleRate * duration);
    const buffer = this.context.createBuffer(1, sampleCount, this.context.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let index = 0; index < sampleCount; index += 1) {
      samples[index] = Math.random() * 2 - 1;
    }

    const source = this.context.createBufferSource();
    const filter = this.context.createBiquadFilter();
    const envelope = this.context.createGain();
    source.buffer = buffer;
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(startFrequency, now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(1, endFrequency), now + duration);
    filter.Q.value = 0.7;
    envelope.gain.setValueAtTime(0.0001, now);
    envelope.gain.exponentialRampToValueAtTime(amplitude, now + 0.018);
    envelope.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    source.connect(filter);
    filter.connect(envelope);
    envelope.connect(this.effectsGain);
    source.start(now);
    source.stop(now + duration + 0.02);
  }

  resumeContext() {
    if (this.context.state === "suspended") {
      this.context.resume().catch((error) => {
        console.error("Could not resume the audio context.", error);
      });
    }
  }

  validateVolume(volume) {
    if (!Number.isFinite(volume) || volume < 0 || volume > 1) {
      throw new RangeError("Master audio volume must be between zero and one.");
    }
  }
}
