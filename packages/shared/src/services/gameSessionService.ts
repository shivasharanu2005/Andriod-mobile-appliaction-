import { CognitiveDomain, CognitiveObservation } from '../core/index.js';
import {
  AnalyticsDomain,
  FamilyRecognitionQuestionDetail,
  GameSession,
  GameTypeId,
  QuestionAttemptRecord,
  mapCoreDomainToAnalytics,
} from '../types/analytics.js';
import { OfflineStorageService } from '../storage/localStorage.js';
import { RecognitionAttempt } from '../storage/indexedDbStorage.js';
import { safeRandomUUID } from '../utils/uuid.js';

const STORAGE_KEY_FACE_EXPOSURES = 'ner_mind_face_exposures_v1';
const STORAGE_KEY_SESSION_MIGRATED = 'ner_mind_game_sessions_migrated_v1';

export interface FaceExposureStats {
  familyMemberId: string;
  familyMemberName: string;
  relationship: string;
  timesShown: number;
  correctCount: number;
  withoutHelpCount: number;
  wrongCount: number;
  hintsUsedCount: number;
  lastShownAt: string;
}

export interface StartSessionParams {
  sessionId?: string;
  patientId?: string;
  gameType: GameTypeId;
  cognitiveDomain: AnalyticsDomain;
  coreDomain?: CognitiveDomain;
  difficultyLevel: number;
  totalPlannedQuestions?: number;
}

export interface RecordAnswerParams {
  sessionId: string;
  questionId: string;
  questionIndex: number;
  prompt?: string;
  isCorrect: boolean;
  wasSkipped?: boolean;
  responseTimeMs: number;
  attemptsCount?: number;
  hintUsed?: boolean;
  hintsCount?: number;
  familyRecognition?: FamilyRecognitionQuestionDetail;
}

function recomputeSessionAggregates(session: GameSession, nowIso: string): GameSession {
  const questions = session.questions;
  const totalQuestions = questions.length;
  const correctAnswers = questions.filter((q) => !q.wasSkipped && q.isCorrect).length;
  const wrongAnswers = questions.filter((q) => !q.wasSkipped && !q.isCorrect).length;
  const skippedCount = questions.filter((q) => q.wasSkipped).length;
  const questionResponseTimesMs = questions
    .filter((q) => !q.wasSkipped && q.responseTimeMs >= 0)
    .map((q) => Math.round(q.responseTimeMs));
  const averageResponseTimeMs =
    questionResponseTimesMs.length > 0
      ? Math.round(
          questionResponseTimesMs.reduce((sum, ms) => sum + ms, 0) / questionResponseTimesMs.length
        )
      : null;
  const hintsUsed = questions.reduce((sum, q) => sum + (q.hintsCount || (q.hintUsed ? 1 : 0)), 0);
  const attemptsPerQuestion = questions.map((q) => q.attemptsCount || 1);

  const startMs = new Date(session.startTime).getTime();
  const endMs = new Date(nowIso).getTime();
  const durationSeconds =
    Number.isFinite(startMs) && Number.isFinite(endMs) && endMs >= startMs
      ? Math.max(0, Math.round((endMs - startMs) / 1000))
      : session.durationSeconds;

  return {
    ...session,
    endTime: nowIso,
    durationSeconds,
    totalQuestions,
    correctAnswers,
    wrongAnswers,
    skippedCount,
    averageResponseTimeMs,
    questionResponseTimesMs,
    hintsUsed,
    attemptsPerQuestion,
    updatedAt: nowIso,
  };
}

export class GameSessionService {
  private static migrationInFlightOrDone: Set<string> = new Set();

  /**
   * Starts and persists an active GameSession immediately so even a crash or
   * mid-session exit leaves a valid timestamped record on disk.
   */
  public static startSession(params: StartSessionParams): GameSession {
    const patientId = params.patientId || OfflineStorageService.getActivePatientId();
    const sessionId = params.sessionId || safeRandomUUID();

    // Resume existing session if already persisted (e.g. restored sessionId)
    const existing = OfflineStorageService.getGameSessions(patientId).find(
      (s) => s.sessionId === sessionId
    );
    if (existing) {
      return existing;
    }

    const nowIso = new Date().toISOString();
    const session: GameSession = {
      sessionId,
      patientId,
      gameType: params.gameType,
      cognitiveDomain: params.cognitiveDomain,
      coreDomain: params.coreDomain,
      startTime: nowIso,
      endTime: null,
      durationSeconds: 0,
      difficultyLevel: Math.max(1, params.difficultyLevel || 1),
      completed: false,
      totalQuestions: 0,
      correctAnswers: 0,
      wrongAnswers: 0,
      skippedCount: 0,
      averageResponseTimeMs: null,
      questionResponseTimesMs: [],
      hintsUsed: 0,
      attemptsPerQuestion: [],
      questions: [],
      updatedAt: nowIso,
    };

    OfflineStorageService.upsertGameSession(session);
    return session;
  }

