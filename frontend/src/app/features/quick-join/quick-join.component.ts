import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import type { AgeGroupType, GameModeType } from '../../core/models/realtime.models';
import {
  AVATAR_OPTIONS,
  GAME_MODE_OPTIONS,
  type AvailableRoomDto,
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

        <!-- Available Rooms (Join Mode) -->
        @if (activeTab() === 'join') {
          <div class="space-y-3">
            <div class="flex items-center justify-between gap-2">
              <span class="text-xs font-bold text-[#8ed5ff]">חדרים זמינים להצטרפות</span>
              <button
                type="button"
                (click)="loadAvailableRooms()"
                [disabled]="isLoadingRooms()"
                class="min-h-[40px] px-3 rounded-xl bg-[#0b1326] border border-[#2d3449] hover:border-[#38bdf8] text-xs font-bold text-[#8ed5ff] transition-all active:scale-95 disabled:opacity-50"
              >
                @if (isLoadingRooms()) {
                  מרענן...
                } @else {
                  🔄 רענן רשימה
                }
              </button>
            </div>

            @if (roomsError()) {
              <div class="rounded-2xl bg-[#93000a]/40 border border-[#ffb4ab]/30 px-3.5 py-2.5 text-xs text-[#ffdad6]">
                {{ roomsError() }}
              </div>
            }

            @if (isLoadingRooms() && availableRooms().length === 0) {
              <div class="rounded-2xl bg-[#0b1326] border border-[#2d3449] p-4 text-center text-xs text-[#bdc8d1]">
                טוען חדרים זמינים...
              </div>
            } @else if (availableRooms().length === 0) {
              <div class="rounded-2xl bg-[#0b1326] border border-[#2d3449] p-4 text-center space-y-1.5">
                <p class="text-sm font-bold text-white">אין כרגע חדרים פתוחים</p>
                <p class="text-xs text-[#bdc8d1]">
                  אפשר לעבור ללשונית "פתיחת חדר חדש" ולפתוח חדר משלך.
                </p>
              </div>
            } @else {
              @if (!hasValidNickname()) {
                <p class="text-xs text-[#ffc174] font-semibold">
                  הכנס את השם שלך למטה כדי להצטרף לאחד החדרים:
                </p>
              }
              <div class="space-y-2.5 max-h-72 overflow-y-auto pr-0.5">
                @for (room of availableRooms(); track room.roomId) {
                  @let modeInfo = getGameModeInfo(room.gameMode);
                  <div
                    class="w-full rounded-2xl border border-[#2d3449] bg-[#0b1326] p-3.5 space-y-3"
                  >
                    <div class="flex items-center justify-between gap-2">
                      <div class="flex items-center gap-2 min-w-0">
                        <span class="text-xl shrink-0" aria-hidden="true">{{ modeInfo.icon }}</span>
                        <span class="font-bold text-sm text-white truncate">{{ modeInfo.title }}</span>
                      </div>
                      <span class="text-xs font-semibold text-[#bdc8d1] shrink-0">
                        {{ room.players.length }} שחקנים
                      </span>
                    </div>

                    <div class="flex flex-wrap gap-1.5">
                      @for (player of room.players; track player.id) {
                        <span
                          class="inline-flex items-center gap-1 px-2 py-1 rounded-xl bg-[#171f33] border border-[#2d3449] text-xs text-[#dae2fd]"
                        >
                          <span aria-hidden="true">{{ player.avatar }}</span>
                          <span class="font-medium">{{ player.nickname }}</span>
                          @if (player.isHost) {
                            <span class="text-[10px] text-[#4edea3] font-bold">(מארח)</span>
                          }
                        </span>
                      }
                    </div>

                    <div class="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        (click)="joinRoom(room.roomId)"
                        [disabled]="!hasValidNickname() || isSubmitting()"
                        class="flex-1 min-h-[44px] rounded-xl bg-[#4edea3] hover:bg-[#6ffbbe] disabled:opacity-45 disabled:cursor-not-allowed text-[#003824] font-extrabold text-sm transition-all active:scale-95"
                      >
                        {{ joiningRoomId() === room.roomId ? 'מצטרף...' : 'הצטרף' }}
                      </button>

                      @if (room.hostAuthUserId && room.hostAuthUserId === currentAuthUserId()) {
                        <button
                          type="button"
                          (click)="deleteRoom(room.roomId, $event)"
                          [disabled]="deletingRoomId() === room.roomId"
                          class="min-h-[44px] px-3.5 rounded-xl bg-[#93000a]/60 hover:bg-[#93000a] border border-[#ffb4ab]/40 text-[#ffdad6] text-xs font-bold transition-all active:scale-95 disabled:opacity-50"
                        >
                          {{ deletingRoomId() === room.roomId ? 'מוחק...' : 'מחק חדר' }}
                        </button>
                      }
                    </div>
                  </div>
                }
              </div>
            }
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

        <!-- Nickname (Simple Name-Only Login) -->
        <div class="space-y-2">
          <label for="nicknameInput" class="block text-xs font-bold text-[#8ed5ff]">
            השם שלך
          </label>
          <input
            id="nicknameInput"
            type="text"
            maxlength="18"
            placeholder="הכנס את השם שלך..."
            [ngModel]="nickname()"
            (ngModelChange)="onNicknameChange($event)"
            class="w-full min-h-[56px] rounded-2xl bg-[#0b1326] border-2 border-[#2d3449] focus:border-[#38bdf8] focus:outline-none px-4 text-base font-semibold text-white placeholder:text-[#87929a]"
          />
        </div>

        <!-- Optional Avatar & Age Group -->
        <details class="rounded-2xl bg-[#0b1326]/70 border border-[#2d3449] p-3">
          <summary class="cursor-pointer text-xs font-bold text-[#bdc8d1] select-none">
            הגדרות נוספות (אווטאר וקבוצת גיל — אופציונלי)
          </summary>
          <div class="mt-3 space-y-4">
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
          </div>
        </details>

        @if (errorMessage()) {
          <div
            role="alert"
            class="rounded-2xl bg-[#93000a]/50 border border-[#ffb4ab]/40 px-4 py-3 text-xs font-semibold text-[#ffdad6]"
          >
            {{ errorMessage() }}
          </div>
        }
      </section>

      @if (activeTab() === 'create') {
        <footer class="pb-2">
          <button
            type="button"
            [disabled]="!hasValidNickname() || isSubmitting()"
            (click)="createRoom()"
            class="w-full min-h-[60px] rounded-2xl bg-[#4edea3] hover:bg-[#6ffbbe] disabled:opacity-45 disabled:cursor-not-allowed text-[#003824] font-extrabold text-base shadow-lg shadow-[#4edea3]/20 active:scale-[0.98] transition-all"
          >
            @if (isSubmitting()) {
              יוצר חדר...
            } @else {
              צור חדר ועבור ללובי ✨
            }
          </button>
        </footer>
      }
    </main>
  `
})
export class QuickJoinComponent implements OnInit {
  private readonly auth = inject(SupabaseAuthService);
  private readonly audio = inject(AudioService);
  private readonly roomApi = inject(RoomApiService);
  private readonly roomStore = inject(RoomStoreService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly gameModes: readonly GameModeOption[] = GAME_MODE_OPTIONS;
  protected readonly avatars: readonly string[] = AVATAR_OPTIONS;
  protected readonly ageGroups: readonly AgeGroupOption[] = AGE_GROUP_OPTIONS;

  protected readonly activeTab = signal<JoinModeTab>('join');
  protected readonly availableRooms = signal<readonly AvailableRoomDto[]>([]);
  protected readonly isLoadingRooms = signal(false);
  protected readonly roomsError = signal<string | null>(null);

  protected readonly nickname = signal(this.readStoredNickname());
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
  protected readonly joiningRoomId = signal<string | null>(null);
  protected readonly deletingRoomId = signal<string | null>(null);
  protected readonly currentAuthUserId = signal<string | null>(null);
  protected readonly errorMessage = signal<string | null>(null);

  protected readonly hasValidNickname = computed(() => this.nickname().trim().length >= 2);

  ngOnInit(): void {
    void this.ensureAuthIdentity();
    void this.loadAvailableRooms();
    const intervalId = setInterval(() => {
      if (this.activeTab() === 'join') {
        void this.loadAvailableRooms();
      }
    }, 5000);
    this.destroyRef.onDestroy(() => clearInterval(intervalId));
  }

  private async ensureAuthIdentity(): Promise<void> {
    const session = await this.auth.ensureAnonymousSession();
    this.currentAuthUserId.set(session?.user?.id ?? null);
  }

  protected onNicknameChange(value: string): void {
    this.nickname.set(value);
    if (typeof localStorage !== 'undefined') {
      const trimmed = value.trim();
      if (trimmed) {
        localStorage.setItem('fta_player_nickname', trimmed);
      } else {
        localStorage.removeItem('fta_player_nickname');
      }
    }
  }

  private readStoredNickname(): string {
    if (typeof localStorage === 'undefined') {
      return '';
    }
    return localStorage.getItem('fta_player_nickname') ?? '';
  }

  protected async deleteRoom(roomId: string, event: Event): Promise<void> {
    event.stopPropagation();
    const authUserId = this.currentAuthUserId() ?? (await this.auth.ensureAnonymousSession())?.user?.id;
    if (!authUserId || this.deletingRoomId()) {
      return;
    }

    this.deletingRoomId.set(roomId);
    this.errorMessage.set(null);

    try {
      await firstValueFrom(this.roomApi.deleteRoom(roomId, authUserId));
      this.availableRooms.update((rooms) => rooms.filter((r) => r.roomId !== roomId));
      this.audio.playEffect('tick');
    } catch {
      this.errorMessage.set('לא ניתן היה למחוק את החדר. ודא שאתה יוצר החדר.');
    } finally {
      this.deletingRoomId.set(null);
    }
  }

  protected async loadAvailableRooms(): Promise<void> {
    if (this.isLoadingRooms()) {
      return;
    }

    this.isLoadingRooms.set(true);
    this.roomsError.set(null);

    try {
      const rooms = await firstValueFrom(this.roomApi.getAvailableRooms());
      this.availableRooms.set(rooms);
    } catch {
      this.roomsError.set('לא ניתן היה לטעון את רשימת החדרים כרגע. אפשר לנסות שוב.');
    } finally {
      this.isLoadingRooms.set(false);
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

  protected setActiveTab(tab: JoinModeTab): void {
    this.activeTab.set(tab);
    this.errorMessage.set(null);
    if (tab === 'join') {
      void this.loadAvailableRooms();
    }
  }

  protected async joinRoom(roomId: string): Promise<void> {
    if (!this.hasValidNickname() || this.isSubmitting()) {
      return;
    }

    this.isSubmitting.set(true);
    this.joiningRoomId.set(roomId);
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
        this.roomApi.joinRoom({
          roomId,
          nickname: this.nickname().trim(),
          avatar: this.selectedAvatar(),
          ageGroup: this.selectedAgeGroup(),
          authUserId
        })
      );
      this.roomStore.setCurrentPlayerId(response.playerId);
      this.audio.playEffect('correct');
      await this.router.navigate(['/lobby', response.roomId]);
    } catch (err) {
      this.audio.playEffect('wrong');
      if (err instanceof HttpErrorResponse) {
        const serverMsg = (err.error as { message?: string } | null)?.message;
        this.errorMessage.set(serverMsg ?? 'אירעה שגיאה בהצטרפות לחדר. נסו שוב.');
      } else {
        this.errorMessage.set('אירעה שגיאה בלתי צפויה. נסו שוב.');
      }
    } finally {
      this.isSubmitting.set(false);
      this.joiningRoomId.set(null);
    }
  }

  protected async createRoom(): Promise<void> {
    if (!this.hasValidNickname() || this.isSubmitting()) {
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
          hostNickname: this.nickname().trim(),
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
    } catch (err) {
      this.audio.playEffect('wrong');
      if (err instanceof HttpErrorResponse) {
        const serverMsg = (err.error as { message?: string } | null)?.message;
        this.errorMessage.set(serverMsg ?? 'אירעה שגיאה ביצירת החדר. נסו שוב.');
      } else {
        this.errorMessage.set('אירעה שגיאה בלתי צפויה. נסו שוב.');
      }
    } finally {
      this.isSubmitting.set(false);
    }
  }
}
