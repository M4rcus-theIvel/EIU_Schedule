import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  computeExamEpochWindow,
  getExamTemporalStatus,
  mergeSemesterExamRecord,
  normalizeExamSchedulePayload,
  parseExamDateToYmd,
  summarizeCourseFinalExamState,
} from '../src/exams/examLogic.ts';

test('parseExamDateToYmd and computeExamEpochWindow handle DD/MM/YYYY, single-digit hour, missing clock time, and TBA', () => {
  assert.equal(parseExamDateToYmd('05/01/2027'), '2027-01-05');
  assert.equal(parseExamDateToYmd('15/12/2026'), '2026-12-15');
  assert.equal(parseExamDateToYmd(''), '');

  // Single-digit hour "7:30" zero-padded, 90 min duration -> 09:00 (+07:00)
  const w1 = computeExamEpochWindow('2027-01-05', '7:30', '90', null);
  assert.equal(w1.startTime, '07:30');
  assert.equal(w1.endTime, '09:00');
  assert.equal(w1.startEpochMs, Date.parse('2027-01-05T07:30:00+07:00'));
  assert.equal(w1.endEpochMs, Date.parse('2027-01-05T09:00:00+07:00'));

  // Midnight wrap uses pure minute arithmetic (never "24:00")
  const wWrap = computeExamEpochWindow('2027-01-05', '23:00', 60, null);
  assert.equal(wWrap.endTime, '00:00');

  // Missing clock time uses end-of-day UTC+7
  const wNoTime = computeExamEpochWindow('2027-01-05', '', null, null);
  assert.equal(wNoTime.startEpochMs, null);
  assert.equal(wNoTime.endEpochMs, Date.parse('2027-01-05T23:59:59+07:00'));

  // TBA undated exam
  const wTba = computeExamEpochWindow('', '07:30', 90, null);
  assert.equal(wTba.startEpochMs, null);
  assert.equal(wTba.endEpochMs, null);
});

