import type { QuestionType, RoomStatus } from './realtime.models';

export interface DispatchQuestionRequest {
  readonly playerId: string;
  readonly preferredType?: QuestionType;
}

export interface SubmitAnswerRequest {
  readonly playerId: string;
  readonly questionId: string;
  readonly selectedOption: string;
}

export interface ResolveDuelRequest {
  readonly challengerId: string;
  readonly opponentId: string;
  readonly winnerPlayerId: string;
}

export interface TurnTransitionResult {
  readonly nextStatus: RoomStatus;
  readonly updatedStatePayload: string;
  readonly broadcastEventName?: string;
  readonly broadcastPayload?: unknown;
  readonly winnerTeamId?: string | null;
  readonly winnerPlayerId?: string | null;
}

export interface SubmitAnswerResponse {
  readonly isCorrect: boolean;
  readonly transition: TurnTransitionResult;
}

export interface TerritoryTileState {
  readonly index: number;
  readonly ownerTeamId: string | null;
  readonly isBonus: boolean;
  readonly shieldUntilUtc: string | null;
}

export interface TerritoriesBoardState {
  readonly gridColumns: number;
  readonly tiles: readonly TerritoryTileState[];
  readonly turnNumber: number;
  readonly pendingDuelTileIndex: number | null;
  readonly pendingChallengerId: string | null;
  readonly pendingOpponentId: string | null;
}

export interface BombTeamState {
  readonly teamId: string;
  readonly lives: number;
  readonly bonusSeconds: number;
  readonly isEliminated: boolean;
}

export interface TickingBombState {
  readonly holderTeamId: string;
  readonly roundNumber: number;
  readonly maxRounds: number;
  readonly currentStreak: number;
  readonly streakTarget: number;
  readonly passesInRound: number;
  readonly flashDuelTargetScore: number;
  readonly expiresAtUtc: string;
  readonly lastEvent: string;
  readonly teams: readonly BombTeamState[];
}
