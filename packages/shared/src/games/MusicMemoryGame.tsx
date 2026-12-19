import React, { useState, useRef } from 'react';
import { SpeechService, SupportedAppLanguage } from '../audio/speechService.js';
import { useLocalization } from '../localization/index.js';
import { GameResultPayload } from '../types/app.js';
import { PrimaryButton } from '../components/ui/DesignSystem.js';
import { THEME_TOKENS } from '../styles/theme.js';

interface MelodyPrompt {
  id: string;
  title: string;
  freqs: number[];
  patternHint: string;
  choices: string[];
  answer: string;
}

const MELODIES: MelodyPrompt[] = [
  {
    id: 'rising',
    title: 'Morning Bell Chimes',
    freqs: [261.63, 329.63, 392.0, 523.25],
    patternHint: 'Low to High (4 rising notes)',
    choices: ['Low to High (Rising)', 'High to Low (Falling)', 'Same Note Repeated'],
    answer: 'Low to High (Rising)',
  },
  {
    id: 'falling',
    title: 'Evening Rest Flute',
    freqs: [523.25, 392.0, 329.63, 261.63],
    patternHint: 'High to Low (4 gentle falling notes)',
    choices: ['Low to High (Rising)', 'High to Low (Falling)', 'Same Note Repeated'],
    answer: 'High to Low (Falling)',
  },
  {
    id: 'steady',
    title: 'Steady Heartbeat Rhythm',
    freqs: [349.23, 349.23, 349.23],
    patternHint: 'Steady even notes',
    choices: ['Low to High (Rising)', 'High to Low (Falling)', 'Same Note Repeated'],
    answer: 'Same Note Repeated',
  },
];

function playToneSequence(freqs: number[]): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = f;
      const t0 = ctx.currentTime + idx * 0.38;
      gain.gain.setValueAtTime(0.16, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.32);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.34);
    });
  } catch {
    // Web Audio unavailable in headless node test
  }
}

export const MusicMemoryGame: React.FC<{
  onComplete: (result: GameResultPayload) => void;
  onExit: () => void;
}> = ({ onComplete, onExit }) => {
  const { language } = useLocalization();
  const lang = (language as SupportedAppLanguage) || 'en';
  const startTimeRef = useRef<string>(new Date().toISOString());
  const startMsRef = useRef<number>(Date.now());

  const [idx, setIdx] = useState(0);
  const [correct, setCorrect] = useState(0);
  const [wrong, setWrong] = useState(0);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [finished, setFinished] = useState(false);

  const melody = MELODIES[idx];

  const handleListen = () => {
    playToneSequence(melody.freqs);
    SpeechService.speak(`Listening to ${melody.title}`, 0.85, lang);
  };

  const handleChoose = (choice: string) => {
    if (finished) return;
    if (choice === melody.answer) {
      const nextC = correct + 1;
      setCorrect(nextC);
      SpeechService.speak('Wonderful listening!', 0.85, lang);
      if (idx + 1 < MELODIES.length) {
        setIdx((i) => i + 1);
        setFeedback('Great ear! Listen to the next melody.');
      } else {
        setFinished(true);
        const total = nextC + wrong;
        onComplete({
          gameId: 'musicMemory',
          gameName: 'Music Memory',
          cognitiveDomain: 'attention',
          startTime: startTimeRef.current,
          endTime: new Date().toISOString(),
          timeTakenMs: Math.max(1000, Date.now() - startMsRef.current),
          scorePct: Math.round((nextC / Math.max(1, total)) * 100),
          correctAnswers: nextC,
          wrongAnswers: wrong,
          skippedCount: 0,
          hintsUsed,
          completed: true,
        });
      }
    } else {
      setWrong((w) => w + 1);
      setFeedback('Tap Listen Again and follow whether the notes go up, down, or stay steady.');
      SpeechService.speak('Tap listen again and notice the pattern.', 0.85, lang);
    }
  };

  return (
    <div className="nm-card" style={{ padding: 24, maxWidth: 760, margin: '0 auto' }}>
      <span
        style={{
          display: 'inline-block',
          fontSize: 13,
          fontWeight: 800,
          padding: '4px 12px',
          borderRadius: 999,
          backgroundColor: THEME_TOKENS.colors.primarySoft,
          color: THEME_TOKENS.colors.primary,
          marginBottom: 10,
        }}
      >
        🎵 Music Memory • Tune {idx + 1} of {MELODIES.length}
      </span>

      {!finished ? (
        <>
          <h2 style={{ margin: '0 0 12px 0', fontSize: 26, fontWeight: 900 }}>{melody.title}</h2>

          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 18 }}>
            <PrimaryButton variant="primary" onClick={handleListen}>
              🔊 Play Melody Chimes
            </PrimaryButton>
            <PrimaryButton
              variant="secondary"
              onClick={() => {
                setHintsUsed((h) => h + 1);
                setFeedback(`Clue: ${melody.patternHint}`);
                SpeechService.speak(melody.patternHint, 0.85, lang);
              }}
            >
              💡 Hint
            </PrimaryButton>
          </div>

          {feedback && (
            <div
              role="status"
              style={{
                padding: '10px 14px',
                borderRadius: 12,
                marginBottom: 16,
                backgroundColor: THEME_TOKENS.colors.primarySoft,
                color: THEME_TOKENS.colors.primary,
                fontWeight: 700,
              }}
            >
              {feedback}
            </div>
          )}

          <div style={{ display: 'grid', gap: 12 }}>
            {melody.choices.map((ch) => (
              <button
                key={ch}
                type="button"
                onClick={() => handleChoose(ch)}
                className="nm-btn nm-btn-secondary"
                style={{ minHeight: 62, fontSize: 18, justifyContent: 'flex-start' }}
              >
                🎵 {ch}
              </button>
            ))}
          </div>
        </>
      ) : (
        <div style={{ textAlign: 'center', padding: 20 }}>
          <div style={{ fontSize: 56, marginBottom: 10 }}>🎵</div>
          <h3 style={{ fontSize: 24, fontWeight: 900, margin: '0 0 8px 0' }}>
            Music Memory Complete!
          </h3>
          <p style={{ fontSize: 17, color: THEME_TOKENS.colors.textSecondary, marginBottom: 18 }}>
            Your listening score has been saved for your caregiver.
          </p>
          <PrimaryButton variant="primary" onClick={onExit}>
            ← Back to Home
          </PrimaryButton>
        </div>
      )}
    </div>
  );
};
