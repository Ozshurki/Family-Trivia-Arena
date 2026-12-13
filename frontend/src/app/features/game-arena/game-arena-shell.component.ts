import { Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AudioService } from '../../core/services/audio.service';
import { RoomStoreService } from '../../core/services/room-store.service';
import { MapRaceArenaComponent } from '../map-race-arena/map-race-arena.component';
import { MonsterArenaComponent } from '../monster-arena/monster-arena.component';
import { TerritoriesBoardComponent } from '../territories-board/territories-board.component';
import { TickingBombComponent } from '../ticking-bomb/ticking-bomb.component';

@Component({
  selector: 'app-game-arena-shell',
  imports: [
    MapRaceArenaComponent,
    MonsterArenaComponent,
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
        <span class="text-xs font-extrabold text-[#8ed5ff]">
          חדר {{ roomStore.room()?.code ?? '' }}
        </span>
        <button
          type="button"
          (click)="audio.toggleMute()"
          [attr.aria-label]="audio.isMuted() ? 'בטל השתקה' : 'השתק צלילים'"
          class="min-h-[44px] min-w-[44px] rounded-xl bg-[#171f33] border border-[#2d3449] flex items-center justify-center"
        >
          {{ audio.isMuted() ? '🔇' : '🔊' }}
        </button>
      </header>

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
        @default {
          <section class="bg-[#171f33] border border-[#3e484f]/70 rounded-3xl p-6 text-center space-y-3">
            <h1 class="text-xl font-extrabold text-white">מצב משחק בפיתוח</h1>
            <p class="text-xs text-[#bdc8d1]">
              זירת {{ roomStore.room()?.gameMode }} תיפתח בשלבים הבאים של EPIC 4.
            </p>
          </section>
        }
      }
    </main>
  `
})
export class GameArenaShellComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  protected readonly roomStore = inject(RoomStoreService);
  protected readonly audio = inject(AudioService);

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
}
