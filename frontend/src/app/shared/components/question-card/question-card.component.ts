import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnDestroy, computed, effect, inject, input, output, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { SubmitAnswerResponse } from '../../../core/models/game.models';
import type { AgeGroupType, QuestionPayload } from '../../../core/models/realtime.models';
import { AudioService } from '../../../core/services/audio.service';
import { GameApiService } from '../../../core/services/game-api.service';

@Component({
  selector: 'app-question-card',
  template: `
    <article
      class="bg-[#171f33] border border-[#3e484f]/80 rounded-3xl p-5 space-y-5 shadow-2xl"
      [attr.data-question-type]="question().type"
    >
      <!-- Card Header: Type Badge & TTS Replay -->
      <div class="flex items-center justify-between gap-2">
        <span
          class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border"
          [class.bg-[#38bdf8]/15]="question().type === 'text'"
          [class.border-[#8ed5ff]/30]="question().type === 'text'"
          [class.text-[#8ed5ff]]="question().type === 'text'"
          [class.bg-[#4edea3]/15]="question().type === 'emoji'"
          [class.border-[#4edea3]/30]="question().type === 'emoji'"
          [class.text-[#4edea3]]="question().type === 'emoji'"
          [class.bg-[#f59e0b]/15]="question().type === 'action'"
          [class.border-[#ffc174]/30]="question().type === 'action'"
          [class.text-[#ffc174]]="question().type === 'action'"
        >
          {{ typeBadgeLabel() }}
        </span>

        <button
          type="button"
          (click)="toggleReadAloud()"
          [attr.aria-label]="audio.isSpeaking() ? 'עצור הקראה' : 'הקרא שאלה'"
          class="min-h-[44px] px-3.5 rounded-xl bg-[#222a3d] hover:bg-[#2d3449] text-sm font-bold text-[#8ed5ff] flex items-center gap-1.5 active:scale-95 transition-all"
        >
          <span>{{ audio.isSpeaking() ? '⏹️' : '🔊' }}</span>
          <span class="text-xs">{{ audio.isSpeaking() ? 'עצור' : 'הקרא' }}</span>
        </button>
      </div>

      <!-- Prompt -->
      <div class="text-center space-y-2 py-2">
        @if (question().type === 'emoji') {
          <p class="text-3xl sm:text-4xl font-extrabold leading-relaxed text-white">
            {{ question().prompt }}
          </p>
        } @else if (question().type === 'action') {
          <div class="rounded-2xl bg-[#222a3d] border border-[#ffc174]/40 p-4 space-y-1">
            <span class="text-xs font-bold text-[#ffc174]">משימת פעולה משפחתית!</span>
            <p class="text-lg sm:text-xl font-extrabold leading-relaxed text-white">
              {{ question().prompt }}
            </p>
          </div>
        } @else {
          <h2 class="text-xl sm:text-2xl font-extrabold leading-snug text-white">
            {{ question().prompt }}
          </h2>
        }
      </div>

      <!-- Answer Options / Action Confirmation -->
      @if (question().type === 'action' && question().options.length === 0) {
        <button
          type="button"
          [disabled]="isLocked()"
          (click)="submitOption('completed')"
          class="w-full min-h-[60px] rounded-2xl bg-[#f59e0b] hover:bg-[#ffc174] disabled:opacity-50 text-[#472a00] font-extrabold text-base shadow-lg active:scale-[0.98] transition-all"
        >
          ביצענו את המשימה! 🎉
        </button>
      } @else {
        <div class="grid grid-cols-1 gap-3">
          @for (option of question().options; track option) {
            <button
              type="button"
              [disabled]="isLocked()"
              (click)="submitOption(option)"
              class="w-full min-h-[58px] rounded-2xl border-2 px-4 py-3 text-right font-bold text-base transition-all active:scale-[0.98] flex items-center justify-between gap-3"
              [class.bg-[#222a3d]]="selectedOption() !== option"
              [class.border-[#2d3449]]="selectedOption() !== option"
              [class.text-white]="selectedOption() !== option"
              [class.bg-[#00a572]/25]="selectedOption() === option && answerResult()?.isCorrect === true"
              [class.border-[#4edea3]]="selectedOption() === option && answerResult()?.isCorrect === true"
              [class.text-[#6ffbbe]]="selectedOption() === option && answerResult()?.isCorrect === true"
              [class.bg-[#93000a]/50]="selectedOption() === option && answerResult()?.isCorrect === false"
              [class.border-[#ffb4ab]]="selectedOption() === option && answerResult()?.isCorrect === false"
              [class.text-[#ffdad6]]="selectedOption() === option && answerResult()?.isCorrect === false"
              [class.bg-[#38bdf8]/20]="selectedOption() === option && !answerResult()"
              [class.border-[#38bdf8]]="selectedOption() === option && !answerResult()"
            >
              <span class="flex-1">{{ option }}</span>
              @if (selectedOption() === option && answerResult(); as res) {
                <span class="text-xl shrink-0" aria-hidden="true">
                  {{ res.isCorrect ? '✅' : '❌' }}
                </span>
              }
            </button>
          }
        </div>
      }

      <!-- Feedback Banner -->
      @if (answerResult(); as res) {
        <div
          role="status"
          class="rounded-2xl px-4 py-3 text-center text-sm font-extrabold"
          [class.bg-[#00a572]/25]="res.isCorrect"
          [class.text-[#6ffbbe]]="res.isCorrect"
          [class.bg-[#93000a]/50]="!res.isCorrect"
          [class.text-[#ffdad6]]="!res.isCorrect"
        >
          {{ res.isCorrect ? 'כל הכבוד! תשובה נכונה 🌟' : 'אופס, לא הפעם! ממשיכים הלאה 💪' }}
        </div>
      }

      @if (errorMessage()) {
        <div
          role="alert"
          class="rounded-2xl bg-[#93000a]/50 border border-[#ffb4ab]/40 px-4 py-3 text-xs font-semibold text-[#ffdad6]"
        >
          {{ errorMessage() }}
        </div>
      }
    </article>
  `
})
export class QuestionCardComponent implements OnDestroy {
  private readonly gameApi = inject(GameApiService);
  protected readonly audio = inject(AudioService);

