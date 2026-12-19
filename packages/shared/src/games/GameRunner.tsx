import React, { useEffect, useRef } from 'react';
import { CognitiveObservation } from '../core/index.js';
import {
  ALL_GAMES,
  FamilyPhotoDoc,
  GameId,
  GameResultPayload,
} from '../types/app.js';
import { OfflineStorageService } from '../storage/localStorage.js';
import { MemoryShoppingRecall } from './MemoryShoppingRecall.js';
import PictureRecognitionGame from './PictureRecognitionGame.js';
import SimpleJigsawPuzzle from './SimpleJigsawPuzzle.js';
import { VirtualShoppingGame } from './VirtualShoppingGame.js';
import { SafetySimulatorGame } from './SafetySimulatorGame.js';
import { MusicMemoryGame } from './MusicMemoryGame.js';
import { CloudFamilyRecognitionGame } from './CloudFamilyRecognitionGame.js';
import { VirtualGardeningGame } from './VirtualGardeningGame.js';
import WittyWords from './wittywords.js';
import ShapeFindingGame from './ShapeFindingGame.js';
import { PrimaryButton } from '../components/ui/DesignSystem.js';

interface Props {
  gameId: GameId;
  patientId: string;
  familyPhotos: FamilyPhotoDoc[];
  onCompleteSession: (result: GameResultPayload) => void;
  onExit: () => void;
}

const GAME_ID_TO_INTERNAL_TYPES: Partial<Record<GameId, string[]>> = {
  pictureRecognition: ['pictureRecognition'],
  jigsawPuzzle: ['jigsawPuzzle'],
  virtualGardening: ['virtualGardening'],
  wordArrangement: ['wordArrangement'],
  shapeRecognition: ['shapeRecognition'],
};

