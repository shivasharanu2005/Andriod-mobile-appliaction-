import { useCallback, useEffect, useRef } from 'react';
import { CognitiveDomain } from '../core/index.js';
import { AnalyticsDomain, GameTypeId } from '../types/analytics.js';
import { GameSessionService, RecordAnswerParams } from '../services/gameSessionService.js';
import { safeRandomUUID } from '../utils/uuid.js';

export interface OpenUnansweredQuestionSnapshot {
  questionId: string;
  questionIndex: number;
  prompt?: string;
  responseTimeMs: number;
  hintsCount?: number;
  attemptsCount?: number;
}

export interface UseGameSessionLifecycleOptions {
  gameType: GameTypeId;
  cognitiveDomain: AnalyticsDomain;
  coreDomain?: CognitiveDomain;
  difficultyLevel: number;
  patientId?: string;
  autoStart?: boolean;
  /** Optional getter for an open unanswered question so interrupted sessions record skipped/noResponse accurately */
  getOpenQuestion?: () => OpenUnansweredQuestionSnapshot | undefined;
}

/**
 * Shared React hook ensuring every game creates a durable GameSession record,
 * writes each question answer immediately, and flushes unfinished sessions
 * if the patient exits early or closes the app/tab mid-session.
 */
export function useGameSessionLifecycle(options: UseGameSessionLifecycleOptions) {
  const {
    gameType,
    cognitiveDomain,
    coreDomain,
    difficultyLevel,
    patientId,
    autoStart = true,
    getOpenQuestion,
  } = options;

  const sessionIdRef = useRef<string | null>(null);
  const completedRef = useRef<boolean>(false);
  const mountedAtRef = useRef<number>(Date.now());
  const gameTypeRef = useRef(gameType);
  const domainRef = useRef(cognitiveDomain);
  const coreDomainRef = useRef(coreDomain);
  const difficultyRef = useRef(difficultyLevel);
  const patientIdRef = useRef(patientId);
  const getOpenQuestionRef = useRef(getOpenQuestion);

  gameTypeRef.current = gameType;
  domainRef.current = cognitiveDomain;
  coreDomainRef.current = coreDomain;
  difficultyRef.current = difficultyLevel;
  patientIdRef.current = patientId;
  getOpenQuestionRef.current = getOpenQuestion;

  const startOrEnsureSession = useCallback(
    (explicitId?: string, overrideDiff?: number): string => {
      if (sessionIdRef.current && !completedRef.current && !explicitId) {
        return sessionIdRef.current;
      }
      const created = GameSessionService.startSession({
        sessionId: explicitId || safeRandomUUID(),
        patientId: patientIdRef.current,
        gameType: gameTypeRef.current,
        cognitiveDomain: domainRef.current,
        coreDomain: coreDomainRef.current,
        difficultyLevel: overrideDiff ?? difficultyRef.current,
      });
      sessionIdRef.current = created.sessionId;
      completedRef.current = created.completed;
      return created.sessionId;
    },
    []
  );

  const recordAnswer = useCallback(
    (params: Omit<RecordAnswerParams, 'sessionId'>) => {
      const sid = startOrEnsureSession();
      return GameSessionService.recordQuestionAnswer(
        { ...params, sessionId: sid },
        patientIdRef.current
      );
    },
    [startOrEnsureSession]
  );

  const completeSession = useCallback(() => {
    const sid = sessionIdRef.current;
    if (!sid || completedRef.current) return;
    completedRef.current = true;
    GameSessionService.completeSession(sid, patientIdRef.current);
  }, []);

  const flushIncomplete = useCallback(() => {
    const sid = sessionIdRef.current;
    if (!sid || completedRef.current) return;
    // Guard against React StrictMode synchronous dev unmount->remount (< 250ms with 0 interactions)
    const elapsedMountMs = Date.now() - mountedAtRef.current;
    const existing = GameSessionService.getSessions(patientIdRef.current).find(
      (s) => s.sessionId === sid
    );
    const hasAnsweredQuestions = (existing?.totalQuestions || 0) > 0;
    const openQ = getOpenQuestionRef.current ? getOpenQuestionRef.current() : undefined;
    const hasOpenActivity =
      openQ &&
      (elapsedMountMs >= 800 ||
        (openQ.attemptsCount || 0) > 0 ||
        (openQ.hintsCount || 0) > 0);

    if (!hasAnsweredQuestions && !hasOpenActivity) {
      return;
    }

    GameSessionService.finalizeIncompleteSession(
      sid,
      hasOpenActivity ? openQ : undefined,
      patientIdRef.current
    );
  }, []);

  const resetForNewSession = useCallback(
    (nextDifficulty?: number) => {
      if (sessionIdRef.current && !completedRef.current) {
        flushIncomplete();
      }
      completedRef.current = false;
      sessionIdRef.current = null;
      mountedAtRef.current = Date.now();
      return startOrEnsureSession(safeRandomUUID(), nextDifficulty);
    },
    [flushIncomplete, startOrEnsureSession]
  );

  useEffect(() => {
    mountedAtRef.current = Date.now();
    if (autoStart) {
      startOrEnsureSession();
    }

    const handleBeforeUnload = () => {
      flushIncomplete();
    };
    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        flushIncomplete();
      }
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('pagehide', handleBeforeUnload);
      window.addEventListener('beforeunload', handleBeforeUnload);
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('pagehide', handleBeforeUnload);
        window.removeEventListener('beforeunload', handleBeforeUnload);
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
      flushIncomplete();
    };
  }, [autoStart, startOrEnsureSession, flushIncomplete]);

  return {
    getSessionId: () => sessionIdRef.current,
    startOrEnsureSession,
    recordAnswer,
    completeSession,
    flushIncomplete,
    resetForNewSession,
  };
}
