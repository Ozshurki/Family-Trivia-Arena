import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import type {
  AbilityActionRequest,
  ActionTransitionResult,
  DispatchQuestionRequest,
  MemoryFlipPairRequest,
  MemoryFlipPairResponse,
  PlayerPositionRequest,
  ResolveChampionDuelRequest,
  ResolveDuelRequest,
  RestartGameRequest,
  ScavengerClaimRequest,
  SubmitAnswerRequest,
  SubmitAnswerResponse,
  TurnTransitionResult
} from '../models/game.models';
import type { QuestionPayload } from '../models/realtime.models';
import type { RoomStateDto } from '../models/room.models';
import { SUPABASE_CONFIG } from './supabase-client.service';

/**
 * Typed HTTP client for FamilyTrivia.Api game actions (question dispatch, answers, duels).
 */
@Injectable({ providedIn: 'root' })
export class GameApiService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${inject(SUPABASE_CONFIG).apiBaseUrl}/rooms`;

  dispatchQuestion(roomId: string, request: DispatchQuestionRequest): Observable<QuestionPayload> {
    return this.http.post<QuestionPayload>(`${this.baseUrl}/${roomId}/game/questions/dispatch`, request);
  }

  submitAnswer(roomId: string, request: SubmitAnswerRequest): Observable<SubmitAnswerResponse> {
    return this.http.post<SubmitAnswerResponse>(`${this.baseUrl}/${roomId}/game/answers`, request);
  }

  resolveDuel(roomId: string, request: ResolveDuelRequest): Observable<TurnTransitionResult> {
    return this.http.post<TurnTransitionResult>(`${this.baseUrl}/${roomId}/game/duel/resolve`, request);
  }

  updatePosition(roomId: string, request: PlayerPositionRequest): Observable<ActionTransitionResult> {
    return this.http.post<ActionTransitionResult>(`${this.baseUrl}/${roomId}/game/position`, request);
  }

  useAbility(roomId: string, request: AbilityActionRequest): Observable<ActionTransitionResult> {
    return this.http.post<ActionTransitionResult>(`${this.baseUrl}/${roomId}/game/ability`, request);
  }

  startChampionDuel(roomId: string, winningTeamId: string): Observable<TurnTransitionResult> {
    return this.http.post<TurnTransitionResult>(
      `${this.baseUrl}/${roomId}/game/champion-duel/start/${winningTeamId}`,
      {}
    );
  }

  resolveChampionDuel(
    roomId: string,
    request: ResolveChampionDuelRequest
  ): Observable<TurnTransitionResult> {
    return this.http.post<TurnTransitionResult>(
      `${this.baseUrl}/${roomId}/game/champion-duel/resolve`,
      request
    );
  }

  restartGame(roomId: string, request: RestartGameRequest): Observable<RoomStateDto> {
    return this.http.post<RoomStateDto>(`${this.baseUrl}/${roomId}/game/restart`, request);
  }

  flipMemoryPair(roomId: string, request: MemoryFlipPairRequest): Observable<MemoryFlipPairResponse> {
    return this.http.post<MemoryFlipPairResponse>(
      `${this.baseUrl}/${roomId}/game/memory/pair`,
      request
    );
  }

  claimScavengerItem(roomId: string, request: ScavengerClaimRequest): Observable<TurnTransitionResult> {
    return this.http.post<TurnTransitionResult>(
      `${this.baseUrl}/${roomId}/game/scavenger/claim`,
      request
    );
  }
}
