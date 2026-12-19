export type ReminderCategory =
  | 'medicine'
  | 'water'
  | 'meal'
  | 'appointment'
  | 'exercise'
  | 'sleep'
  | 'family';

export type ReminderRecurrence = 'daily' | 'weekly' | 'custom' | 'once';

export type ReminderCustomInterval = 'hour' | 'day' | 'two-weeks' | 'month' | 'year';

export interface ReminderItem {
  id: string;
  time: string; // e.g. "08:00 AM" or "14:30"
  date?: string; // YYYY-MM-DD or undefined for recurring
  titleKey?: string;
  defaultTitle: string;
  /** Backwards compatibility with CaregiverPortal records created with `title` */
  title?: string;
  category: ReminderCategory;
  recurrence: ReminderRecurrence;
  daysOfWeek?: string[]; // e.g. ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
  customEvery?: ReminderCustomInterval;
  enabled?: boolean; // Defaults to true when undefined (no schema migration needed)
  icon: string;
  colorBg: string;
  colorBorder: string;

  // Medicine Specific Prescribed Info (NO generated dosage, strictly caretaker/doctor provided)
  medicineName?: string;
  prescribedInstructions?: string;
  prescribedBy?: string;
  scheduleInfo?: string;

  // Separate Patient Acknowledgement & Caretaker Verification (Safety Requirement)
  patientAcknowledged: boolean;
  patientAcknowledgedAt?: string;
  caretakerVerified: boolean;
  caretakerVerifiedAt?: string;

  // Snooze tracking
  snoozedUntil?: string; // e.g. "08:15 AM"
  snoozeCount: number;

  // Backward compatibility flag
  isCompleted: boolean;
}

export interface ReminderHistoryEntry {
  id: string;
  reminderId: string;
  reminderTitle: string;
  category: ReminderCategory | string;
  action: 'completed' | 'snoozed' | 'missed';
  timestamp: string;
  source: 'os_notification' | 'in_app_modal' | 'reminders_page';
  note?: string;
}

export const STORAGE_KEY_REMINDERS = 'ner_mind_reminders_v2';
export const STORAGE_KEY_REMINDER_HISTORY = 'ner_mind_reminder_history_v2';

export const DEFAULT_REMINDERS: ReminderItem[] = [
  {
    id: 'rem_med_1',
    time: '08:00 AM',
    titleKey: 'reminders.medicine',
    defaultTitle: 'Morning Blood Pressure Medication',
    category: 'medicine',
    recurrence: 'daily',
    daysOfWeek: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
    enabled: true,
    icon: '💊',
    colorBg: '#FFF1F2',
    colorBorder: '#FECDD3',
    medicineName: 'Amlodipine 5mg',
    prescribedInstructions:
      'Take 1 tablet with fresh water immediately after breakfast. Do not take on an empty stomach.',
    prescribedBy: 'Dr. B. K. Barua (Prescription #2026-NER-44)',
    scheduleInfo: 'Daily at 08:00 AM • Morning Dose',
    patientAcknowledged: true,
    patientAcknowledgedAt: '08:04 AM',
    caretakerVerified: true,
    caretakerVerifiedAt: '08:15 AM',
    snoozeCount: 0,
    isCompleted: true,
  },
  {
    id: 'rem_water_1',
    time: '10:00 AM',
    titleKey: 'reminders.water',
    defaultTitle: 'Drink 1 Glass of Fresh Warm Water',
    category: 'water',
    recurrence: 'daily',
    daysOfWeek: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
    enabled: true,
    icon: '💧',
    colorBg: '#E0F2FE',
    colorBorder: '#7DD3FC',
    prescribedInstructions:
      'Drink a full glass of warm drinking water for hydration and blood circulation.',
    patientAcknowledged: true,
    patientAcknowledgedAt: '10:02 AM',
    caretakerVerified: true,
    caretakerVerifiedAt: '10:10 AM',
    snoozeCount: 0,
    isCompleted: true,
  },
  {
    id: 'rem_meal_1',
    time: '01:00 PM',
    titleKey: 'reminders.lunch',
    defaultTitle: 'Wholesome Lunch & 20-Minute Rest',
    category: 'meal',
    recurrence: 'daily',
    daysOfWeek: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
    enabled: true,
    icon: '🍲',
    colorBg: '#FFFBEB',
    colorBorder: '#FDE68A',
    prescribedInstructions:
      'Sit comfortably at the dining table. Enjoy warm rice, dal, and fresh vegetables.',
    patientAcknowledged: false,
    caretakerVerified: false,
    snoozeCount: 0,
    isCompleted: false,
  },
  {
    id: 'rem_doctor_1',
    time: '04:30 PM',
    titleKey: 'reminders.doctor',
    defaultTitle: 'Weekly Clinic Checkup & Vitals Video Call',
    category: 'appointment',
    recurrence: 'weekly',
    daysOfWeek: ['Thu'],
    enabled: true,
    icon: '🩺',
    colorBg: '#EFF6FF',
    colorBorder: '#93C5FD',
    prescribedInstructions:
      'Have blood pressure reading ready for Dr. Barua during the scheduled video review.',
    prescribedBy: 'Dr. B. K. Barua • Guwahati Clinic',
    patientAcknowledged: false,
    caretakerVerified: false,
    snoozeCount: 0,
    isCompleted: false,
  },
  {
    id: 'rem_exercise_1',
    time: '05:30 PM',
    titleKey: 'reminders.walk',
    defaultTitle: 'Evening Courtyard Walk & Deep Breathing',
    category: 'exercise',
    recurrence: 'daily',
    daysOfWeek: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
    enabled: true,
    icon: '🚶',
    colorBg: '#ECFDF5',
    colorBorder: '#A7F3D0',
    prescribedInstructions:
      'Take 15 minutes of gentle walking in the garden under the evening breeze.',
    patientAcknowledged: false,
    caretakerVerified: false,
    snoozeCount: 0,
    isCompleted: false,
  },
  {
    id: 'rem_family_1',
    time: '07:00 PM',
    titleKey: 'reminders.family',
    defaultTitle: 'Family Evening Video Call (Priya & Grandkids)',
    category: 'family',
    recurrence: 'daily',
    daysOfWeek: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
    enabled: true,
    icon: '👨‍👩‍👧',
    colorBg: '#FDF2F8',
    colorBorder: '#FBCFE8',
    prescribedInstructions:
      'Daughter Priya calls at 7:00 PM every evening. Keep tablet on the table.',
    patientAcknowledged: false,
    caretakerVerified: false,
    snoozeCount: 0,
    isCompleted: false,
  },
  {
    id: 'rem_sleep_1',
    time: '09:30 PM',
    titleKey: 'reminders.sleep',
    defaultTitle: 'Night Bedtime Routine & Calming Rest',
    category: 'sleep',
    recurrence: 'daily',
    daysOfWeek: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
    enabled: true,
    icon: '🛌',
    colorBg: '#F1F5F9',
    colorBorder: '#CBD5E1',
    prescribedInstructions:
      'Warm herbal milk, turn off bright screens, dim bedroom lighting.',
    patientAcknowledged: false,
    caretakerVerified: false,
    snoozeCount: 0,
    isCompleted: false,
  },
];
