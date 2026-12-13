import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Subscription, firstValueFrom } from 'rxjs';
import type {
  MapRaceAbilityType,
  MapRacePlayerState,
  MapRacePointState,
  MapRaceState,
  SubmitAnswerResponse
} from '../../core/models/game.models';
import type { QuestionPayload } from '../../core/models/realtime.models';
import type { PlayerDto, TeamDto } from '../../core/models/room.models';
import { AudioService } from '../../core/services/audio.service';
import { GameApiService } from '../../core/services/game-api.service';
import { RoomStoreService } from '../../core/services/room-store.service';
import { SupabaseRealtimeService } from '../../core/services/supabase-realtime.service';
import { QuestionCardComponent } from '../../shared/components/question-card/question-card.component';

interface AbilityMeta {
  readonly type: MapRaceAbilityType;
  readonly label: string;
  readonly icon: string;
  readonly targeted: boolean;
}

const ABILITIES: readonly AbilityMeta[] = [
  { type: 'SpeedBoost', label: 'מהירות', icon: '⚡', targeted: false },
  { type: 'Shield', label: 'מגן', icon: '🛡️', targeted: false },
  { type: 'GlueTrap', label: 'מלכודת', icon: '🕸️', targeted: false },
  { type: 'Freeze', label: 'הקפאה', icon: '❄️', targeted: true },
  { type: 'Slow', label: 'האטה', icon: '🐌', targeted: true },
  { type: 'ReverseControls', label: 'בלבול', icon: '🔄', targeted: true },
  { type: 'Swap', label: 'החלפה', icon: '🔀', targeted: true }
];

