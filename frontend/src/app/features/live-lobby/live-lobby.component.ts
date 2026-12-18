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
import { SupabaseAuthService } from '../../core/services/supabase-auth.service';
import { SupabaseRealtimeService } from '../../core/services/supabase-realtime.service';
import { GameGuideModalComponent } from '../../shared/components/game-guide-modal/game-guide-modal.component';

@Component({
  selector: 'app-live-lobby',
  imports: [FormsModule, GameGuideModalComponent],
  template: `
    <main
      class="min-h-[100dvh] bg-[#f8fafc] text-slate-800 px-4 py-5 flex flex-col justify-between max-w-md mx-auto gap-4"
    >
      <!-- Top Bar: Room Code & Connection -->
      <header class="bg-white border-2 border-slate-200/90 rounded-3xl p-4 space-y-3 shadow-[0_8px_24px_rgba(15,23,42,0.06)]">
        <div class="flex items-center justify-between gap-2">
          <button
            type="button"
            (click)="leaveLobby()"
            class="min-h-[44px] px-3 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 text-xs font-bold active:scale-95"
          >
            יציאה
          </button>

          <span
            class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border"
            [class.bg-emerald-50]="realtime.status() === 'connected'"
            [class.border-emerald-200]="realtime.status() === 'connected'"
            [class.text-emerald-700]="realtime.status() === 'connected'"
            [class.bg-slate-100]="realtime.status() !== 'connected'"
            [class.border-slate-200]="realtime.status() !== 'connected'"
            [class.text-slate-600]="realtime.status() !== 'connected'"
          >
            <span
              class="w-2 h-2 rounded-full"
              [class.bg-[#10b981]]="realtime.status() === 'connected'"
              [class.bg-[#f59e0b]]="realtime.status() !== 'connected'"
            ></span>
            {{ realtime.status() === 'connected' ? 'מחובר בזמן אמת' : 'מתחבר...' }}
          </span>

          <button
            type="button"
            (click)="audio.toggleMute()"
            [attr.aria-label]="audio.isMuted() ? 'בטל השתקה' : 'השתק צלילים'"
            class="min-h-[44px] min-w-[44px] rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-lg flex items-center justify-center active:scale-95"
          >
            {{ audio.isMuted() ? '🔇' : '🔊' }}
          </button>
        </div>

        @if (room(); as activeRoom) {
          <div class="text-center space-y-1.5">
            <span class="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-sky-50 border border-sky-200 text-xs font-extrabold text-sky-700">
              קוד חדר: {{ activeRoom.code }}
            </span>
            <p class="text-lg font-extrabold text-slate-900">
              {{ currentModeLabel() }}
            </p>
            <button
              type="button"
              (click)="showGuide.set(true)"
              class="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 rounded-full bg-slate-100 hover:bg-sky-50 border border-slate-200 hover:border-sky-200 text-xs font-extrabold text-slate-700 hover:text-sky-700 active:scale-95"
            >
              📖 איך משחקים?
            </button>
          </div>
        }
      </header>

      <!-- Map Race Age Capture Challenges Toggle -->
      @if (room()?.gameMode === 'map_race') {
        <section class="bg-white border-2 border-sky-200 rounded-2xl p-4 shadow-xs">
          <div class="flex items-center justify-between gap-3">
            <div class="space-y-0.5">
              <h2 class="text-sm font-extrabold text-slate-900">אתגרי גיל בכיבוש נקודה</h2>
              <p class="text-xs text-slate-600">
                מפעיל מיני-אתגר בזק מותאם גיל בעת כיבוש יעד במפה
              </p>
            </div>
            @if (roomStore.isHost()) {
              <input
                type="checkbox"
                aria-label="הפעל אתגרי גיל בכיבוש נקודה"
                [ngModel]="roomStore.enableAgeCaptureChallenges()"
                (ngModelChange)="toggleAgeChallenges($event)"
                class="w-7 h-7 accent-[#10b981] rounded cursor-pointer shrink-0"
              />
            } @else {
              <span
                class="px-3 py-1 rounded-full text-xs font-extrabold border"
                [class.bg-emerald-50]="roomStore.enableAgeCaptureChallenges()"
                [class.border-emerald-200]="roomStore.enableAgeCaptureChallenges()"
                [class.text-emerald-700]="roomStore.enableAgeCaptureChallenges()"
                [class.bg-slate-100]="!roomStore.enableAgeCaptureChallenges()"
                [class.border-slate-200]="!roomStore.enableAgeCaptureChallenges()"
                [class.text-slate-600]="!roomStore.enableAgeCaptureChallenges()"
              >
                {{ roomStore.enableAgeCaptureChallenges() ? 'פעיל' : 'כבוי' }}
              </span>
            }
          </div>
        </section>
      }

      @if (roomStore.room()?.gameMode === 'memory' && roomStore.isHost()) {
        <section class="bg-white border-2 border-sky-200 rounded-2xl p-4 space-y-2 shadow-xs">
          <div class="text-sm font-extrabold text-slate-900">גודל לוח הזיכרון</div>
          <div class="grid grid-cols-3 gap-2">
            @for (opt of [
              { size: 16, label: '4×4 (16)' },
              { size: 24, label: '4×6 (24)' },
              { size: 36, label: '6×6 (36)' }
            ]; track opt.size) {
              <button
                type="button"
                (click)="updateMemoryGrid(opt.size)"
                class="min-h-[48px] rounded-xl border-2 text-xs font-extrabold transition-all"
                [class.bg-[#0ea5e9]]="roomStore.memoryGridSize() === opt.size"
                [class.border-[#0ea5e9]]="roomStore.memoryGridSize() === opt.size"
                [class.text-white]="roomStore.memoryGridSize() === opt.size"
                [class.bg-slate-50]="roomStore.memoryGridSize() !== opt.size"
                [class.border-slate-200]="roomStore.memoryGridSize() !== opt.size"
                [class.text-slate-700]="roomStore.memoryGridSize() !== opt.size"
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
          <h2 class="text-base font-extrabold text-slate-900">
            קבוצות ושחקנים ({{ roomStore.players().length }})
          </h2>
        </div>

        @for (team of roomStore.teams(); track team.id) {
          <div class="bg-white border-2 border-slate-200/90 rounded-2xl p-4 space-y-3 shadow-xs">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-2.5">
                <span
                  class="w-4 h-4 rounded-full shrink-0 ring-2 ring-slate-100"
                  [style.background-color]="team.color"
                ></span>
                <h3 class="font-extrabold text-slate-900 text-base">{{ team.name }}</h3>
              </div>

              @if (roomStore.currentPlayerId(); as playerId) {
                <button
                  type="button"
                  (click)="joinTeam(playerId, team.id)"
                  [disabled]="roomStore.currentPlayer()?.teamId === team.id"
                  class="min-h-[44px] px-3.5 rounded-xl text-xs font-extrabold transition-all active:scale-95 border"
                  [class.bg-emerald-50]="roomStore.currentPlayer()?.teamId === team.id"
                  [class.border-emerald-200]="roomStore.currentPlayer()?.teamId === team.id"
                  [class.text-emerald-700]="roomStore.currentPlayer()?.teamId === team.id"
                  [class.bg-[#0ea5e9]]="roomStore.currentPlayer()?.teamId !== team.id"
                  [class.border-[#0ea5e9]]="roomStore.currentPlayer()?.teamId !== team.id"
                  [class.text-white]="roomStore.currentPlayer()?.teamId !== team.id"
                >
                  {{ roomStore.currentPlayer()?.teamId === team.id ? 'בקבוצה זו ✓' : 'הצטרף' }}
                </button>
              }
            </div>

            <div class="flex flex-wrap gap-2">
              @for (player of playersInTeam(team.id); track player.id) {
                <span
                  class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-800"
                >
                  <span>{{ player.avatar }}</span>
                  <span>{{ player.nickname }}</span>
                  @if (player.isHost) {
                    <span class="text-[#f59e0b]" title="מארח">👑</span>
                  }
                </span>
              } @empty {
                <span class="text-xs text-slate-400">עדיין אין שחקנים בקבוצה</span>
              }
            </div>
          </div>
        }

        <!-- Unassigned Players -->
        @if (unassignedPlayers().length > 0) {
          <div class="bg-amber-50/70 border-2 border-dashed border-amber-300 rounded-2xl p-4 space-y-2">
            <h3 class="text-xs font-extrabold text-amber-800">ממתינים לשיבוץ לקבוצה</h3>
            <div class="flex flex-wrap gap-2">
              @for (player of unassignedPlayers(); track player.id) {
                <span
                  class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-amber-200 text-xs font-bold text-slate-800"
                >
                  <span>{{ player.avatar }}</span>
                  <span>{{ player.nickname }}</span>
                  @if (player.isHost) {
                    <span class="text-[#f59e0b]">👑</span>
                  }
                </span>
              }
            </div>
          </div>
        }

        @if (roomStore.error()) {
          <div
            role="alert"
            class="rounded-2xl bg-rose-50 border border-rose-200 px-4 py-3 text-xs font-bold text-rose-700"
          >
            {{ roomStore.error() }}
          </div>
        }
      </section>

      <!-- Bottom Action -->
      <footer class="pb-2 space-y-2.5">
        @if (roomStore.isHost()) {
          <button
            type="button"
            [disabled]="!canStartGame() || isStarting() || isDeleting()"
            (click)="startGame()"
            class="w-full min-h-[60px] rounded-2xl bg-[#10b981] hover:bg-[#059669] disabled:opacity-45 disabled:cursor-not-allowed text-white font-extrabold text-base shadow-lg shadow-emerald-500/25 active:scale-[0.98] transition-all"
          >
            {{ isStarting() ? 'מזניק משחק...' : 'התחל משחק! 🎮' }}
          </button>

          <button
            type="button"
            [disabled]="isDeleting() || isStarting()"
            (click)="deleteRoom()"
            class="w-full min-h-[48px] rounded-2xl bg-rose-50 hover:bg-rose-100 disabled:opacity-45 border border-rose-200 text-rose-700 font-bold text-sm active:scale-[0.98] transition-all"
          >
            {{ isDeleting() ? 'מוחק חדר...' : 'מחק חדר' }}
          </button>
        } @else {
          <div
            class="w-full min-h-[56px] rounded-2xl bg-white border-2 border-slate-200 flex items-center justify-center text-sm font-bold text-slate-600"
          >
            ממתין שמארח החדר יתחיל את המשחק...
          </div>
        }
      </footer>

      <app-game-guide-modal
        [mode]="showGuide() ? (room()?.gameMode ?? null) : null"
        (closed)="showGuide.set(false)"
      />
    </main>
  `
})
export class LiveLobbyComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  protected readonly roomStore = inject(RoomStoreService);
  protected readonly realtime = inject(SupabaseRealtimeService);
  protected readonly audio = inject(AudioService);
  private readonly auth = inject(SupabaseAuthService);

  protected readonly teamColors = TEAM_COLOR_OPTIONS;
  protected readonly room = this.roomStore.room;

  protected readonly newTeamName = signal('');
  protected readonly selectedTeamColor = signal<string>(TEAM_COLOR_OPTIONS[0].hex);
  protected readonly isStarting = signal(false);
  protected readonly isDeleting = signal(false);
  protected readonly showGuide = signal(false);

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

    effect(() => {
      if (this.roomStore.roomDeleted()) {
        void this.leaveLobby();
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

  protected async deleteRoom(): Promise<void> {
    if (!this.roomId || this.isDeleting()) {
      return;
    }

    this.isDeleting.set(true);
    try {
      const session = await this.auth.ensureAnonymousSession();
      const authUserId = session?.user?.id;
      if (!authUserId) {
        return;
      }

      const ok = await this.roomStore.deleteRoom(this.roomId, authUserId);
      if (ok) {
        this.audio.playEffect('tick');
        await this.router.navigate(['/rooms']);
      }
    } finally {
      this.isDeleting.set(false);
    }
  }

  protected async leaveLobby(): Promise<void> {
    await this.roomStore.leaveRoom();
    await this.router.navigate(['/rooms']);
  }
}
