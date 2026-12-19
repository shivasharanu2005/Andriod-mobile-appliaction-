import {
  ANALYTICS_DOMAINS,
  AnalyticsDomain,
  DomainPerformanceSummary,
  FamilyMemberRecognitionStats,
  GameSession,
  PatientPerformanceAnalytics,
  TimeOfDaySlot,
  TimeOfDayStat,
  TimeSeriesBucket,
  TrendAnalysis,
  TrendStatus,
  TrendWindow,
} from '../types/analytics.js';
import { GameSessionService, FaceExposureStats } from './gameSessionService.js';

export const MIN_SESSIONS_FOR_TREND = 3;

export interface FamilyMemberDirectoryEntry {
  id: string;
  name: string;
  relationship: string;
}

function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getTimeOfDaySlot(date: Date): TimeOfDaySlot {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 21) return 'evening';
  return 'night';
}

const TIME_SLOT_LABELS: Record<TimeOfDaySlot, string> = {
  morning: 'Morning (5 AM – 12 PM)',
  afternoon: 'Afternoon (12 PM – 5 PM)',
  evening: 'Evening (5 PM – 9 PM)',
  night: 'Night (9 PM – 5 AM)',
};

function computeWeightedAccuracyPct(sessions: GameSession[]): number | null {
  const totalQ = sessions.reduce((s, item) => s + item.totalQuestions, 0);
  if (totalQ === 0) return null;
  const correct = sessions.reduce((s, item) => s + item.correctAnswers, 0);
  return Math.round((correct / totalQ) * 100);
}

function computeAverageResponseTimeMs(sessions: GameSession[]): number | null {
  const allTimes: number[] = [];
  for (const s of sessions) {
    if (s.questionResponseTimesMs.length > 0) {
      allTimes.push(...s.questionResponseTimesMs);
    } else if (s.averageResponseTimeMs !== null && s.totalQuestions > 0) {
      allTimes.push(s.averageResponseTimeMs);
    }
  }
  if (allTimes.length === 0) return null;
  return Math.round(allTimes.reduce((a, b) => a + b, 0) / allTimes.length);
}

export function computeTrendWindow(
  sessions: GameSession[],
  window: TrendWindow,
  now: Date = new Date()
): TrendAnalysis {
  const answeredSessions = sessions.filter((s) => s.totalQuestions > 0);
  if (answeredSessions.length < MIN_SESSIONS_FOR_TREND) {
    return {
      window,
      status: 'not_enough_data',
      recentAccuracyPct: computeWeightedAccuracyPct(answeredSessions),
      previousAccuracyPct: null,
      deltaPct: null,
      recentSessionsCount: answeredSessions.length,
      previousSessionsCount: 0,
    };
  }

  const windowDays = window === 'daily' ? 1 : window === 'weekly' ? 7 : 30;
  const nowMs = now.getTime();
  const msPerDay = 24 * 60 * 60 * 1000;
  const recentCutoff = nowMs - windowDays * msPerDay;
  const prevCutoff = nowMs - windowDays * 2 * msPerDay;

  const recent = answeredSessions.filter((s) => {
    const t = new Date(s.startTime).getTime();
    return t >= recentCutoff && t <= nowMs;
  });
  const previous = answeredSessions.filter((s) => {
    const t = new Date(s.startTime).getTime();
    return t >= prevCutoff && t < recentCutoff;
  });

  // Require enough total sessions AND samples in both periods to avoid inventing a comparison
  if (
    recent.length === 0 ||
    previous.length === 0 ||
    recent.length + previous.length < MIN_SESSIONS_FOR_TREND
  ) {
    return {
      window,
      status: 'not_enough_data',
      recentAccuracyPct: computeWeightedAccuracyPct(recent),
      previousAccuracyPct: computeWeightedAccuracyPct(previous),
      deltaPct: null,
      recentSessionsCount: recent.length,
      previousSessionsCount: previous.length,
    };
  }

  const recentAcc = computeWeightedAccuracyPct(recent);
  const prevAcc = computeWeightedAccuracyPct(previous);
  if (recentAcc === null || prevAcc === null) {
    return {
      window,
      status: 'not_enough_data',
      recentAccuracyPct: recentAcc,
      previousAccuracyPct: prevAcc,
      deltaPct: null,
      recentSessionsCount: recent.length,
      previousSessionsCount: previous.length,
    };
  }

  const deltaPct = recentAcc - prevAcc;
  let status: TrendStatus = 'stable';
  if (deltaPct >= 5) {
    status = 'improving';
  } else if (deltaPct <= -5) {
    status = 'declining';
  }

  return {
    window,
    status,
    recentAccuracyPct: recentAcc,
    previousAccuracyPct: prevAcc,
    deltaPct,
    recentSessionsCount: recent.length,
    previousSessionsCount: previous.length,
  };
}