@Component({
  selector: 'app-map-race-arena',
  imports: [QuestionCardComponent, RouterLink],
  template: `
    <div class="space-y-3">
      <!-- Scoreboard Header -->
      <section aria-label="ניקוד קבוצות" class="grid grid-cols-2 gap-2.5">
        @for (team of roomStore.teams(); track team.id) {
          <div
            class="bg-[#171f33] border-2 rounded-2xl p-3 flex items-center justify-between gap-2"
            [style.border-color]="team.color"
          >
            <div class="min-w-0">
              <div class="text-xs font-extrabold text-white truncate">{{ team.name }}</div>
              <div class="text-[11px] text-[#bdc8d1]">
                {{ team.id === roomStore.currentPlayer()?.teamId ? 'הקבוצה שלנו' : 'יריבים' }}
              </div>
            </div>
            <span class="text-lg font-extrabold text-[#8ed5ff]">{{ team.score }}</span>
          </div>
        }
      </section>

      <!-- Finished Screen -->
      @if (roomStore.room()?.status === 'finished') {
        <section class="bg-[#171f33] border-2 border-[#4edea3] rounded-3xl p-6 text-center space-y-3 shadow-2xl">
          <div class="text-4xl">👑</div>
          <h2 class="text-2xl font-extrabold text-white">מרוץ המפה הוכרע!</h2>
          @if (championTeam(); as winnerTeam) {
            <p class="text-base font-bold text-[#4edea3]">
              הקבוצה המנצחת: {{ winnerTeam.name }} ({{ winnerTeam.score }} נקודות)
            </p>
          }
          @if (lastWinnerName(); as champName) {
            <p class="text-sm font-extrabold text-[#ffc174]">האלוף הבלעדי: {{ champName }} 🏆</p>
          }
          <a
            routerLink="/"
            class="inline-flex min-h-[56px] px-6 rounded-2xl bg-[#38bdf8] text-[#00354a] font-extrabold items-center justify-center"
          >
            משחק חדש
          </a>
        </section>
      } @else if (roomStore.room()?.status === 'champion_duel') {
        <!-- Champion Intra-Team Duel -->
        <section
          aria-label="דו-קרב אלופים פנימי"
          class="bg-[#171f33] border-2 border-[#f59e0b] rounded-3xl p-5 space-y-4 text-center shadow-2xl"
        >
          <span
            class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#f59e0b]/20 border border-[#ffc174]/40 text-[#ffc174] text-xs font-extrabold"
          >
            👑 דו-קרב גמר פנימי (Champion Intra-Team Duel)
          </span>

          <div class="grid grid-cols-[1fr_auto_1fr] items-center gap-2 bg-[#0b1326] rounded-2xl p-4 border border-[#2d3449]">
            <div class="space-y-1">
              <div class="text-3xl">{{ championChallenger()?.avatar ?? '🦁' }}</div>
              <div class="text-xs font-extrabold text-white truncate">
                {{ championChallenger()?.nickname ?? 'שחקן 1' }}
              </div>
            </div>
            <div class="w-10 h-10 rounded-full bg-[#f59e0b] text-[#472a00] font-extrabold text-xs flex items-center justify-center">
              VS
            </div>
            <div class="space-y-1">
              <div class="text-3xl">{{ championOpponent()?.avatar ?? '🦊' }}</div>
              <div class="text-xs font-extrabold text-white truncate">
                {{ championOpponent()?.nickname ?? 'שחקן 2' }}
              </div>
            </div>
          </div>

          @if (isChampionDuelParticipant()) {
            <div class="space-y-3">
              <p class="text-xs font-bold text-[#8ed5ff]">
                הקישו 5 פעמים הכי מהר כדי להכתיר את עצמכם כאלוף הבלעדי!
              </p>
              <div class="text-3xl font-extrabold text-white">{{ championHits() }} / 5</div>
              <button
                type="button"
                [disabled]="isResolvingChampion()"
                (click)="tapChampionDuel()"
                class="w-full min-h-[64px] rounded-2xl bg-[#f59e0b] hover:bg-[#ffc174] disabled:opacity-50 text-[#472a00] font-extrabold text-lg shadow-lg active:scale-95 transition-all"
              >
                {{ isResolvingChampion() ? 'מכתיר אלוף...' : 'הכתר אלוף! 👑' }}
              </button>
            </div>
          } @else {
            <p class="text-xs text-[#bdc8d1] font-semibold">
              שחקני הקבוצה המנצחת מתחרים כעת על כתר האלוף הבלעדי!
            </p>
          }
        </section>
      } @else if (roomStore.room()?.status === 'active') {
        <!-- Optional Age-Adapted Capture Challenge -->
        @if (pendingChallengePoint(); as challengePoint) {
          <section class="bg-[#171f33] border-2 border-[#38bdf8] rounded-3xl p-4 space-y-3">
            <div class="flex items-center justify-between text-xs font-extrabold text-[#8ed5ff]">
              <span>🎯 אתגר כיבוש מותאם גיל</span>
              <span>נקודה {{ challengePoint.id }}</span>
            </div>
            @if (activeQuestion(); as question) {
              <app-question-card
                [roomId]="roomId()"
                [playerId]="roomStore.currentPlayerId() ?? ''"
                [question]="question"
                [ageGroup]="roomStore.currentPlayer()?.ageGroup ?? 'kids'"
                (answered)="onChallengeAnswered($event)"
              />
            } @else {
              <button
                type="button"
                [disabled]="isDispatchingChallenge()"
                (click)="dispatchChallengeQuestion()"
                class="w-full min-h-[56px] rounded-2xl bg-[#38bdf8] text-[#00354a] font-extrabold"
              >
                {{ isDispatchingChallenge() ? 'טוען אתגר...' : 'שלוף אתגר להשלמת הכיבוש! ⚡' }}
              </button>
            }
          </section>
        }

        <!-- 2v2 Interactive Map -->
        @if (mapState(); as state) {
          <section
            aria-label="מפת מרוץ 2v2"
            class="relative w-full aspect-square bg-[#0b1326] border-2 border-[#2d3449] rounded-3xl overflow-hidden shadow-inner"
          >
            <!-- Grid lines -->
            <div
              class="absolute inset-0 opacity-20 pointer-events-none"
              style="background-image: linear-gradient(to right, #334155 1px, transparent 1px), linear-gradient(to bottom, #334155 1px, transparent 1px); background-size: 20% 20%;"
            ></div>

            <!-- Points -->
            @for (point of activePoints(); track point.id) {
              <div
                class="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center pointer-events-none"
                [style.left.%]="point.x"
                [style.top.%]="point.y"
              >
                <div
                  class="w-9 h-9 rounded-full border-2 flex items-center justify-center text-sm font-extrabold shadow-lg"
                  [class.bg-[#f59e0b]/30]="point.isFinalShowdown"
                  [class.border-[#ffc174]]="point.isFinalShowdown"
                  [class.animate-pulse]="point.isFinalShowdown || point.isDoubleLock"
                  [style.background-color]="point.isFinalShowdown ? null : getTeamColor(point.ownerTeamId) + '33'"
                  [style.border-color]="point.isFinalShowdown ? null : getTeamColor(point.ownerTeamId)"
                >
                  {{ point.isFinalShowdown ? '👑' : point.isDoubleLock ? '🔒' : '🚩' }}
                </div>
                <span class="mt-0.5 px-1.5 py-0.5 rounded bg-[#0b1326]/90 text-[10px] font-bold text-white whitespace-nowrap">
                  @if (point.isFinalShowdown) {
                    Final Showdown
                  } @else if (point.isDoubleLock) {
                    Double Lock · {{ getPointSeconds(point) }}s
                  } @else {
                    {{ getPointSeconds(point) }}s
                  }
                </span>
              </div>
            }

            <!-- My Team's Glue Traps -->
            @for (trap of myTeamTraps(); track trap.id) {
              <div
                class="absolute -translate-x-1/2 -translate-y-1/2 text-lg pointer-events-none opacity-80"
                [style.left.%]="trap.x"
                [style.top.%]="trap.y"
                title="מלכודת דבק"
              >
                🕸️
              </div>
            }

            <!-- Players -->
            @for (pState of state.players; track pState.playerId) {
              @let dto = getPlayerDto(pState.playerId);
              @let isEnemy = pState.teamId !== roomStore.currentPlayer()?.teamId;
              @let isFrozen = isEffectActive(pState.frozenUntilUtc);
              <button
                type="button"
                (click)="onMapPlayerClick(pState)"
                [attr.aria-label]="(dto?.nickname ?? 'שחקן') + (isEnemy ? ' יריב' : '')"
                class="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center transition-all duration-150 focus:outline-none"
                [style.left.%]="getDisplayX(pState)"
                [style.top.%]="getDisplayY(pState)"
                [class.cursor-pointer]="isEnemy && selectedAbilityMeta()?.targeted"
              >
                <div
                  class="w-10 h-10 rounded-2xl border-2 flex items-center justify-center text-xl shadow-lg"
                  [style.border-color]="getTeamColor(pState.teamId)"
                  [class.bg-[#171f33]]="!isFrozen"
                  [class.bg-[#38bdf8]/40]="isFrozen"
                  [class.ring-2]="isEnemy && selectedAbilityMeta()?.targeted"
                  [class.ring-[#f59e0b]]="isEnemy && selectedAbilityMeta()?.targeted"
                >
                  {{ isFrozen ? '❄️' : (dto?.avatar ?? '👾') }}
                </div>
                <span class="px-1.5 rounded bg-[#0b1326]/90 text-[10px] font-bold text-white whitespace-nowrap">
                  {{ dto?.nickname ?? 'שחקן' }}
                  @if (isFrozen && !isEnemy) {
                    (Rescue Touch!)
                  }
                </span>
              </button>
            }
          </section>

          <!-- Status Effects Banner -->
          @if (myStatusBadges().length > 0) {
            <div class="flex flex-wrap items-center justify-center gap-1.5">
              @for (badge of myStatusBadges(); track badge) {
                <span class="px-2.5 py-1 rounded-full bg-[#222a3d] border border-[#3e484f] text-xs font-bold text-[#ffc174]">
                  {{ badge }}
                </span>
              }
            </div>
          }

          <!-- Targeted Ability Instruction & Opponent Quick-Select -->
          @if (selectedAbilityMeta(); as activeAbility) {
            @if (activeAbility.targeted) {
              <div class="bg-[#222a3d] border border-[#f59e0b]/60 rounded-2xl p-3 space-y-2">
                <p class="text-xs font-bold text-[#ffc174] text-center">
                  לחצו על שחקן יריב במפה או בחרו כאן להפעלת {{ activeAbility.icon }} {{ activeAbility.label }}:
                </p>
                <div class="grid grid-cols-2 gap-2">
                  @for (enemy of enemyPlayers(); track enemy.playerId) {
                    @let enemyDto = getPlayerDto(enemy.playerId);
                    <button
                      type="button"
                      (click)="castTargetedAbility(enemy.playerId)"
                      class="min-h-[48px] rounded-xl bg-[#0b1326] border border-[#f59e0b]/40 text-xs font-extrabold text-white flex items-center justify-center gap-1.5"
                    >
                      <span>{{ enemyDto?.avatar ?? '🦊' }}</span>
                      <span>{{ enemyDto?.nickname ?? 'יריב' }}</span>
                    </button>
                  }
                </div>
              </div>
            }
          }

          <!-- Controls: Thumb D-Pad + Abilities -->
          <section class="grid grid-cols-[1fr_auto] gap-3 items-center bg-[#171f33] border border-[#2d3449] rounded-3xl p-3">
            <!-- Ability Bar -->
            <div class="grid grid-cols-4 gap-1.5">
              @for (ability of abilities; track ability.type) {
                <button
                  type="button"
                  [disabled]="isCooldownActive()"
                  (click)="onAbilityTap(ability)"
                  [attr.aria-label]="ability.label"
                  class="min-h-[56px] rounded-2xl border flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold transition-all active:scale-95 disabled:opacity-45"
                  [class.bg-[#f59e0b]/25]="selectedAbility() === ability.type"
                  [class.border-[#f59e0b]]="selectedAbility() === ability.type"
                  [class.text-[#ffc174]]="selectedAbility() === ability.type"
                  [class.bg-[#0b1326]]="selectedAbility() !== ability.type"
                  [class.border-[#2d3449]]="selectedAbility() !== ability.type"
                  [class.text-[#dae2fd]]="selectedAbility() !== ability.type"
                >
                  <span class="text-lg">{{ ability.icon }}</span>
                  <span class="truncate max-w-full px-1">{{ ability.label }}</span>
                </button>
              }
            </div>

            <!-- Mobile Thumb D-Pad -->
            <div class="grid grid-cols-3 gap-1 w-[176px]" style="touch-action: manipulation;">
              <div></div>
              <button
                type="button"
                aria-label="זוז למעלה"
                (click)="move(0, -1)"
                class="min-h-[56px] min-w-[56px] rounded-2xl bg-[#222a3d] hover:bg-[#2d3449] border border-[#3e484f] text-white text-xl font-extrabold active:scale-95"
              >
                ⬆️
              </button>
              <div></div>
              <button
                type="button"
                aria-label="זוז ימינה"
                (click)="move(1, 0)"
                class="min-h-[56px] min-w-[56px] rounded-2xl bg-[#222a3d] hover:bg-[#2d3449] border border-[#3e484f] text-white text-xl font-extrabold active:scale-95"
              >
                ➡️
              </button>
              <button
                type="button"
                aria-label="זוז למטה"
                (click)="move(0, 1)"
                class="min-h-[56px] min-w-[56px] rounded-2xl bg-[#222a3d] hover:bg-[#2d3449] border border-[#3e484f] text-white text-xl font-extrabold active:scale-95"
              >
                ⬇️
              </button>
              <button
                type="button"
                aria-label="זוז שמאלה"
                (click)="move(-1, 0)"
                class="min-h-[56px] min-w-[56px] rounded-2xl bg-[#222a3d] hover:bg-[#2d3449] border border-[#3e484f] text-white text-xl font-extrabold active:scale-95"
              >
                ⬅️
              </button>
            </div>
          </section>
        }
      }

      @if (errorMessage()) {
        <div
          role="alert"
          class="rounded-2xl bg-[#93000a]/50 border border-[#ffb4ab]/40 px-4 py-3 text-xs font-semibold text-[#ffdad6]"
        >
          {{ errorMessage() }}
        </div>
      }
    </div>
  `
})
export class MapRaceArenaComponent implements OnInit, OnDestroy {
  protected readonly roomStore = inject(RoomStoreService);
  private readonly gameApi = inject(GameApiService);
  private readonly realtime = inject(SupabaseRealtimeService);
  private readonly audio = inject(AudioService);

