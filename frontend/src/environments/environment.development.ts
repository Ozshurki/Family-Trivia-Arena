import type { AppEnvironment } from './environment.model';

export const environment: AppEnvironment = {
  production: false,
  supabaseUrl: 'http://127.0.0.1:54321',
  supabaseAnonKey: 'YOUR_LOCAL_SUPABASE_ANON_KEY',
  apiBaseUrl: 'http://localhost:5000/api'
};
