import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';
import type { TickingBombState } from '../../core/models/game.models';
import type { RoomStateDto } from '../../core/models/room.models';
import { AudioService } from '../../core/services/audio.service';
import { GameApiService } from '../../core/services/game-api.service';
import { RoomStoreService } from '../../core/services/room-store.service';
import { SupabaseRealtimeService } from '../../core/services/supabase-realtime.service';
import { TickingBombComponent } from './ticking-bomb.component';

describe('TickingBombComponent', () => {
  const futureIso = new Date(Date.now() + 20_000).toISOString();

  const bombState: TickingBombState = {
    holderTeamId: 't-1',
    roundNumber: 1,
    maxRounds: 5,
    currentStreak: 2,
    streakTarget: 3,
    passesInRound: 0,
    flashDuelTargetScore: 3,
    expiresAtUtc: futureIso,
    lastEvent: 'correct_answer_streak_progress',
    teams: [
      { teamId: 't-1', lives: 3, bonusSeconds: 0, isEliminated: false },
      { teamId: 't-2', lives: 3, bonusSeconds: 0, isEliminated: false }
    ]
  };

  let roomSignal = signal<RoomStateDto | null>(null);
  let dispatchQuestionMock: ReturnType<typeof vi.fn>;
  let resolveDuelMock: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    roomSignal = signal<RoomStateDto | null>({
      id: 'r-1',
      code: '7788',
      gameMode: 'bomb',
      status: 'active',
      settingsPayload: '{}',
      statePayload: JSON.stringify(bombState),
      teams: [
        { id: 't-1', name: 'כחולים', color: '#38bdf8', score: 20 },
        { id: 't-2', name: 'ירוקים', color: '#4edea3', score: 0 }
      ],
      players: [
        { id: 'p-1', teamId: 't-1', nickname: 'עוז', avatar: '🦁', ageGroup: 'adults', isHost: true },
        { id: 'p-2', teamId: 't-2', nickname: 'נועם', avatar: '🦊', ageGroup: 'kids', isHost: false }
      ]
    });

    dispatchQuestionMock = vi.fn().mockReturnValue(
      of({
        id: 'q-action-1',
        ageGroup: 'adults',
        type: 'action',
        prompt: 'קפצו על רגל אחת 5 פעמים!',
        options: []
      })
    );

    resolveDuelMock = vi.fn().mockReturnValue(
      of({
        nextStatus: 'active',
        updatedStatePayload: JSON.stringify(bombState)
      })
    );

    await TestBed.configureTestingModule({
      imports: [TickingBombComponent],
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
          useValue: { latestQuestion: signal(null) }
        },
        {
          provide: GameApiService,
          useValue: {
            dispatchQuestion: dispatchQuestionMock,
            resolveDuel: resolveDuelMock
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
            applyLocalTransition: vi.fn()
          }
        }
      ]
    }).compileComponents();
  });

  it('should display bomb timer, streak, and dispatch action challenge', async () => {
    const fixture = TestBed.createComponent(TickingBombComponent);
    await fixture.whenStable();
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('2 / 3');
    expect(compiled.textContent).toContain('❤️❤️❤️');

    const actionBtn = Array.from(compiled.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('משימת פעולה משפחתית')
    ) as HTMLButtonElement;
    actionBtn.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(dispatchQuestionMock).toHaveBeenCalledWith('r-1', {
      playerId: 'p-1',
      preferredType: 'action'
    });
    expect(compiled.textContent).toContain('קפצו על רגל אחת 5 פעמים!');
  });

  it('should resolve flash duel after 3 fast hits', async () => {
    roomSignal.update((r) => (r ? { ...r, status: 'duel' } : r));
    const fixture = TestBed.createComponent(TickingBombComponent);
    await fixture.whenStable();
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    const hitBtn = Array.from(compiled.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('פגיעת בזק')
    ) as HTMLButtonElement;

    hitBtn.click();
    hitBtn.click();
    hitBtn.click();
    await fixture.whenStable();

    expect(resolveDuelMock).toHaveBeenCalledWith('r-1', {
      challengerId: 'p-1',
      opponentId: 'p-2',
      winnerPlayerId: 'p-1'
    });
  });
});