  protected readonly abilities = ABILITIES;

  private readonly nowMs = signal(Date.now());
  private readonly livePositions = signal<Record<string, { x: number; y: number }>>({});
  private readonly localQuestion = signal<QuestionPayload | null>(null);
  protected readonly selectedAbility = signal<MapRaceAbilityType | null>(null);
  protected readonly isDispatchingChallenge = signal(false);
  protected readonly championHits = signal(0);
  protected readonly isResolvingChampion = signal(false);
  protected readonly lastWinnerName = signal<string | null>(null);
  protected readonly errorMessage = signal<string | null>(null);

  private timerHandle: ReturnType<typeof setInterval> | null = null;
  private positionSub: Subscription | null = null;

  protected readonly roomId = computed(() => this.roomStore.room()?.id ?? '');

  protected readonly activeQuestion = computed(
    () => this.localQuestion() ?? this.realtime.latestQuestion()
  );

  protected readonly mapState = computed<MapRaceState | null>(() => {
    const raw = this.roomStore.room()?.statePayload;
    if (!raw || raw === '{}') {
      return null;
    }
    try {
      return JSON.parse(raw) as MapRaceState;
    } catch {
      return null;
    }
  });

  protected readonly activePoints = computed(() =>
    (this.mapState()?.points ?? []).filter((p) => p.isActive && !p.isCaptured)
  );

