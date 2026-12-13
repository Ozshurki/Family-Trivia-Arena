import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { AudioService } from './audio.service';

describe('AudioService', () => {
  let resumeMock: ReturnType<typeof vi.fn>;
  let speakMock: ReturnType<typeof vi.fn>;
  let cancelMock: ReturnType<typeof vi.fn>;
  let oscillatorStartMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    resumeMock = vi.fn().mockResolvedValue(undefined);
    speakMock = vi.fn();
    cancelMock = vi.fn();
    oscillatorStartMock = vi.fn();

    const mockGainNode = {
      gain: {
        setValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn()
      },
      connect: vi.fn()
    };

    const mockOscillator = {
      type: 'sine',
      frequency: { setValueAtTime: vi.fn() },
      connect: vi.fn(),
      start: oscillatorStartMock,
      stop: vi.fn()
    };

    const mockAudioContext = {
      state: 'suspended',
      currentTime: 0,
      destination: {},
      resume: resumeMock.mockImplementation(async () => {
        mockAudioContext.state = 'running';
      }),
      close: vi.fn().mockResolvedValue(undefined),
      createBuffer: vi.fn().mockReturnValue({}),
      createBufferSource: vi.fn().mockReturnValue({
        buffer: null,
        connect: vi.fn(),
        start: vi.fn()
      }),
      createOscillator: vi.fn().mockReturnValue(mockOscillator),
      createGain: vi.fn().mockReturnValue(mockGainNode)
    };

    vi.stubGlobal(
      'AudioContext',
      vi.fn(function () {
        return mockAudioContext;
      })
    );

    vi.stubGlobal(
      'SpeechSynthesisUtterance',
      vi.fn(function (this: Record<string, unknown>, text: string) {
        this['text'] = text;
        this['lang'] = '';
        this['rate'] = 1;
        this['pitch'] = 1;
        this['volume'] = 1;
      })
    );

    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: {
        speak: speakMock,
        cancel: cancelMock
      }
    });

    TestBed.configureTestingModule({
      providers: [AudioService]
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('should unlock Web Audio and Speech Synthesis on user gesture', async () => {
    const service = TestBed.inject(AudioService);
    expect(service.isUnlocked()).toBe(false);

    const unlocked = await service.unlockAudio();

    expect(unlocked).toBe(true);
    expect(service.isUnlocked()).toBe(true);
    expect(resumeMock).toHaveBeenCalledOnce();
    expect(speakMock).toHaveBeenCalledOnce();
  });

  it('should play synthesized sound effects unless muted', () => {
    const service = TestBed.inject(AudioService);

    service.playEffect('correct');
    expect(oscillatorStartMock).toHaveBeenCalledTimes(2);

    service.setMuted(true);
    service.playEffect('wrong');
    expect(oscillatorStartMock).toHaveBeenCalledTimes(2);
  });

  it('should speak Hebrew questions and stop speaking when muted', () => {
    const service = TestBed.inject(AudioService);

    service.speakQuestion('מה צבע השמיים?', ['כחול', 'ירוק']);

    expect(cancelMock).toHaveBeenCalledOnce();
    expect(speakMock).toHaveBeenCalledOnce();
    const spokenUtterance = speakMock.mock.calls[0][0] as { lang: string; text: string };
    expect(spokenUtterance.lang).toBe('he-IL');
    expect(spokenUtterance.text).toContain('מה צבע השמיים?');
    expect(spokenUtterance.text).toContain('כחול, ירוק');

    service.toggleMute();
    expect(service.isMuted()).toBe(true);
    expect(cancelMock).toHaveBeenCalledTimes(2);
  });
});