  /**
   * Tracks whenever a family face card is shown in a question so `timesShown`
   * stays accurate even if the session is closed before an answer is tapped.
   */
  public static recordFaceShown(
    member: { id: string; name: string; relationship: string },
    patientId?: string
  ): void {
    const pid = patientId || OfflineStorageService.getActivePatientId();
    const map = OfflineStorageService.getUserScopedData<Record<string, FaceExposureStats>>(
      STORAGE_KEY_FACE_EXPOSURES,
      {},
      pid
    );
    const nowIso = new Date().toISOString();
    const prev = map[member.id];
    map[member.id] = {
      familyMemberId: member.id,
      familyMemberName: member.name,
      relationship: member.relationship || 'Family',
      timesShown: (prev?.timesShown || 0) + 1,
      correctCount: prev?.correctCount || 0,
      withoutHelpCount: prev?.withoutHelpCount || 0,
      wrongCount: prev?.wrongCount || 0,
      hintsUsedCount: prev?.hintsUsedCount || 0,
      lastShownAt: nowIso,
    };
    OfflineStorageService.setUserScopedData(STORAGE_KEY_FACE_EXPOSURES, map, pid);
  }

  public static getFaceExposures(patientId?: string): Record<string, FaceExposureStats> {
    const pid = patientId || OfflineStorageService.getActivePatientId();
    return OfflineStorageService.getUserScopedData<Record<string, FaceExposureStats>>(
      STORAGE_KEY_FACE_EXPOSURES,
      {},
      pid
    );
  }

  /**
   * Appends or updates a single answered (or skipped) question immediately in durable storage.
   */
  public static recordQuestionAnswer(
    params: RecordAnswerParams,
    patientId?: string
  ): GameSession | null {
    const pid = patientId || OfflineStorageService.getActivePatientId();
    const session = OfflineStorageService.getGameSessions(pid).find(
      (s) => s.sessionId === params.sessionId
    );
    if (!session) return null;

    const nowIso = new Date().toISOString();
    const wasSkipped = Boolean(params.wasSkipped);
    const hintsCount = Math.max(0, params.hintsCount ?? (params.hintUsed ? 1 : 0));
    const hintUsed = Boolean(params.hintUsed || hintsCount > 0);
    const attemptsCount = Math.max(1, params.attemptsCount ?? 1);
    const responseTimeMs = Math.max(0, Math.round(params.responseTimeMs));

    const record: QuestionAttemptRecord = {
      questionId: params.questionId,
      questionIndex: params.questionIndex,
      prompt: params.prompt,
      isCorrect: wasSkipped ? false : Boolean(params.isCorrect),
      wasSkipped,
      responseTimeMs,
      attemptsCount,
      hintUsed,
      hintsCount,
      answeredAt: nowIso,
      familyRecognition: params.familyRecognition,
    };

    const existingIdx = session.questions.findIndex((q) => q.questionId === params.questionId);
    const isNewQuestion = existingIdx < 0;
    const nextQuestions = [...session.questions];
    if (existingIdx >= 0) {
      nextQuestions[existingIdx] = record;
    } else {
      nextQuestions.push(record);
    }

    const updated = recomputeSessionAggregates(
      { ...session, questions: nextQuestions },
      nowIso
    );
    OfflineStorageService.upsertGameSession(updated);

    // Update face exposure aggregate when family recognition answer is recorded
    if (params.familyRecognition && !wasSkipped && isNewQuestion) {
      const fr = params.familyRecognition;
      const map = this.getFaceExposures(pid);
      const prev = map[fr.familyMemberId];
      map[fr.familyMemberId] = {
        familyMemberId: fr.familyMemberId,
        familyMemberName: fr.familyMemberName,
        relationship: fr.relationship || 'Family',
        // Ensure timesShown is at least total answered attempts if recordFaceShown wasn't called
        timesShown: Math.max(
          prev?.timesShown || 0,
          (prev?.correctCount || 0) + (prev?.wrongCount || 0) + 1
        ),
        correctCount: (prev?.correctCount || 0) + (fr.isCorrect ? 1 : 0),
        withoutHelpCount:
          (prev?.withoutHelpCount || 0) + (fr.recognisedWithoutHelp ? 1 : 0),
        wrongCount: (prev?.wrongCount || 0) + (fr.isCorrect ? 0 : 1),
        hintsUsedCount: (prev?.hintsUsedCount || 0) + (fr.hintUsed ? 1 : 0),
        lastShownAt: nowIso,
      };
      OfflineStorageService.setUserScopedData(STORAGE_KEY_FACE_EXPOSURES, map, pid);
    }

    return updated;
  }

