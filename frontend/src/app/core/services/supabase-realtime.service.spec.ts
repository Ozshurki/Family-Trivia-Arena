import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import type { QuestionPayload, RoomRecord } from '../models/realtime.models';
import { SupabaseClientService } from './supabase-client.service';
import { SupabaseRealtimeService } from './supabase-realtime.service';

describe('SupabaseRealtimeService', () => {
  type ListenerHandler = (payload: Record<string, unknown>) => void;

  let listeners: { type: string; filter: Record<string, unknown>; handler: ListenerHandler }[];
  let subscribeHandler: ((status: string) => void) | null;
  let sendMock: ReturnType<typeof vi.fn>;
  let removeChannelMock: ReturnType<typeof vi.fn>;
  let channelMock: ReturnType<typeof vi.fn>;
  let mockChannelObj: Record<string, unknown>;

  beforeEach(() => {
    listeners = [];
    subscribeHandler = null;
    sendMock = vi.fn().mockResolvedValue('ok');
    removeChannelMock = vi.fn().mockResolvedValue('ok');

    mockChannelObj = {
      on: vi.fn((type: string, filter: Record<string, unknown>, handler: ListenerHandler) => {
        listeners.push({ type, filter, handler });
        return mockChannelObj;
      }),
      subscribe: vi.fn((cb: (status: string) => void) => {
        subscribeHandler = cb;
        cb('SUBSCRIBED');
        return mockChannelObj;
      }),
      send: sendMock
    };

    channelMock = vi.fn().mockReturnValue(mockChannelObj);

    TestBed.configureTestingModule({
      providers: [
        SupabaseRealtimeService,
        {
          provide: SupabaseClientService,
          useValue: {
            client: {
              channel: channelMock,
              removeChannel: removeChannelMock
            }
          }
        }
      ]
    });
  });

  it('should subscribe to room Postgres Changes and Broadcast channel', async () => {
    const service = TestBed.inject(SupabaseRealtimeService);

    await service.joinRoom('room-42');

    expect(channelMock).toHaveBeenCalledWith('room:room-42', {
      config: { broadcast: { self: false } }
    });
    expect(service.activeRoomId()).toBe('room-42');
    expect(service.status()).toBe('connected');

    const pgTables = listeners
      .filter((l) => l.type === 'postgres_changes')
      .map((l) => l.filter['table']);
    expect(pgTables).toEqual(['rooms', 'teams', 'players']);
    expect(listeners.some((l) => l.type === 'broadcast')).toBe(true);
  });

  it('should emit roomChanges$ and update latestQuestion on broadcast', async () => {
    const service = TestBed.inject(SupabaseRealtimeService);
    const receivedRooms: (RoomRecord | null)[] = [];
    service.roomChanges$.subscribe((change) => receivedRooms.push(change.newRecord));

    await service.joinRoom('room-42');

    const roomListener = listeners.find(
      (l) => l.type === 'postgres_changes' && l.filter['table'] === 'rooms'
    );
    roomListener?.handler({
      eventType: 'UPDATE',
      new: {
        id: 'room-42',
        code: '1234',
        game_mode: 'territories',
        status: 'active',
        settings_payload: {},
        state_payload: {},
        created_at: '2026-12-13T12:00:00Z'
      },
      old: { id: 'room-42' }
    });

    expect(receivedRooms.length).toBe(1);
    expect(receivedRooms[0]?.status).toBe('active');

    const broadcastListener = listeners.find((l) => l.type === 'broadcast');
    const question: QuestionPayload = {
      id: 'q-1',
      ageGroup: 'kids',
      type: 'emoji',
      prompt: 'איזה בעל חיים זה? 🦁',
      options: ['אריה', 'נמר', 'פיל', 'דוב']
    };
    broadcastListener?.handler({
      event: 'question_dispatched',
      payload: question
    });

    expect(service.latestQuestion()).toEqual(question);
  });

  it('should broadcast map position and clean up on leaveRoom', async () => {
    const service = TestBed.inject(SupabaseRealtimeService);
    await service.joinRoom('room-42');

    const sent = await service.broadcastMapPosition({
      playerId: 'p-1',
      teamId: 't-1',
      x: 120,
      y: 240,
      timestampUtc: '2026-12-13T12:00:00Z'
    });

    expect(sent).toBe(true);
    expect(sendMock).toHaveBeenCalledWith({
      type: 'broadcast',
      event: 'player_position',
      payload: {
        playerId: 'p-1',
        teamId: 't-1',
        x: 120,
        y: 240,
        timestampUtc: '2026-12-13T12:00:00Z'
      }
    });

    subscribeHandler?.('CLOSED');
    await service.leaveRoom();

    expect(removeChannelMock).toHaveBeenCalledOnce();
    expect(service.activeRoomId()).toBeNull();
    expect(service.status()).toBe('disconnected');
  });
});
