import { Injectable, OnDestroy, computed, inject, signal } from '@angular/core';
import type { Session, Subscription } from '@supabase/supabase-js';
import { SupabaseClientService } from './supabase-client.service';

/**
 * Manages Supabase Anonymous Authentication so players receive an authenticated JWT
 * for RLS-protected room/team/player operations without email/password friction.
 */
@Injectable({ providedIn: 'root' })
export class SupabaseAuthService implements OnDestroy {
  private readonly supabase = inject(SupabaseClientService).client;
  private authStateSubscription: Subscription | null = null;
  private initialized = false;

  private readonly sessionState = signal<Session | null>(null);
  private readonly loadingState = signal(false);
  private readonly errorState = signal<string | null>(null);

  readonly session = this.sessionState.asReadonly();
  readonly isLoading = this.loadingState.asReadonly();
  readonly error = this.errorState.asReadonly();

  readonly userId = computed(() => this.sessionState()?.user?.id ?? null);
  readonly accessToken = computed(() => this.sessionState()?.access_token ?? null);
  readonly isAuthenticated = computed(() => this.sessionState() !== null);

  async initializeSession(): Promise<Session | null> {
    if (!this.initialized) {
      this.initialized = true;
      const { data } = this.supabase.auth.onAuthStateChange((_event, session) => {
        this.sessionState.set(session);
      });
      this.authStateSubscription = data.subscription;
    }

    this.loadingState.set(true);
    this.errorState.set(null);

    try {
      const { data, error } = await this.supabase.auth.getSession();
      if (error) {
        this.errorState.set(error.message);
        return null;
      }

      this.sessionState.set(data.session);
      return data.session;
    } catch (err) {
      this.errorState.set(this.formatError(err));
      return null;
    } finally {
      this.loadingState.set(false);
    }
  }

  async ensureAnonymousSession(): Promise<Session | null> {
    const existing = this.sessionState() ?? (await this.initializeSession());
    if (existing) {
      return existing;
    }

    this.loadingState.set(true);
    this.errorState.set(null);

    try {
      const { data, error } = await this.supabase.auth.signInAnonymously();
      if (error) {
        this.errorState.set(error.message);
        return null;
      }

      this.sessionState.set(data.session);
      return data.session;
    } catch (err) {
      this.errorState.set(this.formatError(err));
      return null;
    } finally {
      this.loadingState.set(false);
    }
  }

  async signOut(): Promise<void> {
    this.loadingState.set(true);
    this.errorState.set(null);

    try {
      const { error } = await this.supabase.auth.signOut();
      if (error) {
        this.errorState.set(error.message);
        return;
      }
      this.sessionState.set(null);
    } catch (err) {
      this.errorState.set(this.formatError(err));
    } finally {
      this.loadingState.set(false);
    }
  }

  ngOnDestroy(): void {
    this.authStateSubscription?.unsubscribe();
    this.authStateSubscription = null;
  }

  private formatError(err: unknown): string {
    return err instanceof Error ? err.message : 'שגיאה לא צפויה בהתחברות';
  }
}
