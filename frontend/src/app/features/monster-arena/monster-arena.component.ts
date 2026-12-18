import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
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
import { GameResultBannerComponent } from '../../shared/components/game-result-banner/game-result-banner.component';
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
  imports: [GameResultBannerComponent, QuestionCardComponent],
  template: `
    <div class="space-y-4">
      <!-- Monsters Arena Cards -->
      <section aria-label="מפלצות הקבוצות" class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        @for (team of roomStore.teams(); track team.id) {
          @let monster = getMonsterForTeam(team.id);
          @let isMine = team.id === roomStore.currentPlayer()?.teamId;
          <article
            class="bg-white border-2 rounded-3xl p-4 space-y-3 transition-all shadow-[0_8px_24px_rgba(15,23,42,0.06)]"
            [style.border-color]="isMine ? '#0ea5e9' : team.color"
            [class.opacity-55]="monster?.isDefeated"
            [class.grayscale]="monster?.isDefeated"
          >
            <div class="flex items-start justify-between gap-2">
              <div class="flex items-center gap-2.5 min-w-0">
                <div
                  class="w-12 h-12 rounded-2xl bg-sky-50 border-2 border-sky-200 flex items-center justify-center text-3xl shrink-0"
                  [class.animate-bounce]="!monster?.isDefeated && (monster?.damageMultiplier ?? 1) > 1"
                >
                  {{ getMonsterEmoji(monster) }}
                </div>
                <div class="min-w-0">
                  <div class="flex items-center gap-1.5 flex-wrap">
                    <h2 class="text-sm font-extrabold text-slate-900 truncate">
                      {{ monster?.monsterName ?? team.name }}
                    </h2>
                    @if (isMine) {
                      <span class="px-2 py-0.5 rounded-full bg-sky-100 text-sky-700 text-[10px] font-extrabold">
                        שלנו
                      </span>
                    }
                  </div>
                  <p class="text-xs text-slate-600 truncate">
                    {{ team.name }} · {{ team.score }} נק׳
                  </p>
                </div>
              </div>

              @if ((monster?.damageMultiplier ?? 1) > 1) {
                <span
                  class="px-2.5 py-1 rounded-full bg-amber-100 border border-amber-300 text-amber-800 text-xs font-extrabold animate-pulse shrink-0"
                >
                  x{{ monster?.damageMultiplier }} ⚡
                </span>
              }
            </div>

            <!-- HP Bar -->
            <div class="space-y-1">
              <div class="flex items-center justify-between text-xs font-bold">
                <span class="text-slate-600">חיים (HP)</span>
                <span class="font-mono text-slate-900">
                  {{ monster?.hp ?? 0 }} / {{ monster?.maxHp ?? 100 }}
                </span>
              </div>
              <div class="w-full h-3.5 rounded-full bg-slate-100 border border-slate-200 p-0.5 overflow-hidden">
                <div
                  class="h-full rounded-full transition-all duration-300"
                  [style.width.%]="getHpPercent(monster)"
                  [class.bg-[#10b981]]="getHpPercent(monster) > 50"
                  [class.bg-[#f59e0b]]="getHpPercent(monster) <= 50 && getHpPercent(monster) > 25"
                  [class.bg-[#f43f5e]]="getHpPercent(monster) <= 25"
                ></div>
              </div>
            </div>

            <!-- Shield & Ability Row -->
            <div class="flex items-center justify-between gap-2 text-xs pt-0.5">
              <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-sky-50 border border-sky-200 text-sky-700 font-extrabold">
                🛡️ {{ monster?.shield ?? 0 }}
              </span>
              <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 font-extrabold truncate">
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
          class="rounded-2xl bg-sky-50 border border-sky-200 px-4 py-2.5 text-center text-xs font-extrabold text-sky-800"
        >
          {{ eventMsg }}
        </div>
      }

      <!-- Finished Banner -->
      @if (roomStore.room()?.status === 'finished') {
        <app-game-result-banner
          [myTeamId]="roomStore.currentPlayer()?.teamId ?? null"
          [winnerTeamId]="winningTeam()?.id ?? null"
          [winnerTeamName]="winningTeam()?.name ?? ''"
          [winnerEmoji]="'🐉'"
          [winnerScore]="winningTeam()?.score ?? 0"
          [headline]="'קרב המפלצות הוכרע!'"
        />
      } @else if (roomStore.room()?.status === 'duel') {
        <!-- Memory & Agility Duel Arena -->
        <section
          aria-label="דו-קרב זיכרון וזריזות"
          class="bg-white border-2 border-[#f59e0b] rounded-3xl p-5 space-y-4 shadow-xl"
        >
          <header class="text-center space-y-1">
            <span
              class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 border border-amber-300 text-amber-800 text-xs font-extrabold"
            >
              ⚡ דו-קרב זיכרון וזריזות — מכפיל נזק x2!
            </span>
            <p class="text-xs font-bold text-slate-600">
              {{ duelChallenger()?.nickname ?? 'מאתגר' }} ⚔️ {{ duelOpponent()?.nickname ?? 'יריב' }}
            </p>
          </header>

          @if (isDuelParticipant()) {
            <div class="space-y-4">
              <div class="bg-slate-50 border-2 border-slate-200 rounded-2xl p-4 text-center space-y-2">
                <p class="text-xs font-extrabold text-sky-700">הקישו על הסמלים לפי הסדר להפעלת מכפיל x2:</p>
                <div class="flex items-center justify-center gap-3 text-3xl" aria-label="רצף הרונות">
                  @for (rune of duelSequence(); track $index) {
                    <span
                      class="w-12 h-12 rounded-2xl flex items-center justify-center border-2 transition-all"
                      [class.bg-emerald-50]="$index < duelProgress()"
                      [class.border-[#10b981]]="$index < duelProgress()"
                      [class.bg-white]="$index >= duelProgress()"
                      [class.border-[#0ea5e9]]="$index === duelProgress()"
                      [class.border-slate-200]="$index > duelProgress()"
                    >
                      {{ rune.icon }}
                    </span>
                  }
                </div>
                <p class="text-xs font-extrabold text-emerald-700">
                  התקדמות: {{ duelProgress() }} / {{ duelSequence().length }}
                </p>
              </div>

              <div class="grid grid-cols-2 gap-3">
                @for (rune of duelRunes; track rune.id) {
                  <button
                    type="button"
                    [disabled]="isResolvingDuel()"
                    (click)="tapDuelRune(rune)"
                    class="min-h-[64px] rounded-2xl bg-slate-50 hover:bg-sky-50 disabled:opacity-50 border-2 border-slate-200 hover:border-sky-300 text-slate-900 font-extrabold text-lg flex items-center justify-center gap-2 active:scale-95 transition-all"
                  >
                    <span class="text-2xl">{{ rune.icon }}</span>
                    <span>{{ rune.label }}</span>
                  </button>
                }
              </div>
            </div>
          } @else {
            <div class="rounded-2xl bg-slate-50 border border-slate-200 p-4 text-center text-xs font-bold text-slate-600">
              דו-קרב מכפיל נזק מתקיים כעת בין {{ duelChallenger()?.nickname }} ל־{{ duelOpponent()?.nickname }}...
            </div>
          }
        </section>
      } @else if (roomStore.room()?.status === 'active') {
        @if (myMonster()?.isDefeated) {
          <div class="bg-white border-2 border-slate-200 rounded-2xl p-5 text-center space-y-1 shadow-xs">
            <div class="text-3xl">💀</div>
            <p class="text-sm font-extrabold text-slate-900">המפלצת של הקבוצה הובסה בקרב</p>
            <p class="text-xs text-slate-600">המשיכו לעודד את הקבוצות האחרות בזירה!</p>
          </div>
        } @else if (activeQuestion(); as question) {
          <div class="space-y-3">
            <div class="rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 flex items-center justify-between text-xs font-extrabold">
              <span class="text-slate-700">שיקוי נבחר לתור זה:</span>
              <span class="text-emerald-700">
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
          <section aria-label="בחירת שיקוי אסטרטגי" class="bg-white border-2 border-slate-200 rounded-3xl p-4 space-y-3 shadow-xs">
            <h3 class="text-sm font-extrabold text-slate-900">1. בחרו שיקוי למפלצת</h3>
            <div class="grid grid-cols-3 gap-2">
              @for (potion of potionOptions; track potion.type) {
                <button
                  type="button"
                  (click)="selectPotion(potion.type)"
                  [attr.aria-pressed]="selectedPotion() === potion.type"
                  class="min-h-[76px] rounded-2xl border-2 p-2.5 flex flex-col items-center justify-center text-center gap-1 transition-all active:scale-95"
                  [class.bg-sky-50]="selectedPotion() === potion.type"
                  [class.border-[#0ea5e9]]="selectedPotion() === potion.type"
                  [class.text-sky-900]="selectedPotion() === potion.type"
                  [class.bg-slate-50]="selectedPotion() !== potion.type"
                  [class.border-slate-200]="selectedPotion() !== potion.type"
                  [class.text-slate-600]="selectedPotion() !== potion.type"
                >
                  <span class="text-2xl">{{ potion.icon }}</span>
                  <span class="text-xs font-extrabold leading-tight">{{ potion.label }}</span>
                </button>
              }
            </div>
            <p class="text-xs text-center text-sky-700 font-bold">
              {{ selectedPotionMeta().description }}
            </p>

            <button
              type="button"
              [disabled]="isDispatching()"
              (click)="drawQuestion()"
              class="w-full min-h-[60px] rounded-2xl bg-[#0ea5e9] hover:bg-[#0284c7] disabled:opacity-50 text-white font-extrabold text-base shadow-lg shadow-sky-500/25 active:scale-[0.98] transition-all"
            >
              {{ isDispatching() ? 'טוען שאלה...' : '2. שלוף שאלה ותקוף! 🎯' }}
            </button>
          </section>
        }
      }

      @if (errorMessage()) {
        <div
          role="alert"
          class="rounded-2xl bg-rose-50 border border-rose-200 px-4 py-3 text-xs font-bold text-rose-700"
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