  readonly roomId = input.required<string>();
  readonly playerId = input.required<string>();
  readonly question = input.required<QuestionPayload>();
  readonly ageGroup = input<AgeGroupType>('kids');
  readonly disabled = input<boolean>(false);

  readonly answered = output<SubmitAnswerResponse>();

  protected readonly selectedOption = signal<string | null>(null);
  protected readonly isSubmitting = signal(false);
  protected readonly answerResult = signal<SubmitAnswerResponse | null>(null);
  protected readonly errorMessage = signal<string | null>(null);

  protected readonly isLocked = computed(
    () => this.disabled() || this.isSubmitting() || this.answerResult() !== null
  );

  protected readonly typeBadgeLabel = computed(() => {
    switch (this.question().type) {
      case 'emoji':
        return '🧩 חידת אימוג׳י';
      case 'action':
        return '🎭 משימת פעולה';
      default:
        return '❓ שאלת טריוויה';
    }
  });

  constructor() {
    effect(() => {
      const currentQuestion = this.question();
      this.selectedOption.set(null);
      this.answerResult.set(null);
      this.errorMessage.set(null);
      this.isSubmitting.set(false);

      if (this.ageGroup() === 'kids') {
        const spokenOptions = currentQuestion.type === 'action' ? [] : currentQuestion.options;
        this.audio.speakQuestion(currentQuestion.prompt, spokenOptions);
      }
    });
  }

  protected toggleReadAloud(): void {
    if (this.audio.isSpeaking()) {
      this.audio.stopSpeaking();
      return;
    }
    const current = this.question();
    const spokenOptions = current.type === 'action' ? [] : current.options;
    this.audio.speakQuestion(current.prompt, spokenOptions);
  }

  protected async submitOption(option: string): Promise<void> {
    if (this.isLocked()) {
      return;
    }

    this.selectedOption.set(option);
    this.isSubmitting.set(true);
    this.errorMessage.set(null);

    try {
      const response = await firstValueFrom(
        this.gameApi.submitAnswer(this.roomId(), {
          playerId: this.playerId(),
          questionId: this.question().id,
          selectedOption: option
        })
      );

      this.answerResult.set(response);
      this.audio.playEffect(response.isCorrect ? 'correct' : 'wrong');
      this.answered.emit(response);
    } catch (err) {
      this.selectedOption.set(null);
      if (err instanceof HttpErrorResponse) {
        const serverMsg = (err.error as { message?: string } | null)?.message;
        this.errorMessage.set(serverMsg ?? 'שליחת התשובה נכשלה. נסו שוב.');
      } else {
        this.errorMessage.set('שגיאה בתקשורת עם השרת.');
      }
    } finally {
      this.isSubmitting.set(false);
    }
  }

  ngOnDestroy(): void {
    this.audio.stopSpeaking();
  }
}