  /**
   * Marks a session completed and saves final duration and totals.
   */
  public static completeSession(sessionId: string, patientId?: string): GameSession | null {
    const pid = patientId || OfflineStorageService.getActivePatientId();
    const session = OfflineStorageService.getGameSessions(pid).find(
      (s) => s.sessionId === sessionId
    );
    if (!session) return null;

    const nowIso = new Date().toISOString();
    const updated = recomputeSessionAggregates({ ...session, completed: true }, nowIso);
    OfflineStorageService.upsertGameSession(updated);
    return updated;
  }

  /**
   * Saves an unfinished session cleanly if the user exits early or closes the app/tab mid-session.
   * Optionally records the currently open unanswered question as skipped.
   */
  public static finalizeIncompleteSession(
    sessionId: string,
    openUnansweredQuestion?: {
      questionId: string;
      questionIndex: number;
      prompt?: string;
      responseTimeMs: number;
      hintsCount?: number;
      attemptsCount?: number;
    },
    patientId?: string
  ): GameSession | null {
    const pid = patientId || OfflineStorageService.getActivePatientId();
    const session = OfflineStorageService.getGameSessions(pid).find(
      (s) => s.sessionId === sessionId
    );
    if (!session) return null;
    if (session.completed) return session;

    let current = session;
    if (
      openUnansweredQuestion &&
      !current.questions.some((q) => q.questionId === openUnansweredQuestion.questionId)
    ) {
      current =
        this.recordQuestionAnswer(
          {
            sessionId,
            questionId: openUnansweredQuestion.questionId,
            questionIndex: openUnansweredQuestion.questionIndex,
            prompt: openUnansweredQuestion.prompt,
            isCorrect: false,
            wasSkipped: true,
            responseTimeMs: openUnansweredQuestion.responseTimeMs,
            hintsCount: openUnansweredQuestion.hintsCount ?? 0,
            hintUsed: (openUnansweredQuestion.hintsCount ?? 0) > 0,
            attemptsCount: openUnansweredQuestion.attemptsCount ?? 0,
          },
          pid
        ) || current;
    }

    const nowIso = new Date().toISOString();
    const finalized = recomputeSessionAggregates({ ...current, completed: false }, nowIso);
    OfflineStorageService.upsertGameSession(finalized);
    return finalized;
  }

  /**
   * Deletes zero-question orphan sessions if the user opened a game and closed immediately without answering or skipping,
   * OR leaves sessions with >= 1 question or explicit completion intact.
   */
  public static getSessions(patientId?: string): GameSession[] {
    const pid = patientId || OfflineStorageService.getActivePatientId();
    return OfflineStorageService.getGameSessions(pid);
  }

