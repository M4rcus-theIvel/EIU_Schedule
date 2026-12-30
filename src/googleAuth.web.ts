import { GoogleCancelledError, GoogleNotConfiguredError } from './googleAuthErrors';

export interface GoogleAuthDiagnostics {
  platform: 'web' | 'ios' | 'android' | 'other';
  isConfigured: boolean;
  runtimeBundleId: string;
  expectedBundleId: string;
  hasSideloadBundleSuffix: boolean;
}

export function getGoogleAuthDiagnostics(): GoogleAuthDiagnostics {
  return {
    platform: 'web',
    isConfigured: isGoogleSignInConfigured(),
    runtimeBundleId: '',
    expectedBundleId: 'vn.edu.eiu.tkb',
    hasSideloadBundleSuffix: false,
  };
}

const ENV_WEB_CLIENT_ID = (process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || '').trim();
const CUSTOM_CLIENT_ID_KEY = 'eiu_custom_google_web_client_id';
const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';
const CLIENT_ID_RE = /^[\w-]+\.apps\.googleusercontent\.com$/i;

interface GisTokenResponse {
  access_token?: string;
  error?: string;
  error_description?: string;
}

interface GisErrorResponse {
  type?: string;
  message?: string;
}

interface GisTokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
}

interface GisOauth2 {
  initTokenClient: (config: {
    client_id: string;
    scope: string;
    prompt?: string;
    callback: (resp: GisTokenResponse) => void;
    error_callback?: (err: GisErrorResponse) => void;
  }) => GisTokenClient;
}

interface WebGlobal {
  localStorage?: {
    getItem: (key: string) => string | null;
    setItem: (key: string, value: string) => void;
    removeItem: (key: string) => void;
  };
  document?: {
    querySelector: (selector: string) => { remove?: () => void } | null;
    createElement: (tag: string) => {
      src: string;
      async: boolean;
      defer: boolean;
      setAttribute: (name: string, val: string) => void;
      onerror: (() => void) | null;
      remove?: () => void;
    };
    head?: { appendChild: (el: unknown) => void };
    body?: { appendChild: (el: unknown) => void };
  };
  google?: {
    accounts?: {
      oauth2?: GisOauth2;
    };
  };
}

function getWebGlobal(): WebGlobal {
  return globalThis as unknown as WebGlobal;
}

export function getCustomGoogleWebClientId(): string {
  try {
    return (getWebGlobal().localStorage?.getItem(CUSTOM_CLIENT_ID_KEY) ?? '').trim();
  } catch {
    return '';
  }
}

export function getEffectiveGoogleWebClientId(): string {
  return getCustomGoogleWebClientId() || ENV_WEB_CLIENT_ID;
}

export function saveCustomGoogleWebClientId(rawClientId: string): void {
  const cleaned = rawClientId.trim();
  if (cleaned && !CLIENT_ID_RE.test(cleaned)) {
    throw new Error('Client ID không hợp lệ. Phải có dạng: xxxxx.apps.googleusercontent.com');
  }
  const storage = getWebGlobal().localStorage;
  try {
    if (cleaned) {
      storage?.setItem(CUSTOM_CLIENT_ID_KEY, cleaned);
    } else {
      storage?.removeItem(CUSTOM_CLIENT_ID_KEY);
    }
  } catch {
    throw new Error('Không thể lưu cấu hình vào bộ nhớ trình duyệt.');
  }
  ensureGoogleSigninConfigured();
}

export function isGoogleSignInConfigured(): boolean {
  return Boolean(getEffectiveGoogleWebClientId());
}

/**
 * Preloads Google Identity Services (`accounts.google.com/gsi/client`) so clicking
 * "Đăng nhập bằng tài khoản Google" invokes `requestAccessToken()` synchronously
 * inside the user click gesture (avoiding popup blockers).
 */
export function ensureGoogleSigninConfigured(): boolean {
  if (!isGoogleSignInConfigured()) return false;
  const g = getWebGlobal();
  const doc = g.document;
  if (!doc) return false;
  if (g.google?.accounts?.oauth2) return true;

  const existing = doc.querySelector('script[data-eiu-gis="1"]');
  if (!existing) {
    const script = doc.createElement('script');
    script.src = GIS_SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.setAttribute('data-eiu-gis', '1');
    script.onerror = () => {
      try {
        script.remove?.();
      } catch {
        // Ignore removal errors
      }
    };
    (doc.head ?? doc.body)?.appendChild(script);
  }
  return true;
}

export function signInInteractiveForAccessToken(): Promise<string> {
  const clientId = getEffectiveGoogleWebClientId();
  if (!clientId) {
    return Promise.reject(new GoogleNotConfiguredError());
  }

  const oauth2 = getWebGlobal().google?.accounts?.oauth2;
  if (!oauth2) {
    ensureGoogleSigninConfigured();
    return Promise.reject(
      new Error('Đang tải thư viện Google Sign-In. Vui lòng bấm lại sau 1–2 giây.'),
    );
  }

  // Must invoke `requestAccessToken()` synchronously inside click gesture to avoid popup blockers
  return new Promise<string>((resolve, reject) => {
    let settled = false;
    const finishResolve = (token: string) => {
      if (settled) return;
      settled = true;
      resolve(token);
    };
    const finishReject = (err: Error) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    try {
      const client = oauth2.initTokenClient({
        client_id: clientId,
        scope: 'openid https://www.googleapis.com/auth/userinfo.email',
        prompt: 'select_account',
        callback: (resp) => {
          if (resp?.access_token) {
            finishResolve(resp.access_token);
            return;
          }
          if (resp?.error === 'access_denied') {
            finishReject(new GoogleCancelledError());
            return;
          }
          finishReject(
            new Error(
              resp?.error_description || resp?.error || 'Không nhận được Google accessToken.',
            ),
          );
        },
        error_callback: (err) => {
          if (err?.type === 'popup_closed') {
            finishReject(new GoogleCancelledError());
            return;
          }
          if (err?.type === 'popup_failed_to_open') {
            finishReject(
              new Error(
                'Trình duyệt đã chặn cửa sổ popup Google. Hãy cho phép popup cho trang này rồi thử lại.',
              ),
            );
            return;
          }
          finishReject(
            new Error(err?.message || 'Không mở được cửa sổ đăng nhập Google trên trình duyệt.'),
          );
        },
      });
      client.requestAccessToken();
    } catch (err) {
      finishReject(
        err instanceof Error ? err : new Error('Khởi tạo Google Sign-In thất bại.'),
      );
    }
  });
}

export async function signInSilentlyForAccessToken(): Promise<string | null> {
  // Never trigger popups silently on Web during background/token renewal
  return null;
}

export async function signOutGoogleSafely(): Promise<void> {
  // No-op on Web
}
