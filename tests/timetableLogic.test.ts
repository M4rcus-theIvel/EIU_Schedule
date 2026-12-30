import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { normalizeGoogleClientId, normalizeGoogleIosClientId } from '../src/googleClientId.ts';
import { joinByteSafeChunks, splitIntoByteSafeChunks } from '../src/secureChunking.ts';
import {
  AUTH_SESSION_SCHEMA_VERSION,
  addDaysYmd,
  assertValidEiuEnvelope,
  buildMorningSummaries,
  computeWeekGridLayout,
  diffTimetableChanges,
  eiuPeriodToTimeRange,
  formatNetworkFetchError,
  generateUaHeader,
  getWeekDatesFromYmd,
  groupSessionsByWeekDates,
  mergeChangeHistory,
  normalizeOnlineLink,
  normalizeTimetableResponse,
  parseAuthSessionFromLoginPayload,
  parseClassLocation,
  parseEiuDateToYmd,
  resolveEffectiveIdpc,
  selectActiveSemester,
  summarizeChangeAlerts,
} from '../src/timetableLogic.ts';
import type { ClassSession, EiuTimetableData } from '../src/types.ts';

const SC_TABLE = [
  4, 165, 110, 3, 44, 202, 186, 28,
  118, 177, 32, 94, 219, 6, 199, 27,
  101, 191, 66, 115, 234, 120, 10, 236,
  104, 108, 74, 247, 68, 198, 62, 203,
];

function decodeUaHeader(b64: string): { seed: number; plaintext: string } {
  const utf8Bytes = Buffer.from(b64, 'base64');
  const rawStr = utf8Bytes.toString('utf8');
  const seed = rawStr.charCodeAt(0) - 32;
  const step = (seed % 3) + 1;
  const key = Array.from({ length: 10 }, (_, i) => SC_TABLE[(seed + i * step) % SC_TABLE.length]).reverse();
  let plaintext = '';
  for (let i = 1; i < rawStr.length; i++) {
    plaintext += String.fromCharCode(rawStr.charCodeAt(i) ^ key[(i - 1) % key.length]);
  }
  return { seed, plaintext };
}

test('generateUaHeader matches browser btoa(unescape(encodeURIComponent(...))) byte-for-byte', () => {
  const url = 'https://aao.eiu.edu.vn/api/sch/w-locdstkbtuanusertheohocky';
  const nowMs = 1798386776000;
  let call = 0;
  const seq = [0.25, 0.75, 0.5]; // deterministic rnd: r1=23+10=33, r2=67+10=77, Y=16
  const rng = () => seq[call++ % seq.length];

  const header = generateUaHeader(url, nowMs, rng);

  // Compute reference using exact legacy browser expression
  const u = 'SCH/W-LOCDSTKBTUANUSER';
  const n = `33${nowMs}77${u}`;
  const y = 16;
  const step = (y % 3) + 1;
  const rk = Array.from({ length: 10 }, (_, i) => SC_TABLE[(y + i * step) % SC_TABLE.length]).reverse();
  let chars = String.fromCharCode(y + 32);
  for (let i = 0; i < n.length; i++) {
    chars += String.fromCharCode(n.charCodeAt(i) ^ rk[i % rk.length]);
  }
  const refB64 = Buffer.from(unescape(encodeURIComponent(chars)), 'latin1').toString('base64');

  assert.equal(header, refB64);

  const decoded = decodeUaHeader(header);
  assert.equal(decoded.seed, 16);
  assert.equal(decoded.plaintext, n);
});

test('splitIntoByteSafeChunks and joinByteSafeChunks handle >5KB Vietnamese UTF-8 safely', () => {
  const payload = JSON.stringify({
    studentName: 'Trần Lê Khánh Toàn — Trường Đại học Quốc tế Miền Đông',
    token: 'eyJhbGciOiJIUzI1NiJ9.'.repeat(250),
  });
  const chunks = splitIntoByteSafeChunks(payload, 1500);
  assert.ok(chunks.length >= 4);
  for (const chunk of chunks) {
    assert.ok(Buffer.byteLength(chunk, 'utf8') <= 1500);
  }
  assert.equal(joinByteSafeChunks(chunks), payload);
});

test('parseEiuDateToYmd handles local ISO, DD/MM/YYYY, and UTC Z in Asia/Ho_Chi_Minh', () => {
  assert.equal(parseEiuDateToYmd('2026-12-07T00:00:00'), '2026-12-07');
  assert.equal(parseEiuDateToYmd('07/12/2026'), '2026-12-07');
  // 2026-12-07T18:00:00Z is 2026-12-08 01:00:00 in Asia/Ho_Chi_Minh (UTC+7)
  assert.equal(parseEiuDateToYmd('2026-12-07T18:00:00Z'), '2026-12-08');
  assert.equal(parseEiuDateToYmd('2026-12-07T16:59:59Z'), '2026-12-07');
});

