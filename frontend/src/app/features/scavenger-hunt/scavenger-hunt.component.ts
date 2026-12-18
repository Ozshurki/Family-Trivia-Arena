import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { ScavengerHuntState } from '../../core/models/game.models';
import type { TeamDto } from '../../core/models/room.models';
import { AudioService } from '../../core/services/audio.service';
import { GameApiService } from '../../core/services/game-api.service';
import { RoomStoreService } from '../../core/services/room-store.service';
import { GameResultBannerComponent } from '../../shared/components/game-result-banner/game-result-banner.component';

const TEAM_EMOJIS = ['🦁', '🦊', '🐼', '🐯'] as const;

@Component({
  selector: 'app-scavenger-hunt',
  imports: [GameResultBannerComponent],
  template: `
    <div class="space-y-4">
      <!-- Scoreboard -->
      <section aria-label="לוח מרוץ החפצים" class="grid grid-cols-2 gap-2.5">
        @for (team of roomStore.teams(); track team.id) {
          <div
            class="bg-[#171f33] border-2 rounded-2xl p-3 flex items-center justify-between gap-2"
            [style.border-color]="team.color"
          >
            <div class="flex items-center gap-2 min-w-0">
              <span class="text-lg shrink-0">{{ getTeamEmoji(team.id) }}</span>
              <span class="font-bold text-sm text-white truncate">{{ team.name }}</span>
            </div>
            <span class="font-extrabold text-base text-[#8ed5ff] shrink-0">
              {{ team.score }} / {{ huntState()?.targetScore ?? 5 }}
            </span>
          </div>
        }
      </section>

      <!-- Finished Banner -->
      @if (roomStore.room()?.status === 'finished') {
        <app-game-result-banner
          [myTeamId]="roomStore.currentPlayer()?.teamId ?? null"
          [winnerTeamId]="leadingTeam()?.id ?? null"
          [winnerTeamName]="leadingTeam()?.name ?? ''"
          [winnerEmoji]="getTeamEmoji(leadingTeam()?.id ?? null)"
          [winnerScore]="leadingTeam()?.score ?? 0"
          [headline]="'מרוץ החפצים הושלם!'"
        />
      } @else if (roomStore.room()?.status === 'active' && huntState(); as state) {
        <!-- Active Item Prompt -->
        <section
          aria-label="משימת החפץ הנוכחית"
          class="bg-[#171f33] border-2 border-[#f59e0b]/60 rounded-3xl p-6 text-center space-y-5 shadow-2xl"
        >
          <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#f59e0b]/20 text-[#ffc174] text-xs font-extrabold">
            🔍 משימה #{{ state.currentRound }} · יעד: {{ state.targetScore }} חפצים
          </span>

          <h2 class="text-2xl sm:text-3xl font-extrabold text-white leading-snug">
            {{ state.currentPrompt }}
          </h2>

          <p class="text-xs text-[#bdc8d1]">
            רוצו להביא את החפץ! הקבוצה הראשונה שלוחצת זוכה בנקודה.
          </p>

          <button
            type="button"
            [disabled]="isClaiming()"
            (click)="claimItem()"
            class="w-full min-h-[72px] rounded-2xl bg-[#4edea3] hover:bg-[#6ffbbe] disabled:opacity-50 text-[#003824] font-extrabold text-xl shadow-lg active:scale-95 transition-all"
          >
            {{ isClaiming() ? 'מעדכן נקודה...' : 'מצאנו! הבאנו את החפץ 🏃‍♂️' }}
          </button>
        </section>

        @if (state.lastClaimedByNickname) {
          <div
            role="status"
            class="rounded-2xl bg-[#222a3d] border border-[#3e484f] px-4 py-2.5 text-center text-xs font-bold text-[#4edea3]"
          >
            נקודה קודמת נתפסה ע״י {{ getTeamEmoji(state.lastClaimedByTeamId) }} {{ state.lastClaimedByNickname }}!
          </div>
        }
      }

      @if (errorMessage()) {
        <div
          role="alert"
          class="rounded-2xl bg-[#93000a]/50 border border-[#ffb4ab]/40 px-4 py-2.5 text-xs font-semibold text-[#ffdad6]"
        >
          {{ errorMessage() }}
        </div>
      }
    </div>
  `
})
export class ScavengerHuntComponent {
  protected readonly roomStore = inject(RoomStoreService);
  private readonly gameApi = inject(GameApiService);
  private readonly audio = inject(AudioService);

  protected readonly isClaiming = signal(false);
  protected readonly errorMessage = signal<string | null>(null);

  protected readonly roomId = computed(() => this.roomStore.room()?.id ?? '');

  protected readonly huntState = computed<ScavengerHuntState | null>(() => {
    const raw = this.roomStore.room()?.statePayload;
    if (!raw || raw === '{}') {
      return null;
    }
    try {
      return JSON.parse(raw) as ScavengerHuntState;
    } catch {
      return null;
    }
  });

  protected readonly leadingTeam = computed<TeamDto | null>(() => {
    const teams = [...this.roomStore.teams()];
    return teams.length > 0 ? teams.sort((a, b) => b.score - a.score)[0] : null;
  });

  protected getTeamEmoji(teamId: string | null): string {
    if (!teamId) {
      return '🔍';
    }
    const index = this.roomStore.teams().findIndex((t) => t.id === teamId);
    return index >= 0 ? TEAM_EMOJIS[index % TEAM_EMOJIS.length] : '🔍';
  }

  protected async claimItem(): Promise<void> {
    const rid = this.roomId();
    const pid = this.roomStore.currentPlayerId();
    if (!rid || !pid || this.isClaiming()) {
      return;
    }

    this.isClaiming.set(true);
    this.errorMessage.set(null);
    try {
      const transition = await firstValueFrom(
        this.gameApi.claimScavengerItem(rid, { playerId: pid })
      );
      this.audio.playEffect(transition.nextStatus === 'finished' ? 'victory' : 'correct');
      this.roomStore.applyLocalTransition(transition.nextStatus, transition.updatedStatePayload);
    } catch (err) {
      if (err instanceof HttpErrorResponse) {
        const msg = (err.error as { message?: string } | null)?.message;
        this.errorMessage.set(msg ?? 'שגיאה בדיווח החפץ.');
      } else {
        this.errorMessage.set('שגיאה בתקשורת עם השרת.');
      }
    } finally {
      this.isClaiming.set(false);
    }
  }
}
