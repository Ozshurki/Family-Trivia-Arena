import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import type { AgeGroupType, GameModeType } from '../../core/models/realtime.models';
import {
  AVATAR_OPTIONS,
  GAME_MODE_OPTIONS,
  type GameModeOption
} from '../../core/models/room.models';
import { AudioService } from '../../core/services/audio.service';
import { RoomApiService } from '../../core/services/room-api.service';
import { RoomStoreService } from '../../core/services/room-store.service';
import { SupabaseAuthService } from '../../core/services/supabase-auth.service';
import { GameGuideModalComponent } from '../../shared/components/game-guide-modal/game-guide-modal.component';

type CreateStep = 'game' | 'difficulty';

interface DifficultyOption {
  readonly id: AgeGroupType;
  readonly label: string;
  readonly description: string;
  readonly icon: string;
}

const QUESTION_MODES: ReadonlySet<GameModeType> = new Set([
  'territories',
  'bomb',
  'monsters',
  'map_race'
]);

const DIFFICULTY_OPTIONS: readonly DifficultyOption[] = [
  { id: 'kids', label: 'קל', description: 'שאלות קלות ומותאמות לילדים', icon: '🌟' },
  { id: 'teens', label: 'בינוני', description: 'שאלות מאתגרות לכל המשפחה', icon: '🔥' },
  { id: 'adults', label: 'קשה', description: 'שאלות למתקדמים ומבוגרים', icon: '🧠' }
];

@Component({
  selector: 'app-create-room',
  imports: [FormsModule, GameGuideModalComponent],
  template: `
    <main class="min-h-[100dvh] bg-[#f8fafc] text-slate-800 px-4 py-5 flex flex-col justify-between max-w-md mx-auto gap-4">
      <header class="bg-white border-2 border-slate-200/90 rounded-3xl p-4 shadow-[0_8px_24px_rgba(15,23,42,0.06)] flex items-center justify-between gap-2">
        <button
          type="button"
          (click)="goBack()"
          [disabled]="isSubmitting()"
          class="min-h-[44px] px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 text-xs font-bold active:scale-95 disabled:opacity-50"
        >
          ← חזרה
        </button>

        <h1 class="text-base sm:text-lg font-extrabold text-slate-900">
          {{ step() === 'game' ? 'בחירת סוג משחק' : 'בחירת רמת קושי' }}
        </h1>

        <span class="w-16" aria-hidden="true"></span>
      </header>

      <section class="flex-1 bg-white border-2 border-slate-200/90 rounded-3xl p-4 sm:p-5 space-y-4 shadow-[0_8px_24px_rgba(15,23,42,0.06)]">
        @if (step() === 'game') {
          <p class="text-xs font-extrabold text-sky-700">בחר משחק לפתיחת חדר חדש (2 קבוצות ייווצרו אוטומטית):</p>

          <!-- 2-Column Grid of Game Mode Tiles -->
          <div class="grid grid-cols-2 gap-3">
            @for (mode of gameModes; track mode.id) {
              <div class="relative">
                <button
                  type="button"
                  (click)="selectGameMode(mode.id)"
                  [disabled]="isSubmitting()"
                  class="w-full min-h-[132px] rounded-2xl border-2 border-slate-200 hover:border-[#0ea5e9] bg-slate-50/70 hover:bg-sky-50/70 p-3.5 text-center flex flex-col items-center justify-center gap-2 transition-all active:scale-95 disabled:opacity-50 shadow-xs"
                >
                  <span class="text-3xl" aria-hidden="true">{{ mode.icon }}</span>
                  <span class="font-extrabold text-sm text-slate-900 leading-tight">{{ mode.title }}</span>
                  <span class="text-[11px] text-slate-500 leading-snug line-clamp-2">{{ mode.subtitle }}</span>
                </button>
                <button
                  type="button"
                  (click)="guideMode.set(mode.id)"
                  [attr.aria-label]="'איך משחקים - ' + mode.title"
                  class="absolute top-2 left-2 w-7 h-7 rounded-full bg-white/95 hover:bg-sky-100 border border-slate-200 text-sky-700 text-xs font-extrabold flex items-center justify-center shadow-xs active:scale-90"
                >
                  ?
                </button>
              </div>
            }
          </div>
        } @else {
          @let chosenMode = getGameModeInfo(selectedMode());
          <div class="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-sky-50 border-2 border-sky-200">
            <div class="flex items-center gap-3">
              <span class="text-2xl" aria-hidden="true">{{ chosenMode.icon }}</span>
              <div>
                <span class="text-[11px] text-sky-700 font-extrabold block">המשחק שנבחר</span>
                <span class="text-sm font-extrabold text-slate-900">{{ chosenMode.title }}</span>
              </div>
            </div>
            <button
              type="button"
              (click)="guideMode.set(chosenMode.id)"
              class="min-h-[36px] px-2.5 rounded-xl bg-white hover:bg-sky-100 border border-sky-200 text-sky-700 text-xs font-extrabold active:scale-95"
            >
              ? חוקים
            </button>
          </div>

          <div class="space-y-2.5">
            <span class="block text-xs font-extrabold text-sky-700">בחר את רמת הקושי של השאלות</span>
            @for (diff of difficulties; track diff.id) {
              <button
                type="button"
                (click)="selectedDifficulty.set(diff.id)"
                class="w-full min-h-[64px] rounded-2xl border-2 p-3.5 text-right flex items-center gap-3 transition-all active:scale-[0.98]"
                [class.bg-emerald-50]="selectedDifficulty() === diff.id"
                [class.border-[#10b981]]="selectedDifficulty() === diff.id"
                [class.bg-slate-50]="selectedDifficulty() !== diff.id"
                [class.border-slate-200]="selectedDifficulty() !== diff.id"
              >
                <span class="text-2xl shrink-0" aria-hidden="true">{{ diff.icon }}</span>
                <span class="flex-1">
                  <span class="block font-extrabold text-sm text-slate-900">{{ diff.label }}</span>
                  <span class="block text-xs text-slate-600">{{ diff.description }}</span>
                </span>
              </button>
            }
          </div>

          @if (selectedMode() === 'map_race') {
            <label
              class="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-sky-50/70 border-2 border-sky-200 cursor-pointer min-h-[56px]"
            >
              <span class="text-xs font-bold text-slate-800">
                הפעל אתגרי שאלות בכיבוש נקודה
              </span>
              <input
                type="checkbox"
                [ngModel]="enableAgeCaptureChallenges()"
                (ngModelChange)="enableAgeCaptureChallenges.set($event)"
                class="w-6 h-6 accent-[#10b981] rounded"
              />
            </label>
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
      </section>

      @if (step() === 'difficulty') {
        <footer class="pb-2">
          <button
            type="button"
            [disabled]="isSubmitting()"
            (click)="createRoom()"
            class="w-full min-h-[60px] rounded-2xl bg-[#10b981] hover:bg-[#059669] disabled:opacity-45 disabled:cursor-not-allowed text-white font-extrabold text-base shadow-lg shadow-emerald-500/25 active:scale-[0.98] transition-all"
          >
            {{ isSubmitting() ? 'פותח חדר...' : 'צור חדר ועבור ללובי ✨' }}
          </button>
        </footer>
      }

      <app-game-guide-modal [mode]="guideMode()" (closed)="guideMode.set(null)" />
    </main>
  `
})
export class CreateRoomComponent implements OnInit {
  private readonly auth = inject(SupabaseAuthService);
  private readonly audio = inject(AudioService);
  private readonly roomApi = inject(RoomApiService);
  private readonly roomStore = inject(RoomStoreService);
  private readonly router = inject(Router);

