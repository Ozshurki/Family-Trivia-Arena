import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import type { GameModeType } from '../../core/models/realtime.models';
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

@Component({
  selector: 'app-rooms-list',
  template: `
    <main class="min-h-[100dvh] bg-[#f8fafc] text-slate-800 px-4 py-5 flex flex-col gap-4 max-w-md mx-auto">
      <!-- Top Bar -->
      <header class="bg-white border-2 border-slate-200/90 rounded-3xl p-4 shadow-[0_8px_24px_rgba(15,23,42,0.06)] space-y-3">
        <div class="flex items-center justify-between gap-2">
          <div class="min-w-0">
            <span class="text-[11px] font-extrabold text-sky-600 block">מחובר בתור</span>
            <h1 class="text-lg font-extrabold text-slate-900 truncate">
              {{ roomStore.playerNickname() }}
            </h1>
          </div>

          <button
            type="button"
            (click)="changeName()"
            class="min-h-[40px] px-3 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-xs font-bold text-slate-700 transition-all active:scale-95 shrink-0"
          >
            החלף שם
          </button>
        </div>

        <button
          type="button"
          (click)="goToCreateRoom()"
          class="w-full min-h-[56px] rounded-2xl bg-gradient-to-l from-[#10b981] to-[#0ea5e9] hover:brightness-105 text-white font-extrabold text-base shadow-lg shadow-sky-500/25 active:scale-[0.98] transition-all"
        >
          + יצירת חדש
        </button>
      </header>

      <!-- Available Rooms -->
      <section class="flex-1 bg-white border-2 border-slate-200/90 rounded-3xl p-4 space-y-3 shadow-[0_8px_24px_rgba(15,23,42,0.06)]">
        <div class="flex items-center justify-between gap-2">
          <h2 class="text-sm font-extrabold text-sky-700">חדרים זמינים</h2>
          <button
            type="button"
            (click)="loadAvailableRooms()"
            [disabled]="isLoadingRooms()"
            class="min-h-[40px] px-3 rounded-xl bg-sky-50 border border-sky-200 hover:border-[#0ea5e9] text-xs font-bold text-sky-700 transition-all active:scale-95 disabled:opacity-50"
          >
            {{ isLoadingRooms() ? 'מרענן...' : '🔄 רענן' }}
          </button>
        </div>

        @if (errorMessage()) {
          <div
            role="alert"
            class="rounded-2xl bg-rose-50 border border-rose-200 px-4 py-3 text-xs font-bold text-rose-700"
          >
            {{ errorMessage() }}
          </div>
        }

        @if (isLoadingRooms() && availableRooms().length === 0) {
          <div class="rounded-2xl bg-slate-50 border border-slate-200 p-6 text-center text-xs font-semibold text-slate-500">
            טוען חדרים זמינים...
          </div>
        } @else if (availableRooms().length === 0) {
          <div class="rounded-2xl bg-slate-50 border border-slate-200 p-6 text-center space-y-2">
            <p class="text-sm font-extrabold text-slate-800">אין כרגע חדרים פתוחים</p>
            <p class="text-xs text-slate-500">
              לחץ על "יצירת חדש" למעלה כדי לפתוח חדר משלך!
            </p>
          </div>
        } @else {
          <div class="space-y-3">
            @for (room of availableRooms(); track room.roomId) {
              @let modeInfo = getGameModeInfo(room.gameMode);
              <article class="w-full rounded-2xl border-2 border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
                <div class="flex items-center justify-between gap-2">
                  <div class="flex items-center gap-2 min-w-0">
                    <span class="text-xl shrink-0" aria-hidden="true">{{ modeInfo.icon }}</span>
                    <span class="font-extrabold text-sm text-slate-900 truncate">{{ modeInfo.title }}</span>
                  </div>
                  <span class="text-xs font-bold text-slate-600 bg-white px-2.5 py-0.5 rounded-full border border-slate-200 shrink-0">
                    {{ room.players.length }} שחקנים
                  </span>
                </div>

                <div class="flex flex-wrap gap-1.5">
                  @for (player of room.players; track player.id) {
                    <span
                      class="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white border border-slate-200 text-xs text-slate-800 shadow-xs"
                    >
                      <span aria-hidden="true">{{ player.avatar }}</span>
                      <span class="font-bold">{{ player.nickname }}</span>
                      @if (player.isHost) {
                        <span class="text-[10px] text-emerald-600 font-extrabold">(מארח)</span>
                      }
                    </span>
                  }
                </div>

                <div class="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    (click)="joinRoom(room.roomId)"
                    [disabled]="joiningRoomId() !== null || deletingRoomId() === room.roomId"
                    class="flex-1 min-h-[44px] rounded-xl bg-[#10b981] hover:bg-[#059669] disabled:opacity-45 disabled:cursor-not-allowed text-white font-extrabold text-sm shadow-md shadow-emerald-500/20 transition-all active:scale-95"
                  >
                    {{ joiningRoomId() === room.roomId ? 'מצטרף...' : 'הצטרף' }}
                  </button>

                  @if (room.hostAuthUserId && room.hostAuthUserId === currentAuthUserId()) {
                    <button
                      type="button"
                      (click)="deleteRoom(room.roomId)"
                      [disabled]="deletingRoomId() === room.roomId || joiningRoomId() === room.roomId"
                      class="min-h-[44px] px-3.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-extrabold transition-all active:scale-95 disabled:opacity-50"
                    >
                      {{ deletingRoomId() === room.roomId ? 'מוחק...' : 'מחק חדר' }}
                    </button>
                  }
                </div>
              </article>
            }
          </div>
        }
      </section>
    </main>
  `
})
export class RoomsListComponent implements OnInit {
  private readonly auth = inject(SupabaseAuthService);
  private readonly audio = inject(AudioService);
  private readonly roomApi = inject(RoomApiService);
  protected readonly roomStore = inject(RoomStoreService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly gameModes: readonly GameModeOption[] = GAME_MODE_OPTIONS;
  protected readonly availableRooms = signal<readonly AvailableRoomDto[]>([]);
  protected readonly isLoadingRooms = signal(false);
  protected readonly joiningRoomId = signal<string | null>(null);
  protected readonly deletingRoomId = signal<string | null>(null);
  protected readonly currentAuthUserId = signal<string | null>(null);
  protected readonly errorMessage = signal<string | null>(null);

  ngOnInit(): void {
    if (!this.roomStore.playerNickname()) {
      void this.router.navigate(['/']);
      return;
    }

    void this.ensureAuthIdentity();
    void this.loadAvailableRooms();
    const intervalId = setInterval(() => {
      void this.loadAvailableRooms();
    }, 5000);
    this.destroyRef.onDestroy(() => clearInterval(intervalId));
  }

  private async ensureAuthIdentity(): Promise<void> {
    const session = await this.auth.ensureAnonymousSession();
    this.currentAuthUserId.set(session?.user?.id ?? null);
  }

  protected async loadAvailableRooms(): Promise<void> {
    if (this.isLoadingRooms()) {
      return;
    }

    this.isLoadingRooms.set(true);
    try {
      const rooms = await firstValueFrom(this.roomApi.getAvailableRooms());
      this.availableRooms.set(rooms);
    } catch {
      this.errorMessage.set('לא ניתן היה לטעון את רשימת החדרים כרגע.');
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

  protected async joinRoom(roomId: string): Promise<void> {
    if (this.joiningRoomId()) {
      return;
    }

    this.joiningRoomId.set(roomId);
    this.errorMessage.set(null);

    try {
      await this.audio.unlockAudio();
      const authUserId =
        this.currentAuthUserId() ?? (await this.auth.ensureAnonymousSession())?.user?.id;
      if (!authUserId) {
        this.errorMessage.set(this.auth.error() ?? 'לא ניתן היה ליצור חיבור אנונימי');
        return;
      }

      const response = await firstValueFrom(
        this.roomApi.joinRoom({
          roomId,
          nickname: this.roomStore.playerNickname(),
          avatar: AVATAR_OPTIONS[0],
          ageGroup: 'kids',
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
        this.errorMessage.set(serverMsg ?? 'אירעה שגיאה בהצטרפות לחדר.');
      } else {
        this.errorMessage.set('אירעה שגיאה בלתי צפויה.');
      }
    } finally {
      this.joiningRoomId.set(null);
    }
  }

  protected async deleteRoom(roomId: string): Promise<void> {
    const authUserId =
      this.currentAuthUserId() ?? (await this.auth.ensureAnonymousSession())?.user?.id;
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

  protected async goToCreateRoom(): Promise<void> {
    await this.router.navigate(['/create-room']);
  }

  protected async changeName(): Promise<void> {
    await this.router.navigate(['/']);
  }
}