test('week strip and date arithmetic cross month boundaries accurately', () => {
  assert.equal(addDaysYmd('2026-12-31', 1), '2027-01-01');
  const week = getWeekDatesFromYmd('2026-12-27'); // Sunday
  assert.equal(week[0], '2026-12-21');
  assert.equal(week[6], '2026-12-27');
});

test('normalizeTimetableResponse maps periods, skips empty rows, and sorts', () => {
  const sample: EiuTimetableData = {
    ds_tiet_trong_ngay: [
      { tiet: 1, gio_bat_dau: '07:30', gio_ket_thuc: '08:00' },
      { tiet: 4, gio_bat_dau: '09:00', gio_ket_thuc: '09:30' },
      { tiet: 5, gio_bat_dau: '09:30', gio_ket_thuc: '10:00' },
      { tiet: 8, gio_bat_dau: '11:00', gio_ket_thuc: '11:30' },
    ],
    ds_tuan_tkb: [
      {
        tuan_hoc_ky: 10,
        ds_thoi_khoa_bieu: [
          { ma_mon: '', ten_mon: '', ngay_hoc: null },
          {
            id_tkb: '200',
            id_to_hoc: 'to2',
            ma_mon: 'UNIV 112',
            ten_mon: 'Focused Inquiry: Globalization',
            ma_nhom: 'E1',
            ma_phong: '301.B03',
            ten_giang_vien: 'K. Languell Thomas',
            ngay_hoc: '2026-12-08T00:00:00',
            thu_kieu_so: 3,
            tiet_bat_dau: 5,
            so_tiet: 4,
            is_day_bu: false,
            is_nghi_day: false,
          },
          {
            id_tkb: '100',
            id_to_hoc: 'to1',
            ma_mon: 'CSE 201',
            ten_mon: 'Data Structures and Algorithms',
            ma_nhom: '01',
            ma_phong: 'BAMBOO.B08',
            ngay_hoc: '2026-12-08T00:00:00',
            thu_kieu_so: 3,
            tiet_bat_dau: 1,
            so_tiet: 4,
            is_day_bu: true,
            is_nghi_day: false,
          },
        ],
      },
    ],
  };

  const sessions = normalizeTimetableResponse(sample);
  assert.equal(sessions.length, 2);
  assert.equal(sessions[0].subjectCode, 'CSE 201');
  assert.equal(sessions[0].startTime, '07:30');
  assert.equal(sessions[0].endTime, '09:30');
  assert.equal(sessions[0].isMakeup, true);
  assert.equal(sessions[1].subjectCode, 'UNIV 112');
  assert.equal(sessions[1].startTime, '09:30');
  assert.equal(sessions[1].endTime, '11:30');
});

test('selectActiveSemester prefers bracketing semester when portal current lags', () => {
  const picked = selectActiveSemester(
    {
      hoc_ky_theo_ngay_hien_tai: 20261,
      ds_hoc_ky: [
        {
          hoc_ky: 20261,
          ten_hoc_ky: 'HK1 2026-2027',
          ngay_bat_dau_hk: '07/09/2026',
          ngay_ket_thuc_hk: '28/12/2026',
        },
        {
          hoc_ky: 20262,
          ten_hoc_ky: 'HK2 2026-2027',
          ngay_bat_dau_hk: '04/01/2027',
          ngay_ket_thuc_hk: '02/05/2027',
        },
      ],
    },
    '2027-01-10',
  );
  assert.deepEqual(picked, { hoc_ky: 20262, ten_hoc_ky: 'HK2 2026-2027' });
});

function makeSession(overrides: Partial<ClassSession>): ClassSession {
  return {
    sessionId: 's1',
    courseGroupKey: 'to1|01|',
    date: '2026-12-28',
    dayOfWeek: 2,
    subjectCode: 'CSE 201',
    subjectName: 'DSA',
    group: '01',
    room: '302.B03',
    campus: '',
    lecturer: 'H.M.Ngọc',
    startPeriod: 1,
    periodCount: 4,
    startTime: '07:30',
    endTime: '09:30',
    isMakeup: false,
    isCancelled: false,
    cancelReason: '',
    onlineLink: '',
    ...overrides,
  };
}

