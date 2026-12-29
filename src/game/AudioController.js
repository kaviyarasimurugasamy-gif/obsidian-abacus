export class AudioController {
  constructor(volume = 0.65) {
    this.volume = volume;
    this.context = null;
    this.masterGain = null;
  }

  setVolume(volume) {
    this.volume = volume;
    if (this.masterGain && this.context) {
      this.masterGain.gain.setTargetAtTime(volume, this.context.currentTime, 0.025);
    }
  }

  playCue(frequency = 440, duration = 0.12) {
    if (this.volume === 0) {
      return true;
    }

    const AudioContextConstructor = window.AudioContext;
    if (!AudioContextConstructor) {
      return false;
    }

    if (!this.context) {
      this.context = new AudioContextConstructor();
      this.masterGain = this.context.createGain();
      this.masterGain.gain.value = this.volume;
      this.masterGain.connect(this.context.destination);
    }

    if (this.context.state === "suspended") {
      this.context.resume().catch((error) => {
        console.error("Could not resume the audio context.", error);
      });
    }

    const oscillator = this.context.createOscillator();
    const envelope = this.context.createGain();
    const now = this.context.currentTime;
    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(frequency, now);
    envelope.gain.setValueAtTime(0.0001, now);
    envelope.gain.exponentialRampToValueAtTime(0.16, now + 0.012);
    envelope.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    oscillator.connect(envelope);
    envelope.connect(this.masterGain);
    oscillator.start(now);
    oscillator.stop(now + duration);
    return true;
  }
}
