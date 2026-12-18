import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, OnDestroy, computed, inject, signal } from '@angular/core';
import { Subscription, firstValueFrom } from 'rxjs';
import type { PlayerRecord, RoomRecord, TeamRecord } from '../models/realtime.models';
import type { PlayerDto, RoomStateDto, TeamDto } from '../models/room.models';
import { RoomApiService } from './room-api.service';
import { SupabaseRealtimeService } from './supabase-realtime.service';

const PLAYER_ID_STORAGE_KEY = 'fta_current_player_id';
const PLAYER_NICKNAME_STORAGE_KEY = 'fta_player_nickname';

/**
 * Signal-based store holding the active room, teams, players, and current player identity.
 * Combines initial REST hydration with live Supabase Postgres Changes synchronization.
 */
@Injectable({ providedIn: 'root' })
export class RoomStoreService implements OnDestroy {
  private readonly roomApi = inject(RoomApiService);
  private readonly realtime = inject(SupabaseRealtimeService);
  private readonly subscriptions = new Subscription();
  private subscribedToStreams = false;

  private readonly roomState = signal<RoomStateDto | null>(null);
  private readonly currentPlayerIdState = signal<string | null>(this.readStoredPlayerId());
  private readonly playerNicknameState = signal<string>(this.readStoredNickname());
  private readonly loadingState = signal(false);
  private readonly errorState = signal<string | null>(null);
  private readonly roomDeletedState = signal(false);

  readonly room = this.roomState.asReadonly();
  readonly currentPlayerId = this.currentPlayerIdState.asReadonly();
  readonly playerNickname = this.playerNicknameState.asReadonly();
  readonly isLoading = this.loadingState.asReadonly();
  readonly error = this.errorState.asReadonly();
  readonly roomDeleted = this.roomDeletedState.asReadonly();

