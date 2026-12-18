import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type {
  SubmitAnswerResponse,
  TerritoriesBoardState,
  TerritoryTileState,
  TurnTransitionResult
} from '../../core/models/game.models';
import type { QuestionPayload } from '../../core/models/realtime.models';
import type { PlayerDto, TeamDto } from '../../core/models/room.models';
import { AudioService } from '../../core/services/audio.service';
import { GameApiService } from '../../core/services/game-api.service';
import { RoomStoreService } from '../../core/services/room-store.service';
import { SupabaseRealtimeService } from '../../core/services/supabase-realtime.service';
import { LiveDuelComponent } from '../../shared/components/live-duel/live-duel.component';
import { GameResultBannerComponent } from '../../shared/components/game-result-banner/game-result-banner.component';
import { QuestionCardComponent } from '../../shared/components/question-card/question-card.component';

const TEAM_EMOJIS = ['🦁', '🦊', '🐼', '🐯'] as const;

@Component({
  selector: 'app-territories-board',
  imports: [GameResultBannerComponent, QuestionCardComponent, LiveDuelComponent],
  template: `
    <div class="space-y-4">
      <!-- Team Scoreboard -->
      <section aria-label="לוח ניקוד" class="grid grid-cols-2 gap-2.5">
        @for (team of roomStore.teams(); track team.id) {
          <div
            class="bg-[#171f33] border rounded-2xl p-3 flex items-center justify-between gap-2"
            [style.border-color]="team.color"
          >
            <div class="flex items-center gap-2 min-w-0">
              <span class="text-lg shrink-0" aria-hidden="true">{{ getTeamEmoji(team.id) }}</span>
              <span class="font-bold text-sm text-white truncate">{{ team.name }}</span>
            </div>
            <span class="font-extrabold text-base text-[#8ed5ff] shrink-0">{{ team.score }}</span>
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
          [headline]="(boardState()?.winningLineIndices?.length ?? 0) > 0 ? '4 ברצף על המפה!' : ''"
        />
      }

      <!-- 4x4 Territories Grid -->
      @if (boardState(); as board) {
        <section aria-label="מפת הטריטוריות" class="bg-[#171f33] border border-[#3e484f]/70 rounded-3xl p-3.5 shadow-xl">
          <div class="flex items-center justify-between mb-3 px-1">
            <span class="text-xs font-bold text-[#8ed5ff]">מפת כיבוש (4×4) · לחץ על משבצת לכיבוש</span>
            <span class="text-xs text-[#bdc8d1]">תור #{{ board.turnNumber }}</span>
          </div>

          <div class="grid grid-cols-4 gap-2">
            @for (tile of board.tiles; track tile.index) {
              @let cooldownSec = getCooldownSeconds(tile.index);
              @let disabled = isTileDisabled(tile);
              <button
                type="button"
                [disabled]="disabled || isDispatching() || roomStore.room()?.status !== 'active'"
                (click)="selectTileAndDrawQuestion(tile)"
                class="aspect-square rounded-2xl border-2 flex flex-col items-center justify-center p-1 text-center transition-all relative active:scale-95 disabled:cursor-not-allowed"
                [class.opacity-50]="cooldownSec > 0"
                [class.ring-4]="isWinningTile(tile.index)"
                [class.ring-[#4edea3]]="isWinningTile(tile.index)"
                [class.animate-pulse]="isWinningTile(tile.index)"
                [class.ring-2]="!isWinningTile(tile.index) && selectedTileIndex() === tile.index && localQuestion() !== null"
                [class.ring-[#38bdf8]]="!isWinningTile(tile.index) && selectedTileIndex() === tile.index && localQuestion() !== null"
                [style.background-color]="tileBackground(tile)"
                [style.border-color]="tileBorder(tile)"
                [attr.data-tile-index]="tile.index"
                [attr.aria-label]="'משבצת ' + (tile.index + 1)"
              >
                <span class="text-[10px] font-bold text-white/75 absolute top-1 right-1.5">
                  {{ tile.index + 1 }}
                </span>

                @if (cooldownSec > 0) {
                  <span class="text-xs font-extrabold text-[#ffb4ab]">⏳ {{ cooldownSec }}s</span>
                } @else if (tile.ownerTeamId) {
                  <span class="text-2xl leading-none" [attr.aria-label]="'בבעלות קבוצה'">
                    {{ getTeamEmoji(tile.ownerTeamId) }}
                  </span>
                } @else if (tile.isBonus) {
                  <span class="text-lg" title="משבצת בונוס (+20)" aria-label="משבצת בונוס">⭐</span>
                }

                @if (isTileShielded(tile)) {
                  <span
                    class="absolute top-1 left-1 text-xs"
                    title="מגן זמני פעיל"
                    aria-label="מגן זמני"
                  >
                    🛡️
                  </span>
                }
              </button>
            }
          </div>
        </section>
      }

      <!-- Live Duel Overlay vs Personal Question Card -->
      @if (roomStore.room()?.status === 'duel') {
        <app-live-duel
          [roomId]="roomId()"
          [challenger]="challengerPlayer()"
          [opponent]="opponentPlayer()"
          [currentPlayerId]="roomStore.currentPlayerId()"
          [tileIndex]="boardState()?.pendingDuelTileIndex ?? null"
          [question]="realtime.latestQuestion()"
          (duelResolved)="onDuelResolved($event)"
        />
      } @else if (roomStore.room()?.status === 'active') {
        @if (localQuestion(); as question) {
          <div class="space-y-2">
            @if (selectedTileIndex() !== null) {
              <div class="rounded-2xl bg-[#222a3d] border border-[#38bdf8]/40 px-4 py-2 text-center text-xs font-bold text-[#8ed5ff]">
                מתמודדים על משבצת #{{ (selectedTileIndex() ?? 0) + 1 }}
              </div>
            }
            <app-question-card
              [roomId]="roomId()"
              [playerId]="roomStore.currentPlayerId() ?? ''"
              [question]="question"
              [ageGroup]="roomStore.currentPlayer()?.ageGroup ?? 'kids'"
              [targetTileIndex]="selectedTileIndex()"
              (answered)="onQuestionAnswered($event)"
            />
          </div>
        } @else {
          @if (wrongAnswerNotice(); as notice) {
            <div
              role="status"
              class="rounded-2xl bg-[#93000a]/45 border border-[#ffb4ab]/40 px-4 py-2 text-center text-xs font-extrabold text-[#ffdad6]"
            >
              {{ notice }}
            </div>
          }
          <div class="rounded-2xl bg-[#171f33] border border-[#2d3449] px-4 py-3 text-center text-xs font-bold text-[#8ed5ff]">
            בחרו משבצת פנויה או משבצת יריב על המפה כדי לפתוח שאלה לכיבוש 🎯
          </div>
        }
      }
    </div>
  `
})
export class TerritoriesBoardComponent implements OnInit, OnDestroy {
  protected readonly roomStore = inject(RoomStoreService);
  private readonly gameApi = inject(GameApiService);
  protected readonly realtime = inject(SupabaseRealtimeService);
  private readonly audio = inject(AudioService);

