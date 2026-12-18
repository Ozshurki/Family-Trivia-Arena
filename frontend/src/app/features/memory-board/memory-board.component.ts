import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnDestroy, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { MemoryBoardState, MemoryCardState } from '../../core/models/game.models';
import type { TeamDto } from '../../core/models/room.models';
import { AudioService } from '../../core/services/audio.service';
import { GameApiService } from '../../core/services/game-api.service';
import { RoomStoreService } from '../../core/services/room-store.service';
import { GameResultBannerComponent } from '../../shared/components/game-result-banner/game-result-banner.component';

const TEAM_EMOJIS = ['🦁', '🦊', '🐼', '🐯'] as const;

@Component({
  selector: 'app-memory-board',
  imports: [GameResultBannerComponent],
  template: `
    <div class="space-y-4">
      <!-- Scoreboard -->
      <section aria-label="לוח זוגות" class="grid grid-cols-2 gap-2.5">
        @for (team of roomStore.teams(); track team.id) {
          <div
            class="bg-white border-2 rounded-2xl p-3 flex items-center justify-between gap-2 shadow-xs"
            [style.border-color]="team.color"
          >
            <div class="flex items-center gap-2 min-w-0">
              <span class="text-lg shrink-0">{{ getTeamEmoji(team.id) }}</span>
              <span class="font-extrabold text-sm text-slate-900 truncate">{{ team.name }}</span>
            </div>
            <span class="font-extrabold text-base text-sky-600 shrink-0">
              {{ team.score }} זוגות
            </span>
          </div>
        }
      </section>

      <!-- Finished Banner -->
      @if (roomStore.room()?.status === 'finished') {
        <app-game-result-banner
          [myTeamId]="roomStore.currentPlayer()?.teamId ?? null"
          [winnerTeamId]="leadingTeam()?.id ?? null"
          [winnerTeamName]="leadingTeam()?.name ?? ''"
          [winnerEmoji]="getTeamEmoji(leadingTeam()?.id ?? null)"
          [winnerScore]="leadingTeam()?.score ?? 0"
          [headline]="'כל הזוגות נחשפו!'"
        />
      }

      <!-- Memory Grid -->
      @if (boardState(); as board) {
        <section aria-label="לוח משחק הזיכרון" class="bg-white border-2 border-slate-200 rounded-3xl p-3 shadow-md space-y-2.5">
          <div class="flex items-center justify-between px-1 text-xs font-extrabold">
            <span class="text-sky-700">לוח זיכרון ({{ board.gridSize }} קלפים)</span>
            <span class="text-emerald-700">נמצאו {{ board.matchedPairs }} / {{ board.totalPairs }}</span>
          </div>

          <div
            class="grid gap-1.5"
            [class.grid-cols-4]="board.gridColumns === 4"
            [class.grid-cols-6]="board.gridColumns === 6"
          >
            @for (card of board.cards; track card.index) {
              @let revealed = isCardRevealed(card);
              <button
                type="button"
                [disabled]="card.isMatched || isCheckingPair() || roomStore.room()?.status !== 'active'"
                (click)="flipCard(card)"
                [attr.data-card-index]="card.index"
                [attr.aria-label]="revealed ? card.symbol : 'קלף סגור ' + (card.index + 1)"
                class="aspect-square rounded-xl border-2 flex flex-col items-center justify-center transition-all duration-200 active:scale-95 relative select-none shadow-xs"
                [class.text-2xl]="board.gridColumns === 4"
                [class.text-lg]="board.gridColumns === 6"
                [style.background-color]="cardBackground(card, revealed)"
                [style.border-color]="cardBorder(card, revealed)"
              >
                @if (revealed) {
                  <span>{{ card.symbol }}</span>
                  @if (card.matchedByTeamId) {
                    <span class="absolute bottom-0.5 right-1 text-[10px] leading-none">
                      {{ getTeamEmoji(card.matchedByTeamId) }}
                    </span>
                  }
                } @else {
                  <span class="text-sm font-extrabold text-sky-600">?</span>
                }
              </button>
            }
          </div>
        </section>
      }

      @if (errorMessage()) {
        <div
          role="alert"
          class="rounded-2xl bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs font-bold text-rose-700"
        >
          {{ errorMessage() }}
        </div>
      }
    </div>
  `
})
export class MemoryBoardComponent implements OnDestroy {
  protected readonly roomStore = inject(RoomStoreService);
  private readonly gameApi = inject(GameApiService);
  private readonly audio = inject(AudioService);

