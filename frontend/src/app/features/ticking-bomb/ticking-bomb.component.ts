import { Component, OnDestroy, OnInit, computed, effect, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type {
  BombTeamState,
  SubmitAnswerResponse,
  TickingBombState
} from '../../core/models/game.models';
import type { QuestionPayload, QuestionType } from '../../core/models/realtime.models';
import type { TeamDto } from '../../core/models/room.models';
import { AudioService } from '../../core/services/audio.service';
import { GameApiService } from '../../core/services/game-api.service';
import { RoomStoreService } from '../../core/services/room-store.service';
import { SupabaseRealtimeService } from '../../core/services/supabase-realtime.service';
import { GameResultBannerComponent } from '../../shared/components/game-result-banner/game-result-banner.component';
import { QuestionCardComponent } from '../../shared/components/question-card/question-card.component';

@Component({
  selector: 'app-ticking-bomb',
  imports: [GameResultBannerComponent, QuestionCardComponent],
  template: `
    <div class="space-y-4">
      <!-- Teams & Lives -->
      <section aria-label="חיי הקבוצות" class="grid grid-cols-2 gap-2.5">
        @for (team of roomStore.teams(); track team.id) {
          @let teamState = getBombTeamState(team.id);
          <div
            class="bg-white border-2 rounded-2xl p-3 space-y-1 transition-all shadow-xs"
            [style.border-color]="bombState()?.holderTeamId === team.id ? '#f59e0b' : team.color"
            [class.opacity-50]="teamState?.isEliminated"
          >
            <div class="flex items-center justify-between gap-2">
              <span class="font-extrabold text-sm text-slate-900 truncate">{{ team.name }}</span>
              <span class="text-xs font-extrabold text-sky-600">{{ team.score }}</span>
            </div>
            <div class="flex items-center justify-between text-xs">
              <span>{{ formatLives(teamState?.lives ?? 0) }}</span>
              @if (bombState()?.holderTeamId === team.id) {
                <span class="text-amber-700 font-extrabold animate-pulse">💣 מחזיקה</span>
              }
            </div>
          </div>
        }
      </section>

      <!-- Finished Banner -->
      @if (roomStore.room()?.status === 'finished') {
        <app-game-result-banner
          [myTeamId]="roomStore.currentPlayer()?.teamId ?? null"
          [winnerTeamId]="leadingTeam()?.id ?? null"
          [winnerTeamName]="leadingTeam()?.name ?? ''"
          [winnerEmoji]="'💣'"
          [winnerScore]="leadingTeam()?.score ?? 0"
          [headline]="'הפצצה נוטרלה!'"
        />
      }

      <!-- Burning Fuse & Bomb Visual -->
      @if (bombState(); as state) {
        <section
          aria-label="טיימר פצצה"
          class="bg-gradient-to-b from-amber-50/80 to-white border-2 border-amber-300 rounded-3xl p-4 space-y-3 shadow-[0_10px_28px_rgba(245,158,11,0.12)]"
        >
          <div class="flex items-center justify-between text-xs font-extrabold">
            <span class="text-amber-800 bg-amber-100 px-2.5 py-0.5 rounded-full">סבב {{ state.roundNumber }} / {{ state.maxRounds }}</span>
            <span
              class="text-lg font-extrabold font-mono"
              [class.text-rose-600]="remainingSeconds() <= 5"
              [class.animate-pulse]="remainingSeconds() <= 5"
              [class.text-slate-900]="remainingSeconds() > 5"
            >
              {{ remainingSeconds() }}s 💣
            </span>
          </div>

          <!-- Burning Fuse Progress Bar -->
          <div class="w-full h-4 rounded-full bg-slate-100 overflow-hidden border border-slate-200 p-0.5">
            <div
              class="h-full rounded-full transition-all duration-200"
              [style.width.%]="fusePercent()"
              [class.bg-[#10b981]]="remainingSeconds() > 12"
              [class.bg-[#f59e0b]]="remainingSeconds() <= 12 && remainingSeconds() > 5"
              [class.bg-[#f43f5e]]="remainingSeconds() <= 5"
            ></div>
          </div>

          <!-- Streak Progress to Pass Bomb -->
          <div class="space-y-1.5 pt-1">
            <div class="flex items-center justify-between text-xs">
              <span class="text-slate-600 font-bold">רצף להעברת הפצצה</span>
              <span class="font-extrabold text-emerald-700">
                {{ state.currentStreak }} / {{ state.streakTarget }}
              </span>
            </div>
            <div class="grid grid-cols-3 gap-1.5">
              @for (step of streakSteps(); track step) {
                <div
                  class="h-2.5 rounded-full transition-all"
                  [class.bg-[#10b981]]="step <= state.currentStreak"
                  [class.bg-slate-200]="step > state.currentStreak"
                ></div>
              }
            </div>
          </div>
        </section>
      }

      <!-- Flash Duel (First to 3) -->
      @if (roomStore.room()?.status === 'duel') {
        <section
          aria-label="דו-קרב בזק"
          class="bg-white border-2 border-[#f59e0b] rounded-3xl p-5 space-y-4 text-center shadow-xl"
        >
          <span
            class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-xs font-extrabold"
          >
            ⚡ דו-קרב בזק (ראשון ל־{{ flashTarget() }}) לגניבת שניות!
          </span>

          <div class="text-3xl font-extrabold text-slate-900">
            {{ flashHits() }} / {{ flashTarget() }}
          </div>

          <button
            type="button"
            [disabled]="isResolvingDuel()"
            (click)="registerFlashHit()"
            class="w-full min-h-[64px] rounded-2xl bg-[#f59e0b] hover:bg-[#d97706] disabled:opacity-50 text-white font-extrabold text-lg shadow-lg shadow-amber-500/25 active:scale-95 transition-all"
          >
            {{ isResolvingDuel() ? 'גונב שניות...' : 'פגיעת בזק! ⚡' }}
          </button>
        </section>
      } @else if (roomStore.room()?.status === 'active') {
        @if (!isMyTeamHolding()) {
          <div class="bg-white border-2 border-slate-200 rounded-2xl p-5 text-center space-y-1 shadow-xs">
            <div class="text-3xl">👀</div>
            <p class="text-sm font-extrabold text-slate-900">
              הפצצה כרגע אצל {{ holdingTeamName() }}
            </p>
            <p class="text-xs text-slate-600">התכוננו — היא עלולה לעבור אליכם בכל רגע!</p>
          </div>
        } @else if (activeQuestion(); as question) {
          <app-question-card
            [roomId]="roomId()"
            [playerId]="roomStore.currentPlayerId() ?? ''"
            [question]="question"
            [ageGroup]="roomStore.currentPlayer()?.ageGroup ?? 'kids'"
            (answered)="onQuestionAnswered($event)"
          />
        } @else {
          <div class="grid grid-cols-1 gap-3">
            <button
              type="button"
              [disabled]="isDispatching()"
              (click)="drawQuestion()"
              class="w-full min-h-[60px] rounded-2xl bg-[#0ea5e9] hover:bg-[#0284c7] disabled:opacity-50 text-white font-extrabold text-base shadow-lg shadow-sky-500/25 active:scale-[0.98] transition-all"
            >
              שאלת טריוויה מהירה 🎯
            </button>
          </div>
        }
      }
    </div>
  `
})
export class TickingBombComponent implements OnInit, OnDestroy {
  protected readonly roomStore = inject(RoomStoreService);
  private readonly gameApi = inject(GameApiService);
  private readonly realtime = inject(SupabaseRealtimeService);
  private readonly audio = inject(AudioService);

  private timerHandle: ReturnType<typeof setInterval> | null = null;
  private lastTickSecond = -1;

  private readonly nowMs = signal(Date.now());
  private readonly localQuestion = signal<QuestionPayload | null>(null);
  private readonly recentQuestionIds: string[] = [];
  protected readonly isDispatching = signal(false);
  protected readonly flashHits = signal(0);
  protected readonly isResolvingDuel = signal(false);

  protected readonly roomId = computed(() => this.roomStore.room()?.id ?? '');

  protected readonly activeQuestion = computed(() => this.localQuestion());

  protected readonly bombState = computed<TickingBombState | null>(() => {
    const raw = this.roomStore.room()?.statePayload;
    if (!raw || raw === '{}') {
      return null;
    }
    try {
      return JSON.parse(raw) as TickingBombState;
    } catch {
      return null;
    }
  });

  protected readonly remainingSeconds = computed(() => {
    const expires = this.bombState()?.expiresAtUtc;
    if (!expires) {
      return 0;
    }
    const diff = Math.ceil((new Date(expires).getTime() - this.nowMs()) / 1000);
    return Math.max(0, diff);
  });

  protected readonly fusePercent = computed(() => {
    const secs = this.remainingSeconds();
    return Math.min(100, Math.max(0, (secs / 30) * 100));
  });

  protected readonly streakSteps = computed(() => {
    const target = this.bombState()?.streakTarget ?? 3;
    return Array.from({ length: target }, (_, i) => i + 1);
  });

  protected readonly flashTarget = computed(() => this.bombState()?.flashDuelTargetScore ?? 3);

  protected readonly isMyTeamHolding = computed(() => {
    const myTeamId = this.roomStore.currentPlayer()?.teamId;
    const holderId = this.bombState()?.holderTeamId;
    return Boolean(myTeamId && holderId && myTeamId === holderId);
  });

  protected readonly holdingTeamName = computed(() => {
    const holderId = this.bombState()?.holderTeamId;
    return this.roomStore.teams().find((t) => t.id === holderId)?.name ?? 'הקבוצה היריבה';
  });

  protected readonly leadingTeam = computed<TeamDto | null>(() => {
    const teams = [...this.roomStore.teams()];
    return teams.length > 0 ? teams.sort((a, b) => b.score - a.score)[0] : null;
  });

  private readonly autoDrawCooldown = signal(false);

  constructor() {
    effect(() => {
      const status = this.roomStore.room()?.status;
      const holding = this.isMyTeamHolding();
      const hasQuestion = this.activeQuestion() !== null;
      const dispatching = this.isDispatching();
      const cooling = this.autoDrawCooldown();

      if (status === 'active' && holding && !hasQuestion && !dispatching && !cooling) {
        void this.drawQuestion();
      }
    });
  }

  ngOnInit(): void {
    this.timerHandle = setInterval(() => {
      this.nowMs.set(Date.now());
      const secs = this.remainingSeconds();
      if (secs > 0 && secs <= 5 && secs !== this.lastTickSecond) {
        this.lastTickSecond = secs;
        this.audio.playEffect('tick');
      }
    }, 250);
  }

  ngOnDestroy(): void {
    if (this.timerHandle) {
      clearInterval(this.timerHandle);
      this.timerHandle = null;
    }
  }

  protected getBombTeamState(teamId: string): BombTeamState | undefined {
    return this.bombState()?.teams.find((t) => t.teamId === teamId);
  }

  protected formatLives(lives: number): string {
    return lives > 0 ? '❤️'.repeat(lives) : '💀 הודחה';
  }

  protected async drawQuestion(preferredType?: QuestionType): Promise<void> {
    const rid = this.roomId();
    const pid = this.roomStore.currentPlayerId();
    if (!rid || !pid || this.isDispatching()) {
      return;
    }

    this.isDispatching.set(true);
    try {
      const question = await firstValueFrom(
        this.gameApi.dispatchQuestion(rid, {
          playerId: pid,
          preferredType,
          ...(this.recentQuestionIds.length > 0
            ? { excludeQuestionIds: [...this.recentQuestionIds] }
            : {})
        })
      );
      this.recentQuestionIds.push(question.id);
      if (this.recentQuestionIds.length > 15) {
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

    if (response.transition.nextStatus === 'duel') {
      this.flashHits.set(0);
      this.audio.playEffect('duel');
    }

    this.autoDrawCooldown.set(true);
    setTimeout(() => {
      this.localQuestion.set(null);
      this.realtime.clearLatestQuestion();
      this.autoDrawCooldown.set(false);
    }, 700);
  }

  protected async registerFlashHit(): Promise<void> {
    if (this.isResolvingDuel()) {
      return;
    }

    const nextHits = this.flashHits() + 1;
    this.flashHits.set(nextHits);
    this.audio.playEffect('tick');

    if (nextHits < this.flashTarget()) {
      return;
    }

    const rid = this.roomId();
    const myId = this.roomStore.currentPlayerId();
    const opponent = this.roomStore
      .players()
      .find((p) => p.id !== myId && p.teamId !== this.roomStore.currentPlayer()?.teamId);

    if (!rid || !myId || !opponent) {
      return;
    }

    this.isResolvingDuel.set(true);
    try {
      const result = await firstValueFrom(
        this.gameApi.resolveDuel(rid, {
          challengerId: myId,
          opponentId: opponent.id,
          winnerPlayerId: myId
        })
      );
      this.audio.playEffect('victory');
      this.flashHits.set(0);
      this.roomStore.applyLocalTransition(result.nextStatus, result.updatedStatePayload);
    } finally {
      this.isResolvingDuel.set(false);
    }
  }
}