export function computeStreaks(
  sessions: GameSession[],
  now: Date = new Date()
): { currentStreakDays: number; longestStreakDays: number } {
  const answered = sessions.filter((s) => s.totalQuestions > 0 || s.completed);
  if (answered.length === 0) {
    return { currentStreakDays: 0, longestStreakDays: 0 };
  }

  const uniqueKeys = Array.from(
    new Set(answered.map((s) => toLocalDateKey(new Date(s.startTime))))
  ).sort();

  const msPerDay = 24 * 60 * 60 * 1000;
  const toUtcDayNumber = (key: string): number => {
    const [y, m, d] = key.split('-').map((n) => parseInt(n, 10));
    return Math.floor(Date.UTC(y, m - 1, d) / msPerDay);
  };

  const dayNums = uniqueKeys.map(toUtcDayNumber);
  let longest = 1;
  let run = 1;
  for (let i = 1; i < dayNums.length; i += 1) {
    if (dayNums[i] === dayNums[i - 1] + 1) {
      run += 1;
      if (run > longest) longest = run;
    } else {
      run = 1;
    }
  }

  const todayNum = toUtcDayNumber(toLocalDateKey(now));
  const lastActiveNum = dayNums[dayNums.length - 1];
  if (todayNum - lastActiveNum > 1) {
    return { currentStreakDays: 0, longestStreakDays: longest };
  }

  let current = 1;
  for (let i = dayNums.length - 2; i >= 0; i -= 1) {
    if (dayNums[i + 1] - dayNums[i] === 1) {
      current += 1;
    } else {
      break;
    }
  }

  return { currentStreakDays: current, longestStreakDays: longest };
}

export function computeRecentDailySeries(
  sessions: GameSession[],
  days = 7,
  now: Date = new Date()
): TimeSeriesBucket[] {
  const buckets: TimeSeriesBucket[] = [];
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const d = new Date(now);
    d.setDate(d.getDate() - offset);
    const key = toLocalDateKey(d);
    const matching = sessions.filter((s) => toLocalDateKey(new Date(s.startTime)) === key);
    const questionsCount = matching.reduce((sum, s) => sum + s.totalQuestions, 0);
    buckets.push({
      label: d.toLocaleDateString(undefined, { weekday: 'short' }),
      dateKey: key,
      sessionsCount: matching.length,
      questionsCount,
      accuracyPct: computeWeightedAccuracyPct(matching),
    });
  }
  return buckets;
}

