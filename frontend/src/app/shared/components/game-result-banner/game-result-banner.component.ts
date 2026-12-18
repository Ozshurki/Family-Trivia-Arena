import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import type { GameModeType } from '../../../core/models/realtime.models';
import { GAME_MODE_OPTIONS } from '../../../core/models/room.models';
import { AudioService } from '../../../core/services/audio.service';
import { GameApiService } from '../../../core/services/game-api.service';
import { RoomStoreService } from '../../../core/services/room-store.service';

@Component({
  selector: 'app-game-result-banner',
  imports: [RouterLink],
  styles: [
    `
      @keyframes confettiFall {
        0% {
          transform: translateY(-20px) rotate(0deg) scale(0.9);
          opacity: 0;
        }
        15% {
          opacity: 1;
        }
        100% {
          transform: translateY(220px) rotate(360deg) scale(1.1);
          opacity: 0;
        }
      }

      @keyframes gentleFloat {
        0%,
        100% {
          transform: translateY(0px);
        }
        50% {
          transform: translateY(-8px);
        }
      }

      .confetti-piece {
        position: absolute;
        top: 0;
        animation: confettiFall 2.6s ease-in infinite;
        pointer-events: none;
      }

      .float-slow {
        animation: gentleFloat 2.4s ease-in-out infinite;
      }
    `
  ],
  template: `
    <div class="space-y-4">
      @if (isMyTeamWinner()) {
        <section
          aria-label="ניצחון!"
          class="relative overflow-hidden bg-gradient-to-b from-emerald-50 via-white to-white border-2 border-[#10b981] rounded-3xl p-6 text-center space-y-3 shadow-[0_12px_32px_rgba(16,185,129,0.16)]"
        >
          @for (item of confettiItems; track $index) {
            <span
              class="confetti-piece text-xl select-none"
              [style.left.%]="item.left"
              [style.animation-delay]="item.delay"
              aria-hidden="true"
            >
              {{ item.icon }}
            </span>
          }

          <div class="relative z-10 space-y-2.5">
            <div class="text-6xl animate-bounce">🏆</div>
            <h2 class="text-3xl font-extrabold text-emerald-700 tracking-tight">
              ניצחתם! 🎉
            </h2>
            @if (headline()) {
              <p class="text-sm font-extrabold text-sky-700">{{ headline() }}</p>
            }
            @if (winnerTeamName()) {
              <p class="text-base font-extrabold text-slate-900">
                {{ winnerEmoji() }} {{ winnerTeamName() }} — {{ winnerScore() }} נקודות
              </p>
            }
          </div>
        </section>
      } @else {
        <section
          aria-label="הפסד"
          class="relative overflow-hidden bg-gradient-to-b from-sky-50 via-white to-white border-2 border-sky-200 rounded-3xl p-6 text-center space-y-3 shadow-[0_10px_28px_rgba(14,165,233,0.12)]"
        >
          <div class="text-5xl float-slow">💫</div>
          <div class="space-y-1.5">
            <h2 class="text-2xl font-extrabold text-rose-600">
              הפעם הפסדתם 💪
            </h2>
            <p class="text-xs font-bold text-slate-600">
              לא נורא — שיחקתם מעולה! מוכנים לסיבוב נקמה?
            </p>
          </div>

          @if (winnerTeamName()) {
            <div class="rounded-2xl bg-sky-50 border border-sky-200 px-4 py-2.5 text-sm font-extrabold text-sky-800">
              המנצחת: {{ winnerEmoji() }} {{ winnerTeamName() }} ({{ winnerScore() }} נק׳)
            </div>
          }
        </section>
      }

      <!-- 3 Post-Game Options -->
      <section aria-label="אפשרויות המשך" class="bg-white border-2 border-slate-200 rounded-3xl p-4 space-y-2.5 shadow-xs">
        @if (roomStore.isHost()) {
          <button
            type="button"
            [disabled]="isRestarting()"
            (click)="playAgainSameGame()"
            class="w-full min-h-[56px] rounded-2xl bg-[#10b981] hover:bg-[#059669] disabled:opacity-50 text-white font-extrabold text-base shadow-lg shadow-emerald-500/20 active:scale-[0.98] transition-all"
          >
            1. משחק חוזר (אותו משחק ואותן קבוצות) 🔄
          </button>

          <button
            type="button"
            [disabled]="isRestarting()"
            (click)="showModePicker.set(!showModePicker())"
            class="w-full min-h-[56px] rounded-2xl bg-[#0ea5e9] hover:bg-[#0284c7] disabled:opacity-50 text-white font-extrabold text-base shadow-lg shadow-sky-500/20 active:scale-[0.98] transition-all"
          >
            2. משחק אחר עם אותן קבוצות 🎮
          </button>

          @if (showModePicker()) {
            <div class="grid grid-cols-2 gap-2 pt-1">
              @for (mode of gameModes; track mode.id) {
                <button
                  type="button"
                  [disabled]="isRestarting()"
                  (click)="switchGameSameTeams(mode.id)"
                  class="min-h-[56px] rounded-2xl bg-slate-50 hover:bg-sky-50 border-2 border-slate-200 hover:border-sky-300 px-3 py-2 text-xs font-extrabold text-slate-800 flex items-center justify-center gap-1.5 active:scale-95"
                >
                  <span>{{ mode.icon }}</span>
                  <span>{{ mode.title }}</span>
                </button>
              }
            </div>
          }

          <button
            type="button"
            [disabled]="isRestarting()"
            (click)="resetTeamsAndNewGame()"
            class="w-full min-h-[56px] rounded-2xl bg-slate-100 hover:bg-slate-200 disabled:opacity-50 border border-slate-200 text-slate-800 font-extrabold text-sm active:scale-[0.98] transition-all"
          >
            3. קבוצות חדשות ומשחק חדש 🏠
          </button>
        } @else {
          <div class="rounded-2xl bg-slate-50 border border-slate-200 p-4 text-center text-xs font-bold text-sky-700">
            ממתין למארח שיבחר משחק חוזר או משחק חדש...
          </div>
          <a
            routerLink="/"
            class="w-full min-h-[52px] rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-sm flex items-center justify-center"
          >
            יציאה לדף הבית
          </a>
        }

        @if (errorMessage()) {
          <div
            role="alert"
            class="rounded-2xl bg-[#93000a]/50 border border-[#ffb4ab]/40 px-4 py-2.5 text-xs font-semibold text-[#ffdad6]"
          >
            {{ errorMessage() }}
          </div>
        }
      </section>
    </div>
  `
})
export class GameResultBannerComponent implements OnInit {
  private readonly audio = inject(AudioService);
  private readonly gameApi = inject(GameApiService);
  protected readonly roomStore = inject(RoomStoreService);
  private readonly router = inject(Router);

