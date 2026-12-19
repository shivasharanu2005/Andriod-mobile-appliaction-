import {
  CognitiveObservation,
  PersonalMemoryProfile,
  SyncEvent,
  TransferEvaluation,
} from '../core/index.js';
import { GameSession } from '../types/analytics.js';
import {
  IndexedDbStorageService,
  DEFAULT_NER_PROFILE,
  SECONDARY_NER_PROFILE,
  RecognitionImage,
  RecognitionAttempt,
} from './indexedDbStorage.js';

export { DEFAULT_NER_PROFILE, SECONDARY_NER_PROFILE };

/**
 * OfflineStorageService proxy delegating 100% to IndexedDbStorageService.
 * Replaces legacy synchronous localStorage with durable IndexedDB.
 */
export class OfflineStorageService {
  public static isReady(): boolean {
    return IndexedDbStorageService.isReady();
  }

  public static async init(): Promise<void> {
    await IndexedDbStorageService.init();
  }

  public static getPatientProfile(): PersonalMemoryProfile {
    return IndexedDbStorageService.getPatientProfile();
  }

  public static getActivePatientId(): string {
    return IndexedDbStorageService.getActivePatientId();
  }

  public static async setActivePatientId(patientId: string): Promise<PersonalMemoryProfile> {
    return await IndexedDbStorageService.setActivePatientId(patientId);
  }

  public static async getAllPatientProfiles(): Promise<PersonalMemoryProfile[]> {
    return await IndexedDbStorageService.getAllPatientProfiles();
  }

  public static getPatientStorageKey(baseKey: string, patientId?: string): string {
    return IndexedDbStorageService.getPatientStorageKey(baseKey, patientId);
  }

  public static getUserScopedData<T>(baseKey: string, defaultFallback: T, patientId?: string): T {
    return IndexedDbStorageService.getUserScopedData<T>(baseKey, defaultFallback, patientId);
  }

  public static setUserScopedData<T>(baseKey: string, data: T, patientId?: string): void {
    IndexedDbStorageService.setUserScopedData<T>(baseKey, data, patientId);
  }

  public static async savePatientProfile(profile: PersonalMemoryProfile): Promise<void> {
    await IndexedDbStorageService.savePatientProfile(profile);
  }

  public static async createPatientProfile(profile: PersonalMemoryProfile): Promise<PersonalMemoryProfile> {
    return await IndexedDbStorageService.createPatientProfile(profile);
  }

  public static getObservations(): CognitiveObservation[] {
    return IndexedDbStorageService.getObservations();
  }

  public static async recordObservation(observation: CognitiveObservation): Promise<void> {
    await IndexedDbStorageService.recordObservation(observation);
  }

  public static getTransferHistory(): TransferEvaluation[] {
    return IndexedDbStorageService.getTransferHistory();
  }

  public static async recordTransferEvaluation(evaluation: TransferEvaluation): Promise<void> {
    await IndexedDbStorageService.recordTransferEvaluation(evaluation);
  }

  public static async enqueueSyncEvent(eventType: any, payload: Record<string, unknown>): Promise<SyncEvent> {
    return await IndexedDbStorageService.enqueueSyncEvent(eventType, payload);
  }

  public static getPendingSyncCount(): number {
    return IndexedDbStorageService.getPendingSyncCount();
  }

  public static getPendingSyncEvents(): SyncEvent[] {
    return IndexedDbStorageService.getPendingSyncEvents();
  }

  public static async acknowledgeSynced(eventIds: string[]): Promise<void> {
    await IndexedDbStorageService.acknowledgeSynced(eventIds);
  }

  public static getPersonalModel() {
    return IndexedDbStorageService.getPersonalModel();
  }

  public static async savePersonalModel(model: any): Promise<void> {
    await IndexedDbStorageService.savePersonalModel(model);
  }

  public static async rebuildPersonalModel() {
    return await IndexedDbStorageService.rebuildPersonalModel();
  }

  public static getRecentTaskFingerprints(patientId?: string, domain?: any): string[] {
    return IndexedDbStorageService.getRecentTaskFingerprints(patientId, domain);
  }

  public static async recordTaskFingerprint(patientId: string, domain: any, fingerprint: string): Promise<void> {
    await IndexedDbStorageService.recordTaskFingerprint(patientId, domain, fingerprint);
  }

  public static getRecognitionImages(patientId: string): Promise<RecognitionImage[]> {
    return IndexedDbStorageService.getRecognitionImages(patientId);
  }
  public static saveRecognitionImage(image: RecognitionImage): Promise<void> {
    return IndexedDbStorageService.saveRecognitionImage(image);
  }
  public static deleteRecognitionImage(id: string): Promise<void> {
    return IndexedDbStorageService.deleteRecognitionImage(id);
  }
  public static getRecognitionAttempts(patientId: string): Promise<RecognitionAttempt[]> {
    return IndexedDbStorageService.getRecognitionAttempts(patientId);
  }
  public static recordRecognitionAttempt(attempt: RecognitionAttempt): Promise<void> {
    return IndexedDbStorageService.recordRecognitionAttempt(attempt);
  }

  public static getGameSessions(patientId?: string): GameSession[] {
    return IndexedDbStorageService.getGameSessions(patientId);
  }

  public static upsertGameSession(session: GameSession): void {
    IndexedDbStorageService.upsertGameSession(session);
  }
}