  /**
   * Migrates any genuine pre-existing CognitiveObservations or RecognitionAttempts
   * into typed GameSessions once per patient (idempotent). Skips simulated `obs_sim_` entries.
   */
  public static async migrateLegacyDataIfNeeded(patientId?: string): Promise<boolean> {
    const pid = patientId || OfflineStorageService.getActivePatientId();
    const already = OfflineStorageService.getUserScopedData<boolean>(
      STORAGE_KEY_SESSION_MIGRATED,
      false,
      pid
    );
    if (already || this.migrationInFlightOrDone.has(pid)) return false;

    this.migrationInFlightOrDone.add(pid);
    OfflineStorageService.setUserScopedData(STORAGE_KEY_SESSION_MIGRATED, true, pid);

    const existingSessions = OfflineStorageService.getGameSessions(pid);
    const allObs = OfflineStorageService.getObservations().filter(
      (o) => o.patientId === pid && !o.id.startsWith('obs_sim_')
    );
    let recognitionAttempts: RecognitionAttempt[] = [];
    try {
      recognitionAttempts = await OfflineStorageService.getRecognitionAttempts(pid);
    } catch {
      recognitionAttempts = [];
    }

    if (existingSessions.length === 0 && allObs.length > 0) {
      // Group legacy CognitiveObservations chronologically into domain+day sessions
      const groups = new Map<string, CognitiveObservation[]>();
      const sorted = [...allObs].sort(
        (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
      );
      for (const obs of sorted) {
        const dayKey = obs.timestamp.slice(0, 10);
        const key = `${obs.domain}:${dayKey}`;
        const list = groups.get(key) || [];
        list.push(obs);
        groups.set(key, list);
      }

      for (const [groupKey, list] of groups.entries()) {
        const first = list[0];
        const last = list[list.length - 1];
        const questions: QuestionAttemptRecord[] = list.map((o, idx) => ({
          questionId: o.id,
          questionIndex: idx,
          prompt: o.taskId,
          isCorrect: o.metrics.rawScore >= 0.7,
          wasSkipped: false,
          responseTimeMs: Math.max(0, o.metrics.completionTimeMs || 0),
          attemptsCount: Math.max(1, (o.metrics.hesitationCount || 0) + 1),
          hintUsed: (o.metrics.cueAssistanceCount || 0) > 0,
          hintsCount: o.metrics.cueAssistanceCount || 0,
          answeredAt: o.timestamp,
        }));
        const totalMs = questions.reduce((s, q) => s + q.responseTimeMs, 0);
        const session: GameSession = recomputeSessionAggregates(
          {
            sessionId: `migrated_${pid}_${groupKey}`,
            patientId: pid,
            gameType: 'legacyObservation',
            cognitiveDomain: mapCoreDomainToAnalytics(first.domain),
            coreDomain: first.domain,
            startTime: first.timestamp,
            endTime: last.timestamp,
            durationSeconds: Math.max(1, Math.round(totalMs / 1000)),
            difficultyLevel: first.difficulty || 1,
            completed: true,
            totalQuestions: questions.length,
            correctAnswers: questions.filter((q) => q.isCorrect).length,
            wrongAnswers: questions.filter((q) => !q.isCorrect).length,
            skippedCount: 0,
            averageResponseTimeMs:
              questions.length > 0 ? Math.round(totalMs / questions.length) : null,
            questionResponseTimesMs: questions.map((q) => q.responseTimeMs),
            hintsUsed: questions.reduce((s, q) => s + q.hintsCount, 0),
            attemptsPerQuestion: questions.map((q) => q.attemptsCount),
            questions,
            updatedAt: last.timestamp,
          },
          last.timestamp
        );
        OfflineStorageService.upsertGameSession(session);
      }
    }

    if (existingSessions.length === 0 && recognitionAttempts.length > 0) {
      const questions: QuestionAttemptRecord[] = recognitionAttempts.map((a, idx) => ({
        questionId: a.id,
        questionIndex: idx,
        isCorrect: a.correct,
        wasSkipped: false,
        responseTimeMs: a.durationMs,
        attemptsCount: 1,
        hintUsed: false,
        hintsCount: 0,
        answeredAt: a.answeredAt,
        familyRecognition:
          a.category === 'family'
            ? {
                familyMemberId: a.imageId,
                familyMemberName: a.imageId,
                relationship: 'Family',
                optionsGiven: [],
                answerSelected: a.correct ? a.imageId : null,
                isCorrect: a.correct,
                responseTimeMs: a.durationMs,
                hintUsed: false,
                recognisedWithoutHelp: a.correct,
              }
            : undefined,
      }));
      const firstAt = recognitionAttempts[0].answeredAt;
      const lastAt = recognitionAttempts[recognitionAttempts.length - 1].answeredAt;
      const session: GameSession = recomputeSessionAggregates(
        {
          sessionId: `migrated_rec_${pid}`,
          patientId: pid,
          gameType: 'familyRecognition',
          cognitiveDomain: 'memory',
          coreDomain: 'recognition',
          startTime: firstAt,
          endTime: lastAt,
          durationSeconds: Math.max(
            1,
            Math.round(questions.reduce((s, q) => s + q.responseTimeMs, 0) / 1000)
          ),
          difficultyLevel: 1,
          completed: true,
          totalQuestions: questions.length,
          correctAnswers: questions.filter((q) => q.isCorrect).length,
          wrongAnswers: questions.filter((q) => !q.isCorrect).length,
          skippedCount: 0,
          averageResponseTimeMs: null,
          questionResponseTimesMs: questions.map((q) => q.responseTimeMs),
          hintsUsed: 0,
          attemptsPerQuestion: questions.map(() => 1),
          questions,
          updatedAt: lastAt,
        },
        lastAt
      );
      OfflineStorageService.upsertGameSession(session);
    }

    OfflineStorageService.setUserScopedData(STORAGE_KEY_SESSION_MIGRATED, true, pid);
    return true;
  }
}