  protected readonly myTeamTraps = computed(() => {
    const myTeamId = this.roomStore.currentPlayer()?.teamId;
    if (!myTeamId) {
      return [];
    }
    return (this.mapState()?.traps ?? []).filter(
      (t) => t.ownerTeamId === myTeamId && new Date(t.expiresAtUtc).getTime() > this.nowMs()
    );
  });

  protected readonly myPlayerState = computed<MapRacePlayerState | undefined>(() => {
    const myId = this.roomStore.currentPlayerId();
    return this.mapState()?.players.find((p) => p.playerId === myId);
  });

  protected readonly enemyPlayers = computed(() => {
    const myTeamId = this.roomStore.currentPlayer()?.teamId;
    return (this.mapState()?.players ?? []).filter((p) => p.teamId !== myTeamId);
  });

  protected readonly selectedAbilityMeta = computed(
    () => ABILITIES.find((a) => a.type === this.selectedAbility()) ?? null
  );

  protected readonly isCooldownActive = computed(() =>
    this.isEffectActive(this.myPlayerState()?.abilityCooldownUntilUtc ?? null)
  );

  protected readonly pendingChallengePoint = computed<MapRacePointState | null>(() => {
    const myId = this.roomStore.currentPlayerId();
    if (!myId) {
      return null;
    }
    return (
      this.mapState()?.points.find(
        (p) => p.pendingChallengePlayerId === myId && !p.challengeCompleted
      ) ?? null
    );
  });

