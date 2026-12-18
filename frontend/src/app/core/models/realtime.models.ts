export type GameModeType = 'territories' | 'bomb' | 'monsters' | 'map_race' | 'memory' | 'scavenger';

export type RoomStatus = 'lobby' | 'active' | 'duel' | 'champion_duel' | 'finished';

export type AgeGroupType = 'kids' | 'teens' | 'adults';

export type QuestionType = 'text' | 'emoji' | 'action';

export interface RoomRecord {
  readonly id: string;
  readonly code: string;
  readonly game_mode: GameModeType;
  readonly status: RoomStatus;
  readonly settings_payload: Record<string, unknown>;
  readonly state_payload: Record<string, unknown>;
  readonly created_at: string;
}

export interface TeamRecord {
  readonly id: string;
  readonly room_id: string;
  readonly name: string;
  readonly color: string;
  readonly score: number;
}

export interface PlayerRecord {
  readonly id: string;
  readonly room_id: string;
  readonly team_id: string | null;
  readonly auth_user_id: string;
  readonly nickname: string;
  readonly avatar: string;
  readonly age_group: AgeGroupType;
  readonly is_host: boolean;
}

export interface QuestionPayload {
  readonly id: string;
  readonly ageGroup: AgeGroupType;
  readonly type: QuestionType;
  readonly prompt: string;
  readonly options: readonly string[];
}

export interface MapRacePositionPayload {
  readonly playerId: string;
  readonly teamId: string;
  readonly x: number;
  readonly y: number;
  readonly timestampUtc: string;
}

export interface RoomBroadcastEvent<TPayload = Record<string, unknown>> {
  readonly eventName: string;
  readonly payload: TPayload;
  readonly receivedAt: number;
}

export type RealtimeConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

export type PostgresChangeEventType = 'INSERT' | 'UPDATE' | 'DELETE';

export interface PostgresTableChange<TRecord> {
  readonly eventType: PostgresChangeEventType;
  readonly newRecord: TRecord | null;
  readonly oldRecord: Partial<TRecord> | null;
}
