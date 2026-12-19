import React, { useState, useRef } from 'react';
import { SpeechService, SupportedAppLanguage } from '../audio/speechService.js';
import { useLocalization } from '../localization/index.js';
import {
  FamilyPhotoDoc,
  FamilyRecognitionTrialResult,
  GameResultPayload,
} from '../types/app.js';
import { EmptyState, PrimaryButton } from '../components/ui/DesignSystem.js';
import { THEME_TOKENS } from '../styles/theme.js';

export const CloudFamilyRecognitionGame: React.FC<{
  photos: FamilyPhotoDoc[];
  onComplete: (result: GameResultPayload) => void;
  onExit: () => void;
}> = ({ photos, onComplete, onExit }) => {
  const { language } = useLocalization();
  const lang = (language as SupportedAppLanguage) || 'en';
  const startTimeRef = useRef<string>(new Date().toISOString());
  const startMsRef = useRef<number>(Date.now());
  const questionShownMsRef = useRef<number>(Date.now());

  const playable = photos.filter((p) => p.includeInGame !== false);
  const [index, setIndex] = useState(0);
  const [trials, setTrials] = useState<FamilyRecognitionTrialResult[]>([]);
  const [hintUsedThisQ, setHintUsedThisQ] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [finished, setFinished] = useState(false);

  if (playable.length < 2) {
    return (
      <div className="nm-card" style={{ padding: 24, maxWidth: 740, margin: '0 auto' }}>
        <EmptyState
          icon="📷"
          title="Add at least 2 family photos"
          description="Ask your caretaker to add 2 or more family photos in the Caretaker Control tab so you can play Family Recognition."
        />
        <div style={{ marginTop: 18, textAlign: 'center' }}>
          <PrimaryButton variant="primary" onClick={onExit}>
            ← Back to Home
          </PrimaryButton>
        </div>
      </div>
    );
  }

  const currentTarget = playable[index % playable.length];
  const distractors = playable.filter((p) => p.id !== currentTarget.id).slice(0, 2);
  const options = [currentTarget, ...distractors].sort((a, b) => a.name.localeCompare(b.name));

  const handleSelectOption = (chosen: FamilyPhotoDoc) => {
    if (finished) return;
    const isCorrect = chosen.id === currentTarget.id;
    const responseTimeMs = Math.max(200, Date.now() - questionShownMsRef.current);

    const trial: FamilyRecognitionTrialResult = {
      memberId: currentTarget.id,
      memberName: currentTarget.name,
      relationship: currentTarget.relationship,
      selectedName: chosen.name,
      isCorrect,
      responseTimeMs,
      hintUsed: hintUsedThisQ,
    };
    const nextTrials = [...trials, trial];
    setTrials(nextTrials);

    if (isCorrect) {
      SpeechService.speak(
        `Yes! That is ${currentTarget.name}, your ${currentTarget.relationship}.`,
        0.85,
        lang
      );
      setFeedback(`✓ Correct! ${currentTarget.name} (${currentTarget.relationship})`);
    } else {
      SpeechService.speak(
        `This is ${currentTarget.name}, your ${currentTarget.relationship}.`,
        0.85,
        lang
      );
      setFeedback(`This is ${currentTarget.name} (${currentTarget.relationship}).`);
    }

    setTimeout(() => {
      if (index + 1 < Math.min(playable.length, 5)) {
        setIndex((i) => i + 1);
        setHintUsedThisQ(false);
        setFeedback(null);
        questionShownMsRef.current = Date.now();
      } else {
        setFinished(true);
        const correctCount = nextTrials.filter((t) => t.isCorrect).length;
        const wrongCount = nextTrials.length - correctCount;
        onComplete({
          gameId: 'familyRecognition',
          gameName: 'Family Recognition',
          cognitiveDomain: 'memory',
          startTime: startTimeRef.current,
          endTime: new Date().toISOString(),
          timeTakenMs: Math.max(1000, Date.now() - startMsRef.current),
          scorePct: Math.round((correctCount / Math.max(1, nextTrials.length)) * 100),
          correctAnswers: correctCount,
          wrongAnswers: wrongCount,
          skippedCount: 0,
          hintsUsed: nextTrials.filter((t) => t.hintUsed).length,
          completed: true,
          familyResults: nextTrials,
        });
      }
    }, 950);
  };

  return (
    <div className="nm-card" style={{ padding: 24, maxWidth: 760, margin: '0 auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 16 }}>
        <span
          style={{
            fontSize: 13,
            fontWeight: 800,
            padding: '4px 12px',
            borderRadius: 999,
            backgroundColor: THEME_TOKENS.colors.primarySoft,
            color: THEME_TOKENS.colors.primary,
          }}
        >
          👨‍👩‍👧 Family Recognition • Photo {index + 1} of {Math.min(playable.length, 5)}
        </span>
        {!finished && (
          <PrimaryButton
            variant="secondary"
            onClick={() => {
              setHintUsedThisQ(true);
              const clue = `Clue: ${currentTarget.relationship}. ${currentTarget.description}`;
              setFeedback(clue);
              SpeechService.speak(clue, 0.85, lang);
            }}
          >
            💡 Clue
          </PrimaryButton>
        )}
      </div>

      {!finished ? (
        <>
          <h2 style={{ margin: '0 0 14px 0', fontSize: 25, fontWeight: 900 }}>
            Who is in this photo?
          </h2>

          <div
            style={{
              backgroundColor: THEME_TOKENS.colors.surfaceMuted,
              borderRadius: 18,
              padding: 16,
              textAlign: 'center',
              marginBottom: 18,
            }}
          >
            <img
              src={currentTarget.photoDataUrl}
              alt="Family member to recognize"
              style={{
                maxHeight: 250,
                maxWidth: '100%',
                borderRadius: 14,
                objectFit: 'cover',
              }}
            />
          </div>

          {feedback && (
            <div
              role="status"
              style={{
                padding: '10px 14px',
                borderRadius: 12,
                marginBottom: 14,
                backgroundColor: THEME_TOKENS.colors.primarySoft,
                color: THEME_TOKENS.colors.primary,
                fontWeight: 700,
              }}
            >
              {feedback}
            </div>
          )}

          <div style={{ display: 'grid', gap: 12 }}>
            {options.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleSelectOption(opt)}
                className="nm-btn nm-btn-secondary"
                style={{ minHeight: 64, fontSize: 19, justifyContent: 'flex-start' }}
              >
                👤 {opt.name} — <span style={{ color: THEME_TOKENS.colors.textMuted }}>{opt.relationship}</span>
              </button>
            ))}
          </div>
        </>
      ) : (
        <div style={{ textAlign: 'center', padding: 20 }}>
          <div style={{ fontSize: 56, marginBottom: 10 }}>👨‍👩‍👧</div>
          <h3 style={{ fontSize: 24, fontWeight: 900, margin: '0 0 8px 0' }}>
            Family Recognition Complete!
          </h3>
          <p style={{ fontSize: 17, color: THEME_TOKENS.colors.textSecondary, marginBottom: 18 }}>
            Your family recognition score is synced for your caregiver.
          </p>
          <PrimaryButton variant="primary" onClick={onExit}>
            ← Back to Home
          </PrimaryButton>
        </div>
      )}
    </div>
  );
};
