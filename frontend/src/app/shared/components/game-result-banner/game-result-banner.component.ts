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
          class="relative overflow-hidden bg-gradient-to-b from-[#064e3b]/80 via-[#171f33] to-[#171f33] border-2 border-[#4edea3] rounded-3xl p-6 text-center space-y-3 shadow-2xl"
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
            <h2 class="text-3xl font-extrabold text-[#6ffbbe] tracking-tight">
              ניצחתם! 🎉
            </h2>
            @if (headline()) {
              <p class="text-sm font-bold text-[#8ed5ff]">{{ headline() }}</p>
            }
            @if (winnerTeamName()) {
              <p class="text-base font-extrabold text-white">
                {{ winnerEmoji() }} {{ winnerTeamName() }} — {{ winnerScore() }} נקודות
              </p>
            }
          </div>
        </section>
      } @else {
        <section
          aria-label="הפסד"
          class="relative overflow-hidden bg-gradient-to-b from-[#1e1b4b]/70 via-[#171f33] to-[#171f33] border-2 border-[#8ed5ff]/50 rounded-3xl p-6 text-center space-y-3 shadow-2xl"
        >
          <div class="text-5xl float-slow">💫</div>
          <div class="space-y-1.5">
            <h2 class="text-2xl font-extrabold text-[#ffb4ab]">
              הפעם הפסדתם 💪
            </h2>
            <p class="text-xs font-semibold text-[#bdc8d1]">
              לא נורא — שיחקתם מעולה! מוכנים לסיבוב נקמה?
            </p>
          </div>

          @if (winnerTeamName()) {
            <div class="rounded-2xl bg-[#0b1326]/80 border border-[#2d3449] px-4 py-2.5 text-sm font-bold text-[#8ed5ff]">
              המנצחת: {{ winnerEmoji() }} {{ winnerTeamName() }} ({{ winnerScore() }} נק׳)
            </div>
          }
        </section>
      }

      <!-- 3 Post-Game Options -->
      <section aria-label="אפשרויות המשך" class="bg-[#171f33] border border-[#2d3449] rounded-3xl p-4 space-y-2.5">
        @if (roomStore.isHost()) {
          <button
            type="button"
            [disabled]="isRestarting()"
            (click)="playAgainSameGame()"
            class="w-full min-h-[56px] rounded-2xl bg-[#4edea3] hover:bg-[#6ffbbe] disabled:opacity-50 text-[#003824] font-extrabold text-base shadow-lg active:scale-[0.98] transition-all"
          >
            1. משחק חוזר (אותו משחק ואותן קבוצות) 🔄
          </button>

          <button
            type="button"
            [disabled]="isRestarting()"
            (click)="showModePicker.set(!showModePicker())"
            class="w-full min-h-[56px] rounded-2xl bg-[#38bdf8] hover:bg-[#8ed5ff] disabled:opacity-50 text-[#00354a] font-extrabold text-base shadow-lg active:scale-[0.98] transition-all"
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
                  class="min-h-[56px] rounded-2xl bg-[#222a3d] hover:bg-[#2d3449] border border-[#38bdf8]/40 px-3 py-2 text-xs font-extrabold text-white flex items-center justify-center gap-1.5 active:scale-95"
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
            class="w-full min-h-[56px] rounded-2xl bg-[#222a3d] hover:bg-[#2d3449] disabled:opacity-50 border border-[#3e484f] text-[#dae2fd] font-extrabold text-sm active:scale-[0.98] transition-all"
          >
            3. קבוצות חדשות ומשחק חדש 🏠
          </button>
        } @else {
          <div class="rounded-2xl bg-[#0b1326] border border-[#2d3449] p-4 text-center text-xs font-bold text-[#8ed5ff]">
            ממתין למארח שיבחר משחק חוזר או משחק חדש...
          </div>
          <a
            routerLink="/"
            class="w-full min-h-[52px] rounded-2xl bg-[#222a3d] text-[#bdc8d1] font-bold text-sm flex items-center justify-center"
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