test('diffTimetableChanges ignores initial sync and catches all 4 change types + fallback moves', () => {
  const base = makeSession({});
  assert.deepEqual(diffTimetableChanges(null, [base], '2026-12-28'), []);

  // Cancelled takes priority when both cancelled and room changed
  const prevList = [
    makeSession({ sessionId: 'c1', date: '2026-12-28' }),
    makeSession({ sessionId: 'u1', date: '2026-12-28', isCancelled: true }),
    makeSession({ sessionId: 'r1', date: '2026-12-29', room: '101.B03' }),
    // Without id_tkb: sessionId embeds startPeriod, so fallback courseGroupKey+date matches time shift
    makeSession({ sessionId: 'to9|01||2026-12-30|1', courseGroupKey: 'to9|01|', date: '2026-12-30', startPeriod: 1, startTime: '07:30', endTime: '09:30' }),
  ];

  const nextList = [
    makeSession({ sessionId: 'c1', date: '2026-12-28', isCancelled: true, cancelReason: 'GV công tác', room: '999.B03' }),
    makeSession({ sessionId: 'u1', date: '2026-12-28', isCancelled: false }),
    makeSession({ sessionId: 'r1', date: '2026-12-29', room: '204.B03' }),
    makeSession({ sessionId: 'to9|01||2026-12-30|5', courseGroupKey: 'to9|01|', date: '2026-12-30', startPeriod: 5, startTime: '09:30', endTime: '11:30' }),
    makeSession({ sessionId: 'm1', date: '2026-12-31', isMakeup: true, room: 'BAMBOO.B08' }),
    // Past session should be ignored
    makeSession({ sessionId: 'past-makeup', date: '2026-12-20', isMakeup: true }),
  ];

  const diffs = diffTimetableChanges(prevList, nextList, '2026-12-28');
  const types = diffs.map((d) => `${d.session.sessionId}:${d.type}`).sort();
  assert.deepEqual(types, [
    'c1:cancelled',
    'm1:makeup_added',
    'r1:room_or_time_changed',
    'to9|01||2026-12-30|5:room_or_time_changed',
    'u1:uncancelled',
  ]);
});

test('buildMorningSummaries skips past times and cancelled-only days without emojis', () => {
  const now = new Date(2026, 11, 28, 7, 0, 0); // 2026-12-28 07:00 local (after 06:30)
  const sessions = [
    makeSession({ sessionId: 'a', date: '2026-12-28' }), // trigger 06:30 already passed
    makeSession({ sessionId: 'b', date: '2026-12-29', isCancelled: true }), // cancelled only -> skip
    makeSession({ sessionId: 'c', date: '2026-12-30', subjectCode: 'FIN 239', startTime: '12:30', endTime: '14:30', room: '204.B03', isMakeup: true }),
  ];
  const plans = buildMorningSummaries(sessions, now, 6, 30, 28);
  assert.equal(plans.length, 1);
  assert.equal(plans[0].date, '2026-12-30');
  assert.equal(plans[0].title, 'Hôm nay có 1 môn học (có dạy bù)');
  assert.match(plans[0].body, /FIN 239/);
});

test('diffTimetableChanges catches all 8 change types, normalizes optional fields, and avoids false reschedules', () => {
  const prev = [
    // Unchanged session except note undefined vs '' -> must NOT trigger diff
    makeSession({ sessionId: 'same', date: '2026-12-28', note: undefined }),
    // Details-only change (lecturer + note + onlineLink)
    makeSession({ sessionId: 'det', date: '2026-12-28', lecturer: 'Old GV', note: '', onlineLink: '' }),
    // Campus + period + room + lecturer simultaneous change -> type room_or_time_changed, ALL diffs kept
    makeSession({ sessionId: 'combo', date: '2026-12-29', room: '101.B03', campus: 'CS1', startPeriod: 1, periodCount: 4, lecturer: 'GV A' }),
    // Cross-day reschedule within same ISO week (tkb:777 moves Tue 2026-12-29 -> Thu 2026-12-31)
    makeSession({ sessionId: 'tkb:777|2026-12-29|1', courseGroupKey: 'move1|01|', date: '2026-12-29', dayOfWeek: 3, room: '201.B08' }),
    // Dropped regular class in same week as a brand new makeup session -> must NOT pair as rescheduled
    makeSession({ sessionId: 'tkb:888|2026-12-30|1', courseGroupKey: 'shared|01|', date: '2026-12-30', dayOfWeek: 4, isMakeup: false }),
    // Cancelled session in same week must NOT pair into Pass 3 reschedule
    makeSession({ sessionId: 'tkb:999|2026-12-30|5', courseGroupKey: 'canc|01|', date: '2026-12-30', dayOfWeek: 4, isCancelled: true }),
    // Removed active session
    makeSession({ sessionId: 'gone', courseGroupKey: 'gone|01|', date: '2027-01-05', subjectCode: 'FIN 101' }),
  ];

  const next = [
    makeSession({ sessionId: 'same', date: '2026-12-28', note: '   ' }),
    makeSession({ sessionId: 'det', date: '2026-12-28', lecturer: 'TS. Nguyễn Minh', note: 'Mang laptop', onlineLink: 'https://meet.google.com/abc' }),
    makeSession({ sessionId: 'combo', date: '2026-12-29', room: '204.B08', campus: 'CS2', startPeriod: 5, periodCount: 4, lecturer: 'GV B' }),
    makeSession({ sessionId: 'tkb:777|2026-12-31|5', courseGroupKey: 'move1|01|', date: '2026-12-31', dayOfWeek: 5, startPeriod: 5, startTime: '09:30', endTime: '11:30', room: '305.B08' }),
    makeSession({ sessionId: 'tkb:889|2027-01-01|1', courseGroupKey: 'shared|01|', date: '2027-01-01', dayOfWeek: 6, isMakeup: true }),
    makeSession({ sessionId: 'tkb:999|2027-01-02|5', courseGroupKey: 'canc|01|', date: '2027-01-02', dayOfWeek: 7, isMakeup: false }),
    // Regular non-makeup session added
    makeSession({ sessionId: 'brand-new', courseGroupKey: 'new|01|', date: '2027-01-06', subjectCode: 'CSW 399', isMakeup: false }),
  ];

  const diffs = diffTimetableChanges(prev, next, '2026-12-28');
  const byId = new Map(diffs.map((d) => [d.session.sessionId, d]));

  assert.equal(byId.has('same'), false);
  assert.equal(byId.get('det')?.type, 'details_changed');
  assert.deepEqual(
    byId.get('det')?.diffs?.map((d) => d.field),
    ['lecturer', 'note', 'onlineLink'],
  );

  assert.equal(byId.get('combo')?.type, 'room_or_time_changed');
  assert.deepEqual(
    byId.get('combo')?.diffs?.map((d) => d.field),
    ['period', 'room', 'campus', 'lecturer'],
  );

  assert.equal(byId.get('tkb:777|2026-12-31|5')?.type, 'rescheduled');
  assert.equal(byId.get('tkb:777|2026-12-29|1'), undefined); // no double-emit removal

  assert.equal(byId.get('tkb:889|2027-01-01|1')?.type, 'makeup_added');
  assert.equal(byId.get('tkb:888|2026-12-30|1')?.type, 'session_removed');

  assert.equal(byId.get('tkb:999|2027-01-02|5')?.type, 'session_added');
  assert.equal(byId.get('tkb:999|2026-12-30|5'), undefined); // cancelled removal suppressed

  assert.equal(byId.get('brand-new')?.type, 'session_added');
  assert.equal(byId.get('gone')?.type, 'session_removed');
});

