import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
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
import { QuestionCardComponent } from '../../shared/components/question-card/question-card.component';

@Component({
  selector: 'app-territories-board',
  imports: [QuestionCardComponent, LiveDuelComponent, RouterLink],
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
              <span
                class="w-3.5 h-3.5 rounded-full shrink-0"
                [style.background-color]="team.color"
              ></span>
              <span class="font-bold text-sm text-white truncate">{{ team.name }}</span>
            </div>
            <span class="font-extrabold text-base text-[#8ed5ff] shrink-0">{{ team.score }}</span>
          </div>
        }
      </section>

      <!-- Finished Banner -->
      @if (roomStore.room()?.status === 'finished') {
        <section class="bg-[#171f33] border-2 border-[#4edea3] rounded-3xl p-6 text-center space-y-3 shadow-2xl">
          <div class="text-4xl">🏆</div>
          <h2 class="text-2xl font-extrabold text-white">המשחק הסתיים!</h2>
          @if (leadingTeam(); as winner) {
            <p class="text-base font-bold text-[#4edea3]">
              הקבוצה המנצחת: {{ winner.name }} ({{ winner.score }} נקודות)
            </p>
          }
          <a
            routerLink="/"
            class="inline-flex min-h-[56px] px-6 rounded-2xl bg-[#38bdf8] text-[#00354a] font-extrabold items-center justify-center"
          >
            משחק חדש
          </a>
        </section>
      }

      <!-- 4x4 Territories Grid -->
      @if (boardState(); as board) {
        <section aria-label="מפת הטריטוריות" class="bg-[#171f33] border border-[#3e484f]/70 rounded-3xl p-3.5 shadow-xl">
          <div class="flex items-center justify-between mb-3 px-1">
            <span class="text-xs font-bold text-[#8ed5ff]">מפת כיבוש (4×4)</span>
            <span class="text-xs text-[#bdc8d1]">תור #{{ board.turnNumber }}</span>
          </div>

          <div class="grid grid-cols-4 gap-2">
            @for (tile of board.tiles; track tile.index) {
              <div
                class="aspect-square rounded-2xl border-2 flex flex-col items-center justify-center p-1 text-center transition-all relative"
                [style.background-color]="tileBackground(tile)"
                [style.border-color]="tileBorder(tile)"
                [attr.data-tile-index]="tile.index"
              >
                <span class="text-[11px] font-bold text-white/80">{{ tile.index + 1 }}</span>

                @if (tile.isBonus) {
                  <span class="text-sm" title="משבצת בונוס (+20)" aria-label="משבצת בונוס">⭐</span>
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
              </div>
            }
          </div>
        </section>
      }

      <!-- Live Duel Overlay vs Question Card -->
      @if (roomStore.room()?.status === 'duel') {
        <app-live-duel
          [roomId]="roomId()"
          [challenger]="challengerPlayer()"
          [opponent]="opponentPlayer()"
          [currentPlayerId]="roomStore.currentPlayerId()"
          [tileIndex]="boardState()?.pendingDuelTileIndex ?? null"
          [question]="activeQuestion()"
          (duelResolved)="onDuelResolved($event)"
        />
      } @else if (roomStore.room()?.status === 'active') {
        @if (activeQuestion(); as question) {
          <app-question-card
            [roomId]="roomId()"
            [playerId]="roomStore.currentPlayerId() ?? ''"
            [question]="question"
            [ageGroup]="roomStore.currentPlayer()?.ageGroup ?? 'kids'"
            (answered)="onQuestionAnswered($event)"
          />
        } @else {
          <button
            type="button"
            [disabled]="isDispatching()"
            (click)="drawQuestion()"
            class="w-full min-h-[60px] rounded-2xl bg-[#38bdf8] hover:bg-[#8ed5ff] disabled:opacity-50 text-[#00354a] font-extrabold text-base shadow-lg active:scale-[0.98] transition-all"
          >
            {{ isDispatching() ? 'שולף שאלה...' : 'שלוף שאלה לכיבוש משבצת 🎯' }}
          </button>
        }
      }
    </div>
  `
})
export class TerritoriesBoardComponent {
  protected readonly roomStore = inject(RoomStoreService);
  private readonly gameApi = inject(GameApiService);
  private readonly realtime = inject(SupabaseRealtimeService);
  private readonly audio = inject(AudioService);

  private readonly localQuestion = signal<QuestionPayload | null>(null);
  protected readonly isDispatching = signal(false);

  protected readonly roomId = computed(() => this.roomStore.room()?.id ?? '');

  protected readonly activeQuestion = computed(
    () => this.localQuestion() ?? this.realtime.latestQuestion()
  );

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
    const teams = [...this.roomStore.teams()];
    if (teams.length === 0) {
      return null;
    }
    return teams.sort((a, b) => b.score - a.score)[0];
  });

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
    return new Date(tile.shieldUntilUtc).getTime() > Date.now();
  }

  protected async drawQuestion(): Promise<void> {
    const rid = this.roomId();
    const pid = this.roomStore.currentPlayerId();
    if (!rid || !pid || this.isDispatching()) {
      return;
    }

    this.isDispatching.set(true);
    try {
      const question = await firstValueFrom(this.gameApi.dispatchQuestion(rid, { playerId: pid }));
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

    if (response.transition.nextStatus !== 'duel') {
      setTimeout(() => {
        this.localQuestion.set(null);
      }, 1100);
    }
  }

  protected onDuelResolved(transition: TurnTransitionResult): void {
    this.roomStore.applyLocalTransition(transition.nextStatus, transition.updatedStatePayload);
    this.localQuestion.set(null);
  }
}