  readonly myTeamId = input<string | null>(null);
  readonly winnerTeamId = input<string | null>(null);
  readonly winnerTeamName = input<string>('');
  readonly winnerEmoji = input<string>('🏆');
  readonly winnerScore = input<number>(0);
  readonly headline = input<string>('');

  protected readonly gameModes = GAME_MODE_OPTIONS;
  protected readonly showModePicker = signal(false);
  protected readonly isRestarting = signal(false);
  protected readonly errorMessage = signal<string | null>(null);

  protected readonly confettiItems = [
    { left: 8, delay: '0s', icon: '🎉' },
    { left: 22, delay: '0.4s', icon: '⭐' },
    { left: 38, delay: '0.2s', icon: '✨' },
    { left: 54, delay: '0.7s', icon: '🎊' },
    { left: 70, delay: '0.3s', icon: '🌟' },
    { left: 86, delay: '0.6s', icon: '🎉' }
  ];

  protected readonly isMyTeamWinner = computed(() => {
    const mine = this.myTeamId();
    const winner = this.winnerTeamId();
    return Boolean(mine && winner && mine === winner);
  });

  ngOnInit(): void {
    this.audio.playEffect(this.isMyTeamWinner() ? 'victory' : 'wrong');
  }

  protected async playAgainSameGame(): Promise<void> {
    await this.restart({});
  }

  protected async switchGameSameTeams(mode: GameModeType): Promise<void> {
    this.showModePicker.set(false);
    await this.restart({ nextGameMode: mode });
  }

  protected async resetTeamsAndNewGame(): Promise<void> {
    const updated = await this.restart({ resetTeams: true });
    if (updated) {
      await this.router.navigate(['/lobby', updated.id]);
    }
  }

  private async restart(payload: { nextGameMode?: GameModeType; resetTeams?: boolean }) {
    const roomId = this.roomStore.room()?.id;
    if (!roomId || this.isRestarting()) {
      return null;
    }

    this.isRestarting.set(true);
    this.errorMessage.set(null);
    try {
      const updatedRoom = await firstValueFrom(this.gameApi.restartGame(roomId, payload));
      this.roomStore.setRoomState(updatedRoom);
      return updatedRoom;
    } catch (err) {
      if (err instanceof HttpErrorResponse) {
        const msg = (err.error as { message?: string } | null)?.message;
        this.errorMessage.set(msg ?? 'לא ניתן להפעיל מחדש את המשחק.');
      } else {
        this.errorMessage.set('שגיאה בתקשורת עם השרת.');
      }
      return null;
    } finally {
      this.isRestarting.set(false);
    }
  }
}
