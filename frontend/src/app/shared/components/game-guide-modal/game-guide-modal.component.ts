import { Component, OnDestroy, computed, inject, input, output } from '@angular/core';
import { getGameGuide } from '../../../core/models/game-guides';
import type { GameModeType } from '../../../core/models/realtime.models';
import { AudioService } from '../../../core/services/audio.service';

@Component({
  selector: 'app-game-guide-modal',
  template: `
    @if (guide(); as activeGuide) {
      <div
        class="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-3 sm:p-4"
        (click)="close()"
      >
        <section
          role="dialog"
          aria-modal="true"
          [attr.aria-label]="'איך משחקים - ' + activeGuide.title"
          (click)="$event.stopPropagation()"
          class="w-full max-w-md bg-white border-2 border-slate-200 rounded-3xl p-5 space-y-4 shadow-2xl max-h-[88dvh] overflow-y-auto"
        >
          <header class="flex items-start justify-between gap-3">
            <div class="flex items-center gap-3">
              <span
                class="w-12 h-12 rounded-2xl bg-sky-50 border-2 border-sky-200 text-2xl flex items-center justify-center shrink-0"
                aria-hidden="true"
              >
                {{ activeGuide.icon }}
              </span>
              <div>
                <span class="text-[11px] font-extrabold text-sky-700 block">איך משחקים?</span>
                <h2 class="text-lg font-extrabold text-slate-900 leading-tight">
                  {{ activeGuide.title }}
                </h2>
              </div>
            </div>

            <div class="flex items-center gap-1.5">
              <button
                type="button"
                (click)="toggleReadAloud()"
                [attr.aria-label]="audio.isSpeaking() ? 'עצור הקראה' : 'הקרא הסבר'"
                class="min-h-[44px] min-w-[44px] rounded-xl bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-700 text-lg flex items-center justify-center active:scale-95"
              >
                {{ audio.isSpeaking() ? '⏹️' : '🔊' }}
              </button>
              <button
                type="button"
                (click)="close()"
                aria-label="סגור הסבר"
                class="min-h-[44px] min-w-[44px] rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 font-extrabold text-base flex items-center justify-center active:scale-95"
              >
                ✕
              </button>
            </div>
          </header>

          <div class="rounded-2xl bg-emerald-50 border border-emerald-200 p-3.5 space-y-1">
            <span class="text-[11px] font-extrabold text-emerald-700 block">🎯 מטרת המשחק</span>
            <p class="text-sm font-bold text-slate-800 leading-relaxed">{{ activeGuide.goal }}</p>
          </div>

          <div class="space-y-2">
            <span class="text-xs font-extrabold text-slate-700 block">📋 מה עושים?</span>
            <ol class="space-y-2">
              @for (step of activeGuide.steps; track $index) {
                <li class="flex items-start gap-2.5 text-sm text-slate-700 leading-relaxed">
                  <span class="w-6 h-6 rounded-full bg-sky-100 text-sky-800 font-extrabold text-xs flex items-center justify-center shrink-0 mt-0.5">
                    {{ $index + 1 }}
                  </span>
                  <span>{{ step }}</span>
                </li>
              }
            </ol>
          </div>

          <div class="rounded-2xl bg-amber-50 border border-amber-200 p-3.5 space-y-1">
            <span class="text-[11px] font-extrabold text-amber-800 block">💡 טיפ משפחתי</span>
            <p class="text-xs sm:text-sm font-semibold text-slate-700 leading-relaxed">{{ activeGuide.tip }}</p>
          </div>

          <button
            type="button"
            (click)="close()"
            class="w-full min-h-[52px] rounded-2xl bg-[#0ea5e9] hover:bg-sky-600 text-white font-extrabold text-base shadow-md shadow-sky-500/20 active:scale-[0.99]"
          >
            הבנתי, בואו נשחק! 👍
          </button>
        </section>
      </div>
    }
  `
})
export class GameGuideModalComponent implements OnDestroy {
  protected readonly audio = inject(AudioService);

  readonly mode = input<GameModeType | null>(null);
  readonly closed = output<void>();

  protected readonly guide = computed(() => getGameGuide(this.mode()));

  ngOnDestroy(): void {
    this.audio.stopSpeaking();
  }

  protected toggleReadAloud(): void {
    if (this.audio.isSpeaking()) {
      this.audio.stopSpeaking();
      return;
    }

    const activeGuide = this.guide();
    if (!activeGuide) {
      return;
    }

    void this.audio.unlockAudio();
    const narration = [
      `${activeGuide.title}.`,
      `מטרת המשחק: ${activeGuide.goal}`,
      ...activeGuide.steps,
      `טיפ: ${activeGuide.tip}`
    ].join(' ');
    this.audio.speakHebrew(narration);
  }

  protected close(): void {
    this.audio.stopSpeaking();
    this.closed.emit();
  }
}