export const GameRunner: React.FC<Props> = ({
  gameId,
  patientId,
  familyPhotos,
  onCompleteSession,
  onExit,
}) => {
  const uploadedSessionIdsRef = useRef<Set<string>>(new Set());
  const mountedAtRef = useRef<number>(Date.now());
  const meta = ALL_GAMES.find((g) => g.id === gameId) || ALL_GAMES[0];

  // Bridge local GameSessionService completions for legacy standalone games
  useEffect(() => {
    const internalTypes = GAME_ID_TO_INTERNAL_TYPES[gameId];
    if (!internalTypes) return;

    const syncCompletedLocalSessions = () => {
      const pid = OfflineStorageService.getActivePatientId();
      const sessions = OfflineStorageService.getGameSessions(pid);
      const matching = sessions.filter(
        (s) =>
          internalTypes.includes(s.gameType) &&
          s.completed &&
          new Date(s.startTime).getTime() >= mountedAtRef.current - 5000 &&
          !uploadedSessionIdsRef.current.has(s.sessionId)
      );

      for (const s of matching) {
        uploadedSessionIdsRef.current.add(s.sessionId);
        const total = Math.max(1, s.correctAnswers + s.wrongAnswers);
        const scorePct = Math.round((s.correctAnswers / total) * 100);
        onCompleteSession({
          gameId,
          gameName: meta.title,
          cognitiveDomain: meta.domain,
          startTime: s.startTime,
          endTime: s.endTime || new Date().toISOString(),
          timeTakenMs: Math.max(1000, s.durationSeconds * 1000),
          scorePct,
          correctAnswers: s.correctAnswers,
          wrongAnswers: s.wrongAnswers,
          skippedCount: s.skippedCount,
          hintsUsed: s.hintsUsed,
          completed: true,
        });
      }
    };

    window.addEventListener('ner_mind_game_sessions_updated', syncCompletedLocalSessions);
    return () => {
      window.removeEventListener('ner_mind_game_sessions_updated', syncCompletedLocalSessions);
    };
  }, [gameId, meta.domain, meta.title, onCompleteSession]);

  const handleExit = () => {
    // Also flush any in-progress answered session before leaving
    const internalTypes = GAME_ID_TO_INTERNAL_TYPES[gameId];
    if (internalTypes) {
      const pid = OfflineStorageService.getActivePatientId();
      const sessions = OfflineStorageService.getGameSessions(pid);
      const candidate = sessions.find(
        (s) =>
          internalTypes.includes(s.gameType) &&
          s.totalQuestions > 0 &&
          new Date(s.startTime).getTime() >= mountedAtRef.current - 5000 &&
          !uploadedSessionIdsRef.current.has(s.sessionId)
      );
      if (candidate) {
        uploadedSessionIdsRef.current.add(candidate.sessionId);
        const total = Math.max(1, candidate.correctAnswers + candidate.wrongAnswers);
        onCompleteSession({
          gameId,
          gameName: meta.title,
          cognitiveDomain: meta.domain,
          startTime: candidate.startTime,
          endTime: candidate.endTime || new Date().toISOString(),
          timeTakenMs: Math.max(1000, candidate.durationSeconds * 1000),
          scorePct: Math.round((candidate.correctAnswers / total) * 100),
          correctAnswers: candidate.correctAnswers,
          wrongAnswers: candidate.wrongAnswers,
          skippedCount: candidate.skippedCount,
          hintsUsed: candidate.hintsUsed,
          completed: candidate.completed,
        });
      }
    }
    onExit();
  };

  const handleMemoryObservation = (obs: CognitiveObservation) => {
    const endIso = obs.timestamp || new Date().toISOString();
    const durationMs = Math.max(1000, obs.metrics.completionTimeMs || 5000);
    const startIso = new Date(new Date(endIso).getTime() - durationMs).toISOString();
    const scorePct = Math.round(obs.metrics.rawScore * 100);

    onCompleteSession({
      gameId: 'memoryGames',
      gameName: 'Memory Games',
      cognitiveDomain: 'memory',
      startTime: startIso,
      endTime: endIso,
      timeTakenMs: durationMs,
      scorePct,
      correctAnswers: obs.metrics.itemsCorrect,
      wrongAnswers: Math.max(0, obs.metrics.itemsPresented - obs.metrics.itemsCorrect),
      skippedCount: 0,
      hintsUsed: obs.metrics.cueAssistanceCount || 0,
      completed: true,
    });
  };

  return (
    <div style={{ maxWidth: 920, margin: '0 auto', paddingBottom: 40 }} data-patient-id={patientId}>
      <div style={{ marginBottom: 16 }}>
        <PrimaryButton variant="secondary" onClick={handleExit} style={{ minHeight: 52, fontSize: 17 }}>
          ← Back to Home
        </PrimaryButton>
      </div>

      {gameId === 'memoryGames' && (
        <MemoryShoppingRecall
          difficulty={1}
          onComplete={handleMemoryObservation}
          onExit={handleExit}
        />
      )}
      {gameId === 'pictureRecognition' && <PictureRecognitionGame onExit={handleExit} />}
      {gameId === 'jigsawPuzzle' && <SimpleJigsawPuzzle />}
      {gameId === 'virtualShopping' && (
        <VirtualShoppingGame onComplete={onCompleteSession} onExit={handleExit} />
      )}
      {gameId === 'safetySimulator' && (
        <SafetySimulatorGame onComplete={onCompleteSession} onExit={handleExit} />
      )}
      {gameId === 'musicMemory' && (
        <MusicMemoryGame onComplete={onCompleteSession} onExit={handleExit} />
      )}
      {gameId === 'familyRecognition' && (
        <CloudFamilyRecognitionGame
          photos={familyPhotos}
          onComplete={onCompleteSession}
          onExit={handleExit}
        />
      )}
      {gameId === 'virtualGardening' && <VirtualGardeningGame onExit={handleExit} />}
      {gameId === 'wordArrangement' && <WittyWords />}
      {gameId === 'shapeRecognition' && <ShapeFindingGame />}
    </div>
  );
};
