import { GoogleNotConfiguredError } from './googleAuthErrors';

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
