import assert from 'node:assert/strict';
import { test } from 'node:test';
import { joinByteSafeChunks, splitIntoByteSafeChunks } from '../src/secureChunking.ts';
import {
  addDaysYmd,
  buildMorningSummaries,
  diffTimetableChanges,
  generateUaHeader,
  getWeekDatesFromYmd,
  normalizeTimetableResponse,
  parseEiuDateToYmd,
  selectActiveSemester,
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

test('buildMorningSummaries skips past times and cancelled-only days', () => {
  const now = new Date(2026, 11, 28, 7, 0, 0); // 2026-12-28 07:00 local (after 06:30)
  const sessions = [
    makeSession({ sessionId: 'a', date: '2026-12-28' }), // trigger 06:30 already passed
    makeSession({ sessionId: 'b', date: '2026-12-29', isCancelled: true }), // cancelled only -> skip
    makeSession({ sessionId: 'c', date: '2026-12-30', subjectCode: 'FIN 239', startTime: '12:30', endTime: '14:30', room: '204.B03', isMakeup: true }),
  ];
  const plans = buildMorningSummaries(sessions, now, 6, 30, 28);
  assert.equal(plans.length, 1);
  assert.equal(plans[0].date, '2026-12-30');
  assert.match(plans[0].title, /1 môn học/);
  assert.match(plans[0].title, /dạy bù/i);
  assert.match(plans[0].body, /FIN 239/);
});
