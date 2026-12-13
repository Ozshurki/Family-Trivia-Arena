import { Injectable, OnDestroy, signal } from '@angular/core';

export type SoundEffectType = 'correct' | 'wrong' | 'tick' | 'duel' | 'victory';

export interface SpeakOptions {
  readonly rate?: number;
  readonly pitch?: number;
}

interface ToneStep {
  readonly frequency: number;
  readonly durationSec: number;
  readonly delaySec: number;
  readonly wave: OscillatorType;
  readonly gain: number;
}

const SOUND_EFFECT_PATTERNS: Record<SoundEffectType, readonly ToneStep[]> = {
  correct: [
    { frequency: 523.25, durationSec: 0.11, delaySec: 0, wave: 'sine', gain: 0.18 },
    { frequency: 659.25, durationSec: 0.16, delaySec: 0.09, wave: 'sine', gain: 0.2 }
  ],
  wrong: [
    { frequency: 220, durationSec: 0.14, delaySec: 0, wave: 'sawtooth', gain: 0.14 },
    { frequency: 164.81, durationSec: 0.22, delaySec: 0.12, wave: 'sawtooth', gain: 0.14 }
  ],
  tick: [{ frequency: 880, durationSec: 0.045, delaySec: 0, wave: 'triangle', gain: 0.12 }],
  duel: [
    { frequency: 440, durationSec: 0.1, delaySec: 0, wave: 'square', gain: 0.14 },
    { frequency: 554.37, durationSec: 0.1, delaySec: 0.1, wave: 'square', gain: 0.14 },
    { frequency: 659.25, durationSec: 0.22, delaySec: 0.2, wave: 'square', gain: 0.16 }
  ],
  victory: [
    { frequency: 523.25, durationSec: 0.12, delaySec: 0, wave: 'triangle', gain: 0.2 },
    { frequency: 659.25, durationSec: 0.12, delaySec: 0.11, wave: 'triangle', gain: 0.2 },
    { frequency: 783.99, durationSec: 0.14, delaySec: 0.22, wave: 'triangle', gain: 0.2 },
    { frequency: 1046.5, durationSec: 0.28, delaySec: 0.35, wave: 'triangle', gain: 0.22 }
  ]
};

/**
 * Provides synthesized Web Audio API sound effects, Hebrew Web Speech API narration,
 * and mobile browser audio-context unlocking on first user gesture.
 */
@Injectable({ providedIn: 'root' })
export class AudioService implements OnDestroy {
  private audioContext: AudioContext | null = null;

  private readonly unlockedState = signal(false);
  private readonly mutedState = signal(false);
  private readonly speakingState = signal(false);

  readonly isUnlocked = this.unlockedState.asReadonly();
  readonly isMuted = this.mutedState.asReadonly();
  readonly isSpeaking = this.speakingState.asReadonly();

  async unlockAudio(): Promise<boolean> {
    if (typeof window === 'undefined') {
      return false;
    }

    let unlocked = false;
    const ctx = this.getOrCreateAudioContext();
    if (ctx) {
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      this.playSilentBuffer(ctx);
      unlocked = ctx.state === 'running' || ctx.state === 'interrupted';
    }

    const speech = this.getSpeechSynthesis();
    if (speech && typeof SpeechSynthesisUtterance !== 'undefined') {
      const primeUtterance = new SpeechSynthesisUtterance('');
      primeUtterance.lang = 'he-IL';
      primeUtterance.volume = 0;
      speech.speak(primeUtterance);
      unlocked = true;
    }

    if (unlocked) {
      this.unlockedState.set(true);
    }

    return unlocked;
  }

  setMuted(muted: boolean): void {
    this.mutedState.set(muted);
    if (muted) {
      this.stopSpeaking();
    }
  }

  toggleMute(): boolean {
    const next = !this.mutedState();
    this.setMuted(next);
    return next;
  }

  playEffect(effect: SoundEffectType): void {
    if (this.mutedState()) {
      return;
    }

    const ctx = this.getOrCreateAudioContext();
    if (!ctx) {
      return;
    }

    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const steps = SOUND_EFFECT_PATTERNS[effect];
    const baseTime = ctx.currentTime;

    for (const step of steps) {
      const oscillator = ctx.createOscillator();
      const gainNode = ctx.createGain();
      const startTime = baseTime + step.delaySec;
      const stopTime = startTime + step.durationSec;

      oscillator.type = step.wave;
      oscillator.frequency.setValueAtTime(step.frequency, startTime);

      gainNode.gain.setValueAtTime(0.001, startTime);
      gainNode.gain.exponentialRampToValueAtTime(step.gain, startTime + 0.015);
      gainNode.gain.exponentialRampToValueAtTime(0.001, stopTime);

      oscillator.connect(gainNode);
      gainNode.connect(ctx.destination);

      oscillator.start(startTime);
      oscillator.stop(stopTime);
    }
  }

  speakHebrew(text: string, options?: SpeakOptions): void {
    const trimmed = text.trim();
    if (!trimmed || this.mutedState()) {
      return;
    }

    const speech = this.getSpeechSynthesis();
    if (!speech || typeof SpeechSynthesisUtterance === 'undefined') {
      return;
    }

    speech.cancel();

    const utterance = new SpeechSynthesisUtterance(trimmed);
    utterance.lang = 'he-IL';
    utterance.rate = options?.rate ?? 0.95;
    utterance.pitch = options?.pitch ?? 1.05;

    utterance.onstart = () => this.speakingState.set(true);
    utterance.onend = () => this.speakingState.set(false);
    utterance.onerror = () => this.speakingState.set(false);

    this.speakingState.set(true);
    speech.speak(utterance);
  }

  speakQuestion(prompt: string, options?: readonly string[], speakOptions?: SpeakOptions): void {
    const trimmedPrompt = prompt.trim();
    if (!trimmedPrompt) {
      return;
    }

    const validOptions = (options ?? []).map((opt) => opt.trim()).filter((opt) => opt.length > 0);
    const fullText =
      validOptions.length > 0
        ? `${trimmedPrompt}. האפשרויות הן: ${validOptions.join(', ')}`
        : trimmedPrompt;

    this.speakHebrew(fullText, speakOptions);
  }

  stopSpeaking(): void {
    const speech = this.getSpeechSynthesis();
    if (speech) {
      speech.cancel();
    }
    this.speakingState.set(false);
  }

  ngOnDestroy(): void {
    this.stopSpeaking();
    if (this.audioContext && this.audioContext.state !== 'closed') {
      void this.audioContext.close();
      this.audioContext = null;
    }
  }

  private getOrCreateAudioContext(): AudioContext | null {
    if (typeof window === 'undefined') {
      return null;
    }

    if (this.audioContext) {
      return this.audioContext;
    }

    const AudioCtx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

    if (!AudioCtx) {
      return null;
    }

    this.audioContext = new AudioCtx();
    return this.audioContext;
  }

  private playSilentBuffer(ctx: AudioContext): void {
    const buffer = ctx.createBuffer(1, 1, 22050);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    source.start(0);
  }

  private getSpeechSynthesis(): SpeechSynthesis | null {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return null;
    }
    return window.speechSynthesis;
  }
}
