import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { SUPABASE_CONFIG } from './supabase-client.service';
import type {
  AssignTeamRequest,
  AvailableRoomDto,
  CreateRoomRequest,
  CreateRoomResponse,
  CreateTeamRequest,
  JoinRoomRequest,
  JoinRoomResponse,
  RoomStateDto,
  TeamDto,
  UpdateRoomSettingsRequest
} from '../models/room.models';

/**
 * Typed HTTP client for FamilyTrivia.Api room & lobby endpoints.
 */
@Injectable({ providedIn: 'root' })
export class RoomApiService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${inject(SUPABASE_CONFIG).apiBaseUrl}/rooms`;

  getAvailableRooms(): Observable<readonly AvailableRoomDto[]> {
    return this.http.get<readonly AvailableRoomDto[]>(`${this.baseUrl}/available`);
  }

  createRoom(request: CreateRoomRequest): Observable<CreateRoomResponse> {
    return this.http.post<CreateRoomResponse>(this.baseUrl, request);
  }

  joinRoom(request: JoinRoomRequest): Observable<JoinRoomResponse> {
    return this.http.post<JoinRoomResponse>(`${this.baseUrl}/join`, request);
  }

  getRoomState(roomId: string): Observable<RoomStateDto> {
    return this.http.get<RoomStateDto>(`${this.baseUrl}/${roomId}`);
  }

  deleteRoom(roomId: string, authUserId: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${roomId}`, {
      params: { authUserId }
    });
  }

  createTeam(roomId: string, request: CreateTeamRequest): Observable<TeamDto> {
    return this.http.post<TeamDto>(`${this.baseUrl}/${roomId}/teams`, request);
  }

  assignTeam(roomId: string, request: AssignTeamRequest): Observable<void> {
    return this.http.post<void>(`${this.baseUrl}/${roomId}/teams/assign`, request);
  }

  updateSettings(roomId: string, request: UpdateRoomSettingsRequest): Observable<void> {
    return this.http.put<void>(`${this.baseUrl}/${roomId}/settings`, request);
  }

  startGame(roomId: string): Observable<unknown> {
    return this.http.post<unknown>(`${this.baseUrl}/${roomId}/start`, {});
  }
}
