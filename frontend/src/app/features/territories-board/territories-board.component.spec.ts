import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';
import type { TerritoriesBoardState } from '../../core/models/game.models';
import type { RoomStateDto } from '../../core/models/room.models';
import { AudioService } from '../../core/services/audio.service';
import { GameApiService } from '../../core/services/game-api.service';
import { RoomStoreService } from '../../core/services/room-store.service';
import { SupabaseRealtimeService } from '../../core/services/supabase-realtime.service';
import { TerritoriesBoardComponent } from './territories-board.component';

describe('TerritoriesBoardComponent', () => {
  const futureIso = new Date(Date.now() + 60_000).toISOString();

  const boardState: TerritoriesBoardState = {
    gridColumns: 4,
    turnNumber: 3,
    pendingDuelTileIndex: 5,
    pendingChallengerId: 'p-1',
    pendingOpponentId: 'p-2',
    tiles: Array.from({ length: 16 }, (_, index) => ({
      index,
      ownerTeamId: index === 0 ? 't-1' : index === 15 ? 't-2' : null,
      isBonus: index === 5,
      shieldUntilUtc: index === 0 ? futureIso : null
    }))
  };

  let roomSignal = signal<RoomStateDto | null>(null);
  let dispatchQuestionMock: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    roomSignal = signal<RoomStateDto | null>({
      id: 'r-1',
      code: '1122',
      gameMode: 'territories',
      status: 'active',
      settingsPayload: '{}',
      statePayload: JSON.stringify(boardState),
      teams: [
        { id: 't-1', name: 'כחולים', color: '#38bdf8', score: 10 },
        { id: 't-2', name: 'ירוקים', color: '#4edea3', score: 10 }
      ],
      players: [
        { id: 'p-1', teamId: 't-1', nickname: 'עוז', avatar: '🦁', ageGroup: 'adults', isHost: true },
        { id: 'p-2', teamId: 't-2', nickname: 'נועם', avatar: '🦊', ageGroup: 'kids', isHost: false }
      ]
    });

    dispatchQuestionMock = vi.fn().mockReturnValue(
      of({
        id: 'q-1',
        ageGroup: 'adults',
        type: 'text',
        prompt: 'מהי בירת ישראל?',
        options: ['ירושלים', 'תל אביב']
      })
    );

    await TestBed.configureTestingModule({
      imports: [TerritoriesBoardComponent],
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
          useValue: { dispatchQuestion: dispatchQuestionMock }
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

  it('should render 16 tiles with bonus and shield indicators and draw a question', async () => {
    const fixture = TestBed.createComponent(TerritoriesBoardComponent);
    await fixture.whenStable();
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    const tiles = compiled.querySelectorAll('[data-tile-index]');
    expect(tiles.length).toBe(16);
    expect(compiled.querySelector('[aria-label="משבצת בונוס"]')).toBeTruthy();
    expect(compiled.querySelector('[aria-label="מגן זמני"]')).toBeTruthy();

    const drawBtn = Array.from(compiled.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('שלוף שאלה')
    ) as HTMLButtonElement;
    drawBtn.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(dispatchQuestionMock).toHaveBeenCalledWith('r-1', { playerId: 'p-1' });
    expect(compiled.textContent).toContain('מהי בירת ישראל?');
  });

  it('should switch to LiveDuelComponent when room status becomes duel', async () => {
    const fixture = TestBed.createComponent(TerritoriesBoardComponent);
    await fixture.whenStable();

    roomSignal.update((r) => (r ? { ...r, status: 'duel' } : r));
    fixture.detectChanges();
    await fixture.whenStable();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('app-live-duel')).toBeTruthy();
  });
});
