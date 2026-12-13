import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { vi } from 'vitest';
import type { PlayerDto } from '../../../core/models/room.models';
import { AudioService } from '../../../core/services/audio.service';
import { GameApiService } from '../../../core/services/game-api.service';
import { LiveDuelComponent } from './live-duel.component';

describe('LiveDuelComponent', () => {
  const challenger: PlayerDto = {
    id: 'p-1',
    teamId: 't-1',
    nickname: 'אור',
    avatar: '🦁',
    ageGroup: 'kids',
    isHost: true
  };

  const opponent: PlayerDto = {
    id: 'p-2',
    teamId: 't-2',
    nickname: 'דנה',
    avatar: '🦊',
    ageGroup: 'teens',
    isHost: false
  };

  let playEffectMock: ReturnType<typeof vi.fn>;
  let resolveDuelMock: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    playEffectMock = vi.fn();
    resolveDuelMock = vi.fn().mockReturnValue(
      of({
        nextStatus: 'active',
        updatedStatePayload: '{}',
        winnerPlayerId: 'p-1'
      })
    );

    await TestBed.configureTestingModule({
      imports: [LiveDuelComponent],
      providers: [
        { provide: AudioService, useValue: { playEffect: playEffectMock } },
        { provide: GameApiService, useValue: { resolveDuel: resolveDuelMock } }
      ]
    }).compileComponents();
  });

  it('should play duel effect on init and resolve duel when participant clicks win button', async () => {
    const fixture = TestBed.createComponent(LiveDuelComponent);
    fixture.componentRef.setInput('roomId', 'r-1');
    fixture.componentRef.setInput('challenger', challenger);
    fixture.componentRef.setInput('opponent', opponent);
    fixture.componentRef.setInput('currentPlayerId', 'p-1');
    fixture.componentRef.setInput('tileIndex', 5);

    const resolved: string[] = [];
    fixture.componentInstance.duelResolved.subscribe((t) => resolved.push(t.nextStatus));

    await fixture.whenStable();
    fixture.detectChanges();

    expect(playEffectMock).toHaveBeenCalledWith('duel');
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('אור');
    expect(compiled.textContent).toContain('דנה');

    const winBtn = compiled.querySelector('button') as HTMLButtonElement;
    winBtn.click();
    await fixture.whenStable();

    expect(resolveDuelMock).toHaveBeenCalledWith('r-1', {
      challengerId: 'p-1',
      opponentId: 'p-2',
      winnerPlayerId: 'p-1'
    });
    expect(resolved).toEqual(['active']);
  });
});
