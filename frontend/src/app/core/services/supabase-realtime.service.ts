import { Injectable, OnDestroy, inject, signal } from '@angular/core';
import type { RealtimeChannel, RealtimePostgresChangesPayload } from '@supabase/supabase-js';
import { Subject } from 'rxjs';
import type {
  MapRacePositionPayload,
  PlayerRecord,
  PostgresTableChange,
  QuestionPayload,
  RealtimeConnectionStatus,
  RoomBroadcastEvent,
  RoomRecord,
  TeamRecord
} from '../models/realtime.models';
import { SupabaseClientService } from './supabase-client.service';

/**
 * Manages a room's Supabase Realtime channel combining:
 * - Postgres Changes (rooms, teams, players) for authoritative lobby & game state sync.
 * - Realtime Broadcast (room:<roomId>) for low-latency events such as questions & map_race positions.
 */
@Injectable({ providedIn: 'root' })
export class SupabaseRealtimeService implements OnDestroy {
  private readonly supabase = inject(SupabaseClientService).client;
  private activeChannel: RealtimeChannel | null = null;

  private readonly statusState = signal<RealtimeConnectionStatus>('disconnected');
  private readonly activeRoomIdState = signal<string | null>(null);
  private readonly latestQuestionState = signal<QuestionPayload | null>(null);

  readonly status = this.statusState.asReadonly();
  readonly activeRoomId = this.activeRoomIdState.asReadonly();
  readonly latestQuestion = this.latestQuestionState.asReadonly();

  private readonly roomChangesSubject = new Subject<PostgresTableChange<RoomRecord>>();
  private readonly teamChangesSubject = new Subject<PostgresTableChange<TeamRecord>>();
  private readonly playerChangesSubject = new Subject<PostgresTableChange<PlayerRecord>>();
  private readonly broadcastEventsSubject = new Subject<RoomBroadcastEvent>();
  private readonly mapPositionSubject = new Subject<MapRacePositionPayload>();

  readonly roomChanges$ = this.roomChangesSubject.asObservable();
  readonly teamChanges$ = this.teamChangesSubject.asObservable();
  readonly playerChanges$ = this.playerChangesSubject.asObservable();
  readonly broadcastEvents$ = this.broadcastEventsSubject.asObservable();
  readonly mapPositions$ = this.mapPositionSubject.asObservable();

  async joinRoom(roomId: string): Promise<void> {
    if (this.activeRoomIdState() === roomId && this.activeChannel) {
      return;
    }

    await this.leaveRoom();

    this.activeRoomIdState.set(roomId);
    this.statusState.set('connecting');

    const channel = this.supabase.channel(`room:${roomId}`, {
      config: {
        broadcast: { self: false }
      }
    });

    channel
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'rooms', filter: `id=eq.${roomId}` },
        (payload) => this.handlePostgresChange(payload, this.roomChangesSubject)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'teams', filter: `room_id=eq.${roomId}` },
        (payload) => this.handlePostgresChange(payload, this.teamChangesSubject)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'players', filter: `room_id=eq.${roomId}` },
        (payload) => this.handlePostgresChange(payload, this.playerChangesSubject)
      )
      .on('broadcast', { event: '*' }, (message) => {
        const eventName = typeof message['event'] === 'string' ? message['event'] : 'unknown';
        const payload = (message['payload'] ?? {}) as Record<string, unknown>;

        if (eventName === 'question_dispatched') {
          this.latestQuestionState.set(payload as unknown as QuestionPayload);
        } else if (eventName === 'player_position') {
          this.mapPositionSubject.next(payload as unknown as MapRacePositionPayload);
        }

        this.broadcastEventsSubject.next({
          eventName,
          payload,
          receivedAt: Date.now()
        });
      });

    this.activeChannel = channel;

    channel.subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        this.statusState.set('connected');
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        this.statusState.set('error');
      } else if (status === 'CLOSED') {
        this.statusState.set('disconnected');
      }
    });
  }

  async sendBroadcast<TPayload extends Record<string, unknown>>(
    eventName: string,
    payload: TPayload
  ): Promise<boolean> {
    if (!this.activeChannel) {
      return false;
    }

    const result = await this.activeChannel.send({
      type: 'broadcast',
      event: eventName,
      payload
    });

    return result === 'ok';
  }

  async broadcastMapPosition(position: MapRacePositionPayload): Promise<boolean> {
    return this.sendBroadcast('player_position', { ...position });
  }

  clearLatestQuestion(): void {
    this.latestQuestionState.set(null);
  }

  async leaveRoom(): Promise<void> {
    if (this.activeChannel) {
      await this.supabase.removeChannel(this.activeChannel);
      this.activeChannel = null;
    }

    this.activeRoomIdState.set(null);
    this.latestQuestionState.set(null);
    this.statusState.set('disconnected');
  }

  ngOnDestroy(): void {
    void this.leaveRoom();
    this.roomChangesSubject.complete();
    this.teamChangesSubject.complete();
    this.playerChangesSubject.complete();
    this.broadcastEventsSubject.complete();
    this.mapPositionSubject.complete();
  }

  private handlePostgresChange<TRecord>(
    payload: RealtimePostgresChangesPayload<{ [key: string]: any }>,
    subject: Subject<PostgresTableChange<TRecord>>
  ): void {
    const newRecord =
      payload.new && Object.keys(payload.new).length > 0 ? (payload.new as TRecord) : null;
    const oldRecord =
      payload.old && Object.keys(payload.old).length > 0 ? (payload.old as Partial<TRecord>) : null;

    subject.next({
      eventType: payload.eventType,
      newRecord,
      oldRecord
    });
  }
}
