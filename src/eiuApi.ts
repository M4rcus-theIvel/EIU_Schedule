import { GoogleSignin, isSuccessResponse, statusCodes } from '@react-native-google-signin/google-signin';
import { Platform } from 'react-native';
import {
  clearAuthSession,
  loadAuthSession,
  loadPasswordCredentials,
  saveAuthSession,
  savePasswordCredentials,
  setAuthExpiredNotified,
  wipeSavedPassword,
} from './storage.ts';
import {
  formatDateInHoChiMinh,
  generateUaHeader,
  normalizeTimetableResponse,
  selectActiveSemester,
} from './timetableLogic.ts';
import type {
  AuthMethod,
  AuthSession,
  ClassSession,
  EiuApiEnvelope,
  EiuLoginResponse,
  EiuSemesterData,
  EiuTimetableData,
} from './types.ts';

export const EIU_BASE_URL = 'https://aao.eiu.edu.vn';
export const EIU_FORGET_PASS_URL = 'https://aao.eiu.edu.vn/#/forgetpass';

const LOGIN_ENDPOINT = `${EIU_BASE_URL}/api/auth/login`;
const GOOGLE_WEB_CLIENT_ID = (process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || '').trim();
const GOOGLE_IOS_CLIENT_ID = (process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || '').trim();

let googleConfigured = false;

export class AuthExpiredError extends Error {
  constructor(message = 'Phiên đăng nhập EIU đã hết hạn. Vui lòng đăng nhập lại.') {
    super(message);
    this.name = 'AuthExpiredError';
  }
}

export class GoogleNotConfiguredError extends Error {
  constructor() {
    super('Chưa cấu hình Google Client ID cho ứng dụng.');
    this.name = 'GoogleNotConfiguredError';
  }
}

export class GoogleCancelledError extends Error {
  constructor() {
    super('Đã hủy đăng nhập Google.');
    this.name = 'GoogleCancelledError';
  }
}

export class GoogleAudienceRejectedError extends Error {
  constructor(detail?: string) {
    super(
      detail ||
        'Cổng EIU từ chối token Google từ ứng dụng bên thứ ba. Bạn hãy đặt mật khẩu AAO qua email @eiu.edu.vn để đăng nhập ổn định.',
    );
    this.name = 'GoogleAudienceRejectedError';
  }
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

function encodeFormBody(fields: Record<string, string>): string {
  return Object.entries(fields)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');
}

function toAuthSession(
  payload: EiuLoginResponse,
  authMethod: AuthMethod,
  fallbackId: string,
  fallbackRefreshToken = '',
): AuthSession {
  if (!payload.access_token) {
    throw new Error(payload.error_description || payload.message || 'Phản hồi đăng nhập không có access_token.');
  }
  const studentId = String(payload.userName || payload.principal || fallbackId).trim();
  const studentName = String(payload.name || studentId).trim();
  return {
    accessToken: payload.access_token,
    refreshToken: payload.refresh_token || fallbackRefreshToken,
    idpc: payload.idpc !== undefined && payload.idpc !== null ? String(payload.idpc) : '0',
    studentId,
    studentName,
    authMethod,
  };
}

async function requestTokenEndpoint(
  fields: Record<string, string>,
): Promise<{ status: number; data: EiuLoginResponse }> {
  const res = await fetch(LOGIN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: encodeFormBody(fields),
  });
  let data: EiuLoginResponse = {};
  try {
    data = (await res.json()) as EiuLoginResponse;
  } catch {
    data = {};
  }
  return { status: res.status, data };
}

function isAuthRejectionStatus(status: number, data: EiuLoginResponse): boolean {
  if (status === 400 || status === 401 || status === 403) return true;
  if (data.error || (!data.access_token && status >= 200 && status < 300)) return true;
  return false;
}

export async function loginWithPassword(
  username: string,
  password: string,
  rememberPassword: boolean,
): Promise<AuthSession> {
  const cleanUser = username.trim();
  if (!cleanUser || !password) {
    throw new Error('Vui lòng nhập đầy đủ MSSV/Tài khoản và mật khẩu.');
  }
  const { status, data } = await requestTokenEndpoint({
    grant_type: 'password',
    username: cleanUser,
    password,
    uri: `${EIU_BASE_URL}/#/home`,
    vaitro: '',
    mgr: '1',
  });

  if (status < 200 || status >= 300 || !data.access_token) {
    throw new Error(
      data.error_description || data.message || data.error || 'Sai tài khoản hoặc mật khẩu cổng AAO.',
    );
  }

  const session = toAuthSession(data, 'password', cleanUser);
  await saveAuthSession(session);
  if (rememberPassword) {
    await savePasswordCredentials({ username: cleanUser, password });
  } else {
    await wipeSavedPassword();
  }
  await setAuthExpiredNotified(false);
  return session;
}

async function exchangeGoogleAccessToken(googleAccessToken: string): Promise<AuthSession> {
  const { status, data } = await requestTokenEndpoint({
    grant_type: 'password',
    username: 'user@gw',
    password: googleAccessToken,
    uri: `${EIU_BASE_URL}/#/home`,
    vaitro: '',
    mgr: '1',
  });
  if (status < 200 || status >= 300 || !data.access_token) {
    const detail = data.error_description || data.message || data.error;
    throw new GoogleAudienceRejectedError(detail);
  }
  const session = toAuthSession(data, 'google', 'eiu-google');
  await saveAuthSession(session);
  await wipeSavedPassword();
  await setAuthExpiredNotified(false);
  return session;
}

