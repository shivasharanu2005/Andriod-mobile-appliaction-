import { SupportedLanguage } from '../core/types/language.js';

/**
 * Exact 10 games supported across Caretaker Control and Patient Home.
 */
export type GameId =
  | 'memoryGames'
  | 'pictureRecognition'
  | 'jigsawPuzzle'
  | 'virtualShopping'
  | 'safetySimulator'
  | 'musicMemory'
  | 'familyRecognition'
  | 'virtualGardening'
  | 'wordArrangement'
  | 'shapeRecognition';

export type CognitiveAnalyticsDomain =
  | 'memory'
  | 'attention'
  | 'language'
  | 'visuospatial'
  | 'executive';

export interface GameMetadata {
  id: GameId;
  title: string;
  description: string;
  icon: string;
  domain: CognitiveAnalyticsDomain;
  defaultEnabled: boolean;
}

export const ALL_GAMES: GameMetadata[] = [
  {
    id: 'memoryGames',
    title: 'Memory Games',
    description: 'Strengthen everyday recall with calm shopping & object matching.',
    icon: '🧠',
    domain: 'memory',
    defaultEnabled: true,
  },
  {
    id: 'pictureRecognition',
    title: 'Picture Recognition',
    description: 'Identify familiar household objects and everyday cultural sights.',
    icon: '🖼️',
    domain: 'visuospatial',
    defaultEnabled: true,
  },
  {
    id: 'jigsawPuzzle',
    title: 'Jigsaw Puzzle',
    description: 'Complete soothing nature and landmark puzzles piece by piece.',
    icon: '🧩',
    domain: 'visuospatial',
    defaultEnabled: true,
  },
  {
    id: 'virtualShopping',
    title: 'Virtual Shopping',
    description: 'Pick fresh market groceries from your shopping list cleanly.',
    icon: '🛒',
    domain: 'executive',
    defaultEnabled: true,
  },
  {
    id: 'safetySimulator',
    title: 'Safety Simulator',
    description: 'Practice home safety checks for stove, front door, medicine & SOS.',
    icon: '🛡️',
    domain: 'executive',
    defaultEnabled: true,
  },
  {
    id: 'musicMemory',
    title: 'Music Memory',
    description: 'Listen to soothing chimes & melodies and recall familiar tunes.',
    icon: '🎵',
    domain: 'attention',
    defaultEnabled: true,
  },
  {
    id: 'familyRecognition',
    title: 'Family Recognition',
    description: 'Recognize loved ones from saved family photos & voices.',
    icon: '👨‍👩‍👧',
    domain: 'memory',
    defaultEnabled: true,
  },
  {
    id: 'virtualGardening',
    title: 'Virtual Gardening',
    description: 'Plant, water, and nurture tea bushes and marigolds step by step.',
    icon: '🌿',
    domain: 'executive',
    defaultEnabled: true,
  },
  {
    id: 'wordArrangement',
    title: 'Word Arrangement',
    description: 'Arrange letter tiles to form familiar everyday words.',
    icon: '🔤',
    domain: 'language',
    defaultEnabled: true,
  },
  {
    id: 'shapeRecognition',
    title: 'Shape Recognition',
    description: 'Match clear circles, stars, and traditional Assamese patterns.',
    icon: '🔷',
    domain: 'attention',
    defaultEnabled: true,
  },
];

export type EnabledGamesMap = Record<GameId, boolean>;

export function createDefaultEnabledGames(): EnabledGamesMap {
  return ALL_GAMES.reduce((acc, g) => {
    acc[g.id] = g.defaultEnabled;
    return acc;
  }, {} as EnabledGamesMap);
}

export interface FeatureLocks {
  lockLanguageChange: boolean;
  lockCallingAccess: boolean;
  lockRemindersEdit: boolean;
  showEmergencyButton: boolean;
  confirmBeforeSosCall: boolean;
}

export const DEFAULT_FEATURE_LOCKS: FeatureLocks = {
  lockLanguageChange: true,
  lockCallingAccess: false,
  lockRemindersEdit: true,
  showEmergencyButton: true,
  confirmBeforeSosCall: true,
};

export interface CaretakerUserDoc {
  id: string; // equals Firebase Auth uid / caretakerId
  email: string;
  displayName: string;
  createdAt: string;
  updatedAt: string;
}

export interface PatientSettingsDoc {
  patientId: string;
  caretakerId: string;
  preferredLanguage: SupportedLanguage;
  voiceEnabled: boolean;
  speechRate: number;
  textSize: 'normal' | 'large' | 'xlarge';
  highContrast: boolean;
  enabledGames: EnabledGamesMap;
  featureLocks: FeatureLocks;
  contacts: ContactDoc[];
  familyPhotos: FamilyPhotoDoc[];
  caretakerFcmTokens: string[];
  patientFcmTokens: string[];
  updatedAt: string;
}

export interface DeviceLinkDoc {
  deviceId: string;
  patientId: string;
  caretakerId: string;
  linkedDeviceUid: string;
  patientName: string;
  platform: 'android' | 'web';
  status: 'linked' | 'unlinked';
  linkedAt: string;
  unlinkedAt?: string | null;
  updatedAt: string;
}

