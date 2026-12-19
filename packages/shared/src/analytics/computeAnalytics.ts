import {
  CognitiveAnalyticsDomain,
  FamilyPhotoDoc,
  GameSessionDoc,
  ReminderDoc,
} from '../types/app.js';

export interface ScoreTrendPoint {
  sessionId: string;
  label: string;
  gameName: string;
  scorePct: number;
}

export interface DailyGamesBucket {
  dateKey: string;
  label: string;
  gamesCount: number;
  avgScorePct: number;
}

export interface FaceRecognitionMetric {
  memberId: string;
  memberName: string;
  relationship: string;
  attempts: number;
  correct: number;
  accuracyPct: number | null;
}

export interface CaretakerActivityAnalytics {
  totalGamesPlayed: number;
  overallAccuracyPct: number | null;
  avgTimeSeconds: number | null;
  reminderAdherencePct: number | null;
  doneRemindersCount: number;
  missedRemindersCount: number;
  pendingRemindersCount: number;
  scoreTrendPoints: ScoreTrendPoint[];
  gamesPerDaySeries: DailyGamesBucket[];
  domainAccuracy: Record<CognitiveAnalyticsDomain, { count: number; accuracyPct: number | null }>;
  recognitionMetrics: FaceRecognitionMetric[];
  recognitionAccuracyPct: number | null;
}

const DOMAINS: CognitiveAnalyticsDomain[] = [
  'memory',
  'attention',
  'language',
  'visuospatial',
  'executive',
];

export function computeCaretakerActivityAnalytics(
  sessions: GameSessionDoc[],
  reminders: ReminderDoc[],
  familyPhotos: FamilyPhotoDoc[]
): CaretakerActivityAnalytics {
  const ordered = [...sessions].sort((a, b) => a.startTime.localeCompare(b.startTime));

  const totalGamesPlayed = ordered.length;
  const totalCorrect = ordered.reduce((sum, s) => sum + s.correctAnswers, 0);
  const totalAttempted = ordered.reduce((sum, s) => sum + s.correctAnswers + s.wrongAnswers, 0);
  const overallAccuracyPct =
    totalAttempted > 0 ? Math.round((totalCorrect / totalAttempted) * 100) : null;

  const avgTimeSeconds =
    totalGamesPlayed > 0
      ? Math.round(ordered.reduce((sum, s) => sum + s.timeTakenMs, 0) / totalGamesPlayed / 1000)
      : null;

  const doneRemindersCount = reminders.filter((r) => r.status === 'done').length;
  const missedRemindersCount = reminders.filter((r) => r.status === 'missed').length;
  const pendingRemindersCount = reminders.filter(
    (r) => r.enabled && (r.status === 'pending' || r.status === 'snoozed')
  ).length;
  const evaluatedReminders = doneRemindersCount + missedRemindersCount;
  const reminderAdherencePct =
    evaluatedReminders > 0 ? Math.round((doneRemindersCount / evaluatedReminders) * 100) : null;

  const scoreTrendPoints: ScoreTrendPoint[] = ordered.slice(-10).map((s) => ({
    sessionId: s.id,
    label: new Date(s.startTime).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
    gameName: s.gameName,
    scorePct: s.scorePct,
  }));

  const dayMap = new Map<string, { games: number; scoreSum: number }>();
  for (const s of ordered) {
    const key = s.startTime.slice(0, 10);
    const cur = dayMap.get(key) || { games: 0, scoreSum: 0 };
    cur.games += 1;
    cur.scoreSum += s.scorePct;
    dayMap.set(key, cur);
  }
  const gamesPerDaySeries: DailyGamesBucket[] = Array.from(dayMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-7)
    .map(([dateKey, agg]) => ({
      dateKey,
      label: dateKey.slice(5),
      gamesCount: agg.games,
      avgScorePct: Math.round(agg.scoreSum / agg.games),
    }));

  const domainAccuracy = DOMAINS.reduce(
    (acc, dom) => {
      const domSessions = ordered.filter((s) => s.cognitiveDomain === dom);
      if (domSessions.length === 0) {
        acc[dom] = { count: 0, accuracyPct: null };
      } else {
        const avg = Math.round(
          domSessions.reduce((sum, s) => sum + s.scorePct, 0) / domSessions.length
        );
        acc[dom] = { count: domSessions.length, accuracyPct: avg };
      }
      return acc;
    },
    {} as Record<CognitiveAnalyticsDomain, { count: number; accuracyPct: number | null }>
  );

  const memberMap = new Map<string, FaceRecognitionMetric>();
  for (const p of familyPhotos) {
    memberMap.set(p.id, {
      memberId: p.id,
      memberName: p.name,
      relationship: p.relationship,
      attempts: 0,
      correct: 0,
      accuracyPct: null,
    });
  }

  let recTotal = 0;
  let recCorrect = 0;
  for (const s of ordered) {
    for (const trial of s.familyResults || []) {
      recTotal += 1;
      if (trial.isCorrect) recCorrect += 1;
      const existing = memberMap.get(trial.memberId) || {
        memberId: trial.memberId,
        memberName: trial.memberName,
        relationship: trial.relationship,
        attempts: 0,
        correct: 0,
        accuracyPct: null,
      };
      existing.attempts += 1;
      if (trial.isCorrect) existing.correct += 1;
      existing.accuracyPct = Math.round((existing.correct / existing.attempts) * 100);
      memberMap.set(trial.memberId, existing);
    }
  }

  return {
    totalGamesPlayed,
    overallAccuracyPct,
    avgTimeSeconds,
    reminderAdherencePct,
    doneRemindersCount,
    missedRemindersCount,
    pendingRemindersCount,
    scoreTrendPoints,
    gamesPerDaySeries,
    domainAccuracy,
    recognitionMetrics: Array.from(memberMap.values()).filter((m) => m.attempts > 0 || familyPhotos.length > 0),
    recognitionAccuracyPct: recTotal > 0 ? Math.round((recCorrect / recTotal) * 100) : null,
  };
}
