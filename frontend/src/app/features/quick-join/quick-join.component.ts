import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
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

type JoinModeTab = 'join' | 'create';

interface AgeGroupOption {
  readonly id: AgeGroupType;
  readonly label: string;
  readonly icon: string;
}

const AGE_GROUP_OPTIONS: readonly AgeGroupOption[] = [
  { id: 'kids', label: 'ילדים', icon: '👶' },
  { id: 'teens', label: 'נוער', icon: '🎧' },
  { id: 'adults', label: 'מבוגרים', icon: '🧠' }
];

@Component({
  selector: 'app-quick-join',
  imports: [FormsModule],
  template: `
    <main
      class="min-h-[100dvh] bg-[#0b1326] text-[#dae2fd] px-4 py-5 flex flex-col justify-between max-w-md mx-auto"
    >
      <header class="text-center space-y-2 pt-1">
        <span
          class="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#38bdf8]/15 border border-[#8ed5ff]/30 text-[#8ed5ff] text-xs font-bold"
        >
          FAMILY TRIVIA ARENA
        </span>
        <h1 class="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
          זירת הטריוויה המשפחתית
        </h1>
        <p class="text-[#bdc8d1] text-sm">
          כניסה מהירה בלי סיסמאות — בוחרים כינוי ומשחקים יחד!
        </p>
      </header>

      <section class="my-5 bg-[#171f33] border border-[#3e484f]/70 rounded-3xl p-4 sm:p-5 space-y-5 shadow-2xl">
        <!-- Tab Switcher: Join vs Create -->
        <div class="grid grid-cols-2 gap-2 bg-[#0b1326] p-1.5 rounded-2xl border border-[#2d3449]">
          <button
            type="button"
            (click)="setActiveTab('join')"
            class="min-h-[56px] rounded-xl font-bold text-sm transition-all active:scale-[0.98]"
            [class.bg-[#38bdf8]]="activeTab() === 'join'"
            [class.text-[#00354a]]="activeTab() === 'join'"
            [class.text-[#bdc8d1]]="activeTab() !== 'join'"
          >
            הצטרפות לחדר
          </button>
          <button
            type="button"
            (click)="setActiveTab('create')"
            class="min-h-[56px] rounded-xl font-bold text-sm transition-all active:scale-[0.98]"
            [class.bg-[#38bdf8]]="activeTab() === 'create'"
            [class.text-[#00354a]]="activeTab() === 'create'"
            [class.text-[#bdc8d1]]="activeTab() !== 'create'"
          >
            פתיחת חדר חדש
          </button>
        </div>

        <!-- Room Code (Join Mode) -->
        @if (activeTab() === 'join') {
          <div class="space-y-2">
            <label for="roomCodeInput" class="block text-xs font-bold text-[#8ed5ff]">
              קוד חדר (4 ספרות)
            </label>
            <input
              id="roomCodeInput"
              type="text"
              inputmode="numeric"
              maxlength="4"
              dir="ltr"
              autocomplete="one-time-code"
              placeholder="1234"
              [ngModel]="roomCode()"
              (ngModelChange)="onRoomCodeChange($event)"
              class="w-full min-h-[60px] rounded-2xl bg-[#0b1326] border-2 border-[#2d3449] focus:border-[#38bdf8] focus:outline-none text-center text-3xl font-extrabold tracking-[0.4em] text-white placeholder:text-[#87929a]/40"
            />
          </div>
        }

        <!-- Game Mode Picker (Create Mode) -->
        @if (activeTab() === 'create') {
          <div class="space-y-2">
            <span class="block text-xs font-bold text-[#8ed5ff]">בחר מצב משחק</span>
            <div class="grid grid-cols-1 gap-2">
              @for (mode of gameModes; track mode.id) {
                <button
                  type="button"
                  (click)="selectedMode.set(mode.id)"
                  class="w-full min-h-[56px] rounded-2xl border p-3 text-right transition-all flex items-center gap-3 active:scale-[0.98]"
                  [class.bg-[#222a3d]]="selectedMode() === mode.id"
                  [class.border-[#38bdf8]]="selectedMode() === mode.id"
                  [class.bg-[#131b2e]]="selectedMode() !== mode.id"
                  [class.border-[#2d3449]]="selectedMode() !== mode.id"
                >
                  <span class="text-2xl shrink-0" aria-hidden="true">{{ mode.icon }}</span>
                  <span class="flex-1">
                    <span class="block font-bold text-white text-sm">{{ mode.title }}</span>
                    <span class="block text-[#bdc8d1] text-xs">{{ mode.subtitle }}</span>
                  </span>
                </button>
              }
            </div>

            @if (selectedMode() === 'map_race') {
              <label
                class="mt-2 flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-[#131b2e] border border-[#38bdf8]/40 cursor-pointer min-h-[56px]"
              >
                <span class="text-xs font-semibold text-[#dae2fd]">
                  הפעל אתגרי גיל בכיבוש נקודה (<code class="text-[#8ed5ff]">enable_age_capture_challenges</code>)
                </span>
                <input
                  type="checkbox"
                  [ngModel]="enableAgeCaptureChallenges()"
                  (ngModelChange)="enableAgeCaptureChallenges.set($event)"
                  class="w-6 h-6 accent-[#4edea3] rounded"
                />
              </label>
            }

            @if (selectedMode() === 'memory') {
              <div class="mt-2 p-3.5 rounded-2xl bg-[#131b2e] border border-[#38bdf8]/40 space-y-2">
                <span class="block text-xs font-bold text-[#8ed5ff]">גודל לוח הזיכרון</span>
                <div class="grid grid-cols-3 gap-2">
                  @for (opt of memoryGridOptions; track opt.size) {
                    <button
                      type="button"
                      (click)="memoryGridSize.set(opt.size)"
                      class="min-h-[48px] rounded-xl border text-xs font-extrabold transition-all"
                      [class.bg-[#38bdf8]]="memoryGridSize() === opt.size"
                      [class.border-[#38bdf8]]="memoryGridSize() === opt.size"
                      [class.text-[#00354a]]="memoryGridSize() === opt.size"
                      [class.bg-[#0b1326]]="memoryGridSize() !== opt.size"
                      [class.border-[#2d3449]]="memoryGridSize() !== opt.size"
                      [class.text-[#dae2fd]]="memoryGridSize() !== opt.size"
                    >
                      {{ opt.label }}
                    </button>
                  }
                </div>
              </div>
            }
          </div>
        }

        <!-- Nickname -->
        <div class="space-y-2">
          <label for="nicknameInput" class="block text-xs font-bold text-[#8ed5ff]">
            הכינוי שלך
          </label>
          <input
            id="nicknameInput"
            type="text"
            maxlength="18"
            placeholder="לדוגמה: נועם האלוף"
            [ngModel]="nickname()"
            (ngModelChange)="nickname.set($event)"
            class="w-full min-h-[56px] rounded-2xl bg-[#0b1326] border-2 border-[#2d3449] focus:border-[#38bdf8] focus:outline-none px-4 text-base font-semibold text-white placeholder:text-[#87929a]"
          />
        </div>

        <!-- Avatar Picker -->
        <div class="space-y-2">
          <span class="block text-xs font-bold text-[#8ed5ff]">בחר אווטאר</span>
          <div class="grid grid-cols-4 gap-2">
            @for (avatar of avatars; track avatar) {
              <button
                type="button"
                (click)="selectedAvatar.set(avatar)"
                [attr.aria-label]="'בחר אווטאר ' + avatar"
                class="min-h-[56px] rounded-2xl border text-2xl flex items-center justify-center transition-all active:scale-95"
                [class.bg-[#222a3d]]="selectedAvatar() === avatar"
                [class.border-[#4edea3]]="selectedAvatar() === avatar"
                [class.bg-[#0b1326]]="selectedAvatar() !== avatar"
                [class.border-[#2d3449]]="selectedAvatar() !== avatar"
              >
                {{ avatar }}
              </button>
            }
          </div>
        </div>

        <!-- Age Group -->
        <div class="space-y-2">
          <span class="block text-xs font-bold text-[#8ed5ff]">קבוצת גיל (להתאמת שאלות והקראה)</span>
          <div class="grid grid-cols-3 gap-2">
            @for (group of ageGroups; track group.id) {
              <button
                type="button"
                (click)="selectedAgeGroup.set(group.id)"
                class="min-h-[56px] rounded-2xl border px-2 py-2 flex flex-col items-center justify-center gap-0.5 text-xs font-bold transition-all active:scale-95"
                [class.bg-[#222a3d]]="selectedAgeGroup() === group.id"
                [class.border-[#38bdf8]]="selectedAgeGroup() === group.id"
                [class.text-white]="selectedAgeGroup() === group.id"
                [class.bg-[#0b1326]]="selectedAgeGroup() !== group.id"
                [class.border-[#2d3449]]="selectedAgeGroup() !== group.id"
                [class.text-[#bdc8d1]]="selectedAgeGroup() !== group.id"
              >
                <span class="text-lg" aria-hidden="true">{{ group.icon }}</span>
                <span>{{ group.label }}</span>
              </button>
            }
          </div>
        </div>

        @if (errorMessage()) {
          <div
            role="alert"
            class="rounded-2xl bg-[#93000a]/50 border border-[#ffb4ab]/40 px-4 py-3 text-xs font-semibold text-[#ffdad6]"
          >
            {{ errorMessage() }}
          </div>
        }
      </section>

      <footer class="pb-2">
        <button
          type="button"
          [disabled]="!canSubmit() || isSubmitting()"
          (click)="submit()"
          class="w-full min-h-[60px] rounded-2xl bg-[#4edea3] hover:bg-[#6ffbbe] disabled:opacity-45 disabled:cursor-not-allowed text-[#003824] font-extrabold text-base shadow-lg shadow-[#4edea3]/20 active:scale-[0.98] transition-all"
        >
          @if (isSubmitting()) {
            מתחבר לזירה...
          } @else if (activeTab() === 'join') {
            הצטרף לחדר עכשיו 🚀
          } @else {
            צור חדר ועבור ללובי ✨
          }
        </button>
      </footer>
    </main>
  `
})
export class QuickJoinComponent {
  private readonly auth = inject(SupabaseAuthService);
  private readonly audio = inject(AudioService);
  private readonly roomApi = inject(RoomApiService);
  private readonly roomStore = inject(RoomStoreService);
  private readonly router = inject(Router);