test('normalizeExamSchedulePayload excludes 0-credit/safeguard courses, preserves postponed rows, and summarizes realtime state', () => {
  const record = normalizeExamSchedulePayload({
    semesterCode: 20261,
    semesterName: 'HK1 2026-2027',
    finalPayload: {
      code: 200,
      data: {
        thong_bao_no_hoc_phi: 'Không nợ học phí',
        ds_lich_thi: [
          {
            id_to_thi: '1',
            ma_mon: 'CSE 201',
            ten_mon: 'Data Structures',
            so_tin_chi: 4,
            ngay_thi: '05/01/2027',
            gio_bat_dau: '7:30',
            so_phut: 90,
            ma_phong: '218.B08',
            hinh_thuc_thi: 'Tự luận',
          },
          {
            id_to_thi: '2',
            ma_mon: 'CSE 201',
            ten_mon: 'Data Structures Lab',
            so_tin_chi: 4,
            ngay_thi: '08/01/2027',
            gio_bat_dau: '13:30',
            so_phut: 60,
            ma_phong: '401.B08',
          },
          // Excluded 0-credit & safeguard codes
          { id_to_thi: '3', ma_mon: 'MET 100', so_tin_chi: 0, ngay_thi: '02/01/2027', gio_bat_dau: '08:00' },
          { id_to_thi: '4', ma_mon: 'ORI 100', so_tin_chi: null, ngay_thi: '02/01/2027', gio_bat_dau: '09:00' },
        ],
        ds_lich_hoan_thi: [
          {
            id_to_thi: '5',
            ma_mon: 'MATH 104',
            ten_mon: 'Multivariate Calculus',
            so_tin_chi: 4,
            ngay_thi: '01/12/2026', // Past original date -> MUST remain 'upcoming'
            gio_bat_dau: '08:00',
            so_phut: 90,
          },
        ],
      },
    },
    midtermPayload: {
      code: 200,
      data: {
        ds_lich_thi: [
          {
            id_to_thi: '6',
            ma_mon: 'UNIV 112',
            ten_mon: 'Globalization',
            so_tin_chi: 4,
            ngay_thi: '10/11/2026',
            gio_bat_dau: '09:00',
            so_phut: 60,
          },
        ],
      },
    },
    fetchedAt: '2026-12-30T10:00:00Z',
  });

  // MET 100 and ORI 100 stripped
  assert.equal(record.items.length, 4);
  assert.equal(record.items.some((x) => x.code === 'MET 100' || x.code === 'ORI 100'), false);

  const postponed = record.items.find((x) => x.code === 'MATH 104')!;
  assert.equal(postponed.isPostponed, true);
  assert.equal(getExamTemporalStatus(postponed, Date.parse('2027-01-10T00:00:00+07:00')), 'upcoming');

  const csePart1 = record.items.find((x) => x.code === 'CSE 201' && x.dateYmd === '2027-01-05')!;
  assert.equal(getExamTemporalStatus(csePart1, Date.parse('2027-01-04T20:00:00+07:00')), 'upcoming');
  assert.equal(getExamTemporalStatus(csePart1, Date.parse('2027-01-05T07:00:00+07:00')), 'today');
  assert.equal(getExamTemporalStatus(csePart1, Date.parse('2027-01-05T08:00:00+07:00')), 'in_progress');
  assert.equal(getExamTemporalStatus(csePart1, Date.parse('2027-01-05T09:00:00+07:00')), 'completed');

  // Multi-part final exam: after Part 1 finishes but before Part 2 finishes -> NOT all completed
  const midPart = summarizeCourseFinalExamState(
    record.items,
    'CSE 201',
    '',
    Date.parse('2027-01-06T12:00:00+07:00'),
  );
  assert.equal(midPart.hasFinalExam, true);
  assert.equal(midPart.allFinalExamsCompleted, false);
  assert.ok(midPart.badgeText.includes('Thi CK: 08/01'));

  // After Part 2 finishes -> all final exams completed
  const doneAll = summarizeCourseFinalExamState(
    record.items,
    'CSE 201',
    '',
    Date.parse('2027-01-08T14:30:00+07:00'),
  );
  assert.equal(doneAll.allFinalExamsCompleted, true);
  assert.ok(doneAll.badgeText.includes('Đã thi CK 08/01'));

  // Midterm completion does NOT count as final exam completion
  const midOnly = summarizeCourseFinalExamState(
    record.items,
    'UNIV 112',
    '',
    Date.parse('2026-12-30T10:00:00+07:00'),
  );
  assert.equal(midOnly.hasFinalExam, false);
  assert.equal(midOnly.allFinalExamsCompleted, false);
  assert.ok(midOnly.badgeText.includes('Đã thi GK 10/11'));
});

test('mergeSemesterExamRecord preserves cached final slice when final fetch fails transiently', () => {
  const prev = normalizeExamSchedulePayload({
    semesterCode: 20261,
    semesterName: 'HK1 2026-2027',
    finalPayload: {
      code: 200,
      data: {
        ds_lich_thi: [
          { id_to_thi: 'f1', ma_mon: 'CSE 201', so_tin_chi: 4, ngay_thi: '05/01/2027', gio_bat_dau: '07:30', so_phut: 90 },
        ],
      },
    },
    midtermPayload: {
      code: 200,
      data: {
        ds_lich_thi: [
          { id_to_thi: 'm1', ma_mon: 'CSE 201', so_tin_chi: 4, ngay_thi: '10/11/2026', gio_bat_dau: '09:00', so_phut: 60 },
        ],
      },
    },
  });

  const partialMidtermOnly = normalizeExamSchedulePayload({
    semesterCode: 20261,
    semesterName: 'HK1 2026-2027',
    finalPayload: null,
    midtermPayload: {
      code: 200,
      data: {
        ds_lich_thi: [
          { id_to_thi: 'm2', ma_mon: 'FIN 239', so_tin_chi: 4, ngay_thi: '12/11/2026', gio_bat_dau: '09:00', so_phut: 60 },
        ],
      },
    },
  });

  const merged = mergeSemesterExamRecord(prev, {
    record: partialMidtermOnly,
    hasFinalData: false,
    hasMidtermData: true,
  });

  assert.equal(merged.items.some((x) => x.kind === 'final' && x.code === 'CSE 201'), true);
  assert.equal(merged.items.some((x) => x.kind === 'midterm' && x.code === 'FIN 239'), true);
  assert.equal(merged.items.some((x) => x.kind === 'midterm' && x.code === 'CSE 201'), false);
});
