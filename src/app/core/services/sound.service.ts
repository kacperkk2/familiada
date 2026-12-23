import { Injectable } from '@angular/core';
import { SoundName } from '../store/session/session.state';

const SOUNDS: Record<SoundName, { path: string; gain: number }> = {
  intro: { path: 'assets/sounds/intro.mp3', gain: 3.0 },
  round: { path: 'assets/sounds/round.mp3', gain: 0.4 },
  correct: { path: 'assets/sounds/correct.mp3', gain: 1.2 },
  wrong: { path: 'assets/sounds/wrong.mp3', gain: 1 },
};

/**
 * Odtwarzanie dźwięków w widoku graczy. Przeglądarka uruchamia AudioContext
 * dopiero po kliknięciu na stronie — stąd `unlock()` wywoływane z przycisku.
 */
@Injectable({ providedIn: 'root' })
export class SoundService {
  private ctx?: AudioContext;
  private buffers = new Map<SoundName, Promise<AudioBuffer>>();

  get unlocked(): boolean {
    return this.ctx?.state === 'running';
  }

  async unlock(): Promise<void> {
    await this.context().resume();
  }

  async play(sound: SoundName): Promise<void> {
    const ctx = this.context();
    if (ctx.state !== 'running') return; // bez kliknięcia przeglądarka i tak nie zagra
    const { gain } = SOUNDS[sound];
    const source = ctx.createBufferSource();
    source.buffer = await this.buffer(sound);
    const gainNode = ctx.createGain();
    gainNode.gain.value = gain;
    source.connect(gainNode).connect(ctx.destination);
    source.start();
  }

  private context(): AudioContext {
    return (this.ctx ??= new AudioContext());
  }

  private buffer(sound: SoundName): Promise<AudioBuffer> {
    let buf = this.buffers.get(sound);
    if (!buf) {
      buf = fetch(SOUNDS[sound].path)
        .then(res => res.arrayBuffer())
        .then(data => this.context().decodeAudioData(data));
      this.buffers.set(sound, buf);
    }
    return buf;
  }
}
