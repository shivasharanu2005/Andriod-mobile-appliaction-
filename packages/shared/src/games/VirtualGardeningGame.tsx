import React, { useState, useEffect, useRef } from 'react';
import { SpeechService, SupportedAppLanguage } from '../audio/speechService.js';
import { useLocalization } from '../localization/index.js';
import { GameLevelHeader } from '../components/common/GameLevelHeader.js';
import { GameLevelManager } from '../services/GameLevelManager.js';
import { OfflineStorageService } from '../storage/localStorage.js';
import { useGameSessionLifecycle } from '../hooks/useGameSessionLifecycle.js';
import { PrimaryButton } from '../components/ui/DesignSystem.js';
import { THEME_TOKENS } from '../styles/theme.js';

interface GardenStep {
  id: string;
  label: string;
  icon: string;
  instruction: string;
}

interface GardenPlantScenario {
  name: string;
  icon: string;
  steps: GardenStep[];
}

const GARDEN_STEPS_POOL: Record<string, GardenStep> = {
  soil: {
    id: 'soil',
    label: 'Loosen Soil',
    icon: '🪴',
    instruction: 'Gently loosen fresh garden soil in the pot.',
  },
  compost: {
    id: 'compost',
    label: 'Add Compost',
    icon: '🌱',
    instruction: 'Mix organic compost to nourish the roots.',
  },
  seed: {
    id: 'seed',
    label: 'Plant Seed',
    icon: '🌰',
    instruction: 'Place the seed gently under the soil.',
  },
  water: {
    id: 'water',
    label: 'Water Plant',
    icon: '💧',
    instruction: 'Pour clean morning water around the base.',
  },
  sunlight: {
    id: 'sunlight',
    label: 'Give Sunlight',
    icon: '☀️',
    instruction: 'Move the pot to warm morning sunlight.',
  },
  prune: {
    id: 'prune',
    label: 'Trim Dry Leaves',
    icon: '✂️',
    instruction: 'Trim dry leaves so new buds can grow.',
  },
  harvest: {
    id: 'harvest',
    label: 'Harvest Bloom',
    icon: '🌸',
    instruction: 'Pick the fresh bloom or tea leaves with care.',
  },
};

const GARDEN_PLANTS = [
  { name: 'Assam Tea Bush', icon: '🍵' },
  { name: 'Marigold Flower', icon: '🌼' },
  { name: 'Kopou Orchid', icon: '🌺' },
  { name: 'Tulsi (Holy Basil)', icon: '🌿' },
  { name: 'Jasmine Vine', icon: '🪷' },
];

function buildScenarioForLevel(level: number): GardenPlantScenario {
  const plant = GARDEN_PLANTS[(level - 1) % GARDEN_PLANTS.length];
  let stepIds: string[];
  if (level <= 8) {
    stepIds = ['soil', 'seed', 'water', 'harvest'];
  } else if (level <= 18) {
    stepIds = ['soil', 'compost', 'seed', 'water', 'sunlight'];
  } else {
    stepIds = ['soil', 'compost', 'seed', 'water', 'sunlight', 'prune', 'harvest'];
  }

  return {
    name: plant.name,
    icon: plant.icon,
    steps: stepIds.map((id) => GARDEN_STEPS_POOL[id]),
  };
}

