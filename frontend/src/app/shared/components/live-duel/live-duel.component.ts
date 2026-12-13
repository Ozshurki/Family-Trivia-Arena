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
      class="bg-[#171f33] border-2 border-[#f59e0b]/60 rounded-3xl p-5 space-y-5 shadow-2xl"
    >
      <header class="text-center space-y-1">
        <span
          class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#f59e0b]/20 border border-[#ffc174]/40 text-[#ffc174] text-xs font-extrabold"
        >
          ⚔️ דו-קרב מהירות חי 1 נגד 1
        </span>
        @if (tileIndex() !== null) {
          <p class="text-xs text-[#bdc8d1]">
            קרב על משבצת מספר <strong class="text-white">#{{ (tileIndex() ?? 0) + 1 }}</strong>
          </p>
        }
      </header>

      <!-- Duelists VS Header -->
      <div class="grid grid-cols-[1fr_auto_1fr] items-center gap-2 bg-[#0b1326] rounded-2xl p-4 border border-[#2d3449]">
        <div class="text-center space-y-1">
          <div class="text-4xl">{{ challenger()?.avatar ?? '🦁' }}</div>
          <div class="text-sm font-extrabold text-white truncate">
            {{ challenger()?.nickname ?? 'מאתגר' }}
          </div>
          <span class="text-[11px] font-semibold text-[#8ed5ff]">תוקף</span>
        </div>

        <div
          class="w-11 h-11 rounded-full bg-[#f59e0b] text-[#472a00] font-extrabold text-sm flex items-center justify-center shadow-lg"
        >
          VS
        </div>

        <div class="text-center space-y-1">
          <div class="text-4xl">{{ opponent()?.avatar ?? '🦊' }}</div>
          <div class="text-sm font-extrabold text-white truncate">
            {{ opponent()?.nickname ?? 'מגן' }}
          </div>
          <span class="text-[11px] font-semibold text-[#4edea3]">מגן</span>
        </div>
      </div>

      @if (question(); as duelQuestion) {
        <div class="bg-[#222a3d] rounded-2xl p-4 space-y-2 text-center">
          <p class="text-base font-extrabold text-white">{{ duelQuestion.prompt }}</p>
        </div>
      }

      @if (isParticipant()) {
        <div class="space-y-2.5">
          <button
            type="button"
            [disabled]="isResolving()"
            (click)="claimDuelWin()"
            class="w-full min-h-[60px] rounded-2xl bg-[#4edea3] hover:bg-[#6ffbbe] disabled:opacity-50 text-[#003824] font-extrabold text-base shadow-lg active:scale-[0.98] transition-all"
          >
            {{ isResolving() ? 'מעדכן תוצאה...' : 'עניתי ראשון! נצח בדו-קרב ⚡' }}
          </button>
        </div>
      } @else {
        <div
          class="rounded-2xl bg-[#0b1326] border border-[#2d3449] px-4 py-4 text-center text-xs font-semibold text-[#bdc8d1]"
        >
          דו-קרב חי מתנהל כעת בין {{ challenger()?.nickname }} ל־{{ opponent()?.nickname }}...
        </div>
      }

      @if (errorMessage()) {
        <div
          role="alert"
          class="rounded-2xl bg-[#93000a]/50 border border-[#ffb4ab]/40 px-4 py-3 text-xs font-semibold text-[#ffdad6]"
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
