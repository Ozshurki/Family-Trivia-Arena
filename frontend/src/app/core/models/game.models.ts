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

export interface TurnTransitionResult {
  readonly nextStatus: RoomStatus;
  readonly updatedStatePayload: string;
  readonly broadcastEventName?: string;
  readonly broadcastPayload?: unknown;
}

export interface SubmitAnswerResponse {
  readonly isCorrect: boolean;
  readonly transition: TurnTransitionResult;
}