test('mergeChangeHistory dedupes identical fingerprints, permits repeated room updates, and caps at 50', () => {
  const s1 = makeSession({ sessionId: 'r1', room: '204.B08' });
  const change1 = diffTimetableChanges([makeSession({ sessionId: 'r1', room: '101.B03' })], [s1], '2026-12-28');
  const first = mergeChangeHistory([], change1, '2026-12-28T07:00:00Z', 50);
  assert.equal(first.added.length, 1);
  assert.equal(first.merged[0].sessionId, 'r1');
  assert.equal(first.merged[0].read, false);

  // Re-submitting exact same diff is deduped
  const dup = mergeChangeHistory(first.merged, change1, '2026-12-28T07:05:00Z', 50);
  assert.equal(dup.added.length, 0);
  assert.equal(dup.merged.length, 1);

  // Moving room again 204.B08 -> 305.B08 IS recorded (not dropped by naive sessionId+type dedupe)
  const change2 = diffTimetableChanges([s1], [makeSession({ sessionId: 'r1', room: '305.B08' })], '2026-12-28');
  const second = mergeChangeHistory(first.merged, change2, '2026-12-28T08:00:00Z', 50);
  assert.equal(second.added.length, 1);
  assert.equal(second.merged.length, 2);
  assert.equal(second.merged[0].diffs[0].after, '305.B08');

  // Cap at 50 newest
  const manyPrev = Array.from({ length: 55 }, (_, i) => makeSession({ sessionId: `b-${i}`, room: '101.B03' }));
  const manyNext = Array.from({ length: 55 }, (_, i) => makeSession({ sessionId: `b-${i}`, room: '202.B03' }));
  const manyChanges = diffTimetableChanges(manyPrev, manyNext, '2026-12-28');
  const capped = mergeChangeHistory([], manyChanges, '2026-12-28T09:00:00Z', 50);
  assert.equal(capped.merged.length, 50);
});

test('summarizeChangeAlerts sends individually up to 3 and batches when > 3', () => {
  const prev = Array.from({ length: 4 }, (_, i) => makeSession({ sessionId: `s-${i}`, subjectCode: `CSE ${200 + i}`, room: '101.B03' }));
  const next = Array.from({ length: 4 }, (_, i) => makeSession({ sessionId: `s-${i}`, subjectCode: `CSE ${200 + i}`, room: '202.B03' }));
  const four = diffTimetableChanges(prev, next, '2026-12-28');
  assert.equal(summarizeChangeAlerts(four.slice(0, 3)).length, 3);
  const batched = summarizeChangeAlerts(four);
  assert.equal(batched.length, 1);
  assert.equal(batched[0].title, 'Phát hiện 4 thay đổi lịch học');
  assert.match(batched[0].body, /\(\+2 thay đổi khác\)/);
});

