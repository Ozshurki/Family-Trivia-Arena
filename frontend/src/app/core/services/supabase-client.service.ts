import { Injectable, InjectionToken, inject } from '@angular/core';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { environment } from '../../../environments/environment';
import type { AppEnvironment } from '../../../environments/environment.model';

export const SUPABASE_CONFIG = new InjectionToken<AppEnvironment>('SUPABASE_CONFIG', {
  providedIn: 'root',
  factory: () => environment
});

/**
 * Provides a single shared SupabaseClient instance configured for Anonymous Auth and Realtime.
 */
@Injectable({ providedIn: 'root' })
export class SupabaseClientService {
  private readonly config = inject(SUPABASE_CONFIG);
  private readonly clientInstance: SupabaseClient;

  constructor() {
    this.clientInstance = createClient(this.config.supabaseUrl, this.config.supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false
      }
    });
  }

  get client(): SupabaseClient {
    return this.clientInstance;
  }
}