  protected readonly myStatusBadges = computed(() => {
    const me = this.myPlayerState();
    if (!me) {
      return [];
    }
    const badges: string[] = [];
    if (this.isEffectActive(me.frozenUntilUtc)) badges.push('❄️ קפוא (המתן לחבר)');
    if (this.isEffectActive(me.slowedUntilUtc)) badges.push('🐌 האטה');
    if (this.isEffectActive(me.reversedUntilUtc)) badges.push('🔄 מקשים הפוכים!');
    if (this.isEffectActive(me.speedBoostUntilUtc)) badges.push('⚡ מהירות מוגברת');
    if (this.isEffectActive(me.shieldUntilUtc)) badges.push('🛡️ מגן פעיל');
    return badges;
  });

  protected readonly championChallenger = computed<PlayerDto | null>(() => {
    const id = this.mapState()?.championDuelChallengerId;
    return this.roomStore.players().find((p) => p.id === id) ?? null;
  });

  protected readonly championOpponent = computed<PlayerDto | null>(() => {
    const id = this.mapState()?.championDuelOpponentId;
    return this.roomStore.players().find((p) => p.id === id) ?? null;
  });

  protected readonly isChampionDuelParticipant = computed(() => {
    const myId = this.roomStore.currentPlayerId();
    const state = this.mapState();
    return Boolean(
      myId &&
        state &&
        (myId === state.championDuelChallengerId || myId === state.championDuelOpponentId)
    );
  });

