import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import type {
  DispatchQuestionRequest,
  ResolveDuelRequest,
  SubmitAnswerRequest,
  SubmitAnswerResponse,
  TurnTransitionResult
} from '../models/game.models';
import type { QuestionPayload } from '../models/realtime.models';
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
}
