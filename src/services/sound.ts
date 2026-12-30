import type { PlayerPreferences } from '../../shared/types.js';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private musicTimer: number | null = null;
  private musicStep = 0;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(
    freq: number,
    durationSec: number,
    type: OscillatorType,
    volume: number,
    delaySec = 0
  ): void {
    const ctx = this.ensureContext();
    if (!ctx || volume <= 0.001) return;
    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(Math.min(0.4, volume), now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  playClick(prefs: PlayerPreferences): void {
    if (!prefs.sfxEnabled) return;
    const vol = prefs.masterVolume * prefs.sfxVolume * 0.14;
    this.playTone(540, 0.045, 'triangle', vol);
  }

  playHit(prefs: PlayerPreferences): void {
    if (!prefs.sfxEnabled || !prefs.hitSoundEnabled) return;
    const vol = prefs.masterVolume * prefs.sfxVolume * 0.28;
    this.playTone(523.25, 0.11, 'triangle', vol, 0);
    this.playTone(659.25, 0.11, 'triangle', vol, 0.08);
    this.playTone(783.99, 0.18, 'sine', vol, 0.16);
  }

  playClose(prefs: PlayerPreferences): void {
    if (!prefs.sfxEnabled) return;
    const vol = prefs.masterVolume * prefs.sfxVolume * 0.22;
    this.playTone(440, 0.09, 'triangle', vol, 0);
    this.playTone(493.88, 0.13, 'triangle', vol, 0.09);
  }

  playJoinLeave(prefs: PlayerPreferences, joined: boolean): void {
    if (!prefs.sfxEnabled || !prefs.joinLeaveSoundEnabled || prefs.muteNotifications) return;
    const vol = prefs.masterVolume * prefs.sfxVolume * 0.18;
    if (joined) {
      this.playTone(440, 0.09, 'sine', vol, 0);
      this.playTone(587.33, 0.12, 'sine', vol, 0.08);
    } else {
      this.playTone(493.88, 0.09, 'sine', vol, 0);
      this.playTone(369.99, 0.12, 'sine', vol, 0.08);
    }
  }

  playTimerTick(prefs: PlayerPreferences): void {
    if (!prefs.sfxEnabled || !prefs.timerSoundEnabled) return;
    const vol = prefs.masterVolume * prefs.sfxVolume * 0.16;
    this.playTone(880, 0.05, 'square', vol * 0.45);
  }

  playRoundTransition(prefs: PlayerPreferences): void {
    if (!prefs.sfxEnabled) return;
    const vol = prefs.masterVolume * prefs.sfxVolume * 0.22;
    this.playTone(392, 0.1, 'triangle', vol, 0);
    this.playTone(523.25, 0.16, 'triangle', vol, 0.1);
  }

  syncBackgroundMusic(prefs: PlayerPreferences): void {
    if (!prefs.musicEnabled || prefs.masterVolume <= 0.01) {
      if (this.musicTimer !== null) {
        window.clearInterval(this.musicTimer);
        this.musicTimer = null;
      }
      return;
    }
    if (this.musicTimer !== null) return;
    const notes = [261.63, 329.63, 392.0, 440.0, 392.0, 329.63, 293.66, 349.23];
    this.musicTimer = window.setInterval(() => {
      const vol = prefs.masterVolume * 0.06;
      const note = notes[this.musicStep % notes.length];
      this.musicStep += 1;
      this.playTone(note, 0.45, 'sine', vol);
    }, 650);
  }
}

export const soundEngine = new SoundEngine();