export const VirtualGardeningGame: React.FC<{ onExit?: () => void }> = ({ onExit }) => {
  const { language } = useLocalization();
  const activePatientId = OfflineStorageService.getActivePatientId();

  const [currentLevel, setCurrentLevel] = useState<number>(() =>
    GameLevelManager.getGameLevel('virtualGardening', activePatientId)
  );
  const [scenario, setScenario] = useState<GardenPlantScenario>(() =>
    buildScenarioForLevel(GameLevelManager.getGameLevel('virtualGardening', activePatientId))
  );
  const [stepIndex, setStepIndex] = useState<number>(0);
  const [shuffledChoices, setShuffledChoices] = useState<GardenStep[]>([]);
  const [hintStepId, setHintStepId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'try'; text: string } | null>(null);
  const [completed, setCompleted] = useState<boolean>(false);
  const [levelStats, setLevelStats] = useState<{ correct: number; mistakes: number }>({
    correct: 0,
    mistakes: 0,
  });

  const stepShownAtRef = useRef<number>(Date.now());
  const stepHintsRef = useRef<number>(0);
  const stepAttemptsRef = useRef<number>(0);

  const { recordAnswer, completeSession, startOrEnsureSession } = useGameSessionLifecycle({
    gameType: 'virtualGardening',
    cognitiveDomain: 'executive',
    difficultyLevel: currentLevel,
    patientId: activePatientId,
    getOpenQuestion: () =>
      completed
        ? undefined
        : {
            questionId: `vg_l${currentLevel}_s${stepIndex}`,
            questionIndex: stepIndex,
            prompt: `Next step for ${scenario.name}`,
            responseTimeMs: Math.max(0, Date.now() - stepShownAtRef.current),
            hintsCount: stepHintsRef.current,
            attemptsCount: stepAttemptsRef.current,
          },
  });

  const prepareChoicesForScenario = (sc: GardenPlantScenario) => {
    const arr = [...sc.steps];
    for (let i = arr.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    setShuffledChoices(arr);
  };

  useEffect(() => {
    const sc = buildScenarioForLevel(currentLevel);
    setScenario(sc);
    prepareChoicesForScenario(sc);
    setStepIndex(0);
    setHintStepId(null);
    setFeedback(null);
    setCompleted(false);
    setLevelStats({ correct: 0, mistakes: 0 });
    stepShownAtRef.current = Date.now();
    stepHintsRef.current = 0;
    stepAttemptsRef.current = 0;
    SpeechService.speak(
      `Level ${currentLevel}. Let us grow ${sc.name}. Step 1: ${sc.steps[0].label}.`,
      0.85,
      (language as SupportedAppLanguage) || 'en'
    );
  }, [currentLevel, language]);

  const currentExpected = scenario.steps[stepIndex];
  const stageIcon =
    completed
      ? '🌺'
      : stepIndex === 0
      ? '🪴'
      : stepIndex < scenario.steps.length / 2
      ? '🌱'
      : stepIndex < scenario.steps.length - 1
      ? '🌿'
      : scenario.icon;

  const handleSelectStep = (chosen: GardenStep) => {
    if (completed || !currentExpected) return;
    const responseTimeMs = Math.max(250, Date.now() - stepShownAtRef.current);
    stepAttemptsRef.current += 1;

    if (chosen.id === currentExpected.id) {
      recordAnswer({
        questionId: `vg_l${currentLevel}_s${stepIndex}`,
        questionIndex: stepIndex,
        prompt: `${scenario.name} — Step ${stepIndex + 1}`,
        isCorrect: true,
        responseTimeMs,
        hintsCount: stepHintsRef.current,
        attemptsCount: stepAttemptsRef.current,
      });

      setLevelStats((prev) => ({ ...prev, correct: prev.correct + 1 }));
      setHintStepId(null);
      const nextIdx = stepIndex + 1;

      if (nextIdx >= scenario.steps.length) {
        setCompleted(true);
        const total = scenario.steps.length + levelStats.mistakes;
        const pct = Math.max(60, Math.round((scenario.steps.length / Math.max(1, total)) * 100));
        GameLevelManager.completeLevel('virtualGardening', currentLevel, pct, activePatientId);
        completeSession();
        setFeedback({
          kind: 'success',
          text: `Wonderful! Your ${scenario.name} grew healthy and bright.`,
        });
        SpeechService.speak(
          `Wonderful! Your ${scenario.name} has bloomed.`,
          0.85,
          (language as SupportedAppLanguage) || 'en'
        );
      } else {
        setStepIndex(nextIdx);
        stepShownAtRef.current = Date.now();
        stepHintsRef.current = 0;
        stepAttemptsRef.current = 0;
        setFeedback({
          kind: 'success',
          text: `Great job! Next: ${scenario.steps[nextIdx].instruction}`,
        });
        SpeechService.speak(
          `Well done! Next, ${scenario.steps[nextIdx].label}.`,
          0.85,
          (language as SupportedAppLanguage) || 'en'
        );
      }
    } else {
      recordAnswer({
        questionId: `vg_l${currentLevel}_s${stepIndex}`,
        questionIndex: stepIndex,
        prompt: `${scenario.name} — Step ${stepIndex + 1}`,
        isCorrect: false,
        responseTimeMs,
        hintsCount: stepHintsRef.current,
        attemptsCount: stepAttemptsRef.current,
      });
      setLevelStats((prev) => ({ ...prev, mistakes: prev.mistakes + 1 }));
      setFeedback({
        kind: 'try',
        text: `Gentle reminder: right now our plant needs "${currentExpected.label}".`,
      });
      SpeechService.speak(
        `Try ${currentExpected.label} first.`,
        0.85,
        (language as SupportedAppLanguage) || 'en'
      );
    }
  };

  const handleShowHint = () => {
    if (!currentExpected || completed) return;
    stepHintsRef.current += 1;
    setHintStepId(currentExpected.id);
    SpeechService.speak(
      `Hint: tap ${currentExpected.label}. ${currentExpected.instruction}`,
      0.85,
      (language as SupportedAppLanguage) || 'en'
    );
  };

  const handleNextLevel = () => {
    const next = Math.min(30, currentLevel + 1);
    startOrEnsureSession(undefined, next);
    setCurrentLevel(next);
  };

  return (
    <div style={{ maxWidth: 820, margin: '0 auto' }}>
      <GameLevelHeader
        gameId="virtualGardening"
        currentLevel={currentLevel}
        onSelectLevel={(lvl) => {
          startOrEnsureSession(undefined, lvl);
          setCurrentLevel(lvl);
        }}
        gameTitle="Virtual Gardening"
      />

      <div
        className="nm-card"
        style={{
          padding: 24,
          backgroundColor: THEME_TOKENS.colors.surface,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 12,
            marginBottom: 20,
          }}
        >
          <div>
            <span
              style={{
                display: 'inline-block',
                fontSize: 13,
                fontWeight: 800,
                backgroundColor: THEME_TOKENS.colors.semantic.done.bg,
                color: THEME_TOKENS.colors.semantic.done.text,
                border: `1px solid ${THEME_TOKENS.colors.semantic.done.border}`,
                padding: '4px 12px',
                borderRadius: 999,
                marginBottom: 8,
              }}
            >
              🌿 Virtual Gardening • Level {currentLevel}
            </span>
            <h2 style={{ margin: 0, fontSize: 26, fontWeight: 900, color: '#0F172A' }}>
              Grow Your {scenario.name}
            </h2>
          </div>

          {!completed && (
            <PrimaryButton variant="secondary" onClick={handleShowHint}>
              💡 Gentle Hint
            </PrimaryButton>
          )}
        </div>

        {/* Visual Garden Plot */}
        <div
          style={{
            backgroundColor: '#F0FDF4',
            border: '2px solid #86EFAC',
            borderRadius: 20,
            padding: 24,
            textAlign: 'center',
            marginBottom: 22,
          }}
        >
          <div style={{ fontSize: 72, lineHeight: 1.1, marginBottom: 12 }}>{stageIcon}</div>
          <div style={{ fontSize: 18, fontWeight: 800, color: '#14532D', marginBottom: 6 }}>
            {completed
              ? `${scenario.name} is in full bloom!`
              : `Step ${stepIndex + 1} of ${scenario.steps.length}: ${currentExpected?.label}`}
          </div>
          {!completed && currentExpected && (
            <p style={{ margin: 0, fontSize: 16, color: '#166534' }}>{currentExpected.instruction}</p>
          )}

          {/* Step progress dots */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'center',
              flexWrap: 'wrap',
              gap: 8,
              marginTop: 16,
            }}
          >
            {scenario.steps.map((s, idx) => {
              const isDone = completed || idx < stepIndex;
              const isCurrent = !completed && idx === stepIndex;
              return (
                <div
                  key={s.id}
                  style={{
                    padding: '6px 12px',
                    borderRadius: 12,
                    fontSize: 13,
                    fontWeight: 700,
                    backgroundColor: isDone ? '#15803D' : isCurrent ? '#FFFFFF' : '#DCFCE7',
                    color: isDone ? '#FFFFFF' : '#14532D',
                    border: isCurrent ? '2px solid #0F766E' : '1px solid #86EFAC',
                  }}
                >
                  {isDone ? '✓ ' : `${idx + 1}. `}
                  {s.icon} {s.label}
                </div>
              );
            })}
          </div>
        </div>

        {feedback && (
          <div
            role="status"
            style={{
              padding: '12px 16px',
              borderRadius: 14,
              marginBottom: 18,
              fontSize: 16,
              fontWeight: 700,
              backgroundColor:
                feedback.kind === 'success'
                  ? THEME_TOKENS.colors.semantic.done.bg
                  : THEME_TOKENS.colors.semantic.pending.bg,
              color:
                feedback.kind === 'success'
                  ? THEME_TOKENS.colors.semantic.done.text
                  : THEME_TOKENS.colors.semantic.pending.text,
              border: `1.5px solid ${
                feedback.kind === 'success'
                  ? THEME_TOKENS.colors.semantic.done.border
                  : THEME_TOKENS.colors.semantic.pending.border
              }`,
            }}
          >
            {feedback.text}
          </div>
        )}

        {!completed ? (
          <div>
            <p style={{ fontSize: 16, fontWeight: 700, color: '#334155', marginBottom: 12 }}>
              Choose the next gardening action:
            </p>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
                gap: 14,
              }}
            >
              {shuffledChoices.map((step) => {
                const isHinted = hintStepId === step.id;
                const alreadyUsed = scenario.steps.slice(0, stepIndex).some((s) => s.id === step.id);
                return (
                  <button
                    key={step.id}
                    type="button"
                    disabled={alreadyUsed}
                    onClick={() => handleSelectStep(step)}
                    style={{
                      minHeight: 88,
                      padding: 16,
                      borderRadius: 16,
                      border: isHinted
                        ? '3px solid #0F766E'
                        : alreadyUsed
                        ? '1.5px solid #E2E8F0'
                        : '2px solid #CBD5E1',
                      backgroundColor: isHinted
                        ? '#F0FDFA'
                        : alreadyUsed
                        ? '#F8FAFC'
                        : '#FFFFFF',
                      opacity: alreadyUsed ? 0.5 : 1,
                      cursor: alreadyUsed ? 'default' : 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 8,
                      fontWeight: 800,
                      fontSize: 16,
                      color: '#0F172A',
                      boxShadow: isHinted ? '0 4px 14px rgba(15, 118, 110, 0.2)' : undefined,
                    }}
                  >
                    <span style={{ fontSize: 30 }} aria-hidden="true">
                      {step.icon}
                    </span>
                    <span>{step.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap', marginTop: 12 }}>
            <PrimaryButton variant="primary" onClick={handleNextLevel}>
              🌿 Next Plant (Level {Math.min(30, currentLevel + 1)}) ▶
            </PrimaryButton>
            {onExit && (
              <PrimaryButton variant="secondary" onClick={onExit}>
                ← Back to Dashboard
              </PrimaryButton>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default VirtualGardeningGame;