  private timerHandle: ReturnType<typeof setInterval> | null = null;
  private noticeTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly nowMs = signal(Date.now());
  private readonly recentQuestionIds: string[] = [];

  protected readonly localQuestion = signal<QuestionPayload | null>(null);
  protected readonly selectedTileIndex = signal<number | null>(null);
  protected readonly wrongAnswerNotice = signal<string | null>(null);
  protected readonly isDispatching = signal(false);

  protected readonly roomId = computed(() => this.roomStore.room()?.id ?? '');

  protected readonly boardState = computed<TerritoriesBoardState | null>(() => {
    const raw = this.roomStore.room()?.statePayload;
    if (!raw || raw === '{}') {
      return null;
    }
    try {
      return JSON.parse(raw) as TerritoriesBoardState;
    } catch {
      return null;
    }
  });

  protected readonly challengerPlayer = computed<PlayerDto | null>(() => {
    const id = this.boardState()?.pendingChallengerId;
    return id ? (this.roomStore.players().find((p) => p.id === id) ?? null) : null;
  });

  protected readonly opponentPlayer = computed<PlayerDto | null>(() => {
    const id = this.boardState()?.pendingOpponentId;
    return id ? (this.roomStore.players().find((p) => p.id === id) ?? null) : null;
  });

  protected readonly leadingTeam = computed<TeamDto | null>(() => {
    const board = this.boardState();
    const winLine = board?.winningLineIndices;
    if (winLine && winLine.length > 0) {
      const lineOwnerId = board?.tiles[winLine[0]]?.ownerTeamId;
      const lineWinner = lineOwnerId ? this.roomStore.teams().find((t) => t.id === lineOwnerId) : null;
      if (lineWinner) {
        return lineWinner;
      }
    }
    const teams = [...this.roomStore.teams()];
    if (teams.length === 0) {
      return null;
    }
    return teams.sort((a, b) => b.score - a.score)[0];
  });

  ngOnInit(): void {
    this.timerHandle = setInterval(() => {
      this.nowMs.set(Date.now());
    }, 500);
  }