test('groupSessionsByWeekDates returns 7 sorted Mon-Sun groups', () => {
  const week = getWeekDatesFromYmd('2026-12-28');
  const sessions = [
    makeSession({ sessionId: 'late', date: '2026-12-28', startPeriod: 5, startTime: '09:30' }),
    makeSession({ sessionId: 'early', date: '2026-12-28', startPeriod: 1, startTime: '07:30' }),
    makeSession({ sessionId: 'wed', date: '2026-12-30', startPeriod: 1 }),
  ];
  const groups = groupSessionsByWeekDates(sessions, week);
  assert.equal(groups.length, 7);
  assert.equal(groups[0].dayLabel, 'Thứ 2');
  assert.deepEqual(groups[0].sessions.map((s) => s.sessionId), ['early', 'late']);
  assert.equal(groups[1].sessions.length, 0);
  assert.equal(groups[2].sessions.length, 1);
  assert.equal(groups[6].dayLabel, 'Chủ Nhật');
});

const EXPECTED_R46_SHA256 =
  '4F:A3:12:6D:8D:3A:11:D1:C4:85:5A:4F:80:7C:BA:D6:CF:91:9D:3A:5A:88:B0:3B:EA:2C:63:72:D9:3C:40:C9';

test('bundled GlobalSign Root R46 certificate has LF endings and exact SHA-256', () => {
  const certPath = path.resolve(process.cwd(), 'certs', 'globalsign_root_r46.pem');
  const pem = fs.readFileSync(certPath, 'utf8');
  assert.equal(pem.includes('\r'), false);
  const cert = new crypto.X509Certificate(pem);
  assert.match(cert.subject, /CN=GlobalSign Root R46/);
  assert.equal(cert.fingerprint256, EXPECTED_R46_SHA256);
});

