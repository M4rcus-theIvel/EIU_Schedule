import { Platform } from 'react-native';
import {
  ensureGoogleSigninConfigured,
  getCustomGoogleWebClientId,
  getEffectiveGoogleWebClientId,
  getGoogleAuthDiagnostics,
  isGoogleSignInConfigured,
  saveCustomGoogleWebClientId,
  signInInteractiveForAccessToken,
  signInSilentlyForAccessToken,
  signOutGoogleSafely,
  type GoogleAuthDiagnostics,
} from './googleAuth';
import {
  GoogleAudienceRejectedError,
  GoogleCancelledError,
  GoogleNotConfiguredError,
} from './googleAuthErrors';
import {
  clearAuthSession,
  loadAuthSession,
  loadLastAuthMethod,
  loadPasswordCredentials,
  saveAuthSession,
  saveLastAuthMethod,
  savePasswordCredentials,
  setAuthExpiredNotified,
  wipeSavedPassword,
} from './storage.ts';
import {
  assertValidEiuEnvelope,
  formatDateInHoChiMinh,
  formatNetworkFetchError,
  generateUaHeader,
  normalizeTimetableResponse,
  parseAuthSessionFromLoginPayload,
  parseEiuDateToYmd,
  resolveEffectiveIdpc,
  selectActiveSemester,
} from './timetableLogic.ts';
import type {
  AuthSession,
  ClassSession,
  EiuApiEnvelope,
  EiuLoginResponse,
  EiuSemesterData,
  EiuTimetableData,
  SavedCredentials,
} from './types.ts';

export const EIU_PORTAL_ORIGIN = 'https://aao.eiu.edu.vn';
export const EIU_BASE_URL = EIU_PORTAL_ORIGIN;
export const EIU_API_BASE_URL = Platform.OS === 'web' ? '/eiu-proxy' : EIU_PORTAL_ORIGIN;
export const EIU_FORGET_PASS_URL = `${EIU_PORTAL_ORIGIN}/#/forgetpass`;

const LOGIN_ENDPOINT = `${EIU_API_BASE_URL}/api/auth/login`;

export {
  GoogleAudienceRejectedError,
  GoogleCancelledError,
  GoogleNotConfiguredError,
  ensureGoogleSigninConfigured,
  getCustomGoogleWebClientId,
  getEffectiveGoogleWebClientId,
  getGoogleAuthDiagnostics,
  isGoogleSignInConfigured,
  saveCustomGoogleWebClientId,
  signOutGoogleSafely,
};
export type { GoogleAuthDiagnostics };

export class AuthExpiredError extends Error {
  constructor(message = 'Phiên đăng nhập EIU đã hết hạn. Vui lòng đăng nhập lại.') {
    super(message);
    this.name = 'AuthExpiredError';
  }
}

export class InvalidCredentialsError extends AuthExpiredError {
  constructor(message = 'Sai tài khoản hoặc mật khẩu cổng AAO.') {
    super(message);
    this.name = 'InvalidCredentialsError';
  }
}

let authEpoch = 0;
let inFlightRenew: Promise<AuthSession> | null = null;

export function bumpAuthEpoch(): number {
  authEpoch += 1;
  inFlightRenew = null;
  return authEpoch;
}

export function getAuthEpoch(): number {
  return authEpoch;
}

function encodeFormBody(fields: Record<string, string>): string {
  return Object.entries(fields)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');
}

async function requestTokenEndpoint(
  fields: Record<string, string>,
): Promise<{ status: number; data: EiuLoginResponse }> {
  const encodedBody = encodeFormBody(fields);
  let res: Response;
  try {
    res = await fetch(LOGIN_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: encodedBody,
    });
  } catch (err: unknown) {
    throw new Error(formatNetworkFetchError(err));
  }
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
  const startEpoch = getAuthEpoch();
  const { status, data } = await requestTokenEndpoint({
    grant_type: 'password',
    username: cleanUser,
    password,
    uri: `${EIU_PORTAL_ORIGIN}/#/home`,
    vaitro: '',
    mgr: '1',
  });

  if (status < 200 || status >= 300 || !data.access_token) {
    const msg =
      data.error_description || data.message || data.error || 'Sai tài khoản hoặc mật khẩu cổng AAO.';
    if (isAuthRejectionStatus(status, data)) {
      throw new InvalidCredentialsError(msg);
    }
    throw new Error(msg);
  }

  if (startEpoch !== getAuthEpoch()) {
    throw new AuthExpiredError('Phiên đăng nhập đã thay đổi.');
  }

  const session = parseAuthSessionFromLoginPayload(data, 'password', cleanUser);
  await saveAuthSession(session);
  await saveLastAuthMethod('password');
  if (rememberPassword) {
    await savePasswordCredentials({ username: cleanUser, password });
  } else {
    await wipeSavedPassword();
  }
  await setAuthExpiredNotified(false);
  return session;
}