export class PerformanceAnalyticsService {
  /**
   * Computes complete, strictly evidence-based analytics from persisted `GameSession` records.
   * Zero random or placeholder metrics: 0-question metrics are `null` so UI renders "No data yet".
   */
  public static computeFromSessions(
    patientId: string,
    sessions: GameSession[],
    options: {
      familyDirectory?: FamilyMemberDirectoryEntry[];
      faceExposures?: Record<string, FaceExposureStats>;
      now?: Date;
    } = {}
  ): PatientPerformanceAnalytics {
    const now = options.now || new Date();
    const patientSessions = sessions.filter((s) => s.patientId === patientId);
    const meaningfulSessions = patientSessions.filter(
      (s) => s.totalQuestions > 0 || s.completed
    );

    const totalSessions = meaningfulSessions.length;
    const completedSessions = meaningfulSessions.filter((s) => s.completed).length;
    const totalQuestions = meaningfulSessions.reduce((sum, s) => sum + s.totalQuestions, 0);
    const correctAnswers = meaningfulSessions.reduce((sum, s) => sum + s.correctAnswers, 0);
    const wrongAnswers = meaningfulSessions.reduce((sum, s) => sum + s.wrongAnswers, 0);
    const skippedCount = meaningfulSessions.reduce((sum, s) => sum + s.skippedCount, 0);
    const totalDurationSeconds = meaningfulSessions.reduce(
      (sum, s) => sum + (s.durationSeconds || 0),
      0
    );
    const totalHintsUsed = meaningfulSessions.reduce((sum, s) => sum + (s.hintsUsed || 0), 0);

    const accuracyPct =
      totalQuestions > 0 ? Math.round((correctAnswers / totalQuestions) * 100) : null;
    const averageResponseTimeMs = computeAverageResponseTimeMs(meaningfulSessions);
    const hintDependencyPct =
      totalQuestions > 0
        ? Math.min(100, Math.round((totalHintsUsed / totalQuestions) * 100))
        : null;
    const completionRatePct =
      totalSessions > 0 ? Math.round((completedSessions / totalSessions) * 100) : null;

    const sessionAccuracies = meaningfulSessions
      .filter((s) => s.totalQuestions > 0)
      .map((s) => Math.round((s.correctAnswers / s.totalQuestions) * 100));
    const bestSessionAccuracyPct =
      sessionAccuracies.length > 0 ? Math.max(...sessionAccuracies) : null;

    // Domain breakdown across the 5 cognitive domains (weighted by totalQuestions in each session)
    const domains = {} as Record<AnalyticsDomain, DomainPerformanceSummary>;
    for (const dom of ANALYTICS_DOMAINS) {
      const domSessions = meaningfulSessions.filter((s) => s.cognitiveDomain === dom);
      const domCompleted = domSessions.filter((s) => s.completed).length;
      const domQuestions = domSessions.reduce((sum, s) => sum + s.totalQuestions, 0);
      const domCorrect = domSessions.reduce((sum, s) => sum + s.correctAnswers, 0);
      const domHints = domSessions.reduce((sum, s) => sum + (s.hintsUsed || 0), 0);

      domains[dom] = {
        domain: dom,
        scorePct: domQuestions > 0 ? Math.round((domCorrect / domQuestions) * 100) : null,
        sessionsCount: domSessions.length,
        completedSessionsCount: domCompleted,
        totalQuestions: domQuestions,
        correctAnswers: domCorrect,
        averageResponseTimeMs: computeAverageResponseTimeMs(domSessions),
        hintDependencyPct:
          domQuestions > 0 ? Math.min(100, Math.round((domHints / domQuestions) * 100)) : null,
        completionRatePct:
          domSessions.length > 0
            ? Math.round((domCompleted / domSessions.length) * 100)
            : null,
      };
    }

    // Per family member face recognition analytics
    const faceMap = new Map<
      string,
      {
        id: string;
        name: string;
        relationship: string;
        timesShown: number;
        correctCount: number;
        withoutHelpCount: number;
        wrongCount: number;
        hintsUsedCount: number;
        responseTimes: number[];
        confusedWith: Map<string, number>;
      }
    >();

    if (options.familyDirectory) {
      for (const member of options.familyDirectory) {
        faceMap.set(member.id, {
          id: member.id,
          name: member.name,
          relationship: member.relationship,
          timesShown: 0,
          correctCount: 0,
          withoutHelpCount: 0,
          wrongCount: 0,
          hintsUsedCount: 0,
          responseTimes: [] as number[],
          confusedWith: new Map<string, number>(),
        });
      }
    }

    if (options.faceExposures) {
      for (const exp of Object.values(options.faceExposures)) {
        const entry = faceMap.get(exp.familyMemberId) || {
          id: exp.familyMemberId,
          name: exp.familyMemberName,
          relationship: exp.relationship,
          timesShown: 0,
          correctCount: 0,
          withoutHelpCount: 0,
          wrongCount: 0,
          hintsUsedCount: 0,
          responseTimes: [] as number[],
          confusedWith: new Map<string, number>(),
        };
        entry.timesShown = Math.max(entry.timesShown, exp.timesShown);
        faceMap.set(exp.familyMemberId, entry);
      }
    }

    for (const s of meaningfulSessions) {
      for (const q of s.questions) {
        const fr = q.familyRecognition;
        if (!fr) continue;
        const entry = faceMap.get(fr.familyMemberId) || {
          id: fr.familyMemberId,
          name: fr.familyMemberName,
          relationship: fr.relationship || 'Family',
          timesShown: 0,
          correctCount: 0,
          withoutHelpCount: 0,
          wrongCount: 0,
          hintsUsedCount: 0,
          responseTimes: [] as number[],
          confusedWith: new Map<string, number>(),
        };

        entry.name = fr.familyMemberName || entry.name;
        entry.relationship = fr.relationship || entry.relationship;
        entry.timesShown = Math.max(
          entry.timesShown,
          entry.correctCount + entry.wrongCount + 1
        );

        if (!q.wasSkipped) {
          if (fr.isCorrect) {
            entry.correctCount += 1;
            if (fr.recognisedWithoutHelp) {
              entry.withoutHelpCount += 1;
            }
          } else {
            entry.wrongCount += 1;
            if (fr.answerSelected) {
              entry.confusedWith.set(
                fr.answerSelected,
                (entry.confusedWith.get(fr.answerSelected) || 0) + 1
              );
            }
          }
          if (fr.hintUsed) {
            entry.hintsUsedCount += 1;
          }
          if (fr.responseTimeMs >= 0) {
            entry.responseTimes.push(fr.responseTimeMs);
          }
        }
        faceMap.set(fr.familyMemberId, entry);
      }
    }

    const familyRecognition: FamilyMemberRecognitionStats[] = Array.from(faceMap.values()).map(
      (entry) => {
        const totalAnswered = entry.correctCount + entry.wrongCount;
        const recognitionRatePct =
          totalAnswered > 0 ? Math.round((entry.correctCount / totalAnswered) * 100) : null;
        const independentRatePct =
          totalAnswered > 0 ? Math.round((entry.withoutHelpCount / totalAnswered) * 100) : null;
        const avgRt =
          entry.responseTimes.length > 0
            ? Math.round(
                entry.responseTimes.reduce((a, b) => a + b, 0) / entry.responseTimes.length
              )
            : null;
        const confusedWith = Array.from(entry.confusedWith.entries())
          .map(([name, count]) => ({ name, count }))
          .sort((a, b) => b.count - a.count);

        const classification: FamilyMemberRecognitionStats['classification'] =
          recognitionRatePct === null
            ? 'untested'
            : recognitionRatePct >= 80
            ? 'recognised_well'
            : 'struggling';

        return {
          familyMemberId: entry.id,
          familyMemberName: entry.name,
          relationship: entry.relationship,
          timesShown: entry.timesShown,
          correctCount: entry.correctCount,
          withoutHelpCount: entry.withoutHelpCount,
          wrongCount: entry.wrongCount,
          hintsUsedCount: entry.hintsUsedCount,
          recognitionRatePct,
          independentRatePct,
          averageResponseTimeMs: avgRt,
          confusedWith,
          classification,
        };
      }
    );

    const facesRecognisedWell = familyRecognition
      .filter((f) => f.classification === 'recognised_well')
      .sort((a, b) => (b.recognitionRatePct || 0) - (a.recognitionRatePct || 0));
    const facesStruggling = familyRecognition
      .filter((f) => f.classification === 'struggling')
      .sort((a, b) => (a.recognitionRatePct || 0) - (b.recognitionRatePct || 0));

    // Trends (daily / weekly / monthly)
    const trends = {
      daily: computeTrendWindow(meaningfulSessions, 'daily', now),
      weekly: computeTrendWindow(meaningfulSessions, 'weekly', now),
      monthly: computeTrendWindow(meaningfulSessions, 'monthly', now),
    };

    // Time-of-day pattern
    const slots: TimeOfDaySlot[] = ['morning', 'afternoon', 'evening', 'night'];
    const timeOfDayPattern: TimeOfDayStat[] = slots.map((slot) => {
      const slotSessions = meaningfulSessions.filter(
        (s) => getTimeOfDaySlot(new Date(s.startTime)) === slot
      );
      return {
        slot,
        label: TIME_SLOT_LABELS[slot],
        sessionsCount: slotSessions.length,
        questionsCount: slotSessions.reduce((sum, s) => sum + s.totalQuestions, 0),
        accuracyPct: computeWeightedAccuracyPct(slotSessions),
        averageResponseTimeMs: computeAverageResponseTimeMs(slotSessions),
      };
    });

    const populatedSlots = timeOfDayPattern.filter(
      (item) => item.questionsCount > 0 && item.accuracyPct !== null
    );
    const bestTimeOfDay =
      populatedSlots.length > 0
        ? [...populatedSlots].sort((a, b) => {
            if ((b.accuracyPct || 0) !== (a.accuracyPct || 0)) {
              return (b.accuracyPct || 0) - (a.accuracyPct || 0);
            }
            if (b.sessionsCount !== a.sessionsCount) {
              return b.sessionsCount - a.sessionsCount;
            }
            return (a.averageResponseTimeMs || Infinity) - (b.averageResponseTimeMs || Infinity);
          })[0]
        : null;

    const { currentStreakDays, longestStreakDays } = computeStreaks(meaningfulSessions, now);

    return {
      patientId,
      totalSessions,
      completedSessions,
      totalQuestions,
      correctAnswers,
      wrongAnswers,
      skippedCount,
      totalDurationSeconds,
      accuracyPct,
      averageResponseTimeMs,
      hintDependencyPct,
      completionRatePct,
      bestSessionAccuracyPct,
      domains,
      familyRecognition,
      facesRecognisedWell,
      facesStruggling,
      trends,
      recentDailySeries: computeRecentDailySeries(meaningfulSessions, 7, now),
      timeOfDayPattern,
      bestTimeOfDay,
      currentStreakDays,
      longestStreakDays,
    };
  }

  /**
   * Convenience helper reading real persisted sessions & family metadata from local storage.
   */
  public static getPatientAnalytics(
    patientId: string,
    options: {
      daysFilter?: number;
      familyDirectory?: FamilyMemberDirectoryEntry[];
    } = {}
  ): PatientPerformanceAnalytics {
    const all = GameSessionService.getSessions(patientId);
    let filtered = all;
    if (options.daysFilter && options.daysFilter > 0) {
      const cutoff = Date.now() - options.daysFilter * 24 * 60 * 60 * 1000;
      filtered = all.filter((s) => new Date(s.startTime).getTime() >= cutoff);
    }
    const exposures = GameSessionService.getFaceExposures(patientId);
    return this.computeFromSessions(patientId, filtered, {
      familyDirectory: options.familyDirectory,
      faceExposures: exposures,
    });
  }
}
