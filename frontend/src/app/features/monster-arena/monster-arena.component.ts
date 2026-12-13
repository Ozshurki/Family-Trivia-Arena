import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import type {
  MonsterAbilityType,
  MonsterBattleState,
  MonsterPotionType,
  MonsterTeamState,
  SubmitAnswerResponse
} from '../../core/models/game.models';
import type { QuestionPayload } from '../../core/models/realtime.models';
import type { PlayerDto, TeamDto } from '../../core/models/room.models';
import { AudioService } from '../../core/services/audio.service';
import { GameApiService } from '../../core/services/game-api.service';
import { RoomStoreService } from '../../core/services/room-store.service';
import { SupabaseRealtimeService } from '../../core/services/supabase-realtime.service';
import { QuestionCardComponent } from '../../shared/components/question-card/question-card.component';

interface PotionOption {
  readonly type: MonsterPotionType;
  readonly label: string;
  readonly icon: string;
  readonly description: string;
}

interface DuelRune {
  readonly id: string;
  readonly icon: string;
  readonly label: string;
}

const POTION_OPTIONS: readonly PotionOption[] = [
  { type: 'attack', label: 'שיקוי התקפה', icon: '⚔️', description: '20 נזק למפלצת היריבה' },
  { type: 'shield', label: 'שיקוי מגן', icon: '🛡️', description: '+15 מגן למפלצת שלנו' },
  { type: 'heal', label: 'שיקוי ריפוי', icon: '💚', description: '+20 חיים למפלצת שלנו' }
];

const DUEL_RUNES: readonly DuelRune[] = [
  { id: 'fire', icon: '🔥', label: 'אש' },
  { id: 'bolt', icon: '⚡', label: 'ברק' },
  { id: 'shield', icon: '🛡️', label: 'מגן' },
  { id: 'gem', icon: '💎', label: 'יהלום' }
];

