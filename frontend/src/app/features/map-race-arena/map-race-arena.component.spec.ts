import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Subject, of } from 'rxjs';
import { vi } from 'vitest';
import type { MapRaceState } from '../../core/models/game.models';
import type { MapRacePositionPayload } from '../../core/models/realtime.models';
import type { RoomStateDto } from '../../core/models/room.models';
import { AudioService } from '../../core/services/audio.service';
import { GameApiService } from '../../core/services/game-api.service';
import { RoomStoreService } from '../../core/services/room-store.service';
import { SupabaseRealtimeService } from '../../core/services/supabase-realtime.service';
import { MapRaceArenaComponent } from './map-race-arena.component';

describe('MapRaceArenaComponent', () => {
  const futureIso = new Date(Date.now() + 20_000).toISOString();

  const initialMapState: MapRaceState = {
    enableAgeCaptureChallenges: false,
    finalShowdownUnlocked: false,
    pendingChampionTeamId: null,
    championDuelChallengerId: null,
    championDuelOpponentId: null,
    lastEvent: 'map_race_started',
    players: [
      {
        playerId: 'p-1',
        teamId: 't-1',
        x: 12,
        y: 35,
        frozenUntilUtc: null,
        slowedUntilUtc: null,
        reversedUntilUtc: null,
        speedBoostUntilUtc: null,
        shieldUntilUtc: null,
        abilityCooldownUntilUtc: null
      },
      {
        playerId: 'p-2',
        teamId: 't-1',
        x: 12,
        y: 65,
        frozenUntilUtc: futureIso,
        slowedUntilUtc: null,
        reversedUntilUtc: null,
        speedBoostUntilUtc: null,
        shieldUntilUtc: null,
        abilityCooldownUntilUtc: null
      },
      {
        playerId: 'p-3',
        teamId: 't-2',
        x: 88,
        y: 35,
        frozenUntilUtc: null,
        slowedUntilUtc: null,
        reversedUntilUtc: null,
        speedBoostUntilUtc: null,
        shieldUntilUtc: null,
        abilityCooldownUntilUtc: null
      },
      {
        playerId: 'p-4',
        teamId: 't-2',
        x: 88,
        y: 65,
        frozenUntilUtc: null,
        slowedUntilUtc: null,
        reversedUntilUtc: null,
        speedBoostUntilUtc: null,
        shieldUntilUtc: null,
        abilityCooldownUntilUtc: null
      }
    ],
    points: [
      {
        id: 't0_lock',
        ownerTeamId: 't-1',
        x: 42,
        y: 50,
        isDoubleLock: true,
        isFinalShowdown: false,
        isActive: true,
        isCaptured: false,
        challengeCompleted: false,
        pendingChallengePlayerId: null,
        relocationCount: 0,
        expiresAtUtc: futureIso
      }
    ],
    traps: []
  };

  let roomSignal = signal<RoomStateDto | null>(null);
  let updatePositionMock: ReturnType<typeof vi.fn>;
  let useAbilityMock: ReturnType<typeof vi.fn>;
  let resolveChampionDuelMock: ReturnType<typeof vi.fn>;
  let broadcastMapPositionMock: ReturnType<typeof vi.fn>;
  let applyLocalTransitionMock: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    roomSignal = signal<RoomStateDto | null>({
      id: 'r-1',
      code: '2244',
      gameMode: 'map_race',
      status: 'active',
      settingsPayload: '{}',
      statePayload: JSON.stringify(initialMapState),
      teams: [
        { id: 't-1', name: 'כחולים', color: '#38bdf8', score: 25 },
        { id: 't-2', name: 'אדומים', color: '#f97316', score: 0 }
      ],
      players: [
        { id: 'p-1', teamId: 't-1', nickname: 'עוז', avatar: '🦁', ageGroup: 'adults', isHost: true },
        { id: 'p-2', teamId: 't-1', nickname: 'מאיה', avatar: '🐼', ageGroup: 'kids', isHost: false },
        { id: 'p-3', teamId: 't-2', nickname: 'נועם', avatar: '🦊', ageGroup: 'teens', isHost: false },
        { id: 'p-4', teamId: 't-2', nickname: 'דני', avatar: '🐯', ageGroup: 'kids', isHost: false }
      ]
    });

    updatePositionMock = vi.fn().mockReturnValue(
      of({
        accepted: true,
        nextStatus: 'active',
        updatedStatePayload: JSON.stringify(initialMapState)
      })
    );

    useAbilityMock = vi.fn().mockReturnValue(
      of({
        accepted: true,
        nextStatus: 'active',
        updatedStatePayload: JSON.stringify(initialMapState)
      })
    );

    resolveChampionDuelMock = vi.fn().mockReturnValue(
      of({
        nextStatus: 'finished',
        updatedStatePayload: JSON.stringify(initialMapState),
        winnerPlayerId: 'p-1'
      })
    );

    broadcastMapPositionMock = vi.fn().mockResolvedValue(true);
    applyLocalTransitionMock = vi.fn();

    await TestBed.configureTestingModule({
      imports: [MapRaceArenaComponent],
      providers: [
        provideRouter([]),
        {
          provide: AudioService,
          useValue: {
            isSpeaking: signal(false),
            playEffect: vi.fn(),
            speakQuestion: vi.fn(),
            stopSpeaking: vi.fn()
          }
        },
        {
          provide: SupabaseRealtimeService,
          useValue: {
            latestQuestion: signal(null),
            mapPositions$: new Subject<MapRacePositionPayload>().asObservable(),
            broadcastMapPosition: broadcastMapPositionMock
          }
        },
        {
          provide: GameApiService,
          useValue: {
            updatePosition: updatePositionMock,
            useAbility: useAbilityMock,
            resolveChampionDuel: resolveChampionDuelMock,
            dispatchQuestion: vi.fn()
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
            applyLocalTransition: applyLocalTransitionMock
          }
        }
      ]
    }).compileComponents();
  });

  it('should display Double Lock, Rescue Touch, and move using D-Pad', async () => {
    const fixture = TestBed.createComponent(MapRaceArenaComponent);
    await fixture.whenStable();
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('Double Lock');
    expect(compiled.textContent).toContain('Rescue Touch!');

    const rightBtn = compiled.querySelector('button[aria-label="זוז ימינה"]') as HTMLButtonElement;
    rightBtn.click();
    await fixture.whenStable();

    expect(broadcastMapPositionMock).toHaveBeenCalled();
    expect(updatePositionMock).toHaveBeenCalledWith(
      'r-1',
      expect.objectContaining({ playerId: 'p-1', x: 18, y: 35 })
    );
  });

  it('should cast targeted Freeze ability on clicked opponent player', async () => {
    const fixture = TestBed.createComponent(MapRaceArenaComponent);
    await fixture.whenStable();
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    const freezeBtn = compiled.querySelector('button[aria-label="הקפאה"]') as HTMLButtonElement;
    freezeBtn.click();
    fixture.detectChanges();

    const enemyMapBtn = compiled.querySelector('button[aria-label="נועם יריב"]') as HTMLButtonElement;
    enemyMapBtn.click();
    await fixture.whenStable();

    expect(useAbilityMock).toHaveBeenCalledWith('r-1', {
      sourcePlayerId: 'p-1',
      targetPlayerId: 'p-3',
      abilityType: 'Freeze'
    });
  });

  it('should resolve Champion Intra-Team Duel after 5 taps', async () => {
    roomSignal.set({
      ...roomSignal()!,
      status: 'champion_duel',
      statePayload: JSON.stringify({
        ...initialMapState,
        pendingChampionTeamId: 't-1',
        championDuelChallengerId: 'p-1',
        championDuelOpponentId: 'p-2'
      })
    });

    const fixture = TestBed.createComponent(MapRaceArenaComponent);
    await fixture.whenStable();
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('Champion Intra-Team Duel');

    const tapBtn = Array.from(compiled.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('הכתר אלוף')
    ) as HTMLButtonElement;

    for (let i = 0; i < 5; i++) {
      tapBtn.click();
      await fixture.whenStable();
    }

    expect(resolveChampionDuelMock).toHaveBeenCalledWith('r-1', { winnerPlayerId: 'p-1' });
    expect(applyLocalTransitionMock).toHaveBeenCalled();
  });
});
