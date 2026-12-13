import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { AudioService } from '../../core/services/audio.service';
import { RoomApiService } from '../../core/services/room-api.service';
import { RoomStoreService } from '../../core/services/room-store.service';
import { SupabaseAuthService } from '../../core/services/supabase-auth.service';
import { QuickJoinComponent } from './quick-join.component';

describe('QuickJoinComponent', () => {
  let unlockAudioMock: ReturnType<typeof vi.fn>;
  let ensureSessionMock: ReturnType<typeof vi.fn>;
  let joinRoomMock: ReturnType<typeof vi.fn>;
  let createRoomMock: ReturnType<typeof vi.fn>;
  let setPlayerIdMock: ReturnType<typeof vi.fn>;
  let navigateMock: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    unlockAudioMock = vi.fn().mockResolvedValue(true);
    ensureSessionMock = vi.fn().mockResolvedValue({ user: { id: 'anon-uid-1' } });
    joinRoomMock = vi.fn().mockReturnValue(
      of({
        roomId: 'room-100',
        playerId: 'player-100',
        gameMode: 'territories',
        status: 'lobby'
      })
    );
    createRoomMock = vi.fn().mockReturnValue(
      of({
        roomId: 'room-200',
        code: '9988',
        hostPlayerId: 'player-host-1',
        gameMode: 'map_race',
        status: 'lobby'
      })
    );
    setPlayerIdMock = vi.fn();
    navigateMock = vi.fn().mockResolvedValue(true);

    await TestBed.configureTestingModule({
      imports: [QuickJoinComponent],
      providers: [
        {
          provide: AudioService,
          useValue: {
            unlockAudio: unlockAudioMock,
            playEffect: vi.fn()
          }
        },
        {
          provide: SupabaseAuthService,
          useValue: {
            ensureAnonymousSession: ensureSessionMock,
            error: () => null
          }
        },
        {
          provide: RoomApiService,
          useValue: {
            joinRoom: joinRoomMock,
            createRoom: createRoomMock
          }
        },
        {
          provide: RoomStoreService,
          useValue: {
            setCurrentPlayerId: setPlayerIdMock
          }
        },
        {
          provide: Router,
          useValue: {
            navigate: navigateMock
          }
        }
      ]
    }).compileComponents();
  });

  it('should render join form and unlock audio + join room on submit', async () => {
    const fixture = TestBed.createComponent(QuickJoinComponent);
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;

    const codeInput = compiled.querySelector('#roomCodeInput') as HTMLInputElement;
    const nicknameInput = compiled.querySelector('#nicknameInput') as HTMLInputElement;
    expect(codeInput).toBeTruthy();
    expect(nicknameInput).toBeTruthy();

    codeInput.value = '1234';
    codeInput.dispatchEvent(new Event('input'));
    nicknameInput.value = 'דנה';
    nicknameInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const submitBtn = compiled.querySelector('footer button') as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(false);
    submitBtn.click();
    await fixture.whenStable();

    expect(unlockAudioMock).toHaveBeenCalledOnce();
    expect(ensureSessionMock).toHaveBeenCalledOnce();
    expect(joinRoomMock).toHaveBeenCalledWith({
      code: '1234',
      nickname: 'דנה',
      avatar: '🦁',
      ageGroup: 'kids',
      authUserId: 'anon-uid-1'
    });
    expect(setPlayerIdMock).toHaveBeenCalledWith('player-100');
    expect(navigateMock).toHaveBeenCalledWith(['/lobby', 'room-100']);
  });

  it('should switch to create tab and show map_race age capture toggle', async () => {
    const fixture = TestBed.createComponent(QuickJoinComponent);
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;

    const createTabBtn = Array.from(compiled.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('פתיחת חדר חדש')
    );
    createTabBtn?.click();
    fixture.detectChanges();

    const mapRaceBtn = Array.from(compiled.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('מרוץ המפה 2v2')
    );
    mapRaceBtn?.click();
    fixture.detectChanges();

    expect(compiled.textContent).toContain('enable_age_capture_challenges');
  });
});