test('withEiuTlsTrust configures Android manifest and writes TLS resources scoped to eiu.edu.vn', async () => {
  const require = createRequire(import.meta.url);
  const withEiuTlsTrust = require('../plugins/withEiuTlsTrust.js') as {
    applyManifestNetworkSecurityConfig: (manifest: {
      manifest: { application: Array<{ $: Record<string, string> }> };
    }) => unknown;
    writeAndroidTlsResources: (platformProjectRoot: string) => Promise<void>;
  };

  const mockManifest: {
    manifest: { application: Array<{ $: Record<string, string> }> };
  } = {
    manifest: {
      application: [{ $: { 'android:name': '.MainApplication' } }],
    },
  };
  withEiuTlsTrust.applyManifestNetworkSecurityConfig(mockManifest);
  assert.equal(
    mockManifest.manifest.application[0].$['android:networkSecurityConfig'],
    '@xml/network_security_config',
  );

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'eiu-tls-test-'));
  try {
    await withEiuTlsTrust.writeAndroidTlsResources(tmpDir);
    const copiedPem = fs.readFileSync(
      path.join(tmpDir, 'app', 'src', 'main', 'res', 'raw', 'globalsign_root_r46.pem'),
      'utf8',
    );
    const origPem = fs.readFileSync(
      path.resolve(process.cwd(), 'certs', 'globalsign_root_r46.pem'),
      'utf8',
    );
    assert.equal(copiedPem, origPem);

    const xml = fs.readFileSync(
      path.join(tmpDir, 'app', 'src', 'main', 'res', 'xml', 'network_security_config.xml'),
      'utf8',
    );
    assert.match(xml, /cleartextTrafficPermitted="false"/);
    assert.match(xml, /<domain includeSubdomains="true">eiu\.edu\.vn<\/domain>/);
    assert.match(xml, /<certificates src="@raw\/globalsign_root_r46" \/>/);
    assert.match(xml, /<certificates src="system" \/>/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('parseAuthSessionFromLoginPayload and formatNetworkFetchError handle live edge cases', () => {
  const fallbackIdpc = parseAuthSessionFromLoginPayload(
    {
      access_token: ' tok ',
      userName: ' 2431200164 ',
      name: '   ',
      FullName: 'Trần Văn A',
      idpc: '',
      IDDVPC: 42,
    },
    'password',
    'fallback',
  );
  assert.equal(fallbackIdpc.accessToken, 'tok');
  assert.equal(fallbackIdpc.studentId, '2431200164');
  assert.equal(fallbackIdpc.studentName, 'Trần Văn A');
  assert.equal(fallbackIdpc.idpc, '0');
  assert.equal(fallbackIdpc.authSchemaVersion, AUTH_SESSION_SCHEMA_VERSION);

  const explicitIdpc = parseAuthSessionFromLoginPayload(
    {
      access_token: 'tok',
      idpc: '3',
      IDDVPC: 42,
    },
    'password',
    '2431200164',
  );
  assert.equal(explicitIdpc.idpc, '3');

  const numericZeroIdpc = parseAuthSessionFromLoginPayload(
    {
      access_token: 'tok',
      idpc: 0,
      IDDVPC: 42,
    },
    'password',
    '2431200164',
  );
  assert.equal(numericZeroIdpc.idpc, '0');

  // Legacy v1.0.1 session (without authSchemaVersion) falls back to '0' to recover from IDDVPC bug
  assert.equal(resolveEffectiveIdpc({ idpc: '42' }), '0');
  assert.equal(resolveEffectiveIdpc({ idpc: '3', authSchemaVersion: AUTH_SESSION_SCHEMA_VERSION }), '3');

  assert.throws(() =>
    parseAuthSessionFromLoginPayload({ access_token: '   ', message: 'Invalid login' }, 'password', 'u'),
  );

  const msg = formatNetworkFetchError(new TypeError('Network request failed'));
  assert.match(msg, /aao\.eiu\.edu\.vn/);
  assert.match(msg, /Network request failed/);
  assert.equal(/v?\d+\.\d+\.\d+/.test(msg), false);
});

test('recurring id_tkb across weeks and same-day sessions all survive without overwriting', () => {
  const sample: EiuTimetableData = {
    ds_tiet_trong_ngay: [
      { tiet: '1', gio_bat_dau: '07:30', gio_ket_thuc: '08:00' },
      { tiet: '4', gio_bat_dau: '09:00', gio_ket_thuc: '09:30' },
      { tiet: '5', gio_bat_dau: '09:30', gio_ket_thuc: '10:00' },
      { tiet: '8', gio_bat_dau: '11:00', gio_ket_thuc: '11:30' },
      { tiet: null as unknown as string, gio_bat_dau: '00:00', gio_ket_thuc: '00:00' },
      { tiet: '', gio_bat_dau: '00:00', gio_ket_thuc: '00:00' },
    ],
    ds_tuan_tkb: [
      {
        tuan_hoc_ky: 17,
        ngay_bat_dau: '28/12/2026',
        ngay_ket_thuc: '03/01/2027',
        ds_thoi_khoa_bieu: [
          {
            id_tkb: '9001',
            id_to_hoc: 'csw303',
            ma_mon: 'CSW 303',
            ten_mon: 'Software Engineering',
            ma_phong: 'ONLINE 2-ONLINE 2',
            ngay_hoc: '2026-12-28T00:00:00',
            thu_kieu_so: '2',
            tiet_bat_dau: '1',
            so_tiet: '4',
          },
          {
            id_tkb: '9001',
            id_to_hoc: 'csw303',
            ma_mon: 'CSW 303',
            ten_mon: 'Software Engineering',
            ma_phong: '218.B08-Phòng học nhỏ',
            ngay_hoc: '2026-12-28T00:00:00',
            thu_kieu_so: '2',
            tiet_bat_dau: '5',
            so_tiet: '4',
          },
        ],
      },
      {
        tuan_hoc_ky: 18,
        ngay_bat_dau: '04/01/2027',
        ngay_ket_thuc: '10/01/2027',
        ds_thoi_khoa_bieu: [
          {
            id_tkb: '9001',
            id_to_hoc: 'csw303',
            ma_mon: 'CSW 303',
            ten_mon: 'Software Engineering',
            ma_phong: 'ONLINE 2-ONLINE 2',
            ngay_hoc: '01/04/2027', // ambiguous slash date disambiguated by week bounds 04/01..10/01
            thu_kieu_so: 2,
            tiet_bat_dau: 1,
            so_tiet: 4,
          },
          {
            id_tkb: '9002',
            id_to_hoc: 'csw304',
            ma_mon: 'CSW 304',
            ten_mon: 'Front-end Development',
            ma_phong: '405.B08-Phòng học vừa',
            ngay_hoc: null, // derived from week start + (thu_kieu_so - 2) -> Tue 2027-01-05
            thu_kieu_so: 3,
            tiet_bat_dau: 11,
            so_tiet: 4,
            gc_kqdk: 'Mang laptop',
            link_hoc_online: 'meet.google.com/abc-defg-hij',
          },
        ],
      },
    ],
  };

  const sessions = normalizeTimetableResponse(sample);
  assert.equal(sessions.length, 4);
  assert.deepEqual(
    sessions.map((s) => `${s.date}@${s.startPeriod}:${s.subjectCode}`),
    [
      '2026-12-28@1:CSW 303',
      '2026-12-28@5:CSW 303',
      '2027-01-04@1:CSW 303',
      '2027-01-05@11:CSW 304',
    ],
  );
  assert.equal(sessions[0].startTime, '07:30');
  assert.equal(sessions[1].endTime, '11:30');
  assert.equal(sessions[3].note, 'Mang laptop');
  assert.equal(sessions[3].onlineLink, 'https://meet.google.com/abc-defg-hij');
});

test('date validation rejects impossible dates without Date rollover and supports US slash / ASP.NET dates', () => {
  assert.equal(parseEiuDateToYmd('02/31/2026'), '');
  assert.equal(parseEiuDateToYmd('31/02/2026'), '');
  assert.equal(parseEiuDateToYmd('2026-02-31'), '');
  assert.equal(parseEiuDateToYmd('12/28/2026 12:00:00 AM'), '2026-12-28');
  assert.equal(parseEiuDateToYmd('/Date(1798386776000)/'), '2026-12-27');
});

test('normalizeOnlineLink blocks unsafe schemes and preserves https URLs', () => {
  assert.equal(normalizeOnlineLink('javascript:alert(1)'), '');
  assert.equal(normalizeOnlineLink('intent://open'), '');
  assert.equal(normalizeOnlineLink('https://meet.google.com/xyz'), 'https://meet.google.com/xyz');
  assert.equal(normalizeOnlineLink('meet.google.com/abc-defg-hij'), 'https://meet.google.com/abc-defg-hij');
  assert.equal(normalizeOnlineLink('   '), '');
});

test('parseClassLocation decodes EIU buildings, floors, online labels, and empty rooms', () => {
  const b08 = parseClassLocation('218.B08-Phòng học nhỏ');
  assert.equal(b08.isOnline, false);
  assert.equal(b08.building, 'Tòa B08');
  assert.equal(b08.floor, 'Tầng 2');
  assert.equal(b08.headline, 'Tòa B08 • Tầng 2 • Phòng 218');
  assert.equal(b08.subline, 'Phòng học nhỏ');

  const dup = parseClassLocation('218.b08-218.B08');
  assert.equal(dup.building, 'Tòa B08');
  assert.equal(dup.roomType, '');

  const lab = parseClassLocation('401.B08-LAB Máy tính');
  assert.equal(lab.headline, 'Tòa B08 • Tầng 4 • Phòng 401');
  assert.equal(lab.subline, 'LAB Máy tính');

  const bamboo = parseClassLocation('BAMBOO.B08');
  assert.equal(bamboo.headline, 'Tòa B08 • Phòng BAMBOO');
  assert.equal(bamboo.floor, '');

  const onlineDup = parseClassLocation('ONLINE 2-ONLINE 2');
  assert.equal(onlineDup.isOnline, true);
  assert.equal(onlineDup.headline, 'Học trực tuyến (ONLINE 2)');

  const onlineDash = parseClassLocation('ONLINE-2');
  assert.equal(onlineDash.isOnline, true);
  assert.equal(onlineDash.headline, 'Học trực tuyến (ONLINE-2)');

  const empty = parseClassLocation('');
  assert.equal(empty.headline, 'Chưa xếp phòng học');
});

test('assertValidEiuEnvelope rejects error envelopes and passes valid payloads', () => {
  assert.throws(() => assertValidEiuEnvelope({ result: false, message: 'Denied' }, 'fallback'), /Denied/);
  assert.throws(() => assertValidEiuEnvelope({ code: 400, error: 'Bad' }, 'fallback'), /Bad/);
  assert.throws(() => assertValidEiuEnvelope({ result: true, code: 200, data: null }, 'fallback'), /fallback/);
  assert.deepEqual(assertValidEiuEnvelope({ result: true, code: 200, data: { ok: 1 } }, 'fallback'), { ok: 1 });
});

test('withIosFreeSideload strips aps-environment by default and patches Podfile idempotently', () => {
  const require = createRequire(import.meta.url);
  const withIosFreeSideload = require('../plugins/withIosFreeSideload.js') as {
    stripUnsupportedFreeEntitlements: (
      entitlements: Record<string, unknown>,
      enableRemotePush?: boolean,
    ) => Record<string, unknown>;
    injectUnsignedPodfilePostInstall: (contents: string) => string;
  };

  const stripped = withIosFreeSideload.stripUnsupportedFreeEntitlements(
    {
      'aps-environment': 'development',
      'com.apple.developer.icloud-container-identifiers': ['iCloud.test'],
      'com.apple.developer.ubiquity-kvstore-identifier': 'TEAM.test',
      'com.apple.security.application-groups': ['group.test'],
    },
    false,
  );
  assert.equal('aps-environment' in stripped, false);
  assert.equal('com.apple.developer.icloud-container-identifiers' in stripped, false);
  assert.equal('com.apple.developer.ubiquity-kvstore-identifier' in stripped, false);
  assert.deepEqual(stripped['com.apple.security.application-groups'], ['group.test']);

  const kept = withIosFreeSideload.stripUnsupportedFreeEntitlements(
    { 'aps-environment': 'development' },
    true,
  );
  assert.equal(kept['aps-environment'], 'development');

  const samplePodfile = [
    "target 'App' do",
    '  post_install do |installer|',
    '    react_native_post_install(installer)',
    '  end',
    'end',
    '',
  ].join('\n');
  const once = withIosFreeSideload.injectUnsignedPodfilePostInstall(samplePodfile);
  assert.match(once, /ENV\['EXPO_IOS_UNSIGNED'\] == '1'/);
  assert.match(once, /CODE_SIGNING_ALLOWED/);
  const twice = withIosFreeSideload.injectUnsignedPodfilePostInstall(once);
  assert.equal(twice, once);
});

test('GitHub Actions unsigned iOS IPA workflow uses LF and SIGPIPE-safe verification', () => {
  const workflowPath = path.resolve(
    process.cwd(),
    '.github',
    'workflows',
    'build-ios-unsigned.yml',
  );
  const yml = fs.readFileSync(workflowPath, 'utf8');
  assert.equal(yml.includes('\r'), false);
  assert.match(yml, /permissions:\s*\n\s*contents:\s*read/);
  assert.match(yml, /EXPO_IOS_UNSIGNED:\s*'1'/);
  assert.match(yml, /google_ios_client_id:/);
  assert.match(yml, /resolveGoogleIosUrlScheme/);
  assert.match(yml, /-workspace "\$WORKSPACE"/);
  assert.match(yml, /-scheme "\$SCHEME"/);
  assert.match(yml, /CODE_SIGNING_ALLOWED=NO/);
  assert.match(yml, /zip -qry "\$GITHUB_WORKSPACE\/EIU-TKB-unsigned\.ipa" Payload/);
  assert.match(yml, /ipa_contents\.txt/);
  assert.equal(yml.includes('grep -q'), false);
});

test('normalizeGoogleIosClientId matches withIosFreeSideload.resolveGoogleIosUrlScheme and rejects placeholder/malformed values', () => {
  const require = createRequire(import.meta.url);
  const withIosFreeSideload = require('../plugins/withIosFreeSideload.js') as {
    resolveGoogleIosUrlScheme: (raw: string | undefined) => { clientId: string; iosUrlScheme: string };
  };

  const cases = [
    '',
    'placeholder',
    'com.googleusercontent.apps.placeholder',
    'not-a-valid-client-id',
    '"123456789-abcDEF_01.apps.googleusercontent.com"',
    'com.googleusercontent.apps.123456789-abcDEF_01',
  ];
  for (const input of cases) {
    assert.deepEqual(
      normalizeGoogleIosClientId(input),
      withIosFreeSideload.resolveGoogleIosUrlScheme(input),
      `Parity mismatch for: ${input}`,
    );
  }
  assert.equal(
    normalizeGoogleIosClientId('com.googleusercontent.apps.123456789-abcDEF_01').clientId,
    '123456789-abcDEF_01.apps.googleusercontent.com',
  );
  assert.equal(
    normalizeGoogleClientId('"123456789-webclient.apps.googleusercontent.com"'),
    '123456789-webclient.apps.googleusercontent.com',
  );
  assert.equal(normalizeGoogleClientId('placeholder.apps.googleusercontent.com'), '');
});

test('eiuPeriodToTimeRange and computeWeekGridLayout compute 2D grid, Sunday toggle, evening expansion, and overlap lanes', () => {
  const p1 = eiuPeriodToTimeRange(1, 4);
  assert.equal(p1.startTime, '07:30');
  assert.equal(p1.endTime, '09:30');

  const weekDates = [
    '2026-12-28', '2026-12-29', '2026-12-30',
    '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03',
  ];
  const baseSession = (id: string, date: string, start: string, end: string, isCancelled = false, isMakeup = false): ClassSession => ({
    sessionId: id,
    courseGroupKey: id,
    date,
    dayOfWeek: 2,
    subjectCode: id,
    subjectName: id,
    group: '01',
    room: 'B3.101',
    campus: '',
    lecturer: '',
    startPeriod: 1,
    periodCount: 4,
    startTime: start,
    endTime: end,
    isMakeup,
    isCancelled,
    cancelReason: '',
    onlineLink: '',
  });

  // Without Sunday session and today not Sunday -> 6 columns (T2..T7)
  const layout6 = computeWeekGridLayout(
    [
      baseSession('A', '2026-12-28', '07:30', '09:30', true, false),
      baseSession('B', '2026-12-28', '08:00', '10:00', false, true),
      baseSession('C', '2026-12-29', '18:00', '20:30'),
    ],
    weekDates,
    '2026-12-28',
  );
  assert.equal(layout6.hasSunday, false);
  assert.equal(layout6.columns.length, 6);
  assert.equal(layout6.endMinutes >= 21 * 60, true); // Auto-expanded past 20:30
  assert.equal(layout6.totalActiveSessions, 2); // Cancelled excluded
  assert.equal(layout6.columns[0].events.length, 2);
  assert.equal(layout6.columns[0].events[0].laneCount, 2);
  assert.equal(layout6.columns[0].events[1].laneCount, 2);

  // With Sunday session -> 7 columns (T2..CN)
  const layout7 = computeWeekGridLayout(
    [baseSession('S', '2027-01-03', '09:00', '11:00')],
    weekDates,
    '2026-12-28',
  );
  assert.equal(layout7.hasSunday, true);
  assert.equal(layout7.columns.length, 7);
});
