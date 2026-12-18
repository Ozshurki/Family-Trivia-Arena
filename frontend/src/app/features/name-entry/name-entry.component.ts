import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AudioService } from '../../core/services/audio.service';
import { RoomStoreService } from '../../core/services/room-store.service';
import { SupabaseAuthService } from '../../core/services/supabase-auth.service';

@Component({
  selector: 'app-name-entry',
  imports: [FormsModule],
  template: `
    <main
      class="min-h-[100dvh] bg-[#f8fafc] text-slate-800 px-4 py-8 flex flex-col justify-center items-center max-w-md mx-auto relative overflow-hidden"
    >
      <!-- Cheerful Ambient Background Glow -->
      <div
        class="pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full bg-sky-200/60 blur-3xl"
        aria-hidden="true"
      ></div>
      <div
        class="pointer-events-none absolute -bottom-24 -left-24 w-72 h-72 rounded-full bg-emerald-200/50 blur-3xl"
        aria-hidden="true"
      ></div>

      <section
        class="relative w-full bg-white border-2 border-slate-200/90 rounded-3xl p-6 sm:p-8 shadow-[0_12px_36px_rgba(14,165,233,0.10)] space-y-6"
      >
        <div class="h-2 w-24 mx-auto rounded-full bg-gradient-to-l from-[#10b981] via-[#0ea5e9] to-[#f59e0b]"></div>

        <header class="text-center space-y-3">
          <div
            class="w-20 h-20 mx-auto rounded-3xl bg-gradient-to-br from-sky-100 via-amber-50 to-emerald-100 border-2 border-sky-200 flex items-center justify-center text-4xl shadow-md"
            aria-hidden="true"
          >
            🏆
          </div>
          <span
            class="inline-flex items-center px-3.5 py-1 rounded-full bg-sky-50 border border-sky-200 text-sky-700 text-[11px] font-extrabold tracking-wider"
          >
            FAMILY TRIVIA ARENA
          </span>
          <h1 class="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
            ברוכים הבאים לזירה!
          </h1>
          <p class="text-sm text-slate-600 leading-relaxed">
            הכניסו את השם שלכם ומיד תראו את כל החדרים הפעילים או תוכלו לפתוח משחק חדש.
          </p>
        </header>

        <form (ngSubmit)="continueToRooms()" class="space-y-5">
          <div class="space-y-2">
            <label for="nicknameInput" class="block text-xs font-extrabold text-sky-700">
              איך קוראים לך?
            </label>
            <input
              id="nicknameInput"
              name="nickname"
              type="text"
              maxlength="18"
              autocomplete="nickname"
              placeholder="לדוגמה: עוזה"
              [ngModel]="nickname()"
              (ngModelChange)="nickname.set($event)"
              class="w-full min-h-[60px] rounded-2xl bg-slate-50 border-2 border-slate-200 focus:border-[#0ea5e9] focus:bg-white focus:outline-none px-4 text-lg font-bold text-slate-900 placeholder:text-slate-400 text-center transition-colors"
            />
          </div>

          @if (errorMessage()) {
            <div
              role="alert"
              class="rounded-2xl bg-rose-50 border border-rose-200 px-4 py-3 text-xs font-bold text-rose-700 text-center"
            >
              {{ errorMessage() }}
            </div>
          }

          <button
            type="submit"
            [disabled]="!canContinue() || isSubmitting()"
            class="w-full min-h-[60px] rounded-2xl bg-gradient-to-l from-[#10b981] to-[#0ea5e9] hover:brightness-105 disabled:opacity-45 disabled:cursor-not-allowed text-white font-extrabold text-base shadow-lg shadow-sky-500/25 active:scale-[0.98] transition-all"
          >
            {{ isSubmitting() ? 'מתחבר...' : 'כניסה ללובי החדרים 🚀' }}
          </button>
        </form>
      </section>
    </main>
  `
})
export class NameEntryComponent {
  private readonly auth = inject(SupabaseAuthService);
  private readonly audio = inject(AudioService);
  private readonly roomStore = inject(RoomStoreService);
  private readonly router = inject(Router);

  protected readonly nickname = signal(this.roomStore.playerNickname());
  protected readonly isSubmitting = signal(false);
  protected readonly errorMessage = signal<string | null>(null);

  protected readonly canContinue = computed(() => this.nickname().trim().length >= 2);

  protected async continueToRooms(): Promise<void> {
    if (!this.canContinue() || this.isSubmitting()) {
      return;
    }

    this.isSubmitting.set(true);
    this.errorMessage.set(null);

    try {
      await this.audio.unlockAudio();
      const session = await this.auth.ensureAnonymousSession();
      if (!session?.user?.id) {
        this.errorMessage.set(this.auth.error() ?? 'לא ניתן היה ליצור חיבור אנונימי');
        return;
      }

      this.roomStore.setPlayerNickname(this.nickname());
      this.audio.playEffect('correct');
      await this.router.navigate(['/rooms']);
    } finally {
      this.isSubmitting.set(false);
    }
  }
}
