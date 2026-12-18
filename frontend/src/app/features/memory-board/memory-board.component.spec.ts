import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';
import type { MemoryBoardState } from '../../core/models/game.models';
import type { RoomStateDto } from '../../core/models/room.models';
import { AudioService } from '../../core/services/audio.service';
import { GameApiService } from '../../core/services/game-api.service';
import { RoomStoreService } from '../../core/services/room-store.service';
import { MemoryBoardComponent } from './memory-board.component';

describe('MemoryBoardComponent', () => {
  const initialMemoryState: MemoryBoardState = {
    gridSize: 16,
    gridColumns: 4,
    totalPairs: 8,
    matchedPairs: 0,
    cards: Array.from({ length: 16 }, (_, index) => ({
      index,
      symbol: index < 2 ? '🦁' : '🦊',
      isMatched: false,
      matchedByTeamId: null
    }))
  };

  let roomSignal = signal<RoomStateDto | null>(null);
  let flipMemoryPairMock: ReturnType<typeof vi.fn>;
  let applyLocalTransitionMock: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    roomSignal = signal<RoomStateDto | null>({
      id: 'r-mem',
      code: '5511',
      gameMode: 'memory',
      status: 'active',
      settingsPayload: '{"memoryGridSize":16}',
      statePayload: JSON.stringify(initialMemoryState),
      teams: [
        { id: 't-1', name: 'כחולים', color: '#38bdf8', score: 0 },
        { id: 't-2', name: 'ירוקים', color: '#4edea3', score: 0 }
      ],
      players: [
        { id: 'p-1', teamId: 't-1', nickname: 'עוז', avatar: '🦁', ageGroup: 'kids', isHost: true }
      ]
    });

    flipMemoryPairMock = vi.fn().mockReturnValue(
      of({
        matched: true,
        transition: {
          nextStatus: 'active',
          updatedStatePayload: JSON.stringify({
            ...initialMemoryState,
            matchedPairs: 1
          })
        }
      })
    );

    applyLocalTransitionMock = vi.fn();

    await TestBed.configureTestingModule({
      imports: [MemoryBoardComponent],
      providers: [
        provideRouter([]),
        {
          provide: AudioService,
          useValue: { playEffect: vi.fn() }
        },
        {
          provide: GameApiService,
          useValue: { flipMemoryPair: flipMemoryPairMock }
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
            applyLocalTransition: applyLocalTransitionMock
          }
        }
      ]
    }).compileComponents();
  });

  it('should render memory grid and flip two cards to check pair', async () => {
    const fixture = TestBed.createComponent(MemoryBoardComponent);
    await fixture.whenStable();
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelectorAll('[data-card-index]').length).toBe(16);

    const card0 = compiled.querySelector('[data-card-index="0"]') as HTMLButtonElement;
    const card1 = compiled.querySelector('[data-card-index="1"]') as HTMLButtonElement;
    card0.click();
    card1.click();
    await fixture.whenStable();

    expect(flipMemoryPairMock).toHaveBeenCalledWith('r-mem', {
      playerId: 'p-1',
      firstIndex: 0,
      secondIndex: 1
    });
    expect(applyLocalTransitionMock).toHaveBeenCalled();
  });
});