  protected readonly championTeam = computed<TeamDto | null>(() => {
    const teamId = this.mapState()?.pendingChampionTeamId;
    if (teamId) {
      return this.roomStore.teams().find((t) => t.id === teamId) ?? null;
    }
    const sorted = [...this.roomStore.teams()].sort((a, b) => b.score - a.score);
    return sorted[0] ?? null;
  });

  ngOnInit(): void {
    this.timerHandle = setInterval(() => {
      this.nowMs.set(Date.now());
    }, 500);

    this.positionSub = this.realtime.mapPositions$.subscribe((pos) => {
      this.livePositions.update((prev) => ({
        ...prev,
        [pos.playerId]: { x: pos.x, y: pos.y }
      }));
    });
  }

  ngOnDestroy(): void {
    if (this.timerHandle) {
      clearInterval(this.timerHandle);
      this.timerHandle = null;
    }
    this.positionSub?.unsubscribe();
  }

  protected getPlayerDto(playerId: string): PlayerDto | undefined {
    return this.roomStore.players().find((p) => p.id === playerId);
  }

  protected getTeamColor(teamId: string | null): string {
    if (!teamId) {
      return '#f59e0b';
    }
    return this.roomStore.teams().find((t) => t.id === teamId)?.color ?? '#38bdf8';
  }

  protected getDisplayX(player: MapRacePlayerState): number {
    return this.livePositions()[player.playerId]?.x ?? player.x;
  }

  protected getDisplayY(player: MapRacePlayerState): number {
    return this.livePositions()[player.playerId]?.y ?? player.y;
  }

  protected getPointSeconds(point: MapRacePointState): number {
    if (!point.expiresAtUtc) {
      return 0;
    }
    return Math.max(0, Math.ceil((new Date(point.expiresAtUtc).getTime() - this.nowMs()) / 1000));
  }

  protected isEffectActive(untilUtc: string | null): boolean {
    if (!untilUtc) {
      return false;
    }
    return new Date(untilUtc).getTime() > this.nowMs();
  }

  protected async move(dx: number, dy: number): Promise<void> {
    const me = this.myPlayerState();
    const rid = this.roomId();
    if (!me || !rid || this.isEffectActive(me.frozenUntilUtc)) {
      return;
    }

    const direction = this.isEffectActive(me.reversedUntilUtc) ? -1 : 1;
    const step = this.isEffectActive(me.speedBoostUntilUtc)
      ? 10
      : this.isEffectActive(me.slowedUntilUtc)
        ? 3
        : 6;

    const nextX = Math.min(100, Math.max(0, this.getDisplayX(me) + dx * step * direction));
    const nextY = Math.min(100, Math.max(0, this.getDisplayY(me) + dy * step * direction));

    this.livePositions.update((prev) => ({
      ...prev,
      [me.playerId]: { x: nextX, y: nextY }
    }));

    const timestampUtc = new Date().toISOString();
    void this.realtime.broadcastMapPosition({
      playerId: me.playerId,
      teamId: me.teamId,
      x: nextX,
      y: nextY,
      timestampUtc
    });

    try {
      const res = await firstValueFrom(
        this.gameApi.updatePosition(rid, {
          playerId: me.playerId,
          x: nextX,
          y: nextY,
          timestampUtc
        })
      );
      this.roomStore.applyLocalTransition(res.nextStatus, res.updatedStatePayload);
    } catch (err) {
      this.errorMessage.set(this.extractError(err, 'שגיאה בעדכון מיקום.'));
    }
  }