  protected readonly gameModes: readonly GameModeOption[] = GAME_MODE_OPTIONS;
  protected readonly avatars: readonly string[] = AVATAR_OPTIONS;
  protected readonly ageGroups: readonly AgeGroupOption[] = AGE_GROUP_OPTIONS;

  protected readonly activeTab = signal<JoinModeTab>('join');
  protected readonly roomCode = signal('');
  protected readonly nickname = signal('');
  protected readonly selectedAvatar = signal<string>(AVATAR_OPTIONS[0]);
  protected readonly selectedAgeGroup = signal<AgeGroupType>('kids');
  protected readonly selectedMode = signal<GameModeType>('territories');
  protected readonly enableAgeCaptureChallenges = signal(false);
  protected readonly memoryGridSize = signal(24);
  protected readonly memoryGridOptions = [
    { size: 16, label: '4×4 (16 קלפים)' },
    { size: 24, label: '4×6 (24 קלפים)' },
    { size: 36, label: '6×6 (36 קלפים)' }
  ];

  protected readonly isSubmitting = signal(false);
  protected readonly errorMessage = signal<string | null>(null);

  protected readonly canSubmit = computed(() => {
    const hasNickname = this.nickname().trim().length >= 2;
    if (this.activeTab() === 'join') {
      return hasNickname && /^\d{4}$/.test(this.roomCode().trim());
    }
    return hasNickname;
  });