export interface PatientProfileDoc {
  id: string;
  caretakerId: string;
  caregiverUid: string; // Alias of caretakerId kept for backwards compatibility
  caregiverName: string;
  name: string;
  dateOfBirth: string;
  locality: string;
  caretakerPinHash: string;
  linkedDeviceId?: string | null;
  linkedDeviceUid?: string | null;
  linkedAt?: string | null;
  preferredLanguage: SupportedLanguage;
  voiceEnabled: boolean;
  speechRate: number;
  textSize: 'normal' | 'large' | 'xlarge';
  highContrast: boolean;
  enabledGames: EnabledGamesMap;
  featureLocks: FeatureLocks;
  caretakerFcmTokens: string[];
  patientFcmTokens: string[];
  lastActivityAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LinkedPatientDeviceRecord {
  deviceId: string;
  patientId: string;
  caretakerId: string;
  caregiverUid: string;
  linkedDeviceUid: string;
  caretakerPinHash: string;
  cachedPatientName: string;
  linkedAt: string;
}

export type ReminderCategoryType =
  | 'medicine'
  | 'meal'
  | 'water'
  | 'exercise'
  | 'appointment'
  | 'sleep'
  | 'family';

export type ReminderStatusType = 'pending' | 'done' | 'missed' | 'snoozed';

export interface ReminderDoc {
  id: string;
  patientId: string;
  caregiverUid: string;
  title: string;
  category: ReminderCategoryType;
  icon: string;
  time: string; // "08:30 AM" or "14:30"
  recurrence: 'once' | 'daily' | 'weekly';
  daysOfWeek?: string[];
  enabled: boolean;
  instructions?: string;
  status: ReminderStatusType;
  acknowledgedAt?: string | null;
  snoozedUntil?: string | null;
  snoozeCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ContactDoc {
  id: string;
  patientId: string;
  caregiverUid: string;
  name: string;
  relationship: string;
  phone: string;
  photoUrl?: string;
  isPrimary: boolean;
  isSosContact: boolean;
  updatedAt: string;
}

export interface FamilyPhotoDoc {
  id: string;
  patientId: string;
  caregiverUid: string;
  name: string;
  relationship: string;
  category: 'family' | 'friends' | 'animals' | 'plants' | 'objects';
  description: string;
  photoDataUrl: string;
  voiceDataUrl?: string;
  includeInGame: boolean;
  updatedAt: string;
}

export interface FamilyRecognitionTrialResult {
  memberId: string;
  memberName: string;
  relationship: string;
  selectedName: string | null;
  isCorrect: boolean;
  responseTimeMs: number;
  hintUsed: boolean;
}

export interface GameSessionDoc {
  id: string;
  patientId: string;
  caregiverUid: string;
  gameId: GameId;
  gameName: string;
  cognitiveDomain: CognitiveAnalyticsDomain;
  startTime: string;
  endTime: string;
  timeTakenMs: number;
  scorePct: number;
  correctAnswers: number;
  wrongAnswers: number;
  skippedCount: number;
  hintsUsed: number;
  completed: boolean;
  familyResults?: FamilyRecognitionTrialResult[];
}

export type AlertType = 'sos' | 'missed_reminder' | 'score_drop';
export type AlertStatus = 'pending' | 'acknowledged' | 'resolved';

export interface AlertDoc {
  id: string;
  patientId: string;
  caregiverUid: string;
  patientName: string;
  type: AlertType;
  severity: 'critical' | 'warning';
  title: string;
  message: string;
  createdAt: string;
  status: AlertStatus;
  acknowledgedAt?: string | null;
  resolvedNote?: string | null;
  fcmPayloadQueued?: boolean;
}

export interface CallLogDoc {
  id: string;
  patientId: string;
  caregiverUid: string;
  initiatedBy: 'patient' | 'caretaker';
  contactId: string;
  contactName: string;
  phone: string;
  channel: 'tel' | 'whatsapp';
  status: 'dialed' | 'failed';
  timestamp: string;
}

export type ActivityKind = 'game' | 'reminder_done' | 'reminder_missed' | 'sos' | 'score_drop' | 'call';

export interface PatientActivityDoc {
  id: string;
  patientId: string;
  caretakerId: string;
  deviceId?: string | null;
  kind: ActivityKind;
  timestamp: string;
  gameSession?: GameSessionDoc;
  reminderEvent?: {
    reminderId: string;
    title: string;
    time: string;
    status: ReminderStatusType;
  };
  alertEvent?: AlertDoc;
  callEvent?: CallLogDoc;
}

export interface ConnectionStatusInfo {
  configured: boolean;
  online: boolean;
  hasPendingWrites: boolean;
  mode: 'cloud_connected' | 'cloud_offline_queued' | 'local_only';
  label: string;
  shortLabel: string;
}

export interface CaretakerUser {
  uid: string;
  email: string;
  displayName: string;
  isOfflineMock?: boolean;
}

export interface GameResultPayload {
  gameId: GameId;
  gameName: string;
  cognitiveDomain: CognitiveAnalyticsDomain;
  startTime: string;
  endTime: string;
  timeTakenMs: number;
  scorePct: number;
  correctAnswers: number;
  wrongAnswers: number;
  skippedCount: number;
  hintsUsed: number;
  completed: boolean;
  familyResults?: FamilyRecognitionTrialResult[];
}