@Component({
  selector: 'app-monster-arena',
  imports: [QuestionCardComponent, RouterLink],
  template: `
    <div class="space-y-4">
      <!-- Monsters Arena Cards -->
      <section aria-label="מפלצות הקבוצות" class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        @for (team of roomStore.teams(); track team.id) {
          @let monster = getMonsterForTeam(team.id);
          @let isMine = team.id === roomStore.currentPlayer()?.teamId;
          <article
            class="bg-[#171f33] border-2 rounded-3xl p-4 space-y-3 transition-all shadow-lg"
            [style.border-color]="isMine ? '#38bdf8' : team.color"
            [class.opacity-55]="monster?.isDefeated"
            [class.grayscale]="monster?.isDefeated"
          >
            <div class="flex items-start justify-between gap-2">
              <div class="flex items-center gap-2.5 min-w-0">
                <div
                  class="w-12 h-12 rounded-2xl bg-[#0b1326] border border-[#2d3449] flex items-center justify-center text-3xl shrink-0"
                  [class.animate-bounce]="!monster?.isDefeated && (monster?.damageMultiplier ?? 1) > 1"
                >
                  {{ getMonsterEmoji(monster) }}
                </div>
                <div class="min-w-0">
                  <div class="flex items-center gap-1.5 flex-wrap">
                    <h2 class="text-sm font-extrabold text-white truncate">
                      {{ monster?.monsterName ?? team.name }}
                    </h2>
                    @if (isMine) {
                      <span class="px-2 py-0.5 rounded-full bg-[#38bdf8]/20 text-[#8ed5ff] text-[10px] font-extrabold">
                        שלנו
                      </span>
                    }
                  </div>
                  <p class="text-xs text-[#bdc8d1] truncate">
                    {{ team.name }} · {{ team.score }} נק׳
                  </p>
                </div>
              </div>

              @if ((monster?.damageMultiplier ?? 1) > 1) {
                <span
                  class="px-2.5 py-1 rounded-full bg-[#f59e0b]/25 border border-[#ffc174]/50 text-[#ffc174] text-xs font-extrabold animate-pulse shrink-0"
                >
                  x{{ monster?.damageMultiplier }} ⚡
                </span>
              }
            </div>

            <!-- HP Bar -->
            <div class="space-y-1">
              <div class="flex items-center justify-between text-xs font-bold">
                <span class="text-[#bdc8d1]">חיים (HP)</span>
                <span class="font-mono text-white">
                  {{ monster?.hp ?? 0 }} / {{ monster?.maxHp ?? 100 }}
                </span>
              </div>
              <div class="w-full h-3.5 rounded-full bg-[#0b1326] border border-[#2d3449] p-0.5 overflow-hidden">
                <div
                  class="h-full rounded-full transition-all duration-300"
                  [style.width.%]="getHpPercent(monster)"
                  [class.bg-[#4edea3]]="getHpPercent(monster) > 50"
                  [class.bg-[#f59e0b]]="getHpPercent(monster) <= 50 && getHpPercent(monster) > 25"
                  [class.bg-[#ff5449]]="getHpPercent(monster) <= 25"
                ></div>
              </div>
            </div>

            <!-- Shield & Ability Row -->
            <div class="flex items-center justify-between gap-2 text-xs pt-0.5">
              <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-[#0b1326] border border-[#2d3449] text-[#8ed5ff] font-bold">
                🛡️ {{ monster?.shield ?? 0 }}
              </span>
              <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-[#0b1326] border border-[#2d3449] text-[#ffc174] font-bold truncate">
                {{ getAbilityLabel(monster?.ability) }} ({{ monster?.abilityCharge ?? 0 }}/{{ monster?.abilityThreshold ?? 3 }})
              </span>
            </div>
          </article>
        }
      </section>

      <!-- Last Event Banner -->
      @if (lastEventMessage(); as eventMsg) {
        <div
          role="status"
          class="rounded-2xl bg-[#171f33] border border-[#2d3449] px-4 py-2.5 text-center text-xs font-bold text-[#8ed5ff]"
        >
          {{ eventMsg }}
        </div>
      }

      <!-- Finished Banner -->
      @if (roomStore.room()?.status === 'finished') {
        <section class="bg-[#171f33] border-2 border-[#4edea3] rounded-3xl p-6 text-center space-y-3 shadow-2xl">
          <div class="text-4xl">🏆</div>
          <h2 class="text-2xl font-extrabold text-white">קרב המפלצות הוכרע!</h2>
          @if (winningTeam(); as winner) {
            <p class="text-base font-bold text-[#4edea3]">
              המנצחת: {{ winner.name }} ({{ winner.score }} נקודות)
            </p>
          }
          <a
            routerLink="/"
            class="inline-flex min-h-[56px] px-6 rounded-2xl bg-[#38bdf8] text-[#00354a] font-extrabold items-center justify-center"
          >
            משחק חדש
          </a>
        </section>
      } @else if (roomStore.room()?.status === 'duel') {
        <!-- Memory & Agility Duel Arena -->
        <section
          aria-label="דו-קרב זיכרון וזריזות"
          class="bg-[#171f33] border-2 border-[#f59e0b] rounded-3xl p-5 space-y-4 shadow-2xl"
        >
          <header class="text-center space-y-1">
            <span
              class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#f59e0b]/20 border border-[#ffc174]/40 text-[#ffc174] text-xs font-extrabold"
            >
              ⚡ דו-קרב זיכרון וזריזות — מכפיל נזק x2!
            </span>
            <p class="text-xs text-[#bdc8d1]">
              {{ duelChallenger()?.nickname ?? 'מאתגר' }} ⚔️ {{ duelOpponent()?.nickname ?? 'יריב' }}
            </p>
          </header>

          @if (isDuelParticipant()) {
            <div class="space-y-4">
              <div class="bg-[#0b1326] border border-[#2d3449] rounded-2xl p-4 text-center space-y-2">
                <p class="text-xs font-bold text-[#8ed5ff]">הקישו על הסמלים לפי הסדר להפעלת מכפיל x2:</p>
                <div class="flex items-center justify-center gap-3 text-3xl" aria-label="רצף הרונות">
                  @for (rune of duelSequence(); track $index) {
                    <span
                      class="w-12 h-12 rounded-2xl flex items-center justify-center border-2 transition-all"
                      [class.bg-[#00a572]/25]="$index < duelProgress()"
                      [class.border-[#4edea3]]="$index < duelProgress()"
                      [class.bg-[#222a3d]]="$index >= duelProgress()"
                      [class.border-[#38bdf8]]="$index === duelProgress()"
                      [class.border-[#2d3449]]="$index > duelProgress()"
                    >
                      {{ rune.icon }}
                    </span>
                  }
                </div>
                <p class="text-xs font-extrabold text-[#4edea3]">
                  התקדמות: {{ duelProgress() }} / {{ duelSequence().length }}
                </p>
              </div>

              <div class="grid grid-cols-2 gap-3">
                @for (rune of duelRunes; track rune.id) {
                  <button
                    type="button"
                    [disabled]="isResolvingDuel()"
                    (click)="tapDuelRune(rune)"
                    class="min-h-[64px] rounded-2xl bg-[#222a3d] hover:bg-[#2d3449] disabled:opacity-50 border-2 border-[#3e484f] text-white font-extrabold text-lg flex items-center justify-center gap-2 active:scale-95 transition-all"
                  >
                    <span class="text-2xl">{{ rune.icon }}</span>
                    <span>{{ rune.label }}</span>
                  </button>
                }
              </div>
            </div>
          } @else {
            <div class="rounded-2xl bg-[#0b1326] border border-[#2d3449] p-4 text-center text-xs font-semibold text-[#bdc8d1]">
              דו-קרב מכפיל נזק מתקיים כעת בין {{ duelChallenger()?.nickname }} ל־{{ duelOpponent()?.nickname }}...
            </div>
          }
        </section>
      } @else if (roomStore.room()?.status === 'active') {
        @if (myMonster()?.isDefeated) {
          <div class="bg-[#171f33] border border-[#2d3449] rounded-2xl p-5 text-center space-y-1">
            <div class="text-3xl">💀</div>
            <p class="text-sm font-bold text-white">המפלצת של הקבוצה הובסה בקרב</p>
            <p class="text-xs text-[#bdc8d1]">המשיכו לעודד את הקבוצות האחרות בזירה!</p>
          </div>
        } @else if (activeQuestion(); as question) {
          <div class="space-y-3">
            <div class="rounded-2xl bg-[#222a3d] border border-[#3e484f] px-4 py-2.5 flex items-center justify-between text-xs font-bold">
              <span class="text-[#bdc8d1]">שיקוי נבחר לתור זה:</span>
              <span class="text-[#4edea3]">
                {{ selectedPotionMeta().icon }} {{ selectedPotionMeta().label }}
              </span>
            </div>

            <app-question-card
              [roomId]="roomId()"
              [playerId]="roomStore.currentPlayerId() ?? ''"
              [question]="question"
              [ageGroup]="roomStore.currentPlayer()?.ageGroup ?? 'kids'"
              (answered)="onQuestionAnswered($event)"
            />
          </div>
        } @else {
          <!-- Strategic Potion Picker -->
          <section aria-label="בחירת שיקוי אסטרטגי" class="bg-[#171f33] border border-[#2d3449] rounded-3xl p-4 space-y-3">
            <h3 class="text-sm font-extrabold text-white">1. בחרו שיקוי למפלצת</h3>
            <div class="grid grid-cols-3 gap-2">
              @for (potion of potionOptions; track potion.type) {
                <button
                  type="button"
                  (click)="selectPotion(potion.type)"
                  [attr.aria-pressed]="selectedPotion() === potion.type"
                  class="min-h-[76px] rounded-2xl border-2 p-2.5 flex flex-col items-center justify-center text-center gap-1 transition-all active:scale-95"
                  [class.bg-[#38bdf8]/20]="selectedPotion() === potion.type"
                  [class.border-[#38bdf8]]="selectedPotion() === potion.type"
                  [class.text-white]="selectedPotion() === potion.type"
                  [class.bg-[#0b1326]]="selectedPotion() !== potion.type"
                  [class.border-[#2d3449]]="selectedPotion() !== potion.type"
                  [class.text-[#bdc8d1]]="selectedPotion() !== potion.type"
                >
                  <span class="text-2xl">{{ potion.icon }}</span>
                  <span class="text-xs font-extrabold leading-tight">{{ potion.label }}</span>
                </button>
              }
            </div>
            <p class="text-xs text-center text-[#8ed5ff] font-semibold">
              {{ selectedPotionMeta().description }}
            </p>

            <button
              type="button"
              [disabled]="isDispatching()"
              (click)="drawQuestion()"
              class="w-full min-h-[60px] rounded-2xl bg-[#38bdf8] hover:bg-[#8ed5ff] disabled:opacity-50 text-[#00354a] font-extrabold text-base shadow-lg active:scale-[0.98] transition-all"
            >
              {{ isDispatching() ? 'טוען שאלה...' : '2. שלוף שאלה ותקוף! 🎯' }}
            </button>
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
export class MonsterArenaComponent {
  protected readonly roomStore = inject(RoomStoreService);
  private readonly gameApi = inject(GameApiService);
  private readonly realtime = inject(SupabaseRealtimeService);
  private readonly audio = inject(AudioService);

  protected readonly potionOptions = POTION_OPTIONS;
  protected readonly duelRunes = DUEL_RUNES;

  protected readonly selectedPotion = signal<MonsterPotionType>('attack');
  private readonly localQuestion = signal<QuestionPayload | null>(null);
  protected readonly isDispatching = signal(false);
  protected readonly isResolvingDuel = signal(false);
  protected readonly duelProgress = signal(0);
  protected readonly errorMessage = signal<string | null>(null);

  protected readonly duelSequence = signal<readonly DuelRune[]>([
    DUEL_RUNES[0],
    DUEL_RUNES[1],
    DUEL_RUNES[2]
  ]);

  protected readonly roomId = computed(() => this.roomStore.room()?.id ?? '');

  protected readonly activeQuestion = computed(
    () => this.localQuestion() ?? this.realtime.latestQuestion()
  );

  protected readonly battleState = computed<MonsterBattleState | null>(() => {
    const raw = this.roomStore.room()?.statePayload;
    if (!raw || raw === '{}') {
      return null;
    }
    try {
      return JSON.parse(raw) as MonsterBattleState;
    } catch {
      return null;
    }
  });

  protected readonly selectedPotionMeta = computed(
    () => POTION_OPTIONS.find((p) => p.type === this.selectedPotion()) ?? POTION_OPTIONS[0]
  );

  protected readonly myMonster = computed<MonsterTeamState | undefined>(() => {
    const myTeamId = this.roomStore.currentPlayer()?.teamId;
    if (!myTeamId) {
      return undefined;
    }
    return this.getMonsterForTeam(myTeamId);
  });

  protected readonly duelChallenger = computed<PlayerDto | null>(() => {
    const id = this.battleState()?.pendingChallengerId;
    return this.roomStore.players().find((p) => p.id === id) ?? null;
  });

  protected readonly duelOpponent = computed<PlayerDto | null>(() => {
    const id = this.battleState()?.pendingOpponentId;
    return this.roomStore.players().find((p) => p.id === id) ?? null;
  });

  protected readonly isDuelParticipant = computed(() => {
    const myId = this.roomStore.currentPlayerId();
    if (!myId) {
      return false;
    }
    return myId === this.battleState()?.pendingChallengerId || myId === this.battleState()?.pendingOpponentId;
  });

  protected readonly winningTeam = computed<TeamDto | null>(() => {
    const alive = this.battleState()?.monsters.find((m) => !m.isDefeated);
    if (alive) {
      return this.roomStore.teams().find((t) => t.id === alive.teamId) ?? null;
    }
    const sorted = [...this.roomStore.teams()].sort((a, b) => b.score - a.score);
    return sorted[0] ?? null;
  });

  protected readonly lastEventMessage = computed<string | null>(() => {
    const event = this.battleState()?.lastEvent;
    switch (event) {
      case 'monster_battle_started':
        return 'הקרב התחיל! בחרו שיקוי וענו על שאלות כדי לשדרג את המפלצת.';
      case 'wrong_answer_missed_potion':
        return 'תשובה שגויה — השיקוי התפספס בתור זה.';
      case 'memory_agility_duel_triggered':
        return 'נפתח דו-קרב זיכרון וזריזות למכפיל נזק x2!';
      case 'duel_damage_multiplier_granted':
        return 'מכפיל נזק x2 הוענק למפלצת המנצחת!';
      case 'monster_battle_won':
        return 'המפלצת המנצחת הכריעה את הזירה!';
      default:
        return event?.startsWith('potion_') ? 'השיקוי הופעל בזירה!' : null;
    }
  });

  protected getMonsterForTeam(teamId: string): MonsterTeamState | undefined {
    return this.battleState()?.monsters.find((m) => m.teamId === teamId);
  }

  protected getHpPercent(monster: MonsterTeamState | undefined): number {
    if (!monster || monster.maxHp <= 0) {
      return 0;
    }
    return Math.min(100, Math.max(0, Math.round((monster.hp / monster.maxHp) * 100)));
  }

  protected getMonsterEmoji(monster: MonsterTeamState | undefined): string {
    if (!monster) {
      return '👾';
    }
    if (monster.isDefeated) {
      return '💀';
    }
    if (monster.monsterName.includes('דרקון')) {
      return '🐉';
    }
    if (monster.monsterName.includes('צב')) {
      return '🐢';
    }
    if (monster.monsterName.includes('שועל')) {
      return '🦊';
    }
    if (monster.monsterName.includes('נשר')) {
      return '🦅';
    }
    return '👾';
  }

  protected getAbilityLabel(ability: MonsterAbilityType | undefined): string {
    switch (ability) {
      case 0:
      case 'FireBreath':
        return 'נשיפת אש 🔥';
      case 1:
      case 'IronShell':
        return 'שריון ברזל 🛡️';
      case 2:
      case 'Regenerate':
        return 'התחדשות 💚';
      default:
        return 'יכולת מיוחדת ✨';
    }
  }

  protected selectPotion(potion: MonsterPotionType): void {
    this.selectedPotion.set(potion);
    this.audio.playEffect('tick');
  }

  protected async drawQuestion(): Promise<void> {
    const rid = this.roomId();
    const pid = this.roomStore.currentPlayerId();
    if (!rid || !pid || this.isDispatching()) {
      return;
    }

    this.isDispatching.set(true);
    this.errorMessage.set(null);
    try {
      const question = await firstValueFrom(
        this.gameApi.dispatchQuestion(rid, { playerId: pid })
      );
      this.localQuestion.set(question);
      this.audio.playEffect('tick');
    } catch (err) {
      this.errorMessage.set(this.extractError(err, 'טעינת השאלה נכשלה. נסו שוב.'));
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
      this.resetDuelSequence();
      this.audio.playEffect('duel');
    } else if (response.transition.nextStatus === 'finished') {
      this.audio.playEffect('victory');
    }

    setTimeout(() => {
      this.localQuestion.set(null);
    }, 900);
  }

  protected async tapDuelRune(rune: DuelRune): Promise<void> {
    if (this.isResolvingDuel()) {
      return;
    }

    const sequence = this.duelSequence();
    const expected = sequence[this.duelProgress()];
    if (!expected || rune.id !== expected.id) {
      this.duelProgress.set(0);
      this.audio.playEffect('wrong');
      return;
    }

    const nextProgress = this.duelProgress() + 1;
    this.duelProgress.set(nextProgress);
    this.audio.playEffect('tick');

    if (nextProgress < sequence.length) {
      return;
    }

    const rid = this.roomId();
    const myId = this.roomStore.currentPlayerId();
    const challengerId = this.battleState()?.pendingChallengerId;
    const opponentId = this.battleState()?.pendingOpponentId;

    if (!rid || !myId || !challengerId || !opponentId) {
      return;
    }

    this.isResolvingDuel.set(true);
    this.errorMessage.set(null);
    try {
      const result = await firstValueFrom(
        this.gameApi.resolveDuel(rid, {
          challengerId,
          opponentId,
          winnerPlayerId: myId
        })
      );
      this.audio.playEffect('victory');
      this.duelProgress.set(0);
      this.roomStore.applyLocalTransition(result.nextStatus, result.updatedStatePayload);
    } catch (err) {
      this.duelProgress.set(0);
      this.errorMessage.set(this.extractError(err, 'שגיאה בסיום הדו-קרב. נסו שוב.'));
    } finally {
      this.isResolvingDuel.set(false);
    }
  }

  private resetDuelSequence(): void {
    this.duelProgress.set(0);
    const rotated = [...DUEL_RUNES].sort(() => Math.random() - 0.5).slice(0, 3);
    this.duelSequence.set(rotated);
  }

  private extractError(err: unknown, fallback: string): string {
    if (err instanceof HttpErrorResponse) {
      const serverMsg = (err.error as { message?: string } | null)?.message;
      return serverMsg ?? fallback;
    }
    return fallback;
  }
}
