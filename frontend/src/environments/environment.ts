import type { AppEnvironment } from './environment.model';

export const environment: AppEnvironment = {
  production: true,
  supabaseUrl: 'https://xfasthzktnwavprepuzh.supabase.co',
  supabaseAnonKey: 'sb_publishable_Avc-QNSymRZ2hRgg_VLzDg_GAVAkSjU',
  // החלף לכתובת השרת שלך ב-Render לפני העלאה לפרודקשן, למשל: https://family-trivia-api.onrender.com/api
  apiBaseUrl: 'https://YOUR_RENDER_SERVICE.onrender.com/api'
};
