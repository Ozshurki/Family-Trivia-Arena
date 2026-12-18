import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { vi } from 'vitest';
import type { QuestionPayload } from '../../../core/models/realtime.models';
import { AudioService } from '../../../core/services/audio.service';
import { GameApiService } from '../../../core/services/game-api.service';
import { QuestionCardComponent } from './question-card.component';

describe('QuestionCardComponent', () => {
  let speakQuestionMock: ReturnType<typeof vi.fn>;
  let stopSpeakingMock: ReturnType<typeof vi.fn>;
  let playEffectMock: ReturnType<typeof vi.fn>;
  let submitAnswerMock: ReturnType<typeof vi.fn>;

  const emojiQuestion: QuestionPayload = {
    id: 'q-10',
    ageGroup: 'kids',
    type: 'emoji',
    prompt: 'איזו חיה זו? 🐘',
    options: ['פיל', 'אריה', 'קוף', 'ג׳ירפה']
  };

  const actionQuestion: QuestionPayload = {
    id: 'q-11',
    ageGroup: 'adults',
    type: 'action',
    prompt: 'עשו פנטומימה של פינגווין במשך 10 שניות!',
    options: []
  };

  beforeEach(async () => {
    speakQuestionMock = vi.fn();
    stopSpeakingMock = vi.fn();
    playEffectMock = vi.fn();
    submitAnswerMock = vi.fn().mockReturnValue(
      of({
        isCorrect: true,
        transition: { nextStatus: 'active', updatedStatePayload: '{}' }
      })
    );

    await TestBed.configureTestingModule({
      imports: [QuestionCardComponent],
      providers: [
        {
          provide: AudioService,
          useValue: {
            isSpeaking: signal(false),
            speakQuestion: speakQuestionMock,
            stopSpeaking: stopSpeakingMock,
            playEffect: playEffectMock
          }
        },
        {
          provide: GameApiService,
          useValue: {
            submitAnswer: submitAnswerMock
          }
        }
      ]
    }).compileComponents();
  });

  it('should not auto-speak on load, speak on button click, and submit selected option', async () => {
    const fixture = TestBed.createComponent(QuestionCardComponent);
    fixture.componentRef.setInput('roomId', 'r-1');
    fixture.componentRef.setInput('playerId', 'p-1');
    fixture.componentRef.setInput('question', emojiQuestion);
    fixture.componentRef.setInput('ageGroup', 'kids');

    const emitted: boolean[] = [];
    fixture.componentInstance.answered.subscribe((res) => emitted.push(res.isCorrect));

    await fixture.whenStable();
    fixture.detectChanges();

    expect(speakQuestionMock).not.toHaveBeenCalled();

    const compiled = fixture.nativeElement as HTMLElement;
    const speakBtn = compiled.querySelector('button[aria-label="הקרא שאלה"]') as HTMLButtonElement;
    speakBtn.click();
    expect(speakQuestionMock).toHaveBeenCalledWith('איזו חיה זו? 🐘', emojiQuestion.options);
    const optionButtons = Array.from(compiled.querySelectorAll('button')).filter((b) =>
      b.textContent?.includes('פיל')
    );
    expect(optionButtons.length).toBe(1);

    optionButtons[0].click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(submitAnswerMock).toHaveBeenCalledWith('r-1', {
      playerId: 'p-1',
      questionId: 'q-10',
      selectedOption: 'פיל'
    });
    expect(playEffectMock).toHaveBeenCalledWith('correct');
    expect(emitted).toEqual([true]);
    expect(compiled.textContent).toContain('כל הכבוד! תשובה נכונה');
  });

  it('should render action card without auto-speaking for adults', async () => {
    const fixture = TestBed.createComponent(QuestionCardComponent);
    fixture.componentRef.setInput('roomId', 'r-1');
    fixture.componentRef.setInput('playerId', 'p-2');
    fixture.componentRef.setInput('question', actionQuestion);
    fixture.componentRef.setInput('ageGroup', 'adults');

    await fixture.whenStable();
    fixture.detectChanges();

    expect(speakQuestionMock).not.toHaveBeenCalled();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('משימת פעולה משפחתית!');
    expect(compiled.textContent).toContain('ביצענו את המשימה!');
  });
});
