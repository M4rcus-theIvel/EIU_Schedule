import { GoogleSignin, isSuccessResponse, statusCodes } from '@react-native-google-signin/google-signin';
import * as Application from 'expo-application';
import { Platform } from 'react-native';
import {
  GoogleAudienceRejectedError,
  GoogleCancelledError,
  GoogleNotConfiguredError,
} from './googleAuthErrors';
import { normalizeGoogleClientId, normalizeGoogleIosClientId } from './googleClientId.ts';

export interface GoogleAuthDiagnostics {
  platform: 'web' | 'ios' | 'android' | 'other';
  isConfigured: boolean;
  runtimeBundleId: string;
  expectedBundleId: string;
  hasSideloadBundleSuffix: boolean;
}

const EXPECTED_BUNDLE_ID = 'vn.edu.eiu.tkb';
const GOOGLE_WEB_CLIENT_ID = normalizeGoogleClientId(process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID);
const GOOGLE_IOS_CLIENT_ID = normalizeGoogleIosClientId(
  process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
).clientId;

let googleConfigured = false;

export function getGoogleAuthDiagnostics(): GoogleAuthDiagnostics {
  const runtimeBundleId = String(Application.applicationId ?? '').trim();
  const hasSideloadBundleSuffix =
    Platform.OS === 'ios' &&
    Boolean(runtimeBundleId) &&
    runtimeBundleId !== EXPECTED_BUNDLE_ID;
  return {
    platform: Platform.OS === 'ios' ? 'ios' : Platform.OS === 'android' ? 'android' : 'other',
    isConfigured: isGoogleSignInConfigured(),
    runtimeBundleId,
    expectedBundleId: EXPECTED_BUNDLE_ID,
    hasSideloadBundleSuffix,
  };
}

export function getEffectiveGoogleWebClientId(): string {
  return GOOGLE_WEB_CLIENT_ID;
}

export function getCustomGoogleWebClientId(): string {
  return '';
}

export function saveCustomGoogleWebClientId(_rawClientId: string): void {
  // Android/iOS use build-time EXPO_PUBLIC_GOOGLE_*_CLIENT_ID values
}

export function isGoogleSignInConfigured(): boolean {
  if (Platform.OS === 'ios') {
    return Boolean(GOOGLE_IOS_CLIENT_ID);
  }
  return Boolean(GOOGLE_WEB_CLIENT_ID);
}

/**
 * Configures native Google Sign-In at module level so headless background wakeups
 * can call signInSilently() without depending on App.tsx mounting.
 */
export function ensureGoogleSigninConfigured(): boolean {
  if (!isGoogleSignInConfigured()) return false;
  if (!googleConfigured) {
    GoogleSignin.configure({
      webClientId: GOOGLE_WEB_CLIENT_ID || undefined,
      iosClientId: GOOGLE_IOS_CLIENT_ID || undefined,
      scopes: ['openid', 'https://www.googleapis.com/auth/userinfo.email'],
    });
    googleConfigured = true;
  }
  return true;
}

export async function signInInteractiveForAccessToken(): Promise<string> {
  if (!ensureGoogleSigninConfigured()) {
    throw new GoogleNotConfiguredError();
  }
  try {
    if (Platform.OS === 'android') {
      await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    }
    const response = await GoogleSignin.signIn();
    if (!isSuccessResponse(response)) {
      throw new GoogleCancelledError();
    }
    const tokens = await GoogleSignin.getTokens();
    if (!tokens.accessToken) {
      throw new Error('Không lấy được Google accessToken.');
    }
    return tokens.accessToken;
  } catch (err: unknown) {
    if (
      err instanceof GoogleNotConfiguredError ||
      err instanceof GoogleCancelledError ||
      err instanceof GoogleAudienceRejectedError
    ) {
      throw err;
    }
    const maybeCode = (err as { code?: string })?.code;
    const maybeMessage = err instanceof Error ? err.message : '';
    if (maybeCode === statusCodes.SIGN_IN_CANCELLED) {
      throw new GoogleCancelledError();
    }
    if (maybeCode === '10' || maybeMessage.includes('DEVELOPER_ERROR')) {
      throw new Error(
        'Lỗi cấu hình Google OAuth (DEVELOPER_ERROR): kiểm tra SHA-1 keystore EAS & Android Client ID cho package vn.edu.eiu.tkb trong Google Cloud Console.',
      );
    }
    if (
      Platform.OS === 'ios' &&
      /url\s*scheme|bundle|redirect|invalid_request|missing required/i.test(maybeMessage)
    ) {
      const bundleId = String(Application.applicationId ?? '').trim() || EXPECTED_BUNDLE_ID;
      throw new Error(
        `Lỗi cấu hình Google OAuth trên iOS (${maybeMessage}). Hãy đảm bảo iOS Client ID khớp đúng Bundle ID thực tế: ${bundleId} và đã build lại IPA với EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID.`,
      );
    }
    throw err instanceof Error ? err : new Error('Đăng nhập Google thất bại.');
  }
}

export async function signInSilentlyForAccessToken(): Promise<string | null> {
  if (!ensureGoogleSigninConfigured()) return null;
  try {
    await GoogleSignin.signInSilently();
    const tokens = await GoogleSignin.getTokens();
    return tokens.accessToken || null;
  } catch (err: unknown) {
    const maybeCode = (err as { code?: string })?.code;
    const maybeMessage = err instanceof Error ? err.message.toLowerCase() : '';
    if (
      maybeCode === statusCodes.SIGN_IN_REQUIRED ||
      maybeMessage.includes('no saved credential') ||
      maybeMessage.includes('sign_in_required') ||
      maybeMessage.includes('sign in required')
    ) {
      return null;
    }
    throw err;
  }
}

export async function signOutGoogleSafely(): Promise<void> {
  try {
    if (ensureGoogleSigninConfigured()) {
      await GoogleSignin.signOut();
    }
  } catch {
    // Ignore sign-out errors if user logged in via password or had no cached Google session
  }
}
