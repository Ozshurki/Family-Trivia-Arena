import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';
import type { ScavengerHuntState } from '../../core/models/game.models';
import type { RoomStateDto } from '../../core/models/room.models';
import { AudioService } from '../../core/services/audio.service';
import { GameApiService } from '../../core/services/game-api.service';
import { RoomStoreService } from '../../core/services/room-store.service';
import { ScavengerHuntComponent } from './scavenger-hunt.component';

describe('ScavengerHuntComponent', () => {
  const initialState: ScavengerHuntState = {
    currentRound: 1,
    targetScore: 5,
    currentPrompt: 'הביאו כפית מהמטבח! 🥄',
    lastClaimedByTeamId: null,
    lastClaimedByNickname: null
  };

  let roomSignal = signal<RoomStateDto | null>(null);
  let claimMock: ReturnType<typeof vi.fn>;
  let applyLocalTransitionMock: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    roomSignal = signal<RoomStateDto | null>({
      id: 'r-scav',
      code: '8822',
      gameMode: 'scavenger',
      status: 'active',
      settingsPayload: '{}',
      statePayload: JSON.stringify(initialState),
      teams: [
        { id: 't-1', name: 'כחולים', color: '#38bdf8', score: 0 },
        { id: 't-2', name: 'ירוקים', color: '#4edea3', score: 0 }
      ],
      players: [
        { id: 'p-1', teamId: 't-1', nickname: 'עוז', avatar: '🦁', ageGroup: 'kids', isHost: true }
      ]
    });

    claimMock = vi.fn().mockReturnValue(
      of({
        nextStatus: 'active',
        updatedStatePayload: JSON.stringify({
          ...initialState,
          currentRound: 2,
          currentPrompt: 'מצאו מפתח! 🔑',
          lastClaimedByTeamId: 't-1',
          lastClaimedByNickname: 'עוז'
        })
      })
    );

    applyLocalTransitionMock = vi.fn();

    await TestBed.configureTestingModule({
      imports: [ScavengerHuntComponent],
      providers: [
        provideRouter([]),
        {
          provide: AudioService,
          useValue: { playEffect: vi.fn() }
        },
        {
          provide: GameApiService,
          useValue: { claimScavengerItem: claimMock }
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

  it('should display item prompt and claim item on button click', async () => {
    const fixture = TestBed.createComponent(ScavengerHuntComponent);
    await fixture.whenStable();
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('הביאו כפית מהמטבח!');

    const btn = Array.from(compiled.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('מצאנו!')
    ) as HTMLButtonElement;
    btn.click();
    await fixture.whenStable();

    expect(claimMock).toHaveBeenCalledWith('r-scav', { playerId: 'p-1' });
    expect(applyLocalTransitionMock).toHaveBeenCalled();
  });
});