  protected readonly gameModes: readonly GameModeOption[] = GAME_MODE_OPTIONS;
  protected readonly difficulties: readonly DifficultyOption[] = DIFFICULTY_OPTIONS;

  protected readonly step = signal<CreateStep>('game');
  protected readonly selectedMode = signal<GameModeType>('territories');
  protected readonly selectedDifficulty = signal<AgeGroupType>('kids');
  protected readonly enableAgeCaptureChallenges = signal(false);
  protected readonly isSubmitting = signal(false);
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly guideMode = signal<GameModeType | null>(null);

  ngOnInit(): void {
    if (!this.roomStore.playerNickname()) {
      void this.router.navigate(['/']);
    }
  }

  protected getGameModeInfo(mode: GameModeType): GameModeOption {
    return (
      this.gameModes.find((m) => m.id === mode) ?? {
        id: mode,
        title: mode,
        subtitle: '',
        icon: '🎮'
      }
    );
  }

  protected async selectGameMode(mode: GameModeType): Promise<void> {
    if (this.isSubmitting()) {
      return;
    }

    this.selectedMode.set(mode);
    this.errorMessage.set(null);

    if (QUESTION_MODES.has(mode)) {
      this.step.set('difficulty');
      return;
    }

    await this.createRoom();
  }

  protected async createRoom(): Promise<void> {
    if (this.isSubmitting()) {
      return;
    }

    this.isSubmitting.set(true);
    this.errorMessage.set(null);

    try {
      await this.audio.unlockAudio();

      const session = await this.auth.ensureAnonymousSession();
      const authUserId = session?.user?.id;
      if (!authUserId) {
        this.errorMessage.set(this.auth.error() ?? 'לא ניתן היה ליצור חיבור אנונימי');
        return;
      }

      const response = await firstValueFrom(
        this.roomApi.createRoom({
          gameMode: this.selectedMode(),
          hostNickname: this.roomStore.playerNickname(),
          hostAvatar: AVATAR_OPTIONS[0],
          hostAgeGroup: this.selectedDifficulty(),
          hostAuthUserId: authUserId,
          enableAgeCaptureChallenges:
            this.selectedMode() === 'map_race' ? this.enableAgeCaptureChallenges() : false,
          memoryGridSize: 24
        })
      );

      this.roomStore.setCurrentPlayerId(response.hostPlayerId);
      this.audio.playEffect('correct');
      await this.router.navigate(['/lobby', response.roomId]);
    } catch (err) {
      this.audio.playEffect('wrong');
      if (err instanceof HttpErrorResponse) {
        const serverMsg = (err.error as { message?: string } | null)?.message;
        this.errorMessage.set(serverMsg ?? 'אירעה שגיאה ביצירת החדר.');
      } else {
        this.errorMessage.set('אירעה שגיאה בלתי צפויה.');
      }
    } finally {
      this.isSubmitting.set(false);
    }
  }

  protected async goBack(): Promise<void> {
    if (this.step() === 'difficulty') {
      this.step.set('game');
      this.errorMessage.set(null);
      return;
    }
    await this.router.navigate(['/rooms']);
  }
}
