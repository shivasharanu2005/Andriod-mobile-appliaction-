import { registerPlugin } from '@capacitor/core';

export interface PhoneDialerDialOptions {
  /** Formatted tel URI such as `tel:+919864012345` */
  uri: string;
}

export interface PhoneDialerOpenUrlOptions {
  /** HTTPS URL such as `https://wa.me/919864012345` */
  url: string;
}

export interface PhoneDialerPluginInterface {
  /**
   * Opens the native Android Phone Dialer using `Intent.ACTION_DIAL`.
   * Does NOT require the dangerous CALL_PHONE permission and works 100% offline.
   */
  dial(options: PhoneDialerDialOptions): Promise<{ launched: boolean }>;

  /**
   * Opens an external HTTPS URL (WhatsApp or video-call link) via `Intent.ACTION_VIEW`.
   */
  openExternalUrl(options: PhoneDialerOpenUrlOptions): Promise<{ launched: boolean }>;

  /**
   * Returns whether native google-services.json initialized FirebaseApp on Android.
   */
  isNativeFirebaseReady(): Promise<{ ready: boolean }>;

  saveSecureKey(options: { key: string; value: string }): Promise<{ saved: boolean }>;
  getSecureKey(options: { key: string }): Promise<{ value: string | null }>;
  removeSecureKey(options: { key: string }): Promise<{ removed: boolean }>;

  getSharedBridgeVersion(): Promise<{ available: boolean; version: number }>;
  readSharedBridgeState(): Promise<{ available: boolean; version: number; data: string }>;
  writeSharedBridgeState(options: { data: string }): Promise<{ ok: boolean; version: number }>;
}

export const PhoneDialer = registerPlugin<PhoneDialerPluginInterface>('PhoneDialer');
