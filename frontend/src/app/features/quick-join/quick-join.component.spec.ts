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
  let getAvailableRoomsMock: ReturnType<typeof vi.fn>;
  let deleteRoomMock: ReturnType<typeof vi.fn>;
  let joinRoomMock: ReturnType<typeof vi.fn>;
  let createRoomMock: ReturnType<typeof vi.fn>;
  let setPlayerIdMock: ReturnType<typeof vi.fn>;
  let navigateMock: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    unlockAudioMock = vi.fn().mockResolvedValue(true);
    ensureSessionMock = vi.fn().mockResolvedValue({ user: { id: 'anon-uid-1' } });
    getAvailableRoomsMock = vi.fn().mockReturnValue(
      of([
        {
          roomId: 'room-100',
          code: '5544',
          gameMode: 'territories',
          createdAt: '2026-12-18T12:00:00Z',
          hostAuthUserId: 'anon-uid-1',
          players: [
            { id: 'p-1', nickname: 'אבא', avatar: '🦁', ageGroup: 'adults', isHost: true },
            { id: 'p-2', nickname: 'נועם', avatar: '🦊', ageGroup: 'kids', isHost: false }
          ]
        }
      ])
    );
    deleteRoomMock = vi.fn().mockReturnValue(of(void 0));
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
            getAvailableRooms: getAvailableRoomsMock,
            deleteRoom: deleteRoomMock,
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

  it('should display available rooms with their players and join directly via הצטרף button without room code', async () => {
    const fixture = TestBed.createComponent(QuickJoinComponent);
    await fixture.whenStable();
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelector('#roomCodeInput')).toBeNull();
    expect(getAvailableRoomsMock).toHaveBeenCalledOnce();
    expect(compiled.textContent).toContain('אבא');
    expect(compiled.textContent).toContain('נועם');

    const nicknameInput = compiled.querySelector('#nicknameInput') as HTMLInputElement;
    expect(nicknameInput).toBeTruthy();
    nicknameInput.value = 'יעל';
    nicknameInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const joinBtn = Array.from(compiled.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'הצטרף'
    ) as HTMLButtonElement;
    expect(joinBtn).toBeTruthy();
    expect(joinBtn.disabled).toBe(false);
    joinBtn.click();
    await fixture.whenStable();

    expect(unlockAudioMock).toHaveBeenCalledOnce();
    expect(joinRoomMock).toHaveBeenCalledWith({
      roomId: 'room-100',
      nickname: 'יעל',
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

  it('should show delete button for rooms created by current user and call deleteRoom', async () => {
    const fixture = TestBed.createComponent(QuickJoinComponent);
    await fixture.whenStable();
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;

    const deleteBtn = Array.from(compiled.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'מחק חדר'
    );
    expect(deleteBtn).toBeTruthy();

    deleteBtn?.click();
    await fixture.whenStable();

    expect(deleteRoomMock).toHaveBeenCalledWith('room-100', 'anon-uid-1');
  });
});