  private readonly flippedIndices = signal<readonly number[]>([]);
  protected readonly isCheckingPair = signal(false);
  protected readonly errorMessage = signal<string | null>(null);
  private resetTimer: ReturnType<typeof setTimeout> | null = null;

  protected readonly roomId = computed(() => this.roomStore.room()?.id ?? '');

  protected readonly boardState = computed<MemoryBoardState | null>(() => {
    const raw = this.roomStore.room()?.statePayload;
    if (!raw || raw === '{}') {
      return null;
    }
    try {
      return JSON.parse(raw) as MemoryBoardState;
    } catch {
      return null;
    }
  });

  protected readonly leadingTeam = computed<TeamDto | null>(() => {
    const teams = [...this.roomStore.teams()];
    return teams.length > 0 ? teams.sort((a, b) => b.score - a.score)[0] : null;
  });

  ngOnDestroy(): void {
    if (this.resetTimer) {
      clearTimeout(this.resetTimer);
      this.resetTimer = null;
    }
  }

  protected getTeamEmoji(teamId: string | null): string {
    if (!teamId) {
      return '🧠';
    }
    const index = this.roomStore.teams().findIndex((t) => t.id === teamId);
    return index >= 0 ? TEAM_EMOJIS[index % TEAM_EMOJIS.length] : '🧠';
  }

  protected isCardRevealed(card: MemoryCardState): boolean {
    return card.isMatched || this.flippedIndices().includes(card.index);
  }

  protected cardBackground(card: MemoryCardState, revealed: boolean): string {
    if (card.isMatched && card.matchedByTeamId) {
      const team = this.roomStore.teams().find((t) => t.id === card.matchedByTeamId);
      return team ? `${team.color}26` : '#ecfdf5';
    }
    return revealed ? '#f0f9ff' : '#f8fafc';
  }

  protected cardBorder(card: MemoryCardState, revealed: boolean): string {
    if (card.isMatched && card.matchedByTeamId) {
      const team = this.roomStore.teams().find((t) => t.id === card.matchedByTeamId);
      return team?.color ?? '#10b981';
    }
    return revealed ? '#0ea5e9' : '#cbd5e1';
  }

  protected async flipCard(card: MemoryCardState): Promise<void> {
    if (card.isMatched || this.isCheckingPair()) {
      return;
    }

    const current = this.flippedIndices();
    if (current.includes(card.index)) {
      return;
    }

    this.audio.playEffect('tick');
    const next = [...current, card.index];
    this.flippedIndices.set(next);

    if (next.length < 2) {
      return;
    }

    const rid = this.roomId();
    const pid = this.roomStore.currentPlayerId();
    if (!rid || !pid) {
      return;
    }

    this.isCheckingPair.set(true);
    this.errorMessage.set(null);

    try {
      const result = await firstValueFrom(
        this.gameApi.flipMemoryPair(rid, {
          playerId: pid,
          firstIndex: next[0],
          secondIndex: next[1]
        })
      );

      if (result.matched) {
        this.audio.playEffect(result.transition.nextStatus === 'finished' ? 'victory' : 'correct');
        this.flippedIndices.set([]);
        this.roomStore.applyLocalTransition(
          result.transition.nextStatus,
          result.transition.updatedStatePayload
        );
        this.isCheckingPair.set(false);
      } else {
        this.audio.playEffect('wrong');
        this.resetTimer = setTimeout(() => {
          this.flippedIndices.set([]);
          this.isCheckingPair.set(false);
        }, 750);
      }
    } catch (err) {
      this.flippedIndices.set([]);
      this.isCheckingPair.set(false);
      if (err instanceof HttpErrorResponse) {
        const msg = (err.error as { message?: string } | null)?.message;
        this.errorMessage.set(msg ?? 'שגיאה בבדיקת הזוג.');
      } else {
        this.errorMessage.set('שגיאה בתקשורת עם השרת.');
      }
    }
  }
}