export async function loginWithGoogleInteractive(): Promise<AuthSession> {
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
    return await exchangeGoogleAccessToken(tokens.accessToken);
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
    throw err instanceof Error ? err : new Error('Đăng nhập Google thất bại.');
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

function isTokenExpiredPayload(status: number, body: EiuApiEnvelope<unknown>): boolean {
  if (status === 401 || status === 403) return true;
  if (body.code === 401 || body.code === 403) return true;
  const combined = `${body.message ?? ''} ${body.error ?? ''}`.toLowerCase();
  if (combined.includes('expired') || combined.includes('loggedoff')) return true;
  return false;
}

async function renewSession(current: AuthSession): Promise<AuthSession> {
  // 1. Try EIU refresh_token first
  if (current.refreshToken) {
    const refreshRes = await requestTokenEndpoint({
      grant_type: 'refresh_token',
      refresh_token: current.refreshToken,
    });
    if (refreshRes.status >= 200 && refreshRes.status < 300 && refreshRes.data.access_token) {
      const updated = toAuthSession(
        refreshRes.data,
        current.authMethod,
        current.studentId,
        current.refreshToken,
      );
      await saveAuthSession(updated);
      await setAuthExpiredNotified(false);
      return updated;
    }
  }

  // 2. Fallback: opt-in saved AAO password (wipe immediately on invalid credentials to avoid lockout)
  if (current.authMethod === 'password') {
    const creds = await loadPasswordCredentials();
    if (creds) {
      const pwRes = await requestTokenEndpoint({
        grant_type: 'password',
        username: creds.username,
        password: creds.password,
        uri: `${EIU_BASE_URL}/#/home`,
        vaitro: '',
        mgr: '1',
      });
      if (pwRes.status >= 200 && pwRes.status < 300 && pwRes.data.access_token) {
        const updated = toAuthSession(pwRes.data, 'password', creds.username);
        await saveAuthSession(updated);
        await setAuthExpiredNotified(false);
        return updated;
      }
      if (isAuthRejectionStatus(pwRes.status, pwRes.data)) {
        await wipeSavedPassword();
        throw new AuthExpiredError('Mật khẩu AAO đã thay đổi hoặc không còn hợp lệ. Vui lòng đăng nhập lại.');
      }
      throw new Error(`Máy chủ EIU tạm thời phản hồi lỗi (${pwRes.status}).`);
    }
  }

  // 3. Fallback: silent native Google re-auth
  if (current.authMethod === 'google' && ensureGoogleSigninConfigured()) {
    try {
      await GoogleSignin.signInSilently();
      const tokens = await GoogleSignin.getTokens();
      if (tokens.accessToken) {
        return await exchangeGoogleAccessToken(tokens.accessToken);
      }
    } catch {
      throw new AuthExpiredError();
    }
  }

  throw new AuthExpiredError();
}

export async function authenticatedPost<T>(
  apiPath: string,
  body: unknown,
): Promise<EiuApiEnvelope<T>> {
  let session = await loadAuthSession();
  if (!session) {
    throw new AuthExpiredError('Chưa đăng nhập tài khoản EIU.');
  }

  const fullUrl = `${EIU_BASE_URL}${apiPath}`;
  const send = async (sess: AuthSession): Promise<{ status: number; json: EiuApiEnvelope<T> }> => {
    const res = await fetch(fullUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sess.accessToken}`,
        idpc: sess.idpc || '0',
        ua: generateUaHeader(fullUrl),
      },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });
    let json: EiuApiEnvelope<T> = {};
    try {
      json = (await res.json()) as EiuApiEnvelope<T>;
    } catch {
      json = {};
    }
    return { status: res.status, json };
  };

  let response = await send(session);
  if (isTokenExpiredPayload(response.status, response.json)) {
    session = await renewSession(session);
    response = await send(session);
    if (isTokenExpiredPayload(response.status, response.json)) {
      await clearAuthSession();
      throw new AuthExpiredError();
    }
  }

  if (response.status < 200 || response.status >= 300) {
    throw new Error(response.json.message || `Lỗi máy chủ EIU (HTTP ${response.status}).`);
  }
  return response.json;
}

export interface FetchedTimetableResult {
  studentId: string;
  semesterCode: number;
  semesterName: string;
  sessions: ClassSession[];
}

export async function fetchCurrentTimetable(): Promise<FetchedTimetableResult> {
  const session = await loadAuthSession();
  if (!session) {
    throw new AuthExpiredError('Chưa đăng nhập tài khoản EIU.');
  }

  const semRes = await authenticatedPost<EiuSemesterData>('/api/sch/w-locdshockytkbuser', {
    filter: { is_tieng_anh: null },
    additional: {
      paging: { limit: 100, page: 1 },
      ordering: [{ name: 'hoc_ky', order_type: 1 }],
    },
  });

  if (!semRes.data) {
    throw new Error('Không lấy được danh sách học kỳ từ cổng EIU.');
  }

  const todayYmd = formatDateInHoChiMinh(new Date());
  const active = selectActiveSemester(semRes.data, todayYmd);
  if (!active) {
    throw new Error('Không tìm thấy học kỳ hiện tại.');
  }

  const tkbRes = await authenticatedPost<EiuTimetableData>('/api/sch/w-locdstkbtuanusertheohocky', {
    filter: {
      hoc_ky: active.hoc_ky,
      ten_hoc_ky: '',
      is_xem_tkb_chung: false,
    },
    additional: {
      paging: { limit: 100, page: 1 },
      ordering: [{ name: null, order_type: null }],
    },
  });

  const sessions = tkbRes.data ? normalizeTimetableResponse(tkbRes.data) : [];
  return {
    studentId: session.studentId,
    semesterCode: active.hoc_ky,
    semesterName: active.ten_hoc_ky,
    sessions,
  };
}
