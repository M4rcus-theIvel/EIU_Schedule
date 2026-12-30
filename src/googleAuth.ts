import { GoogleNotConfiguredError } from './googleAuthErrors';

export interface GoogleAuthDiagnostics {
  platform: 'web' | 'ios' | 'android' | 'other';
  isConfigured: boolean;
  runtimeBundleId: string;
  expectedBundleId: string;
  hasSideloadBundleSuffix: boolean;
}

export function getGoogleAuthDiagnostics(): GoogleAuthDiagnostics {
  return {
    platform: 'other',
    isConfigured: false,
    runtimeBundleId: '',
    expectedBundleId: 'vn.edu.eiu.tkb',
    hasSideloadBundleSuffix: false,
  };
}

export function getEffectiveGoogleWebClientId(): string {
  return '';
}

export function getCustomGoogleWebClientId(): string {
  return '';
}

export function saveCustomGoogleWebClientId(_rawClientId: string): void {
  // No-op fallback on non-web platforms
}

export function isGoogleSignInConfigured(): boolean {
  return false;
}

export function ensureGoogleSigninConfigured(): boolean {
  return false;
}

export async function signInInteractiveForAccessToken(): Promise<string> {
  throw new GoogleNotConfiguredError();
}

export async function signInSilentlyForAccessToken(): Promise<string | null> {
  return null;
}

export async function signOutGoogleSafely(): Promise<void> {
  // No-op fallback for non-native platforms
}
