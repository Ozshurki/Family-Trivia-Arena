import { TestBed } from '@angular/core/testing';
import type { Session } from '@supabase/supabase-js';
import { vi } from 'vitest';
import { SupabaseAuthService } from './supabase-auth.service';
import { SupabaseClientService } from './supabase-client.service';

describe('SupabaseAuthService', () => {
  const mockSession: Session = {
    access_token: 'jwt-anon-token',
    refresh_token: 'refresh-token',
    expires_in: 3600,
    token_type: 'bearer',
    user: {
      id: 'user-anon-123',
      app_metadata: {},
      user_metadata: {},
      aud: 'authenticated',
      created_at: '2026-12-13T12:00:00Z'
    }
  };

  let getSessionMock: ReturnType<typeof vi.fn>;
  let signInAnonymouslyMock: ReturnType<typeof vi.fn>;
  let signOutMock: ReturnType<typeof vi.fn>;
  let onAuthStateChangeMock: ReturnType<typeof vi.fn>;
  let unsubscribeMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    unsubscribeMock = vi.fn();
    getSessionMock = vi.fn().mockResolvedValue({ data: { session: null }, error: null });
    signInAnonymouslyMock = vi.fn().mockResolvedValue({ data: { session: mockSession }, error: null });
    signOutMock = vi.fn().mockResolvedValue({ error: null });
    onAuthStateChangeMock = vi.fn().mockReturnValue({
      data: { subscription: { unsubscribe: unsubscribeMock } }
    });

    TestBed.configureTestingModule({
      providers: [
        SupabaseAuthService,
        {
          provide: SupabaseClientService,
          useValue: {
            client: {
              auth: {
                getSession: getSessionMock,
                signInAnonymously: signInAnonymouslyMock,
                signOut: signOutMock,
                onAuthStateChange: onAuthStateChangeMock
              }
            }
          }
        }
      ]
    });
  });

  it('should sign in anonymously when no existing session is present', async () => {
    const service = TestBed.inject(SupabaseAuthService);

    const session = await service.ensureAnonymousSession();

    expect(getSessionMock).toHaveBeenCalledOnce();
    expect(signInAnonymouslyMock).toHaveBeenCalledOnce();
    expect(session?.user.id).toBe('user-anon-123');
    expect(service.isAuthenticated()).toBe(true);
    expect(service.userId()).toBe('user-anon-123');
    expect(service.accessToken()).toBe('jwt-anon-token');
    expect(service.error()).toBeNull();
  });

  it('should reuse existing session without calling signInAnonymously', async () => {
    getSessionMock.mockResolvedValueOnce({ data: { session: mockSession }, error: null });
    const service = TestBed.inject(SupabaseAuthService);

    const session = await service.ensureAnonymousSession();

    expect(getSessionMock).toHaveBeenCalledOnce();
    expect(signInAnonymouslyMock).not.toHaveBeenCalled();
    expect(session).toEqual(mockSession);
    expect(service.isAuthenticated()).toBe(true);
  });

  it('should expose error signal when anonymous sign-in fails', async () => {
    signInAnonymouslyMock.mockResolvedValueOnce({
      data: { session: null },
      error: { message: 'Anonymous sign-ins are disabled' }
    });
    const service = TestBed.inject(SupabaseAuthService);

    const session = await service.ensureAnonymousSession();

    expect(session).toBeNull();
    expect(service.isAuthenticated()).toBe(false);
    expect(service.error()).toBe('Anonymous sign-ins are disabled');
  });

  it('should clear session on signOut', async () => {
    const service = TestBed.inject(SupabaseAuthService);
    await service.ensureAnonymousSession();
    expect(service.isAuthenticated()).toBe(true);

    await service.signOut();

    expect(signOutMock).toHaveBeenCalledOnce();
    expect(service.isAuthenticated()).toBe(false);
    expect(service.userId()).toBeNull();
  });
});
