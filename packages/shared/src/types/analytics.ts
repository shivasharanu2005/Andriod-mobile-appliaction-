import { CognitiveDomain } from '../core/index.js';

/**
 * 5 core cognitive analytics domains required by the Caregiver Portal & Performance Engine.
 */
export type AnalyticsDomain =
  | 'memory'
  | 'attention'
  | 'language'
  | 'visuospatial'
  | 'executive';

export const ANALYTICS_DOMAINS: AnalyticsDomain[] = [
  'memory',
  'attention',
  'language',
  'visuospatial',
  'executive',
];

export type GameTypeId =
  | 'familyRecognition'
  | 'voiceFamilyRecognition'
  | 'familyQuiz'
  | 'virtualGardening'
  | 'wordArrangement'
  | 'wordSearch'
  | 'shapeRecognition'
  | 'jigsawPuzzle'
  | 'pictureRecognition'
  | 'colorSorting'
  | 'memoryRecall'
  | 'attentionPattern'
  | 'objectRecognition'
  | 'marketCalculation'
  | 'dayPlanning'
  | 'legacyObservation';

export interface FamilyRecognitionQuestionDetail {
  familyMemberId: string;
  familyMemberName: string;
  relationship: string;
  optionsGiven: string[];
  answerSelected: string | null;
  isCorrect: boolean;
  responseTimeMs: number;
  hintUsed: boolean;
  recognisedWithoutHelp: boolean;
}

export interface QuestionAttemptRecord {
  questionId: string;
  questionIndex: number;
  prompt?: string;
  isCorrect: boolean;
  wasSkipped: boolean;
  responseTimeMs: number;
  attemptsCount: number;
  hintUsed: boolean;
  hintsCount: number;
  answeredAt: string;
  familyRecognition?: FamilyRecognitionQuestionDetail;
}

export interface GameSession {
  sessionId: string;
  patientId: string;
  gameType: GameTypeId;
  cognitiveDomain: AnalyticsDomain;
  coreDomain?: CognitiveDomain;
  startTime: string;
  endTime: string | null;
  durationSeconds: number;
  difficultyLevel: number;
  completed: boolean;
  totalQuestions: number;
  correctAnswers: number;
  wrongAnswers: number;
  skippedCount: number;
  averageResponseTimeMs: number | null;
  questionResponseTimesMs: number[];
  hintsUsed: number;
  attemptsPerQuestion: number[];
  questions: QuestionAttemptRecord[];
  updatedAt: string;
}

export type TrendWindow = 'daily' | 'weekly' | 'monthly';
export type TrendStatus = 'improving' | 'stable' | 'declining' | 'not_enough_data';

export interface TrendAnalysis {
  window: TrendWindow;
  status: TrendStatus;
  recentAccuracyPct: number | null;
  previousAccuracyPct: number | null;
  deltaPct: number | null;
  recentSessionsCount: number;
  previousSessionsCount: number;
}

export interface TimeSeriesBucket {
  label: string;
  dateKey: string;
  sessionsCount: number;
  questionsCount: number;
  accuracyPct: number | null;
}

export interface DomainPerformanceSummary {
  domain: AnalyticsDomain;
  scorePct: number | null;
  sessionsCount: number;
  completedSessionsCount: number;
  totalQuestions: number;
  correctAnswers: number;
  averageResponseTimeMs: number | null;
  hintDependencyPct: number | null;
  completionRatePct: number | null;
}

export interface FamilyMemberRecognitionStats {
  familyMemberId: string;
  familyMemberName: string;
  relationship: string;
  timesShown: number;
  correctCount: number;
  withoutHelpCount: number;
  wrongCount: number;
  hintsUsedCount: number;
  recognitionRatePct: number | null;
  independentRatePct: number | null;
  averageResponseTimeMs: number | null;
  confusedWith: Array<{ name: string; count: number }>;
  classification: 'recognised_well' | 'struggling' | 'untested';
}

export type TimeOfDaySlot = 'morning' | 'afternoon' | 'evening' | 'night';

export interface TimeOfDayStat {
  slot: TimeOfDaySlot;
  label: string;
  sessionsCount: number;
  questionsCount: number;
  accuracyPct: number | null;
  averageResponseTimeMs: number | null;
}

export interface PatientPerformanceAnalytics {
  patientId: string;
  totalSessions: number;
  completedSessions: number;
  totalQuestions: number;
  correctAnswers: number;
  wrongAnswers: number;
  skippedCount: number;
  totalDurationSeconds: number;
  /** null when totalQuestions === 0 ("No data yet") */
  accuracyPct: number | null;
  /** null when no response times recorded */
  averageResponseTimeMs: number | null;
  /** Percentage of questions where hints were used; null when totalQuestions === 0 */
  hintDependencyPct: number | null;
  /** Percentage of started sessions completed; null when totalSessions === 0 */
  completionRatePct: number | null;
  bestSessionAccuracyPct: number | null;
  domains: Record<AnalyticsDomain, DomainPerformanceSummary>;
  familyRecognition: FamilyMemberRecognitionStats[];
  facesRecognisedWell: FamilyMemberRecognitionStats[];
  facesStruggling: FamilyMemberRecognitionStats[];
  trends: {
    daily: TrendAnalysis;
    weekly: TrendAnalysis;
    monthly: TrendAnalysis;
  };
  recentDailySeries: TimeSeriesBucket[];
  timeOfDayPattern: TimeOfDayStat[];
  bestTimeOfDay: TimeOfDayStat | null;
  currentStreakDays: number;
  longestStreakDays: number;
}

export function mapCoreDomainToAnalytics(domain: CognitiveDomain): AnalyticsDomain {
  switch (domain) {
    case 'memory':
      return 'memory';
    case 'attention':
      return 'attention';
    case 'recognition':
      return 'visuospatial';
    case 'sequencing':
    case 'calculation':
    case 'planning':
      return 'executive';
    default:
      return 'memory';
  }
}
