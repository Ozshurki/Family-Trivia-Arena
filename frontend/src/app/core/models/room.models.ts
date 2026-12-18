import type { AgeGroupType, GameModeType, RoomStatus } from './realtime.models';

export interface CreateRoomRequest {
  readonly gameMode: GameModeType;
  readonly hostNickname: string;
  readonly hostAvatar: string;
  readonly hostAgeGroup: AgeGroupType;
  readonly hostAuthUserId: string;
  readonly enableAgeCaptureChallenges?: boolean;
  readonly memoryGridSize?: number;
}

export interface CreateRoomResponse {
  readonly roomId: string;
  readonly code: string;
  readonly hostPlayerId: string;
  readonly gameMode: GameModeType;
  readonly status: RoomStatus;
}

export interface JoinRoomRequest {
  readonly roomId: string;
  readonly nickname: string;
  readonly avatar: string;
  readonly ageGroup: AgeGroupType;
  readonly authUserId: string;
}

export interface JoinRoomResponse {
  readonly roomId: string;
  readonly playerId: string;
  readonly gameMode: GameModeType;
  readonly status: RoomStatus;
}

export interface CreateTeamRequest {
  readonly name: string;
  readonly color: string;
}

export interface AssignTeamRequest {
  readonly playerId: string;
  readonly teamId: string;
}

export interface UpdateRoomSettingsRequest {
  readonly enableAgeCaptureChallenges: boolean;
  readonly memoryGridSize?: number;
}

export interface TeamDto {
  readonly id: string;
  readonly name: string;
  readonly color: string;
  readonly score: number;
}

export interface PlayerDto {
  readonly id: string;
  readonly teamId: string | null;
  readonly nickname: string;
  readonly avatar: string;
  readonly ageGroup: AgeGroupType;
  readonly isHost: boolean;
}

export interface AvailableRoomPlayerDto {
  readonly id: string;
  readonly nickname: string;
  readonly avatar: string;
  readonly ageGroup: AgeGroupType;
  readonly isHost: boolean;
}

export interface AvailableRoomDto {
  readonly roomId: string;
  readonly code: string;
  readonly gameMode: GameModeType;
  readonly createdAt: string;
  readonly hostAuthUserId: string;
  readonly players: readonly AvailableRoomPlayerDto[];
}

export interface RoomStateDto {
  readonly id: string;
  readonly code: string;
  readonly gameMode: GameModeType;
  readonly status: RoomStatus;
  readonly settingsPayload: string;
  readonly statePayload: string;
  readonly teams: readonly TeamDto[];
  readonly players: readonly PlayerDto[];
}

export interface GameModeOption {
  readonly id: GameModeType;
  readonly title: string;
  readonly subtitle: string;
  readonly icon: string;
}

export const GAME_MODE_OPTIONS: readonly GameModeOption[] = [
  {
    id: 'territories',
    title: 'כיבוש הטריטוריות',
    subtitle: 'מפת משבצות, מגן זמני ודו-קרב 1v1',
    icon: '🗺️'
  },
  {
    id: 'bomb',
    title: 'הפצצה המתקתקת',
    subtitle: 'רצף תשובות, משימות פעולה ודו-קרב בזק',
    icon: '💣'
  },
  {
    id: 'map_race',
    title: 'מרוץ המפה 2v2',
    subtitle: 'זירת אקשן בזמן אמת, יכולות וגמר אלופים',
    icon: '⚡'
  },
  {
    id: 'memory',
    title: 'משחק הזיכרון',
    subtitle: 'חשיפת זוגות מהירה בלוח גריד משותף',
    icon: '🧠'
  },
  {
    id: 'scavenger',
    title: 'מרוץ החפצים',
    subtitle: 'מוצאים חפצים אמיתיים בבית הכי מהר שאפשר!',
    icon: '🔍'
  }
];

export const AVATAR_OPTIONS: readonly string[] = ['🦁', '🦊', '🐼', '🐸', '🦄', '🐙', '🚀', '⚡'];

export const TEAM_COLOR_OPTIONS: readonly { readonly name: string; readonly hex: string }[] = [
  { name: 'כחול שמיים', hex: '#38bdf8' },
  { name: 'ירוק אמרלד', hex: '#4edea3' },
  { name: 'כתום זהב', hex: '#f59e0b' },
  { name: 'סגול ניאון', hex: '#a855f7' }
];
