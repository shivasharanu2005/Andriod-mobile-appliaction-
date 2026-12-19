import React, { useState, useRef } from 'react';
import { SpeechService, SupportedAppLanguage } from '../audio/speechService.js';
import { useLocalization } from '../localization/index.js';
import { GameResultPayload } from '../types/app.js';
import { PrimaryButton } from '../components/ui/DesignSystem.js';
import { THEME_TOKENS } from '../styles/theme.js';

interface MarketItem {
  id: string;
  name: string;
  icon: string;
  priceRs: number;
}

const MARKET_POOL: MarketItem[] = [
  { id: 'tea', name: 'Assam Tea', icon: '🍵', priceRs: 40 },
  { id: 'rice', name: 'Joha Rice', icon: '🍚', priceRs: 60 },
  { id: 'banana', name: 'Banana', icon: '🍌', priceRs: 30 },
  { id: 'milk', name: 'Fresh Milk', icon: '🥛', priceRs: 35 },
  { id: 'tomato', name: 'Tomatoes', icon: '🍅', priceRs: 25 },
  { id: 'honey', name: 'Forest Honey', icon: '🍯', priceRs: 80 },
  { id: 'lemon', name: 'Kaji Nemu Lemon', icon: '🍋', priceRs: 20 },
  { id: 'ginger', name: 'Ginger', icon: '🫚', priceRs: 15 },
];

const SHOPPING_ROUNDS: Array<{ targetIds: string[]; title: string }> = [
  { title: 'Morning Tea List', targetIds: ['tea', 'milk'] },
  { title: 'Fresh Fruit & Honey', targetIds: ['banana', 'honey', 'lemon'] },
  { title: 'Kitchen Staples', targetIds: ['rice', 'tomato', 'ginger'] },
];

