import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { Subject, of } from 'rxjs';
import { vi } from 'vitest';
import type { MapRacePositionPayload, RealtimeConnectionStatus } from '../../core/models/realtime.models';
import type { RoomStateDto } from '../../core/models/room.models';
import { AudioService } from '../../core/services/audio.service';
import { GameApiService } from '../../core/services/game-api.service';
import { RoomStoreService } from '../../core/services/room-store.service';
import { SupabaseRealtimeService } from '../../core/services/supabase-realtime.service';
import { GameArenaShellComponent } from './game-arena-shell.component';

describe('GameArenaShellComponent E2E', () => {
  let roomSignal = signal<RoomStateDto | null>(null);
  let realtimeStatusSignal = signal<RealtimeConnectionStatus>('connected');
  let loadRoomMock: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    roomSignal = signal<RoomStateDto | null>({
      id: 'r-e2e',
      code: '9090',
      gameMode: 'territories',
      status: 'active',
      settingsPayload: '{}',
      statePayload: JSON.stringify({
        gridColumns: 4,
        tiles: [],
        turnNumber: 1,
        pendingDuelTileIndex: null,
        pendingChallengerId: null,
        pendingOpponentId: null
      }),
      teams: [
        { id: 't-1', name: 'כחולים', color: '#38bdf8', score: 0 },
        { id: 't-2', name: 'ירוקים', color: '#4edea3', score: 0 }
      ],
      players: [
        { id: 'p-1', teamId: 't-1', nickname: 'עוז', avatar: '🦁', ageGroup: 'adults', isHost: true },
        { id: 'p-2', teamId: 't-2', nickname: 'נועם', avatar: '🦊', ageGroup: 'kids', isHost: false }
      ]
    });

    realtimeStatusSignal = signal<RealtimeConnectionStatus>('connected');
    loadRoomMock = vi.fn().mockImplementation(async () => {
      realtimeStatusSignal.set('connected');
      return roomSignal();
    });

    await TestBed.configureTestingModule({
      imports: [GameArenaShellComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { paramMap: convertToParamMap({ roomId: 'r-e2e' }) }
          }
        },
        {
          provide: AudioService,
          useValue: {
            isMuted: signal(false),
            isSpeaking: signal(false),
            toggleMute: vi.fn(),
            playEffect: vi.fn(),
            speakQuestion: vi.fn(),
            stopSpeaking: vi.fn()
          }
        },
        {
          provide: SupabaseRealtimeService,
          useValue: {
            status: realtimeStatusSignal.asReadonly(),
            latestQuestion: signal(null),
            mapPositions$: new Subject<MapRacePositionPayload>().asObservable(),
            broadcastMapPosition: vi.fn().mockResolvedValue(true)
          }
        },
        {
          provide: GameApiService,
          useValue: {
            dispatchQuestion: vi.fn().mockReturnValue(of(null)),
            resolveDuel: vi.fn().mockReturnValue(of(null)),
            updatePosition: vi.fn().mockReturnValue(of(null)),
            useAbility: vi.fn().mockReturnValue(of(null)),
            resolveChampionDuel: vi.fn().mockReturnValue(of(null))
          }
        },
        {
          provide: RoomStoreService,
          useValue: {
            room: roomSignal.asReadonly(),
            teams: () => roomSignal()?.teams ?? [],
            players: () => roomSignal()?.players ?? [],
            currentPlayerId: () => 'p-1',
            currentPlayer: () => roomSignal()?.players[0] ?? null,
            isLoading: () => false,
            loadRoom: loadRoomMock,
            applyLocalTransition: vi.fn()
          }
        }
      ]
    }).compileComponents();
  });

  it('should render all 4 game mode arenas inside the shell', async () => {
    const fixture = TestBed.createComponent(GameArenaShellComponent);
    await fixture.whenStable();
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).querySelector('app-territories-board')).not.toBeNull();

    roomSignal.set({ ...roomSignal()!, gameMode: 'bomb', statePayload: '{}' });
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('app-ticking-bomb')).not.toBeNull();

    roomSignal.set({ ...roomSignal()!, gameMode: 'monsters', statePayload: '{}' });
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('app-monster-arena')).not.toBeNull();

    roomSignal.set({ ...roomSignal()!, gameMode: 'map_race', statePayload: '{}' });
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('app-map-race-arena')).not.toBeNull();
  });

  it('should show reconnect banner on disconnect and restore connection on click', async () => {
    const fixture = TestBed.createComponent(GameArenaShellComponent);
    await fixture.whenStable();
    fixture.detectChanges();

    realtimeStatusSignal.set('disconnected');
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('החיבור לחדר נותק זמנית');

    const reconnectBtn = Array.from(compiled.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('התחבר מחדש')
    ) as HTMLButtonElement;
    reconnectBtn.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(loadRoomMock).toHaveBeenCalledWith('r-e2e');
    expect(compiled.textContent).toContain('מחובר');
  });
});
