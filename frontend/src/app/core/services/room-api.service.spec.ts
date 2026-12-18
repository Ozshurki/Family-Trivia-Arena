import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { RoomApiService } from './room-api.service';
import { SUPABASE_CONFIG } from './supabase-client.service';

describe('RoomApiService', () => {
  let service: RoomApiService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        RoomApiService,
        {
          provide: SUPABASE_CONFIG,
          useValue: {
            production: false,
            supabaseUrl: 'http://localhost:54321',
            supabaseAnonKey: 'anon',
            apiBaseUrl: 'http://localhost:5000/api'
          }
        }
      ]
    });

    service = TestBed.inject(RoomApiService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should GET available rooms from /api/rooms/available', () => {
    service.getAvailableRooms().subscribe((rooms) => {
      expect(rooms.length).toBe(1);
      expect(rooms[0].code).toBe('4321');
      expect(rooms[0].players[0].nickname).toBe('אור');
    });

    const req = httpMock.expectOne('http://localhost:5000/api/rooms/available');
    expect(req.request.method).toBe('GET');
    req.flush([
      {
        roomId: 'r-1',
        code: '4321',
        gameMode: 'map_race',
        createdAt: '2026-12-18T12:00:00Z',
        players: [{ id: 'p-1', nickname: 'אור', avatar: '🦁', ageGroup: 'kids', isHost: true }]
      }
    ]);
  });

  it('should POST createRoom to /api/rooms', () => {
    service
      .createRoom({
        gameMode: 'map_race',
        hostNickname: 'אור',
        hostAvatar: '🦁',
        hostAgeGroup: 'kids',
        hostAuthUserId: 'uid-1',
        enableAgeCaptureChallenges: true
      })
      .subscribe((res) => {
        expect(res.code).toBe('4321');
      });

    const req = httpMock.expectOne('http://localhost:5000/api/rooms');
    expect(req.request.method).toBe('POST');
    expect(req.request.body.enableAgeCaptureChallenges).toBe(true);
    req.flush({
      roomId: 'r-1',
      code: '4321',
      hostPlayerId: 'p-1',
      gameMode: 'map_race',
      status: 'lobby'
    });
  });

  it('should POST joinRoom to /api/rooms/join', () => {
    service
      .joinRoom({
        roomId: 'r-1',
        nickname: 'נועם',
        avatar: '🦊',
        ageGroup: 'teens',
        authUserId: 'uid-2'
      })
      .subscribe((res) => {
        expect(res.playerId).toBe('p-2');
      });

    const req = httpMock.expectOne('http://localhost:5000/api/rooms/join');
    expect(req.request.method).toBe('POST');
    req.flush({
      roomId: 'r-1',
      playerId: 'p-2',
      gameMode: 'map_race',
      status: 'lobby'
    });
  });

  it('should PUT updateSettings to /api/rooms/:id/settings', () => {
    service.updateSettings('r-1', { enableAgeCaptureChallenges: true }).subscribe();

    const req = httpMock.expectOne('http://localhost:5000/api/rooms/r-1/settings');
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ enableAgeCaptureChallenges: true });
    req.flush(null);
  });

  it('should DELETE room at /api/rooms/:id with authUserId query param', () => {
    service.deleteRoom('r-1', 'uid-1').subscribe();

    const req = httpMock.expectOne('http://localhost:5000/api/rooms/r-1?authUserId=uid-1');
    expect(req.request.method).toBe('DELETE');
    req.flush(null);
  });
});