  readonly teams = computed<readonly TeamDto[]>(() => this.roomState()?.teams ?? []);
  readonly players = computed<readonly PlayerDto[]>(() => this.roomState()?.players ?? []);
  readonly currentPlayer = computed<PlayerDto | null>(() => {
    const id = this.currentPlayerIdState();
    return id ? (this.players().find((p) => p.id === id) ?? null) : null;
  });
  readonly isHost = computed<boolean>(() => this.currentPlayer()?.isHost ?? false);
  readonly enableAgeCaptureChallenges = computed<boolean>(() => {
    const raw = this.roomState()?.settingsPayload;
    if (!raw) {
      return false;
    }
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      return Boolean(parsed['enable_age_capture_challenges'] ?? parsed['enableAgeCaptureChallenges']);
    } catch {
      return false;
    }
  });

  readonly memoryGridSize = computed<number>(() => {
    const raw = this.roomState()?.settingsPayload;
    if (!raw) {
      return 24;
    }
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      const val = Number(parsed['memoryGridSize'] ?? parsed['memory_grid_size'] ?? 24);
      return val === 16 || val === 36 ? val : 24;
    } catch {
      return 24;
    }
  });

  setPlayerNickname(nickname: string): void {
    const trimmed = nickname.trim();
    this.playerNicknameState.set(trimmed);
    if (typeof localStorage !== 'undefined') {
      if (trimmed) {
        localStorage.setItem(PLAYER_NICKNAME_STORAGE_KEY, trimmed);
      } else {
        localStorage.removeItem(PLAYER_NICKNAME_STORAGE_KEY);
      }
    }
  }

  private readStoredNickname(): string {
    if (typeof localStorage === 'undefined') {
      return '';
    }
    return localStorage.getItem(PLAYER_NICKNAME_STORAGE_KEY) ?? '';
  }

  setCurrentPlayerId(playerId: string | null): void {
    this.currentPlayerIdState.set(playerId);
    if (typeof localStorage !== 'undefined') {
      if (playerId) {
        localStorage.setItem(PLAYER_ID_STORAGE_KEY, playerId);
      } else {
        localStorage.removeItem(PLAYER_ID_STORAGE_KEY);
      }
    }
  }

  async loadRoom(roomId: string): Promise<RoomStateDto | null> {
    this.ensureRealtimeListeners();
    this.loadingState.set(true);
    this.errorState.set(null);
    this.roomDeletedState.set(false);

    try {
      const state = await firstValueFrom(this.roomApi.getRoomState(roomId));
      this.roomState.set(state);
      await this.realtime.joinRoom(roomId);
      return state;
    } catch (err) {
      this.errorState.set(this.extractErrorMessage(err, 'טעינת החדר נכשלה'));
      return null;
    } finally {
      this.loadingState.set(false);
    }
  }

  async createTeam(roomId: string, name: string, color: string): Promise<TeamDto | null> {
    this.errorState.set(null);
    try {
      const created = await firstValueFrom(this.roomApi.createTeam(roomId, { name, color }));
      this.upsertTeam(created);
      return created;
    } catch (err) {
      this.errorState.set(this.extractErrorMessage(err, 'יצירת הקבוצה נכשלה'));
      return null;
    }
  }

  async assignPlayerToTeam(roomId: string, playerId: string, teamId: string): Promise<boolean> {
    this.errorState.set(null);
    try {
      await firstValueFrom(this.roomApi.assignTeam(roomId, { playerId, teamId }));
      this.roomState.update((current) => {
        if (!current) {
          return current;
        }
        return {
          ...current,
          players: current.players.map((p) => (p.id === playerId ? { ...p, teamId } : p))
        };
      });
      return true;
    } catch (err) {
      this.errorState.set(this.extractErrorMessage(err, 'שיבוץ השחקן נכשל'));
      return false;
    }
  }

  async updateAgeCaptureChallenges(roomId: string, enabled: boolean): Promise<boolean> {
    return this.updateSettings(roomId, enabled, this.memoryGridSize());
  }

  async updateMemoryGridSize(roomId: string, gridSize: number): Promise<boolean> {
    return this.updateSettings(roomId, this.enableAgeCaptureChallenges(), gridSize);
  }

  private async updateSettings(roomId: string, enabled: boolean, memoryGridSize: number): Promise<boolean> {
    this.errorState.set(null);
    try {
      await firstValueFrom(
        this.roomApi.updateSettings(roomId, { enableAgeCaptureChallenges: enabled, memoryGridSize })
      );
      this.roomState.update((current) =>
        current
          ? {
              ...current,
              settingsPayload: JSON.stringify({
                enable_age_capture_challenges: enabled,
                memoryGridSize
              })
            }
          : current
      );
      return true;
    } catch (err) {
      this.errorState.set(this.extractErrorMessage(err, 'עדכון ההגדרות נכשל'));
      return false;
    }
  }

  async startGame(roomId: string): Promise<boolean> {
    this.errorState.set(null);
    try {
      await firstValueFrom(this.roomApi.startGame(roomId));
      return true;
    } catch (err) {
      this.errorState.set(this.extractErrorMessage(err, 'התחלת המשחק נכשלה'));
      return false;
    }
  }

  applyLocalTransition(nextStatus: RoomStateDto['status'], updatedStatePayload: string): void {
    this.roomState.update((current) =>
      current
        ? {
            ...current,
            status: nextStatus,
            statePayload: updatedStatePayload
          }
        : current
    );
  }

  setRoomState(state: RoomStateDto): void {
    this.roomState.set(state);
  }

  async deleteRoom(roomId: string, authUserId: string): Promise<boolean> {
    this.errorState.set(null);
    try {
      await firstValueFrom(this.roomApi.deleteRoom(roomId, authUserId));
      await this.leaveRoom();
      return true;
    } catch (err) {
      this.errorState.set(this.extractErrorMessage(err, 'מחיקת החדר נכשלה'));
      return false;
    }
  }

  private extractErrorMessage(err: unknown, fallback: string): string {
    if (err instanceof HttpErrorResponse) {
      if (err.status === 0) {
        return 'לא ניתן להתחבר לשרת המשחק (ודא שה-Backend פועל).';
      }
      const serverMsg =
        typeof err.error === 'object' && err.error !== null && 'message' in err.error
          ? String((err.error as { message: unknown }).message)
          : '';
      if (serverMsg.includes('requires exactly 2 players per team')) {
        return 'מצב מרוץ המפה (2v2) דורש בדיוק 2 שחקנים בכל קבוצה (סה״כ 4 שחקנים).';
      }
      if (serverMsg.includes('requires exactly 2 teams')) {
        return 'מצב מרוץ המפה (2v2) דורש בדיוק 2 קבוצות.';
      }
      if (serverMsg.includes('requires at least 2 teams')) {
        return 'המשחק דורש לפחות 2 קבוצות.';
      }
      if (serverMsg.includes('only be started from lobby')) {
        return 'המשחק כבר התחיל או הסתיים.';
      }
      return serverMsg || `${fallback} (שגיאה ${err.status})`;
    }
    return err instanceof Error ? err.message : fallback;
  }

  async leaveRoom(): Promise<void> {
    await this.realtime.leaveRoom();
    this.roomState.set(null);
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
  }

  private ensureRealtimeListeners(): void {
    if (this.subscribedToStreams) {
      return;
    }
    this.subscribedToStreams = true;

    this.subscriptions.add(
      this.realtime.roomChanges$.subscribe((change) => {
        if (change.eventType === 'DELETE') {
          this.roomDeletedState.set(true);
          this.roomState.set(null);
        } else if (change.newRecord) {
          this.applyRoomRecord(change.newRecord);
        }
      })
    );

    this.subscriptions.add(
      this.realtime.teamChanges$.subscribe((change) => {
        if (change.eventType === 'DELETE' && change.oldRecord?.id) {
          this.removeTeam(change.oldRecord.id);
        } else if (change.newRecord) {
          this.upsertTeam(this.mapTeamRecord(change.newRecord));
        }
      })
    );

    this.subscriptions.add(
      this.realtime.playerChanges$.subscribe((change) => {
        if (change.eventType === 'DELETE' && change.oldRecord?.id) {
          this.removePlayer(change.oldRecord.id);
        } else if (change.newRecord) {
          this.upsertPlayer(this.mapPlayerRecord(change.newRecord));
        }
      })
    );
  }

  private applyRoomRecord(record: RoomRecord): void {
    this.roomState.update((current) => {
      if (!current || current.id !== record.id) {
        return current;
      }
      return {
        ...current,
        gameMode: record.game_mode,
        status: record.status,
        settingsPayload: JSON.stringify(record.settings_payload ?? {}),
        statePayload: JSON.stringify(record.state_payload ?? {})
      };
    });
  }

  private upsertTeam(team: TeamDto): void {
    this.roomState.update((current) => {
      if (!current) {
        return current;
      }
      const exists = current.teams.some((t) => t.id === team.id);
      const teams = exists
        ? current.teams.map((t) => (t.id === team.id ? team : t))
        : [...current.teams, team];
      return { ...current, teams };
    });
  }

  private removeTeam(teamId: string): void {
    this.roomState.update((current) =>
      current ? { ...current, teams: current.teams.filter((t) => t.id !== teamId) } : current
    );
  }

  private upsertPlayer(player: PlayerDto): void {
    this.roomState.update((current) => {
      if (!current) {
        return current;
      }
      const exists = current.players.some((p) => p.id === player.id);
      const players = exists
        ? current.players.map((p) => (p.id === player.id ? player : p))
        : [...current.players, player];
      return { ...current, players };
    });
  }

  private removePlayer(playerId: string): void {
    this.roomState.update((current) =>
      current ? { ...current, players: current.players.filter((p) => p.id !== playerId) } : current
    );
  }

  private mapTeamRecord(record: TeamRecord): TeamDto {
    return {
      id: record.id,
      name: record.name,
      color: record.color,
      score: record.score
    };
  }

  private mapPlayerRecord(record: PlayerRecord): PlayerDto {
    return {
      id: record.id,
      teamId: record.team_id,
      nickname: record.nickname,
      avatar: record.avatar,
      ageGroup: record.age_group,
      isHost: record.is_host
    };
  }

  private readStoredPlayerId(): string | null {
    if (typeof localStorage === 'undefined') {
      return null;
    }
    return localStorage.getItem(PLAYER_ID_STORAGE_KEY);
  }
}