  ngOnDestroy(): void {
    if (this.timerHandle) {
      clearInterval(this.timerHandle);
      this.timerHandle = null;
    }
    if (this.noticeTimer) {
      clearTimeout(this.noticeTimer);
      this.noticeTimer = null;
    }
  }

  protected getTeamEmoji(teamId: string | null): string {
    if (!teamId) {
      return '';
    }
    const index = this.roomStore.teams().findIndex((t) => t.id === teamId);
    if (index < 0) {
      return '🚩';
    }
    return TEAM_EMOJIS[index % TEAM_EMOJIS.length];
  }

  protected getCooldownSeconds(tileIndex: number): number {
    const myTeamId = this.roomStore.currentPlayer()?.teamId;
    const cooldowns = this.boardState()?.tileCooldowns;
    if (!myTeamId || !cooldowns) {
      return 0;
    }
    const until = cooldowns[`${myTeamId}:${tileIndex}`];
    if (!until) {
      return 0;
    }
    const diff = Math.ceil((new Date(until).getTime() - this.nowMs()) / 1000);
    return Math.max(0, diff);
  }

  protected isTileDisabled(tile: TerritoryTileState): boolean {
    const myTeamId = this.roomStore.currentPlayer()?.teamId;
    if (myTeamId && tile.ownerTeamId === myTeamId) {
      return true;
    }
    if (tile.ownerTeamId && tile.ownerTeamId !== myTeamId && this.isTileShielded(tile)) {
      return true;
    }
    return this.getCooldownSeconds(tile.index) > 0;
  }

  protected tileBackground(tile: TerritoryTileState): string {
    if (!tile.ownerTeamId) {
      return '#0b1326';
    }
    const team = this.roomStore.teams().find((t) => t.id === tile.ownerTeamId);
    return team ? `${team.color}33` : '#222a3d';
  }

  protected tileBorder(tile: TerritoryTileState): string {
    if (!tile.ownerTeamId) {
      return tile.isBonus ? '#ffc174' : '#2d3449';
    }
    const team = this.roomStore.teams().find((t) => t.id === tile.ownerTeamId);
    return team?.color ?? '#38bdf8';
  }

  protected isTileShielded(tile: TerritoryTileState): boolean {
    if (!tile.shieldUntilUtc) {
      return false;
    }
    return new Date(tile.shieldUntilUtc).getTime() > this.nowMs();
  }

  protected isWinningTile(tileIndex: number): boolean {
    return this.boardState()?.winningLineIndices?.includes(tileIndex) ?? false;
  }

  protected async selectTileAndDrawQuestion(tile: TerritoryTileState): Promise<void> {
    const rid = this.roomId();
    const pid = this.roomStore.currentPlayerId();
    if (!rid || !pid || this.isDispatching() || this.isTileDisabled(tile)) {
      return;
    }

    this.selectedTileIndex.set(tile.index);
    this.wrongAnswerNotice.set(null);
    this.isDispatching.set(true);
    try {
      const question = await firstValueFrom(
        this.gameApi.dispatchQuestion(rid, {
          playerId: pid,
          excludeQuestionIds: [...this.recentQuestionIds]
        })
      );
      this.recentQuestionIds.push(question.id);
      if (this.recentQuestionIds.length > 30) {
        this.recentQuestionIds.shift();
      }
      this.localQuestion.set(question);
      this.audio.playEffect('tick');
    } finally {
      this.isDispatching.set(false);
    }
  }

  protected onQuestionAnswered(response: SubmitAnswerResponse): void {
    this.roomStore.applyLocalTransition(
      response.transition.nextStatus,
      response.transition.updatedStatePayload
    );

    if (!response.isCorrect) {
      // Wrong answer immediately closes the question so the player picks another tile during the 5s cooldown.
      const tileNum = this.selectedTileIndex() !== null ? (this.selectedTileIndex()! + 1) : null;
      this.wrongAnswerNotice.set(
        tileNum ? `❌ טעות! משבצת #${tileNum} ננעלה ל-5 שניות` : '❌ תשובה שגויה!'
      );
      if (this.noticeTimer) {
        clearTimeout(this.noticeTimer);
      }
      this.noticeTimer = setTimeout(() => {
        this.wrongAnswerNotice.set(null);
      }, 2500);
      this.localQuestion.set(null);
      this.selectedTileIndex.set(null);
      return;
    }

    if (response.transition.nextStatus !== 'duel') {
      setTimeout(() => {
        this.localQuestion.set(null);
        this.selectedTileIndex.set(null);
      }, 700);
    }
  }

  protected onDuelResolved(transition: TurnTransitionResult): void {
    this.roomStore.applyLocalTransition(transition.nextStatus, transition.updatedStatePayload);
    this.localQuestion.set(null);
    this.selectedTileIndex.set(null);
  }
}
