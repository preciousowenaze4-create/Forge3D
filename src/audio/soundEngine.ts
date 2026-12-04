import { SoundProfile } from '../types/scene';

interface ActiveVoice {
  profile: SoundProfile;
  osc1: OscillatorNode;
  osc2: OscillatorNode;
  filter: BiquadFilterNode;
  gain: GainNode;
}

export class SceneSoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private voices = new Map<string, ActiveVoice>();
  private muted = false;

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.32;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.32, this.ctx.currentTime, 0.04);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public updateVoice(id: string, profile: SoundProfile, speedMps: number, active: boolean): void {
    if (!active || profile === 'none' || this.muted) {
      this.stopVoice(id);
      return;
    }

    this.unlock();
    if (!this.ctx || !this.masterGain || this.ctx.state !== 'running') return;

    let voice = this.voices.get(id);
    if (!voice || voice.profile !== profile) {
      this.stopVoice(id);
      const osc1 = this.ctx.createOscillator();
      const osc2 = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();

      if (profile === 'sports_engine') {
        osc1.type = 'sawtooth';
        osc2.type = 'triangle';
        filter.type = 'lowpass';
      } else if (profile === 'muscle_v8') {
        osc1.type = 'sawtooth';
        osc2.type = 'square';
        filter.type = 'lowpass';
      } else if (profile === 'ev_hum') {
        osc1.type = 'sine';
        osc2.type = 'triangle';
        filter.type = 'bandpass';
      } else if (profile === 'drone_rotor') {
        osc1.type = 'triangle';
        osc2.type = 'sawtooth';
        filter.type = 'bandpass';
      } else if (profile === 'robot_servo') {
        osc1.type = 'square';
        osc2.type = 'sine';
        filter.type = 'lowpass';
      } else {
        osc1.type = 'sine';
        osc2.type = 'sine';
        filter.type = 'lowpass';
      }

      gain.gain.value = 0.001;
      osc1.connect(filter);
      osc2.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);

      osc1.start();
      osc2.start();
      voice = { profile, osc1, osc2, filter, gain };
      this.voices.set(id, voice);
    }

    const now = this.ctx.currentTime;
    const norm = Math.min(Math.abs(speedMps) / 28, 1.35);

    if (profile === 'sports_engine') {
      const baseHz = 56 + norm * 145;
      voice.osc1.frequency.setTargetAtTime(baseHz, now, 0.06);
      voice.osc2.frequency.setTargetAtTime(baseHz * 2.02, now, 0.06);
      voice.filter.frequency.setTargetAtTime(240 + norm * 1100, now, 0.06);
      voice.gain.gain.setTargetAtTime(0.08 + norm * 0.14, now, 0.08);
    } else if (profile === 'muscle_v8') {
      const baseHz = 38 + norm * 92;
      voice.osc1.frequency.setTargetAtTime(baseHz, now, 0.06);
      voice.osc2.frequency.setTargetAtTime(baseHz * 1.5, now, 0.06);
      voice.filter.frequency.setTargetAtTime(180 + norm * 750, now, 0.06);
      voice.gain.gain.setTargetAtTime(0.09 + norm * 0.14, now, 0.08);
    } else if (profile === 'ev_hum') {
      const baseHz = 140 + norm * 520;
      voice.osc1.frequency.setTargetAtTime(baseHz, now, 0.05);
      voice.osc2.frequency.setTargetAtTime(baseHz * 1.98, now, 0.05);
      voice.filter.frequency.setTargetAtTime(420 + norm * 1400, now, 0.05);
      voice.gain.gain.setTargetAtTime(0.03 + norm * 0.11, now, 0.08);
    } else if (profile === 'drone_rotor') {
      const baseHz = 115 + norm * 125;
      voice.osc1.frequency.setTargetAtTime(baseHz, now, 0.06);
      voice.osc2.frequency.setTargetAtTime(baseHz * 1.25, now, 0.06);
      voice.filter.frequency.setTargetAtTime(520 + norm * 650, now, 0.06);
      voice.gain.gain.setTargetAtTime(0.06 + norm * 0.07, now, 0.08);
    } else if (profile === 'robot_servo') {
      const baseHz = 95 + norm * 180;
      voice.osc1.frequency.setTargetAtTime(baseHz, now, 0.04);
      voice.osc2.frequency.setTargetAtTime(baseHz * 0.5, now, 0.04);
      voice.filter.frequency.setTargetAtTime(320 + norm * 550, now, 0.04);
      voice.gain.gain.setTargetAtTime(norm > 0.02 ? 0.07 : 0.015, now, 0.06);
    } else {
      voice.osc1.frequency.setTargetAtTime(88, now, 0.1);
      voice.osc2.frequency.setTargetAtTime(132, now, 0.1);
      voice.filter.frequency.setTargetAtTime(220, now, 0.1);
      voice.gain.gain.setTargetAtTime(0.035, now, 0.12);
    }
  }

  public playHorn(): void {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const oscA = this.ctx.createOscillator();
    const oscB = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    oscA.type = 'sawtooth';
    oscB.type = 'sawtooth';
    oscA.frequency.setValueAtTime(340, now);
    oscB.frequency.setValueAtTime(425, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.18, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    oscA.connect(gain);
    oscB.connect(gain);
    gain.connect(this.masterGain);
    oscA.start(now);
    oscB.start(now);
    oscA.stop(now + 0.34);
    oscB.stop(now + 0.34);
  }

  public stopVoice(id: string): void {
    const voice = this.voices.get(id);
    if (!voice) return;
    try {
      voice.osc1.stop();
      voice.osc2.stop();
      voice.osc1.disconnect();
      voice.osc2.disconnect();
      voice.filter.disconnect();
      voice.gain.disconnect();
    } catch {
      // already stopped
    }
    this.voices.delete(id);
  }

  public stopAll(): void {
    for (const id of Array.from(this.voices.keys())) {
      this.stopVoice(id);
    }
  }

  public dispose(): void {
    this.stopAll();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
