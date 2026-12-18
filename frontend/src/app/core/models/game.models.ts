import type { GameModeType, QuestionType, RoomStatus } from './realtime.models';

export interface DispatchQuestionRequest {
  readonly playerId: string;
  readonly preferredType?: QuestionType;
  readonly excludeQuestionIds?: readonly string[];
}

export interface SubmitAnswerRequest {
  readonly playerId: string;
  readonly questionId: string;
  readonly selectedOption: string;
  readonly targetTileIndex?: number | null;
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
  readonly tileCooldowns?: Record<string, string>;
  readonly winningLineIndices?: readonly number[] | null;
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

export type MonsterPotionType = 'attack' | 'shield' | 'heal';

export type MonsterAbilityType = 0 | 1 | 2 | 'FireBreath' | 'IronShell' | 'Regenerate';

export interface MonsterTeamState {
  readonly teamId: string;
  readonly monsterName: string;
  readonly ability: MonsterAbilityType;
  readonly hp: number;
  readonly maxHp: number;
  readonly shield: number;
  readonly abilityCharge: number;
  readonly abilityThreshold: number;
  readonly damageMultiplier: number;
  readonly correctStreak: number;
  readonly isDefeated: boolean;
}

export interface MonsterBattleState {
  readonly turnNumber: number;
  readonly successfulTurns: number;
  readonly duelTurnInterval: number;
  readonly lowHpDuelTriggered: boolean;
  readonly pendingChallengerId: string | null;
  readonly pendingOpponentId: string | null;
  readonly lastEvent: string | null;
  readonly monsters: readonly MonsterTeamState[];
}

export type MapRaceAbilityType =
  | 'SpeedBoost'
  | 'Shield'
  | 'Freeze'
  | 'Slow'
  | 'ReverseControls'
  | 'GlueTrap'
  | 'Swap';

export interface MapRacePlayerState {
  readonly playerId: string;
  readonly teamId: string;
  readonly x: number;
  readonly y: number;
  readonly frozenUntilUtc: string | null;
  readonly slowedUntilUtc: string | null;
  readonly reversedUntilUtc: string | null;
  readonly speedBoostUntilUtc: string | null;
  readonly shieldUntilUtc: string | null;
  readonly abilityCooldownUntilUtc: string | null;
}

export interface MapRacePointState {
  readonly id: string;
  readonly ownerTeamId: string | null;
  readonly x: number;
  readonly y: number;
  readonly isDoubleLock: boolean;
  readonly isFinalShowdown: boolean;
  readonly isActive: boolean;
  readonly isCaptured: boolean;
  readonly challengeCompleted: boolean;
  readonly pendingChallengePlayerId: string | null;
  readonly relocationCount: number;
  readonly expiresAtUtc: string | null;
}

export interface MapRaceTrapState {
  readonly id: string;
  readonly ownerTeamId: string;
  readonly x: number;
  readonly y: number;
  readonly expiresAtUtc: string;
}

export interface MapRaceState {
  readonly enableAgeCaptureChallenges: boolean;
  readonly finalShowdownUnlocked: boolean;
  readonly pendingChampionTeamId: string | null;
  readonly championDuelChallengerId: string | null;
  readonly championDuelOpponentId: string | null;
  readonly lastEvent: string | null;
  readonly players: readonly MapRacePlayerState[];
  readonly points: readonly MapRacePointState[];
  readonly traps: readonly MapRaceTrapState[];
}

export interface PlayerPositionRequest {
  readonly playerId: string;
  readonly x: number;
  readonly y: number;
  readonly timestampUtc: string;
}

export interface AbilityActionRequest {
  readonly sourcePlayerId: string;
  readonly targetPlayerId?: string | null;
  readonly abilityType: MapRaceAbilityType;
  readonly targetX?: number | null;
  readonly targetY?: number | null;
}

export interface ActionTransitionResult {
  readonly accepted: boolean;
  readonly nextStatus: RoomStatus;
  readonly updatedStatePayload: string;
  readonly broadcastEvent?: string | null;
  readonly winnerTeamId?: string | null;
  readonly winnerPlayerId?: string | null;
}

export interface ResolveChampionDuelRequest {
  readonly winnerPlayerId: string;
}

export interface RestartGameRequest {
  readonly nextGameMode?: GameModeType;
  readonly resetTeams?: boolean;
}

export interface MemoryCardState {
  readonly index: number;
  readonly symbol: string;
  readonly isMatched: boolean;
  readonly matchedByTeamId: string | null;
}

export interface MemoryBoardState {
  readonly gridSize: number;
  readonly gridColumns: number;
  readonly totalPairs: number;
  readonly matchedPairs: number;
  readonly cards: readonly MemoryCardState[];
}

export interface MemoryFlipPairRequest {
  readonly playerId: string;
  readonly firstIndex: number;
  readonly secondIndex: number;
}

export interface MemoryFlipPairResponse {
  readonly matched: boolean;
  readonly transition: TurnTransitionResult;
}

export interface ScavengerHuntState {
  readonly currentRound: number;
  readonly targetScore: number;
  readonly currentPrompt: string;
  readonly lastClaimedByTeamId: string | null;
  readonly lastClaimedByNickname: string | null;
}

export interface ScavengerClaimRequest {
  readonly playerId: string;
}