async function exchangeGoogleAccessToken(
  googleAccessToken: string,
  startEpoch: number = getAuthEpoch(),
): Promise<AuthSession> {
  const { status, data } = await requestTokenEndpoint({
    grant_type: 'password',
    username: 'user@gw',
    password: googleAccessToken,
    uri: `${EIU_PORTAL_ORIGIN}/#/home`,
    vaitro: '',
    mgr: '1',
  });
  if (status < 200 || status >= 300 || !data.access_token) {
    if (!isAuthRejectionStatus(status, data)) {
      throw new Error(`Máy chủ EIU tạm thời phản hồi lỗi (${status}).`);
    }
    const detail = data.error_description || data.message || data.error;
    throw new GoogleAudienceRejectedError(detail);
  }
  if (startEpoch !== getAuthEpoch()) {
    throw new AuthExpiredError('Phiên đăng nhập đã thay đổi.');
  }
  const session = parseAuthSessionFromLoginPayload(data, 'google', 'eiu-google');
  await saveAuthSession(session);
  await saveLastAuthMethod('google');
  await wipeSavedPassword();
  await setAuthExpiredNotified(false);
  return session;
}

export async function loginWithGoogleInteractive(): Promise<AuthSession> {
  const startEpoch = getAuthEpoch();
  const accessToken = await signInInteractiveForAccessToken();
  return exchangeGoogleAccessToken(accessToken, startEpoch);
}

function isTokenExpiredPayload(status: number, body: EiuApiEnvelope<unknown>): boolean {
  if (status === 401 || status === 403) return true;
  if (body.code === 401 || body.code === 403) return true;
  const combined = `${body.message ?? ''} ${body.error ?? ''}`.toLowerCase();
  if (combined.includes('expired') || combined.includes('loggedoff')) return true;
  return false;
}

async function authenticateWithSavedPassword(
  creds: SavedCredentials,
  startEpoch: number,
): Promise<AuthSession> {
  const pwRes = await requestTokenEndpoint({
    grant_type: 'password',
    username: creds.username,
    password: creds.password,
    uri: `${EIU_PORTAL_ORIGIN}/#/home`,
    vaitro: '',
    mgr: '1',
  });
  if (pwRes.status >= 200 && pwRes.status < 300 && pwRes.data.access_token) {
    if (startEpoch !== getAuthEpoch()) {
      throw new AuthExpiredError('Phiên đăng nhập đã thay đổi.');
    }
    const updated = parseAuthSessionFromLoginPayload(pwRes.data, 'password', creds.username);
    await saveAuthSession(updated);
    await saveLastAuthMethod('password');
    await setAuthExpiredNotified(false);
    return updated;
  }
  if (isAuthRejectionStatus(pwRes.status, pwRes.data)) {
    if (startEpoch === getAuthEpoch()) {
      await Promise.all([wipeSavedPassword(), clearAuthSession()]);
    }
    throw new InvalidCredentialsError(
      'Mật khẩu AAO đã thay đổi hoặc không còn hợp lệ. Vui lòng đăng nhập lại.',
    );
  }
  throw new Error(`Máy chủ EIU tạm thời phản hồi lỗi (${pwRes.status}).`);
}

async function renewSessionInternal(
  current: AuthSession,
  startEpoch: number,
): Promise<AuthSession> {
  // 1. Try EIU refresh_token first
  if (current.refreshToken) {
    const refreshRes = await requestTokenEndpoint({
      grant_type: 'refresh_token',
      refresh_token: current.refreshToken,
    });
    if (refreshRes.status >= 200 && refreshRes.status < 300 && refreshRes.data.access_token) {
      if (startEpoch !== getAuthEpoch()) {
        throw new AuthExpiredError('Phiên đăng nhập đã thay đổi.');
      }
      const updated = parseAuthSessionFromLoginPayload(
        refreshRes.data,
        current.authMethod,
        current.studentId,
        current.refreshToken,
      );
      await saveAuthSession(updated);
      await setAuthExpiredNotified(false);
      return updated;
    }
    if (!isAuthRejectionStatus(refreshRes.status, refreshRes.data)) {
      throw new Error(`Máy chủ EIU tạm thời phản hồi lỗi (${refreshRes.status}).`);
    }
  }

  // 2. Fallback: saved AAO credentials (Mobile SecureStore / Web AsyncStorage when opted-in)
  const creds = await loadPasswordCredentials();
  if (creds) {
    return authenticateWithSavedPassword(creds, startEpoch);
  }

  // 3. Fallback: silent native Google re-auth
  if (
    Platform.OS !== 'web' &&
    (current.authMethod === 'google' || (await loadLastAuthMethod()) === 'google') &&
    ensureGoogleSigninConfigured()
  ) {
    try {
      const accessToken = await signInSilentlyForAccessToken();
      if (accessToken) {
        return await exchangeGoogleAccessToken(accessToken, startEpoch);
      }
    } catch (err: unknown) {
      if (err instanceof AuthExpiredError) {
        throw err;
      }
      if (
        !(err instanceof GoogleAudienceRejectedError) &&
        !(err instanceof GoogleNotConfiguredError) &&
        !(err instanceof GoogleCancelledError)
      ) {
        throw err;
      }
    }
  }

  if (startEpoch === getAuthEpoch()) {
    await clearAuthSession();
  }
  throw new AuthExpiredError();
}

