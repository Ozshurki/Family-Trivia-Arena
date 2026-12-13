import type { AppEnvironment } from './environment.model';

export const environment: AppEnvironment = {
  production: true,
  supabaseUrl: 'https://YOUR_PROJECT_ID.supabase.co',
  supabaseAnonKey: 'YOUR_SUPABASE_ANON_KEY',
  apiBaseUrl: '/api'
};