  protected setActiveTab(tab: JoinModeTab): void {
    this.activeTab.set(tab);
    this.errorMessage.set(null);
  }

  protected onRoomCodeChange(value: string): void {
    const digitsOnly = value.replace(/\D/g, '').slice(0, 4);
    this.roomCode.set(digitsOnly);
  }

  protected async submit(): Promise<void> {
    if (!this.canSubmit() || this.isSubmitting()) {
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

      const trimmedNickname = this.nickname().trim();

      if (this.activeTab() === 'join') {
        const response = await firstValueFrom(
          this.roomApi.joinRoom({
            code: this.roomCode().trim(),
            nickname: trimmedNickname,
            avatar: this.selectedAvatar(),
            ageGroup: this.selectedAgeGroup(),
            authUserId
          })
        );
        this.roomStore.setCurrentPlayerId(response.playerId);
        this.audio.playEffect('correct');
        await this.router.navigate(['/lobby', response.roomId]);
      } else {
        const response = await firstValueFrom(
          this.roomApi.createRoom({
            gameMode: this.selectedMode(),
            hostNickname: trimmedNickname,
            hostAvatar: this.selectedAvatar(),
            hostAgeGroup: this.selectedAgeGroup(),
            hostAuthUserId: authUserId,
            enableAgeCaptureChallenges:
              this.selectedMode() === 'map_race' ? this.enableAgeCaptureChallenges() : false,
            memoryGridSize: this.selectedMode() === 'memory' ? this.memoryGridSize() : 24
          })
        );
        this.roomStore.setCurrentPlayerId(response.hostPlayerId);
        this.audio.playEffect('correct');
        await this.router.navigate(['/lobby', response.roomId]);
      }
    } catch (err) {
      this.audio.playEffect('wrong');
      if (err instanceof HttpErrorResponse) {
        const serverMsg = (err.error as { message?: string } | null)?.message;
        this.errorMessage.set(serverMsg ?? 'אירעה שגיאה בחיבור לחדר. בדקו את הקוד ונסו שוב.');
      } else {
        this.errorMessage.set('אירעה שגיאה בלתי צפויה. נסו שוב.');
      }
    } finally {
      this.isSubmitting.set(false);
    }
  }
}