async function renewSessionSingleFlight(expiredAccessToken: string): Promise<AuthSession> {
  const latest = await loadAuthSession();
  if (!latest) {
    throw new AuthExpiredError('Chưa đăng nhập tài khoản EIU.');
  }
  if (latest.accessToken !== expiredAccessToken) {
    return latest;
  }
  if (inFlightRenew) {
    return inFlightRenew;
  }
  const startEpoch = getAuthEpoch();
  const promise = renewSessionInternal(latest, startEpoch).finally(() => {
    if (inFlightRenew === promise) {
      inFlightRenew = null;
    }
  });
  inFlightRenew = promise;
  return promise;
}

export async function restoreOrAutoLoginSession(): Promise<{
  session: AuthSession | null;
  prefillUsername: string;
}> {
  const startEpoch = getAuthEpoch();
  const stored = await loadAuthSession();
  if (stored) {
    return { session: stored, prefillUsername: stored.studentId };
  }

  const creds = await loadPasswordCredentials();
  if (creds) {
    try {
      const session = await authenticateWithSavedPassword(creds, startEpoch);
      return { session, prefillUsername: creds.username };
    } catch {
      return { session: null, prefillUsername: creds.username };
    }
  }

  if (
    Platform.OS !== 'web' &&
    (await loadLastAuthMethod()) === 'google' &&
    ensureGoogleSigninConfigured()
  ) {
    try {
      const accessToken = await signInSilentlyForAccessToken();
      if (accessToken) {
        const session = await exchangeGoogleAccessToken(accessToken, startEpoch);
        return { session, prefillUsername: session.studentId };
      }
    } catch {
      return { session: null, prefillUsername: '' };
    }
  }

  return { session: null, prefillUsername: '' };
}

export async function authenticatedPost<T>(
  apiPath: string,
  body: unknown,
): Promise<EiuApiEnvelope<T>> {
  const startEpoch = getAuthEpoch();
  let session = await loadAuthSession();
  if (!session) {
    throw new AuthExpiredError('Chưa đăng nhập tài khoản EIU.');
  }

  const fullUrl = `${EIU_API_BASE_URL}${apiPath}`;
  const isRawString = typeof body === 'string';
  const send = async (sess: AuthSession): Promise<{ status: number; json: EiuApiEnvelope<T> }> => {
    const headers = {
      Accept: 'application/json, text/plain, */*',
      'Content-Type': isRawString ? 'text/plain' : 'application/json',
      Authorization: `Bearer ${sess.accessToken}`,
      idpc: resolveEffectiveIdpc(sess),
      ua: generateUaHeader(fullUrl),
    };
    const serializedBody = isRawString ? body : JSON.stringify(body);
    let res: Response;
    try {
      res = await fetch(fullUrl, {
        method: 'POST',
        headers,
        body: serializedBody,
      });
    } catch (err: unknown) {
      throw new Error(formatNetworkFetchError(err));
    }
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
    session = await renewSessionSingleFlight(session.accessToken);
    response = await send(session);
    if (isTokenExpiredPayload(response.status, response.json)) {
      if (startEpoch === getAuthEpoch()) {
        await clearAuthSession();
      }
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
  semesterStartYmd?: string;
  semesterEndYmd?: string;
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

  const semData = assertValidEiuEnvelope(
    semRes,
    'Không lấy được danh sách học kỳ từ cổng EIU.',
  );

  const todayYmd = formatDateInHoChiMinh(new Date());
  const active = selectActiveSemester(semData, todayYmd);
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

  const tkbData = assertValidEiuEnvelope(
    tkbRes,
    'Không lấy được dữ liệu thời khóa biểu từ cổng EIU.',
  );
  const activeMeta = semData.ds_hoc_ky?.find((s) => s.hoc_ky === active.hoc_ky);
  const semesterStartYmd = parseEiuDateToYmd(activeMeta?.ngay_bat_dau_hk);
  const semesterEndYmd = parseEiuDateToYmd(activeMeta?.ngay_ket_thuc_hk);
  const sessions = normalizeTimetableResponse(tkbData);
  return {
    studentId: session.studentId,
    semesterCode: active.hoc_ky,
    semesterName: active.ten_hoc_ky,
    ...(semesterStartYmd ? { semesterStartYmd } : {}),
    ...(semesterEndYmd ? { semesterEndYmd } : {}),
    sessions,
  };
}
