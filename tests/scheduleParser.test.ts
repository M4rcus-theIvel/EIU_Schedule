import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  doSectionsConflict,
  normalizeDkmhOfferings,
  normalizeTkbHocKyFallback,
  parseHtmlTkbMeetings,
} from '../src/registration/scheduleParser.ts';

test('parseHtmlTkbMeetings parses multi-meeting <hr> HTML strings cleanly', () => {
  const meetings = parseHtmlTkbMeetings(
    'Thứ 2,từ 07:30 đến 09:30,Ph. B3.204,GV Nguyễn Văn A,15/01/27 đến 25/04/27<hr>Thứ 4,từ 13:00 đến 15:00,Phòng B5.102,GV: Trần Thị B,15/01/27 đến 25/04/27',
  );
  assert.equal(meetings.length, 2);
  assert.equal(meetings[0].dayOfWeek, 2);
  assert.equal(meetings[0].startTime, '07:30');
  assert.equal(meetings[0].endTime, '09:30');
  assert.equal(meetings[0].room, 'B3.204');
  assert.equal(meetings[0].lecturer, 'Nguyễn Văn A');
  assert.equal(meetings[1].dayOfWeek, 4);
  assert.equal(meetings[1].startMinutes, 780);
});

test('normalizeDkmhOfferings joins blank ten_mon via ds_mon_hoc and keeps numeric seats', () => {
  const sections = normalizeDkmhOfferings({
    ds_mon_hoc: [{ ma: 'CSE 301', ten: 'Cơ sở dữ liệu' }],
    ds_nhom_to: [
      {
        id_to_hoc: 'TH1',
        ma_mon: 'CSE 301',
        ten_mon: '',
        nhom_to: '01',
        so_tc: 4,
        sl_cp: 40,
        sl_dk: 35,
        sl_cl: 5,
        enable: true,
        tkb: 'Thứ 2,từ 07:30 đến 09:30,Ph. B3.101,GV A',
      },
      {
        id_to_hoc: 'TH2',
        ma_mon: 'CSE 301',
        ten_mon: '',
        nhom_to: '02',
        so_tc: 4,
        sl_cp: 40,
        sl_dk: 40,
        sl_cl: 0,
        enable: false,
        tkb: 'Thứ 2,từ 09:30 đến 11:30,Ph. B3.101,GV A',
      },
    ],
  });
  assert.equal(sections.length, 2);
  assert.equal(sections[0].subjectName, 'Cơ sở dữ liệu');
  assert.equal(sections[0].remainingSeats, 5);
  assert.equal(sections[1].remainingSeats, 0);
  // Half-open interval: back-to-back 07:30-09:30 and 09:30-11:30 must NOT conflict
  assert.equal(doSectionsConflict(sections[0], sections[1]), false);
});

test('normalizeTkbHocKyFallback merges LT/TH rows and sets remainingSeats to null', () => {
  const sections = normalizeTkbHocKyFallback({
    ds_nhom_to: [
      {
        id_to_hoc: 'FB1',
        ma_mon: 'CSW 303',
        ten_mon: 'Kỹ thuật phần mềm',
        nhom_to: '01',
        so_tc: 4,
        thu: 3,
        tbd: 1,
        so_tiet: 4,
        phong: 'B3.204',
        gv: 'GV X',
      },
      {
        id_to_hoc: 'FB1',
        ma_mon: 'CSW 303',
        ten_mon: 'Kỹ thuật phần mềm',
        nhom_to: '01',
        so_tc: 4,
        thu: 5,
        tbd: 12,
        so_tiet: 4,
        phong: 'B3.205',
        gv: 'GV X',
      },
    ],
  });
  assert.equal(sections.length, 1);
  assert.equal(sections[0].remainingSeats, null);
  assert.equal(sections[0].meetings.length, 2);
  assert.equal(sections[0].meetings[0].startTime, '07:30');
  assert.equal(sections[0].meetings[0].endTime, '09:30');
  assert.equal(sections[0].meetings[1].startTime, '13:00');
  assert.equal(sections[0].meetings[1].endTime, '15:00');
});
