import { Component, OnInit, effect, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AudioService } from '../../core/services/audio.service';
import { RoomStoreService } from '../../core/services/room-store.service';
import { SupabaseRealtimeService } from '../../core/services/supabase-realtime.service';
import { MapRaceArenaComponent } from '../map-race-arena/map-race-arena.component';
import { MemoryBoardComponent } from '../memory-board/memory-board.component';
import { MonsterArenaComponent } from '../monster-arena/monster-arena.component';
import { ScavengerHuntComponent } from '../scavenger-hunt/scavenger-hunt.component';
import { TerritoriesBoardComponent } from '../territories-board/territories-board.component';
import { TickingBombComponent } from '../ticking-bomb/ticking-bomb.component';
import { GameGuideModalComponent } from '../../shared/components/game-guide-modal/game-guide-modal.component';

@Component({
  selector: 'app-game-arena-shell',
  imports: [
    MapRaceArenaComponent,
    MemoryBoardComponent,
    MonsterArenaComponent,
    ScavengerHuntComponent,
    TerritoriesBoardComponent,
    TickingBombComponent,
    GameGuideModalComponent,
    RouterLink
  ],
  template: `
    <main class="min-h-[100dvh] bg-[#f8fafc] text-slate-800 px-4 py-4 max-w-md mx-auto space-y-4">
      <header class="bg-white border-2 border-slate-200/90 rounded-2xl px-3 py-2.5 shadow-xs flex items-center justify-between gap-2">
        <a
          routerLink="/"
          class="min-h-[44px] px-3 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-xs font-bold text-slate-700 flex items-center"
        >
          יציאה
        </a>
        <div class="flex items-center gap-2">
          <span class="text-xs font-extrabold text-sky-700 bg-sky-50 border border-sky-200 px-2.5 py-1 rounded-full">
            חדר {{ roomStore.room()?.code ?? '' }}
          </span>
          <span
            class="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border"
            [class.bg-emerald-50]="realtime.status() === 'connected'"
            [class.border-emerald-200]="realtime.status() === 'connected'"
            [class.text-emerald-700]="realtime.status() === 'connected'"
            [class.bg-amber-50]="realtime.status() === 'connecting'"
            [class.border-amber-200]="realtime.status() === 'connecting'"
            [class.text-amber-700]="realtime.status() === 'connecting'"
            [class.bg-rose-50]="realtime.status() === 'disconnected' || realtime.status() === 'error'"
            [class.border-rose-200]="realtime.status() === 'disconnected' || realtime.status() === 'error'"
            [class.text-rose-700]="realtime.status() === 'disconnected' || realtime.status() === 'error'"
          >
            {{ connectionLabel() }}
          </span>
        </div>
        <div class="flex items-center gap-1.5">
          <button
            type="button"
            (click)="showGuide.set(true)"
            aria-label="איך משחקים?"
            class="min-h-[44px] min-w-[44px] rounded-xl bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-700 font-extrabold text-base flex items-center justify-center active:scale-95"
          >
            ?
          </button>
          <button
            type="button"
            (click)="audio.toggleMute()"
            [attr.aria-label]="audio.isMuted() ? 'בטל השתקה' : 'השתק צלילים'"
            class="min-h-[44px] min-w-[44px] rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 flex items-center justify-center"
          >
            {{ audio.isMuted() ? '🔇' : '🔊' }}
          </button>
        </div>
      </header>

      @if (realtime.status() === 'disconnected' || realtime.status() === 'error') {
        <div
          role="status"
          class="rounded-2xl bg-rose-50 border-2 border-rose-200 px-4 py-2.5 flex items-center justify-between gap-2"
        >
          <span class="text-xs font-extrabold text-rose-700">החיבור לחדר נותק זמנית</span>
          <button
            type="button"
            [disabled]="isReconnecting()"
            (click)="reconnect()"
            class="min-h-[40px] px-3 rounded-xl bg-[#0ea5e9] text-white text-xs font-extrabold disabled:opacity-50"
          >
            {{ isReconnecting() ? 'מתחבר...' : 'התחבר מחדש 🔄' }}
          </button>
        </div>
      }

      @if (roomStore.isLoading()) {
        <section class="bg-white border-2 border-slate-200 rounded-3xl p-6 text-center text-sm font-extrabold text-sky-700 shadow-xs">
          טוען את זירת המשחק...
        </section>
      } @else if (roomStore.room()?.status === 'lobby') {
        <section class="bg-white border-2 border-sky-200 rounded-3xl p-6 text-center space-y-3 shadow-md">
          <h2 class="text-lg font-extrabold text-slate-900">המשחק עדיין בלובי</h2>
          <p class="text-xs text-slate-600">המתינו שהמארח ילחץ על "התחל משחק" בלובי.</p>
          <a
            [routerLink]="['/lobby', roomStore.room()?.id]"
            class="inline-flex min-h-[56px] px-6 rounded-2xl bg-[#0ea5e9] text-white font-extrabold items-center justify-center shadow-md shadow-sky-500/20"
          >
            חזרה ללובי החדר
          </a>
        </section>
      } @else {
        @switch (roomStore.room()?.gameMode) {
          @case ('territories') {
            <app-territories-board />
          }
          @case ('bomb') {
            <app-ticking-bomb />
          }
          @case ('monsters') {
            <app-monster-arena />
          }
          @case ('map_race') {
            <app-map-race-arena />
          }
          @case ('memory') {
            <app-memory-board />
          }
          @case ('scavenger') {
            <app-scavenger-hunt />
          }
          @default {
            <section class="bg-white border-2 border-slate-200 rounded-3xl p-6 text-center space-y-3 shadow-xs">
              <h1 class="text-xl font-extrabold text-slate-900">מצב משחק בפיתוח</h1>
              <p class="text-xs text-slate-600">
                זירת {{ roomStore.room()?.gameMode }} תיפתח בשלבים הבאים של EPIC 4.
              </p>
            </section>
          }
        }
      }

      <app-game-guide-modal
        [mode]="showGuide() ? (roomStore.room()?.gameMode ?? null) : null"
        (closed)="showGuide.set(false)"
      />
    </main>
  `
})
export class GameArenaShellComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  protected readonly roomStore = inject(RoomStoreService);
  protected readonly realtime = inject(SupabaseRealtimeService);
  protected readonly audio = inject(AudioService);
  protected readonly isReconnecting = signal(false);
  protected readonly showGuide = signal(false);

  constructor() {
    effect(() => {
      const room = this.roomStore.room();
      if (room && room.status === 'lobby') {
        void this.router.navigate(['/lobby', room.id]);
      }
    });
  }

  async ngOnInit(): Promise<void> {
    const roomId = this.route.snapshot.paramMap.get('roomId');
    if (!roomId) {
      await this.router.navigate(['/']);
      return;
    }

    if (!this.roomStore.room() || this.roomStore.room()?.id !== roomId) {
      await this.roomStore.loadRoom(roomId);
    }
  }

  protected connectionLabel(): string {
    switch (this.realtime.status()) {
      case 'connected':
        return 'מחובר';
      case 'connecting':
        return 'מתחבר...';
      default:
        return 'מנותק';
    }
  }

  protected async reconnect(): Promise<void> {
    const roomId = this.roomStore.room()?.id ?? this.route.snapshot.paramMap.get('roomId');
    if (!roomId || this.isReconnecting()) {
      return;
    }
    this.isReconnecting.set(true);
    try {
      await this.roomStore.loadRoom(roomId);
    } finally {
      this.isReconnecting.set(false);
    }
  }
}
