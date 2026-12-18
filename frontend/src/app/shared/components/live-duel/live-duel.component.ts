import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { TurnTransitionResult } from '../../../core/models/game.models';
import type { QuestionPayload } from '../../../core/models/realtime.models';
import type { PlayerDto } from '../../../core/models/room.models';
import { AudioService } from '../../../core/services/audio.service';
import { GameApiService } from '../../../core/services/game-api.service';

@Component({
  selector: 'app-live-duel',
  template: `
    <section
      aria-label="זירת דו-קרב חי"
      class="bg-white border-2 border-[#f59e0b] rounded-3xl p-5 space-y-5 shadow-[0_12px_32px_rgba(245,158,11,0.14)]"
    >
      <header class="text-center space-y-1.5">
        <span
          class="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-amber-50 border border-amber-300 text-amber-800 text-xs font-extrabold"
        >
          ⚔️ דו-קרב מהירות חי 1 נגד 1
        </span>
        @if (tileIndex() !== null) {
          <p class="text-xs text-slate-600">
            קרב על משבצת מספר <strong class="text-slate-900">#{{ (tileIndex() ?? 0) + 1 }}</strong>
          </p>
        }
      </header>

      <!-- Duelists VS Header -->
      <div class="grid grid-cols-[1fr_auto_1fr] items-center gap-2 bg-slate-50 rounded-2xl p-4 border-2 border-slate-200">
        <div class="text-center space-y-1">
          <div class="text-4xl">{{ challenger()?.avatar ?? '🦁' }}</div>
          <div class="text-sm font-extrabold text-slate-900 truncate">
            {{ challenger()?.nickname ?? 'מאתגר' }}
          </div>
          <span class="inline-block px-2 py-0.5 rounded-full bg-sky-100 text-[11px] font-extrabold text-sky-700">תוקף</span>
        </div>

        <div
          class="w-11 h-11 rounded-full bg-[#f59e0b] text-white font-extrabold text-sm flex items-center justify-center shadow-md shadow-amber-500/30"
        >
          VS
        </div>

        <div class="text-center space-y-1">
          <div class="text-4xl">{{ opponent()?.avatar ?? '🦊' }}</div>
          <div class="text-sm font-extrabold text-slate-900 truncate">
            {{ opponent()?.nickname ?? 'מגן' }}
          </div>
          <span class="inline-block px-2 py-0.5 rounded-full bg-emerald-100 text-[11px] font-extrabold text-emerald-700">מגן</span>
        </div>
      </div>

      @if (question(); as duelQuestion) {
        <div class="bg-sky-50 border border-sky-200 rounded-2xl p-4 space-y-2 text-center">
          <p class="text-base font-extrabold text-slate-900">{{ duelQuestion.prompt }}</p>
        </div>
      }

      @if (isParticipant()) {
        <div class="space-y-2.5">
          <button
            type="button"
            [disabled]="isResolving()"
            (click)="claimDuelWin()"
            class="w-full min-h-[60px] rounded-2xl bg-[#10b981] hover:bg-[#059669] disabled:opacity-50 text-white font-extrabold text-base shadow-lg shadow-emerald-500/25 active:scale-[0.98] transition-all"
          >
            {{ isResolving() ? 'מעדכן תוצאה...' : 'עניתי ראשון! נצח בדו-קרב ⚡' }}
          </button>
        </div>
      } @else {
        <div
          class="rounded-2xl bg-slate-50 border border-slate-200 px-4 py-4 text-center text-xs font-bold text-slate-600"
        >
          דו-קרב חי מתנהל כעת בין {{ challenger()?.nickname }} ל־{{ opponent()?.nickname }}...
        </div>
      }

      @if (errorMessage()) {
        <div
          role="alert"
          class="rounded-2xl bg-rose-50 border border-rose-200 px-4 py-3 text-xs font-bold text-rose-700"
        >
          {{ errorMessage() }}
        </div>
      }
    </section>
  `
})
export class LiveDuelComponent implements OnInit {
  private readonly gameApi = inject(GameApiService);
  private readonly audio = inject(AudioService);

  readonly roomId = input.required<string>();
  readonly challenger = input<PlayerDto | null>(null);
  readonly opponent = input<PlayerDto | null>(null);
  readonly currentPlayerId = input<string | null>(null);
  readonly tileIndex = input<number | null>(null);
  readonly question = input<QuestionPayload | null>(null);

  readonly duelResolved = output<TurnTransitionResult>();

  protected readonly isResolving = signal(false);
  protected readonly errorMessage = signal<string | null>(null);

  protected readonly isParticipant = computed(() => {
    const pid = this.currentPlayerId();
    if (!pid) {
      return false;
    }
    return pid === this.challenger()?.id || pid === this.opponent()?.id;
  });

  ngOnInit(): void {
    this.audio.playEffect('duel');
  }

  protected async claimDuelWin(): Promise<void> {
    const challengerId = this.challenger()?.id;
    const opponentId = this.opponent()?.id;
    const winnerPlayerId = this.currentPlayerId();

    if (!challengerId || !opponentId || !winnerPlayerId || this.isResolving()) {
      return;
    }

    this.isResolving.set(true);
    this.errorMessage.set(null);

    try {
      const result = await firstValueFrom(
        this.gameApi.resolveDuel(this.roomId(), {
          challengerId,
          opponentId,
          winnerPlayerId
        })
      );
      this.audio.playEffect('victory');
      this.duelResolved.emit(result);
    } catch (err) {
      this.audio.playEffect('wrong');
      if (err instanceof HttpErrorResponse) {
        const serverMsg = (err.error as { message?: string } | null)?.message;
        this.errorMessage.set(serverMsg ?? 'שגיאה בסיום הדו-קרב');
      } else {
        this.errorMessage.set('שגיאה בתקשורת עם השרת');
      }
    } finally {
      this.isResolving.set(false);
    }
  }
}