  protected async onAbilityTap(ability: AbilityMeta): Promise<void> {
    if (this.isCooldownActive()) {
      return;
    }

    if (ability.targeted) {
      this.selectedAbility.set(this.selectedAbility() === ability.type ? null : ability.type);
      return;
    }

    await this.executeAbility(ability.type, null);
  }

  protected async onMapPlayerClick(target: MapRacePlayerState): Promise<void> {
    const meta = this.selectedAbilityMeta();
    const myTeamId = this.roomStore.currentPlayer()?.teamId;
    if (!meta?.targeted || target.teamId === myTeamId) {
      return;
    }

    await this.castTargetedAbility(target.playerId);
  }

  protected async castTargetedAbility(targetPlayerId: string): Promise<void> {
    const ability = this.selectedAbility();
    if (!ability) {
      return;
    }

    this.selectedAbility.set(null);
    await this.executeAbility(ability, targetPlayerId);
  }

  protected async dispatchChallengeQuestion(): Promise<void> {
    const rid = this.roomId();
    const pid = this.roomStore.currentPlayerId();
    if (!rid || !pid || this.isDispatchingChallenge()) {
      return;
    }

    this.isDispatchingChallenge.set(true);
    this.errorMessage.set(null);
    try {
      const q = await firstValueFrom(this.gameApi.dispatchQuestion(rid, { playerId: pid }));
      this.localQuestion.set(q);
    } catch (err) {
      this.errorMessage.set(this.extractError(err, 'טעינת האתגר נכשלה.'));
    } finally {
      this.isDispatchingChallenge.set(false);
    }
  }

  protected onChallengeAnswered(response: SubmitAnswerResponse): void {
    this.roomStore.applyLocalTransition(
      response.transition.nextStatus,
      response.transition.updatedStatePayload
    );
    setTimeout(() => {
      this.localQuestion.set(null);
    }, 900);
  }

  protected async tapChampionDuel(): Promise<void> {
    if (this.isResolvingChampion()) {
      return;
    }

    const next = this.championHits() + 1;
    this.championHits.set(next);
    this.audio.playEffect('tick');

    if (next < 5) {
      return;
    }

    const rid = this.roomId();
    const myId = this.roomStore.currentPlayerId();
    if (!rid || !myId) {
      return;
    }

    this.isResolvingChampion.set(true);
    this.errorMessage.set(null);
    try {
      const result = await firstValueFrom(
        this.gameApi.resolveChampionDuel(rid, { winnerPlayerId: myId })
      );
      this.lastWinnerName.set(this.roomStore.currentPlayer()?.nickname ?? null);
      this.audio.playEffect('victory');
      this.roomStore.applyLocalTransition(result.nextStatus, result.updatedStatePayload);
    } catch (err) {
      this.errorMessage.set(this.extractError(err, 'שגיאה בסיום דו-קרב האלופים.'));
    } finally {
      this.isResolvingChampion.set(false);
    }
  }

  private async executeAbility(
    abilityType: MapRaceAbilityType,
    targetPlayerId: string | null
  ): Promise<void> {
    const rid = this.roomId();
    const myId = this.roomStore.currentPlayerId();
    if (!rid || !myId) {
      return;
    }

    this.errorMessage.set(null);
    try {
      const res = await firstValueFrom(
        this.gameApi.useAbility(rid, {
          sourcePlayerId: myId,
          targetPlayerId,
          abilityType
        })
      );
      this.audio.playEffect('tick');
      this.roomStore.applyLocalTransition(res.nextStatus, res.updatedStatePayload);
    } catch (err) {
      this.errorMessage.set(this.extractError(err, 'הפעלת היכולת נכשלה.'));
    }
  }

  private extractError(err: unknown, fallback: string): string {
    if (err instanceof HttpErrorResponse) {
      const serverMsg = (err.error as { message?: string } | null)?.message;
      return serverMsg ?? fallback;
    }
    return fallback;
  }
}