export const VirtualShoppingGame: React.FC<{
  onComplete: (result: GameResultPayload) => void;
  onExit: () => void;
}> = ({ onComplete, onExit }) => {
  const { language } = useLocalization();
  const lang = (language as SupportedAppLanguage) || 'en';
  const startTimeRef = useRef<string>(new Date().toISOString());
  const startMsRef = useRef<number>(Date.now());

  const [roundIdx, setRoundIdx] = useState(0);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [correctCount, setCorrectCount] = useState(0);
  const [wrongCount, setWrongCount] = useState(0);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [finished, setFinished] = useState(false);

  const currentRound = SHOPPING_ROUNDS[roundIdx];
  const targetItems = MARKET_POOL.filter((item) => currentRound.targetIds.includes(item.id));

  const toggleItem = (id: string) => {
    if (finished) return;
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleHint = () => {
    setHintsUsed((h) => h + 1);
    const missing = targetItems.find((t) => !selectedIds.includes(t.id)) || targetItems[0];
    const msg = `Look for ${missing.name} on your list.`;
    setFeedback(msg);
    SpeechService.speak(msg, 0.85, lang);
  };

  const handleCheckBasket = () => {
    const pickedTargets = currentRound.targetIds.filter((id) => selectedIds.includes(id));
    const extraWrong = selectedIds.filter((id) => !currentRound.targetIds.includes(id));
    const isPerfect =
      pickedTargets.length === currentRound.targetIds.length && extraWrong.length === 0;

    const nextCorrect = correctCount + (isPerfect ? 1 : 0);
    const nextWrong = wrongCount + (isPerfect ? 0 : 1);
    setCorrectCount(nextCorrect);
    setWrongCount(nextWrong);

    if (!isPerfect) {
      const msg = 'Check your list again carefully — some items did not match.';
      setFeedback(msg);
      SpeechService.speak(msg, 0.85, lang);
      return;
    }

    if (roundIdx + 1 < SHOPPING_ROUNDS.length) {
      const nextIdx = roundIdx + 1;
      setRoundIdx(nextIdx);
      setSelectedIds([]);
      setFeedback('Great shopping! Here is your next list.');
      SpeechService.speak('Great shopping! Next list.', 0.85, lang);
    } else {
      setFinished(true);
      const totalAttempts = nextCorrect + nextWrong;
      const scorePct = Math.round((nextCorrect / Math.max(1, totalAttempts)) * 100);
      SpeechService.speak('Wonderful! All market items collected.', 0.85, lang);
      onComplete({
        gameId: 'virtualShopping',
        gameName: 'Virtual Shopping',
        cognitiveDomain: 'executive',
        startTime: startTimeRef.current,
        endTime: new Date().toISOString(),
        timeTakenMs: Math.max(1000, Date.now() - startMsRef.current),
        scorePct,
        correctAnswers: nextCorrect,
        wrongAnswers: nextWrong,
        skippedCount: 0,
        hintsUsed,
        completed: true,
      });
    }
  };

  return (
    <div className="nm-card" style={{ padding: 24, maxWidth: 820, margin: '0 auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 18 }}>
        <div>
          <span
            style={{
              display: 'inline-block',
              fontSize: 13,
              fontWeight: 800,
              padding: '4px 12px',
              borderRadius: 999,
              backgroundColor: THEME_TOKENS.colors.primarySoft,
              color: THEME_TOKENS.colors.primary,
              marginBottom: 8,
            }}
          >
            🛒 Virtual Shopping • List {roundIdx + 1} of {SHOPPING_ROUNDS.length}
          </span>
          <h2 style={{ margin: 0, fontSize: 26, fontWeight: 900 }}>{currentRound.title}</h2>
        </div>
        {!finished && (
          <PrimaryButton variant="secondary" onClick={handleHint}>
            💡 Hint
          </PrimaryButton>
        )}
      </div>

      {!finished ? (
        <>
          <div
            style={{
              backgroundColor: THEME_TOKENS.colors.primarySoft,
              border: `1.5px solid ${THEME_TOKENS.colors.primaryBorder}`,
              borderRadius: 16,
              padding: 16,
              marginBottom: 20,
            }}
          >
            <div style={{ fontWeight: 800, fontSize: 17, marginBottom: 8 }}>
              Please pick these items for your basket:
            </div>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              {targetItems.map((item) => (
                <span
                  key={item.id}
                  style={{
                    backgroundColor: '#FFFFFF',
                    border: `1.5px solid ${THEME_TOKENS.colors.border}`,
                    borderRadius: 12,
                    padding: '8px 14px',
                    fontSize: 17,
                    fontWeight: 800,
                  }}
                >
                  {item.icon} {item.name} (₹{item.priceRs})
                </span>
              ))}
            </div>
          </div>

          {feedback && (
            <div
              role="status"
              style={{
                padding: '10px 14px',
                borderRadius: 12,
                marginBottom: 16,
                backgroundColor: THEME_TOKENS.colors.semantic.pending.bg,
                color: THEME_TOKENS.colors.semantic.pending.text,
                fontWeight: 700,
              }}
            >
              {feedback}
            </div>
          )}

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
              gap: 12,
              marginBottom: 20,
            }}
          >
            {MARKET_POOL.map((item) => {
              const picked = selectedIds.includes(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => toggleItem(item.id)}
                  style={{
                    minHeight: 86,
                    padding: 14,
                    borderRadius: 16,
                    border: picked
                      ? `3px solid ${THEME_TOKENS.colors.primary}`
                      : `1.5px solid ${THEME_TOKENS.colors.border}`,
                    backgroundColor: picked ? THEME_TOKENS.colors.primarySoft : '#FFFFFF',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 4,
                    fontWeight: 800,
                    fontSize: 16,
                  }}
                >
                  <span style={{ fontSize: 30 }}>{item.icon}</span>
                  <span>{item.name}</span>
                  <span style={{ fontSize: 13, color: THEME_TOKENS.colors.textMuted }}>
                    ₹{item.priceRs} {picked ? '✓ In Basket' : ''}
                  </span>
                </button>
              );
            })}
          </div>

          <PrimaryButton variant="primary" fullWidth onClick={handleCheckBasket}>
            ✓ Check My Market Basket
          </PrimaryButton>
        </>
      ) : (
        <div style={{ textAlign: 'center', padding: 20 }}>
          <div style={{ fontSize: 56, marginBottom: 10 }}>🎉</div>
          <h3 style={{ fontSize: 24, fontWeight: 900, margin: '0 0 8px 0' }}>
            Market Shopping Complete!
          </h3>
          <p style={{ fontSize: 17, color: THEME_TOKENS.colors.textSecondary, marginBottom: 18 }}>
            Your progress has been saved automatically for your caregiver.
          </p>
          <PrimaryButton variant="primary" onClick={onExit}>
            ← Back to Home
          </PrimaryButton>
        </div>
      )}
    </div>
  );
};
