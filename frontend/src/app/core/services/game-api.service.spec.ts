import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { GameApiService } from './game-api.service';
import { SUPABASE_CONFIG } from './supabase-client.service';

describe('GameApiService', () => {
  let service: GameApiService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        GameApiService,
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

    service = TestBed.inject(GameApiService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should POST dispatchQuestion to /api/rooms/:id/game/questions/dispatch', () => {
    service.dispatchQuestion('r-1', { playerId: 'p-1', preferredType: 'emoji' }).subscribe((q) => {
      expect(q.id).toBe('q-1');
    });

    const req = httpMock.expectOne('http://localhost:5000/api/rooms/r-1/game/questions/dispatch');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ playerId: 'p-1', preferredType: 'emoji' });
    req.flush({
      id: 'q-1',
      ageGroup: 'kids',
      type: 'emoji',
      prompt: '🦁👑',
      options: ['מלך האריות', 'מדגסקר']
    });
  });

  it('should POST submitAnswer to /api/rooms/:id/game/answers', () => {
    service
      .submitAnswer('r-1', { playerId: 'p-1', questionId: 'q-1', selectedOption: 'מלך האריות' })
      .subscribe((res) => {
        expect(res.isCorrect).toBe(true);
      });

    const req = httpMock.expectOne('http://localhost:5000/api/rooms/r-1/game/answers');
    expect(req.request.method).toBe('POST');
    req.flush({
      isCorrect: true,
      transition: { nextStatus: 'active', updatedStatePayload: '{}' }
    });
  });
});
