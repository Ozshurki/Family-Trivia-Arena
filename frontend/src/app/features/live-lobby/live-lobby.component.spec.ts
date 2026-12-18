import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { vi } from 'vitest';
import type { RoomStateDto } from '../../core/models/room.models';
import { AudioService } from '../../core/services/audio.service';
import { RoomStoreService } from '../../core/services/room-store.service';
import { SupabaseAuthService } from '../../core/services/supabase-auth.service';
import { SupabaseRealtimeService } from '../../core/services/supabase-realtime.service';
import { LiveLobbyComponent } from './live-lobby.component';

describe('LiveLobbyComponent', () => {
  const sampleRoom: RoomStateDto = {
    id: 'room-55',
    code: '5678',
    gameMode: 'map_race',
    status: 'lobby',
    settingsPayload: '{"enable_age_capture_challenges":false}',
    statePayload: '{}',
    teams: [
      { id: 't-1', name: 'כחולים', color: '#38bdf8', score: 0 },
      { id: 't-2', name: 'ירוקים', color: '#4edea3', score: 0 }
    ],
    players: [
      { id: 'p-1', teamId: 't-1', nickname: 'עוז', avatar: '🦁', ageGroup: 'adults', isHost: true },
      { id: 'p-2', teamId: 't-2', nickname: 'נועם', avatar: '🦊', ageGroup: 'kids', isHost: false }
    ]
  };

  let loadRoomMock: ReturnType<typeof vi.fn>;
  let updateAgeMock: ReturnType<typeof vi.fn>;
  let startGameMock: ReturnType<typeof vi.fn>;
  let navigateMock: ReturnType<typeof vi.fn>;
  let roomSignal = signal<RoomStateDto | null>(sampleRoom);

  beforeEach(async () => {
    roomSignal = signal<RoomStateDto | null>(sampleRoom);
    loadRoomMock = vi.fn().mockResolvedValue(sampleRoom);
    updateAgeMock = vi.fn().mockResolvedValue(true);
    startGameMock = vi.fn().mockResolvedValue(true);
    navigateMock = vi.fn().mockResolvedValue(true);

    await TestBed.configureTestingModule({
      imports: [LiveLobbyComponent],
      providers: [
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { paramMap: { get: () => 'room-55' } }
          }
        },
        {
          provide: Router,
          useValue: { navigate: navigateMock }
        },
        {
          provide: AudioService,
          useValue: {
            isMuted: signal(false),
            toggleMute: vi.fn(),
            playEffect: vi.fn()
          }
        },
        {
          provide: SupabaseRealtimeService,
          useValue: {
            status: signal('connected')
          }
        },
        {
          provide: SupabaseAuthService,
          useValue: {
            ensureAnonymousSession: vi.fn().mockResolvedValue({ user: { id: 'anon-uid-1' } })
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
            isHost: () => true,
            enableAgeCaptureChallenges: () => false,
            roomDeleted: () => false,
            error: () => null,
            deleteRoom: vi.fn().mockResolvedValue(true),
            loadRoom: loadRoomMock,
            createTeam: vi.fn(),
            assignPlayerToTeam: vi.fn(),
            updateAgeCaptureChallenges: updateAgeMock,
            startGame: startGameMock,
            leaveRoom: vi.fn()
          }
        }
      ]
    }).compileComponents();
  });

  it('should load room and display code, teams, and map_race age toggle for host', async () => {
    const fixture = TestBed.createComponent(LiveLobbyComponent);
    await fixture.whenStable();
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(loadRoomMock).toHaveBeenCalledWith('room-55');
    expect(compiled.textContent).toContain('5678');
    expect(compiled.textContent).toContain('כחולים');
    expect(compiled.textContent).toContain('אתגרי גיל בכיבוש נקודה');

    const startBtn = Array.from(compiled.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('התחל משחק!')
    ) as HTMLButtonElement;
    expect(startBtn).toBeTruthy();
    expect(startBtn.disabled).toBe(false);

    startBtn.click();
    await fixture.whenStable();
    expect(startGameMock).toHaveBeenCalledWith('room-55');
  });

  it('should navigate to /play/:roomId when room status becomes active', async () => {
    const fixture = TestBed.createComponent(LiveLobbyComponent);
    await fixture.whenStable();

    roomSignal.set({ ...sampleRoom, status: 'active' });
    fixture.detectChanges();
    await fixture.whenStable();

    expect(navigateMock).toHaveBeenCalledWith(['/play', 'room-55']);
  });
});
