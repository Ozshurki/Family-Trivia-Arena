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

@Component({
  selector: 'app-game-arena-shell',
  imports: [
    MapRaceArenaComponent,
    MemoryBoardComponent,
    MonsterArenaComponent,
    ScavengerHuntComponent,
    TerritoriesBoardComponent,
    TickingBombComponent,
    RouterLink
  ],
  template: `
    <main class="min-h-[100dvh] bg-[#0b1326] text-[#dae2fd] px-4 py-4 max-w-md mx-auto space-y-4">
      <header class="flex items-center justify-between gap-2">
        <a
          routerLink="/"
          class="min-h-[44px] px-3 rounded-xl bg-[#171f33] border border-[#2d3449] text-xs font-bold text-[#bdc8d1] flex items-center"
        >
          יציאה
        </a>
        <div class="flex items-center gap-2">
          <span class="text-xs font-extrabold text-[#8ed5ff]">
            חדר {{ roomStore.room()?.code ?? '' }}
          </span>
          <span
            class="px-2 py-0.5 rounded-full text-[10px] font-bold border"
            [class.bg-[#00a572]/20]="realtime.status() === 'connected'"
            [class.border-[#4edea3]/40]="realtime.status() === 'connected'"
            [class.text-[#4edea3]]="realtime.status() === 'connected'"
            [class.bg-[#f59e0b]/20]="realtime.status() === 'connecting'"
            [class.border-[#ffc174]/40]="realtime.status() === 'connecting'"
            [class.text-[#ffc174]]="realtime.status() === 'connecting'"
            [class.bg-[#93000a]/40]="realtime.status() === 'disconnected' || realtime.status() === 'error'"
            [class.border-[#ffb4ab]/40]="realtime.status() === 'disconnected' || realtime.status() === 'error'"
            [class.text-[#ffb4ab]]="realtime.status() === 'disconnected' || realtime.status() === 'error'"
          >
            {{ connectionLabel() }}
          </span>
        </div>
        <button
          type="button"
          (click)="audio.toggleMute()"
          [attr.aria-label]="audio.isMuted() ? 'בטל השתקה' : 'השתק צלילים'"
          class="min-h-[44px] min-w-[44px] rounded-xl bg-[#171f33] border border-[#2d3449] flex items-center justify-center"
        >
          {{ audio.isMuted() ? '🔇' : '🔊' }}
        </button>
      </header>

      @if (realtime.status() === 'disconnected' || realtime.status() === 'error') {
        <div
          role="status"
          class="rounded-2xl bg-[#93000a]/35 border border-[#ffb4ab]/40 px-4 py-2.5 flex items-center justify-between gap-2"
        >
          <span class="text-xs font-bold text-[#ffdad6]">החיבור לחדר נותק זמנית</span>
          <button
            type="button"
            [disabled]="isReconnecting()"
            (click)="reconnect()"
            class="min-h-[40px] px-3 rounded-xl bg-[#38bdf8] text-[#00354a] text-xs font-extrabold disabled:opacity-50"
          >
            {{ isReconnecting() ? 'מתחבר...' : 'התחבר מחדש 🔄' }}
          </button>
        </div>
      }

      @if (roomStore.isLoading()) {
        <section class="bg-[#171f33] border border-[#2d3449] rounded-3xl p-6 text-center text-sm font-bold text-[#8ed5ff]">
          טוען את זירת המשחק...
        </section>
      } @else if (roomStore.room()?.status === 'lobby') {
        <section class="bg-[#171f33] border border-[#38bdf8]/40 rounded-3xl p-6 text-center space-y-3">
          <h2 class="text-lg font-extrabold text-white">המשחק עדיין בלובי</h2>
          <p class="text-xs text-[#bdc8d1]">המתינו שהמארח ילחץ על "התחל משחק" בלובי.</p>
          <a
            [routerLink]="['/lobby', roomStore.room()?.id]"
            class="inline-flex min-h-[56px] px-6 rounded-2xl bg-[#38bdf8] text-[#00354a] font-extrabold items-center justify-center"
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
            <section class="bg-[#171f33] border border-[#3e484f]/70 rounded-3xl p-6 text-center space-y-3">
              <h1 class="text-xl font-extrabold text-white">מצב משחק בפיתוח</h1>
              <p class="text-xs text-[#bdc8d1]">
                זירת {{ roomStore.room()?.gameMode }} תיפתח בשלבים הבאים של EPIC 4.
              </p>
            </section>
          }
        }
      }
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
