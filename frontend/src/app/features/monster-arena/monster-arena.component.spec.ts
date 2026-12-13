import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';
import type { MonsterBattleState } from '../../core/models/game.models';
import type { RoomStateDto } from '../../core/models/room.models';
import { AudioService } from '../../core/services/audio.service';
import { GameApiService } from '../../core/services/game-api.service';
import { RoomStoreService } from '../../core/services/room-store.service';
import { SupabaseRealtimeService } from '../../core/services/supabase-realtime.service';
import { MonsterArenaComponent } from './monster-arena.component';

describe('MonsterArenaComponent', () => {
  const initialMonsterState: MonsterBattleState = {
    turnNumber: 1,
    successfulTurns: 0,
    duelTurnInterval: 4,
    lowHpDuelTriggered: false,
    pendingChallengerId: null,
    pendingOpponentId: null,
    lastEvent: 'monster_battle_started',
    monsters: [
      {
        teamId: 't-1',
        monsterName: 'דרקון האש',
        ability: 0,
        hp: 100,
        maxHp: 100,
        shield: 15,
        abilityCharge: 1,
        abilityThreshold: 3,
        damageMultiplier: 1,
        correctStreak: 1,
        isDefeated: false
      },
      {
        teamId: 't-2',
        monsterName: 'צב הברזל',
        ability: 1,
        hp: 80,
        maxHp: 100,
        shield: 0,
        abilityCharge: 0,
        abilityThreshold: 3,
        damageMultiplier: 1,
        correctStreak: 0,
        isDefeated: false
      }
    ]
  };

  let roomSignal = signal<RoomStateDto | null>(null);
  let dispatchQuestionMock: ReturnType<typeof vi.fn>;
  let resolveDuelMock: ReturnType<typeof vi.fn>;
  let applyLocalTransitionMock: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    roomSignal = signal<RoomStateDto | null>({
      id: 'r-1',
      code: '4455',
      gameMode: 'monsters',
      status: 'active',
      settingsPayload: '{}',
      statePayload: JSON.stringify(initialMonsterState),
      teams: [
        { id: 't-1', name: 'הדרקונים', color: '#f97316', score: 10 },
        { id: 't-2', name: 'המגינים', color: '#38bdf8', score: 0 }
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
        prompt: 'איזה כוכב לכת קרוב לשמש?',
        options: ['חמה', 'צדק', 'שבתאי', 'נפטון']
      })
    );

    resolveDuelMock = vi.fn().mockReturnValue(
      of({
        nextStatus: 'active',
        updatedStatePayload: JSON.stringify({
          ...initialMonsterState,
          lastEvent: 'duel_damage_multiplier_granted'
        })
      })
    );

    applyLocalTransitionMock = vi.fn();

    await TestBed.configureTestingModule({
      imports: [MonsterArenaComponent],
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
            applyLocalTransition: applyLocalTransitionMock
          }
        }
      ]
    }).compileComponents();
  });

  it('should render monster HP, shields, abilities and potion picker', async () => {
    const fixture = TestBed.createComponent(MonsterArenaComponent);
    await fixture.whenStable();
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('דרקון האש');
    expect(compiled.textContent).toContain('צב הברזל');
    expect(compiled.textContent).toContain('100 / 100');
    expect(compiled.textContent).toContain('80 / 100');
    expect(compiled.textContent).toContain('שיקוי התקפה');
    expect(compiled.textContent).toContain('שיקוי מגן');
    expect(compiled.textContent).toContain('שיקוי ריפוי');

    const shieldBtn = Array.from(compiled.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('שיקוי מגן')
    );
    shieldBtn?.click();
    fixture.detectChanges();
    expect(compiled.textContent).toContain('+15 מגן למפלצת שלנו');
  });

  it('should dispatch question when clicking draw question button', async () => {
    const fixture = TestBed.createComponent(MonsterArenaComponent);
    await fixture.whenStable();
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    const drawBtn = Array.from(compiled.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('שלוף שאלה')
    );
    drawBtn?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(dispatchQuestionMock).toHaveBeenCalledWith('r-1', { playerId: 'p-1' });
    expect(compiled.textContent).toContain('איזה כוכב לכת קרוב לשמש?');
  });

  it('should resolve memory/agility duel when sequence is completed', async () => {
    roomSignal.set({
      ...roomSignal()!,
      status: 'duel',
      statePayload: JSON.stringify({
        ...initialMonsterState,
        pendingChallengerId: 'p-1',
        pendingOpponentId: 'p-2',
        lastEvent: 'memory_agility_duel_triggered'
      })
    });

    const fixture = TestBed.createComponent(MonsterArenaComponent);
    await fixture.whenStable();
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('דו-קרב זיכרון וזריזות');

    const tapByLabel = async (label: string) => {
      const btn = Array.from(compiled.querySelectorAll('button')).find((b) =>
        b.textContent?.includes(label)
      );
      btn?.click();
      await fixture.whenStable();
      fixture.detectChanges();
    };

    await tapByLabel('אש');
    await tapByLabel('ברק');
    await tapByLabel('מגן');

    expect(resolveDuelMock).toHaveBeenCalledWith('r-1', {
      challengerId: 'p-1',
      opponentId: 'p-2',
      winnerPlayerId: 'p-1'
    });
    expect(applyLocalTransitionMock).toHaveBeenCalled();
  });
});
