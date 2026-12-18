import { Component, OnInit, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import {
  GAME_MODE_OPTIONS,
  TEAM_COLOR_OPTIONS,
  type PlayerDto
} from '../../core/models/room.models';
import { AudioService } from '../../core/services/audio.service';
import { RoomStoreService } from '../../core/services/room-store.service';
import { SupabaseRealtimeService } from '../../core/services/supabase-realtime.service';

@Component({
  selector: 'app-live-lobby',
  imports: [FormsModule],
  template: `
    <main
      class="min-h-[100dvh] bg-[#0b1326] text-[#dae2fd] px-4 py-5 flex flex-col justify-between max-w-md mx-auto gap-4"
    >
      <!-- Top Bar: Room Code & Connection -->
      <header class="bg-[#171f33] border border-[#3e484f]/70 rounded-3xl p-4 space-y-3 shadow-xl">
        <div class="flex items-center justify-between gap-2">
          <button
            type="button"
            (click)="leaveLobby()"
            class="min-h-[44px] px-3 rounded-xl bg-[#222a3d] text-[#bdc8d1] text-xs font-bold active:scale-95"
          >
            יציאה
          </button>

          <span
            class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold"
            [class.bg-[#00a572]/20]="realtime.status() === 'connected'"
            [class.text-[#4edea3]]="realtime.status() === 'connected'"
            [class.bg-[#222a3d]]="realtime.status() !== 'connected'"
            [class.text-[#bdc8d1]]="realtime.status() !== 'connected'"
          >
            <span
              class="w-2 h-2 rounded-full"
              [class.bg-[#4edea3]]="realtime.status() === 'connected'"
              [class.bg-[#ffc174]]="realtime.status() !== 'connected'"
            ></span>
            {{ realtime.status() === 'connected' ? 'מחובר בזמן אמת' : 'מתחבר...' }}
          </span>

          <button
            type="button"
            (click)="audio.toggleMute()"
            [attr.aria-label]="audio.isMuted() ? 'בטל השתקה' : 'השתק צלילים'"
            class="min-h-[44px] min-w-[44px] rounded-xl bg-[#222a3d] text-lg flex items-center justify-center active:scale-95"
          >
            {{ audio.isMuted() ? '🔇' : '🔊' }}
          </button>
        </div>

        @if (room(); as activeRoom) {
          <div class="text-center space-y-1">
            <span class="text-xs font-bold text-[#8ed5ff]">קוד החדר להצטרפות</span>
            <div class="flex items-center justify-center gap-3">
              <span
                dir="ltr"
                class="text-4xl font-extrabold tracking-[0.25em] text-white font-mono"
              >
                {{ activeRoom.code }}
              </span>
              <button
                type="button"
                (click)="copyCode(activeRoom.code)"
                class="min-h-[44px] px-3.5 rounded-xl bg-[#38bdf8]/20 border border-[#8ed5ff]/40 text-[#8ed5ff] text-xs font-bold active:scale-95"
              >
                {{ copiedCode() ? 'הועתק!' : 'העתק' }}
              </button>
            </div>
            <p class="text-xs text-[#bdc8d1] pt-1">
              מצב משחק:
              <strong class="text-white">{{ currentModeLabel() }}</strong>
            </p>
          </div>
        }
      </header>

      <!-- Map Race Age Capture Challenges Toggle -->
      @if (room()?.gameMode === 'map_race') {
        <section class="bg-[#171f33] border border-[#38bdf8]/40 rounded-2xl p-4">
          <div class="flex items-center justify-between gap-3">
            <div class="space-y-0.5">
              <h2 class="text-sm font-bold text-white">אתגרי גיל בכיבוש נקודה</h2>
              <p class="text-xs text-[#bdc8d1]">
                מפעיל מיני-אתגר בזק מותאם גיל בעת כיבוש יעד במפה
              </p>
            </div>
            @if (roomStore.isHost()) {
              <input
                type="checkbox"
                aria-label="הפעל אתגרי גיל בכיבוש נקודה"
                [ngModel]="roomStore.enableAgeCaptureChallenges()"
                (ngModelChange)="toggleAgeChallenges($event)"
                class="w-7 h-7 accent-[#4edea3] rounded cursor-pointer shrink-0"
              />
            } @else {
              <span
                class="px-3 py-1 rounded-full text-xs font-bold"
                [class.bg-[#4edea3]/20]="roomStore.enableAgeCaptureChallenges()"
                [class.text-[#4edea3]]="roomStore.enableAgeCaptureChallenges()"
                [class.bg-[#222a3d]]="!roomStore.enableAgeCaptureChallenges()"
                [class.text-[#bdc8d1]]="!roomStore.enableAgeCaptureChallenges()"
              >
                {{ roomStore.enableAgeCaptureChallenges() ? 'פעיל' : 'כבוי' }}
              </span>
            }
          </div>
        </section>
      }

      @if (roomStore.room()?.gameMode === 'memory' && roomStore.isHost()) {
        <section class="bg-[#171f33] border border-[#38bdf8]/40 rounded-2xl p-4 space-y-2">
          <div class="text-sm font-bold text-white">גודל לוח הזיכרון</div>
          <div class="grid grid-cols-3 gap-2">
            @for (opt of [
              { size: 16, label: '4×4 (16)' },
              { size: 24, label: '4×6 (24)' },
              { size: 36, label: '6×6 (36)' }
            ]; track opt.size) {
              <button
                type="button"
                (click)="updateMemoryGrid(opt.size)"
                class="min-h-[48px] rounded-xl border text-xs font-extrabold transition-all"
                [class.bg-[#38bdf8]]="roomStore.memoryGridSize() === opt.size"
                [class.border-[#38bdf8]]="roomStore.memoryGridSize() === opt.size"
                [class.text-[#00354a]]="roomStore.memoryGridSize() === opt.size"
                [class.bg-[#0b1326]]="roomStore.memoryGridSize() !== opt.size"
                [class.border-[#2d3449]]="roomStore.memoryGridSize() !== opt.size"
                [class.text-[#dae2fd]]="roomStore.memoryGridSize() !== opt.size"
              >
                {{ opt.label }}
              </button>
            }
          </div>
        </section>
      }

      <!-- Teams & Players Section -->
      <section class="flex-1 space-y-3">
        <div class="flex items-center justify-between">
          <h2 class="text-base font-extrabold text-white">
            קבוצות ושחקנים ({{ roomStore.players().length }})
          </h2>
        </div>

        @for (team of roomStore.teams(); track team.id) {
          <div class="bg-[#171f33] border border-[#3e484f]/70 rounded-2xl p-4 space-y-3">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-2.5">
                <span
                  class="w-4 h-4 rounded-full shrink-0"
                  [style.background-color]="team.color"
                ></span>
                <h3 class="font-bold text-white text-base">{{ team.name }}</h3>
              </div>

              @if (roomStore.currentPlayerId(); as playerId) {
                <button
                  type="button"
                  (click)="joinTeam(playerId, team.id)"
                  [disabled]="roomStore.currentPlayer()?.teamId === team.id"
                  class="min-h-[44px] px-3.5 rounded-xl text-xs font-bold transition-all active:scale-95"
                  [class.bg-[#4edea3]/20]="roomStore.currentPlayer()?.teamId === team.id"
                  [class.text-[#4edea3]]="roomStore.currentPlayer()?.teamId === team.id"
                  [class.bg-[#38bdf8]]="roomStore.currentPlayer()?.teamId !== team.id"
                  [class.text-[#00354a]]="roomStore.currentPlayer()?.teamId !== team.id"
                >
                  {{ roomStore.currentPlayer()?.teamId === team.id ? 'בקבוצה זו ✓' : 'הצטרף' }}
                </button>
              }
            </div>

            <div class="flex flex-wrap gap-2">
              @for (player of playersInTeam(team.id); track player.id) {
                <span
                  class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#222a3d] text-xs font-semibold text-white"
                >
                  <span>{{ player.avatar }}</span>
                  <span>{{ player.nickname }}</span>
                  @if (player.isHost) {
                    <span class="text-[#ffc174]" title="מארח">👑</span>
                  }
                </span>
              } @empty {
                <span class="text-xs text-[#87929a]">עדיין אין שחקנים בקבוצה</span>
              }
            </div>
          </div>
        }

        <!-- Unassigned Players -->
        @if (unassignedPlayers().length > 0) {
          <div class="bg-[#131b2e] border border-dashed border-[#3e484f] rounded-2xl p-4 space-y-2">
            <h3 class="text-xs font-bold text-[#ffc174]">ממתינים לשיבוץ לקבוצה</h3>
            <div class="flex flex-wrap gap-2">
              @for (player of unassignedPlayers(); track player.id) {
                <span
                  class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#222a3d] text-xs font-semibold text-white"
                >
                  <span>{{ player.avatar }}</span>
                  <span>{{ player.nickname }}</span>
                  @if (player.isHost) {
                    <span class="text-[#ffc174]">👑</span>
                  }
                </span>
              }
            </div>
          </div>
        }

        <!-- Host Create Team Form -->
        @if (roomStore.isHost()) {
          <div class="bg-[#171f33] border border-[#2d3449] rounded-2xl p-4 space-y-3">
            <h3 class="text-xs font-bold text-[#8ed5ff]">הוספת קבוצה חדשה</h3>
            <div class="flex gap-2">
              <input
                type="text"
                maxlength="16"
                placeholder="שם קבוצה (לדוגמה: האריות)"
                [ngModel]="newTeamName()"
                (ngModelChange)="newTeamName.set($event)"
                class="flex-1 min-h-[56px] rounded-xl bg-[#0b1326] border border-[#2d3449] px-3 text-sm text-white placeholder:text-[#87929a]"
              />
              <button
                type="button"
                [disabled]="newTeamName().trim().length < 2"
                (click)="addTeam()"
                class="min-h-[56px] px-4 rounded-xl bg-[#38bdf8] disabled:opacity-45 text-[#00354a] font-bold text-sm active:scale-95"
              >
                הוסף
              </button>
            </div>
            <div class="flex items-center gap-2">
              @for (c of teamColors; track c.hex) {
                <button
                  type="button"
                  (click)="selectedTeamColor.set(c.hex)"
                  [attr.aria-label]="'בחר צבע ' + c.name"
                  class="w-9 h-9 rounded-full border-2 transition-transform"
                  [style.background-color]="c.hex"
                  [class.border-white]="selectedTeamColor() === c.hex"
                  [class.scale-110]="selectedTeamColor() === c.hex"
                  [class.border-transparent]="selectedTeamColor() !== c.hex"
                ></button>
              }
            </div>
          </div>
        }

        @if (roomStore.error()) {
          <div
            role="alert"
            class="rounded-2xl bg-[#93000a]/50 border border-[#ffb4ab]/40 px-4 py-3 text-xs font-semibold text-[#ffdad6]"
          >
            {{ roomStore.error() }}
          </div>
        }
      </section>

      <!-- Bottom Action -->
      <footer class="pb-2">
        @if (roomStore.isHost()) {
          <button
            type="button"
            [disabled]="!canStartGame() || isStarting()"
            (click)="startGame()"
            class="w-full min-h-[60px] rounded-2xl bg-[#4edea3] hover:bg-[#6ffbbe] disabled:opacity-45 disabled:cursor-not-allowed text-[#003824] font-extrabold text-base shadow-lg shadow-[#4edea3]/20 active:scale-[0.98] transition-all"
          >
            {{ isStarting() ? 'מזניק משחק...' : 'התחל משחק! 🎮' }}
          </button>
        } @else {
          <div
            class="w-full min-h-[56px] rounded-2xl bg-[#171f33] border border-[#2d3449] flex items-center justify-center text-sm font-semibold text-[#bdc8d1]"
          >
            ממתין שמארח החדר יתחיל את המשחק...
          </div>
        }
      </footer>
    </main>
  `
})
export class LiveLobbyComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  protected readonly roomStore = inject(RoomStoreService);
  protected readonly realtime = inject(SupabaseRealtimeService);
  protected readonly audio = inject(AudioService);

  protected readonly teamColors = TEAM_COLOR_OPTIONS;
  protected readonly room = this.roomStore.room;

  protected readonly newTeamName = signal('');
  protected readonly selectedTeamColor = signal<string>(TEAM_COLOR_OPTIONS[0].hex);
  protected readonly copiedCode = signal(false);
  protected readonly isStarting = signal(false);

  protected readonly currentModeLabel = computed(() => {
    const mode = this.room()?.gameMode;
    return GAME_MODE_OPTIONS.find((m) => m.id === mode)?.title ?? mode ?? '';
  });

  protected readonly unassignedPlayers = computed<readonly PlayerDto[]>(() =>
    this.roomStore.players().filter((p) => !p.teamId)
  );

  protected readonly canStartGame = computed<boolean>(() => {
    const teams = this.roomStore.teams();
    const players = this.roomStore.players();
    return teams.length >= 2 && players.length >= 2;
  });

  private roomId = '';

  constructor() {
    effect(() => {
      const currentRoom = this.roomStore.room();
      if (currentRoom && currentRoom.status !== 'lobby') {
        void this.router.navigate(['/play', currentRoom.id]);
      }
    });
  }

  async ngOnInit(): Promise<void> {
    this.roomId = this.route.snapshot.paramMap.get('roomId') ?? '';
    if (!this.roomId) {
      await this.router.navigate(['/']);
      return;
    }

    await this.roomStore.loadRoom(this.roomId);
  }

  protected playersInTeam(teamId: string): readonly PlayerDto[] {
    return this.roomStore.players().filter((p) => p.teamId === teamId);
  }

  protected async copyCode(code: string): Promise<void> {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(code);
      this.copiedCode.set(true);
      setTimeout(() => this.copiedCode.set(false), 2000);
    }
  }

  protected async addTeam(): Promise<void> {
    const name = this.newTeamName().trim();
    if (name.length < 2 || !this.roomId) {
      return;
    }

    const created = await this.roomStore.createTeam(this.roomId, name, this.selectedTeamColor());
    if (created) {
      this.newTeamName.set('');
      this.audio.playEffect('tick');
    }
  }

  protected async joinTeam(playerId: string, teamId: string): Promise<void> {
    if (!this.roomId) {
      return;
    }
    const ok = await this.roomStore.assignPlayerToTeam(this.roomId, playerId, teamId);
    if (ok) {
      this.audio.playEffect('tick');
    }
  }

  protected async toggleAgeChallenges(enabled: boolean): Promise<void> {
    if (!this.roomId) {
      return;
    }
    await this.roomStore.updateAgeCaptureChallenges(this.roomId, enabled);
  }

  protected async updateMemoryGrid(size: number): Promise<void> {
    if (!this.roomId) {
      return;
    }
    await this.roomStore.updateMemoryGridSize(this.roomId, size);
  }

  protected async startGame(): Promise<void> {
    if (!this.roomId || !this.canStartGame() || this.isStarting()) {
      return;
    }
    this.isStarting.set(true);
    try {
      const ok = await this.roomStore.startGame(this.roomId);
      if (ok) {
        this.audio.playEffect('victory');
      }
    } finally {
      this.isStarting.set(false);
    }
  }

  protected async leaveLobby(): Promise<void> {
    await this.roomStore.leaveRoom();
    await this.router.navigate(['/']);
  }
}
