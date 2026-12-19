import React, { useState, useRef } from 'react';
import { SpeechService, SupportedAppLanguage } from '../audio/speechService.js';
import { useLocalization } from '../localization/index.js';
import { GameResultPayload } from '../types/app.js';
import { PrimaryButton } from '../components/ui/DesignSystem.js';
import { THEME_TOKENS } from '../styles/theme.js';

interface SafetyScenario {
  id: string;
  icon: string;
  situation: string;
  options: Array<{ id: string; text: string; isSafe: boolean }>;
  safeExplanation: string;
}

const SCENARIOS: SafetyScenario[] = [
  {
    id: 'stove',
    icon: '🔥',
    situation: 'You smell gas in the kitchen and notice a stove knob is slightly open.',
    options: [
      { id: 'off', text: 'Turn off the stove knob, open windows, and call your caregiver', isSafe: true },
      { id: 'match', text: 'Light a matchstick to see if gas is coming out', isSafe: false },
      { id: 'ignore', text: 'Go back to sleep without checking', isSafe: false },
    ],
    safeExplanation: 'Always turn off the stove knob, open windows, and alert your caregiver right away.',
  },
  {
    id: 'door',
    icon: '🚪',
    situation: 'Someone unknown knocks on your front door while you are home alone.',
    options: [
      { id: 'call', text: 'Keep the safety latch closed and call your caregiver before opening', isSafe: true },
      { id: 'open', text: 'Open the door wide immediately without asking', isSafe: false },
      { id: 'cash', text: 'Step outside into the street with cash', isSafe: false },
    ],
    safeExplanation: 'Keep the door locked or on the safety latch and check with family first.',
  },
  {
    id: 'medicine',
    icon: '💊',
    situation: 'You feel unsure whether you already took your morning pill.',
    options: [
      { id: 'check', text: 'Check the Reminders list in this app or ask your caregiver', isSafe: true },
      { id: 'double', text: 'Take another extra dose just in case', isSafe: false },
      { id: 'skip_all', text: 'Throw away all remaining pills', isSafe: false },
    ],
    safeExplanation: 'Checking your NER-MIND Reminders prevents taking a double dose safely.',
  },
  {
    id: 'dizzy',
    icon: '🚨',
    situation: 'You suddenly feel dizzy in the living room.',
    options: [
      { id: 'sos', text: 'Sit down safely on a chair and press the red SOS button', isSafe: true },
      { id: 'stairs', text: 'Walk fast up and down the stairs alone', isSafe: false },
      { id: 'stand', text: 'Stay standing in the dark', isSafe: false },
    ],
    safeExplanation: 'Sitting down immediately prevents falls, and the SOS button alerts your caregiver.',
  },
];

export const SafetySimulatorGame: React.FC<{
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
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [finished, setFinished] = useState(false);

  const scenario = SCENARIOS[idx];

  const handleChoose = (opt: SafetyScenario['options'][number]) => {
    if (finished) return;
    if (opt.isSafe) {
      const nextC = correct + 1;
      setCorrect(nextC);
      setFeedback({ ok: true, text: `Safe choice! ${scenario.safeExplanation}` });
      SpeechService.speak(`Safe choice! ${scenario.safeExplanation}`, 0.85, lang);

      setTimeout(() => {
        if (idx + 1 < SCENARIOS.length) {
          setIdx((i) => i + 1);
          setFeedback(null);
        } else {
          setFinished(true);
          const total = nextC + wrong;
          onComplete({
            gameId: 'safetySimulator',
            gameName: 'Safety Simulator',
            cognitiveDomain: 'executive',
            startTime: startTimeRef.current,
            endTime: new Date().toISOString(),
            timeTakenMs: Math.max(1000, Date.now() - startMsRef.current),
            scorePct: Math.round((nextC / Math.max(1, total)) * 100),
            correctAnswers: nextC,
            wrongAnswers: wrong,
            skippedCount: 0,
            hintsUsed: 0,
            completed: true,
          });
        }
      }, 900);
    } else {
      setWrong((w) => w + 1);
      setFeedback({
        ok: false,
        text: `Not quite safe. Remember: ${scenario.safeExplanation}`,
      });
      SpeechService.speak(`Let us choose the safer option. ${scenario.safeExplanation}`, 0.85, lang);
    }
  };

  return (
    <div className="nm-card" style={{ padding: 24, maxWidth: 800, margin: '0 auto' }}>
      <span
        style={{
          display: 'inline-block',
          fontSize: 13,
          fontWeight: 800,
          padding: '4px 12px',
          borderRadius: 999,
          backgroundColor: THEME_TOKENS.colors.semantic.emergency.bg,
          color: THEME_TOKENS.colors.semantic.emergency.text,
          marginBottom: 10,
        }}
      >
        🛡️ Safety Simulator • Question {idx + 1} of {SCENARIOS.length}
      </span>

      {!finished ? (
        <>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 18 }}>
            <span style={{ fontSize: 52 }}>{scenario.icon}</span>
            <h2 style={{ margin: 0, fontSize: 23, fontWeight: 900, lineHeight: 1.35 }}>
              {scenario.situation}
            </h2>
          </div>

          <div style={{ marginBottom: 14 }}>
            <PrimaryButton
              variant="secondary"
              onClick={() => SpeechService.speak(scenario.situation, 0.85, lang)}
            >
              🔊 Read Question Aloud
            </PrimaryButton>
          </div>

          {feedback && (
            <div
              role="status"
              style={{
                padding: '12px 16px',
                borderRadius: 12,
                marginBottom: 16,
                fontWeight: 700,
                backgroundColor: feedback.ok
                  ? THEME_TOKENS.colors.semantic.done.bg
                  : THEME_TOKENS.colors.semantic.pending.bg,
                color: feedback.ok
                  ? THEME_TOKENS.colors.semantic.done.text
                  : THEME_TOKENS.colors.semantic.pending.text,
              }}
            >
              {feedback.text}
            </div>
          )}

          <div style={{ display: 'grid', gap: 12 }}>
            {scenario.options.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleChoose(opt)}
                className="nm-btn nm-btn-secondary"
                style={{
                  minHeight: 68,
                  justifyContent: 'flex-start',
                  textAlign: 'left',
                  fontSize: 17,
                  padding: '14px 18px',
                }}
              >
                {opt.text}
              </button>
            ))}
          </div>
        </>
      ) : (
        <div style={{ textAlign: 'center', padding: 20 }}>
          <div style={{ fontSize: 56, marginBottom: 10 }}>🛡️</div>
          <h3 style={{ fontSize: 24, fontWeight: 900, margin: '0 0 8px 0' }}>
            Home Safety Practice Complete!
          </h3>
          <p style={{ fontSize: 17, color: THEME_TOKENS.colors.textSecondary, marginBottom: 18 }}>
            Your caregiver can review your completed safety check right away.
          </p>
          <PrimaryButton variant="primary" onClick={onExit}>
            ← Back to Home
          </PrimaryButton>
        </div>
      )}
    </div>
  );
};
