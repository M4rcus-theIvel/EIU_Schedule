import { authenticatedPost } from '../eiuApi.ts';
import { decodeBase64ToBytes } from '../secureChunking.ts';
import { assertValidEiuEnvelope, formatDateInHoChiMinh, selectActiveSemester } from '../timetableLogic.ts';
import { normalizeCourseCode } from './builtInAuditPresets.ts';
import {
  normalizeDkmhOfferings,
  normalizeSingleDkmhSection,
  normalizeTkbHocKyFallback,
} from './scheduleParser.ts';
import type {
  EiuCtdtData,
  EiuDkmhMutationData,
  EiuDkmhOfferingsData,
  EiuDkmhRegisteredData,
  EiuGradesData,
  EiuTkbHocKyData,
  OpenCourseSection,
  OpenOfferingsSnapshot,
} from './types.ts';
import type { EiuSemesterData } from '../types.ts';

interface ComboOption {
  gia_tri: number | string;
  mieu_ta?: string;
}

interface TkbDoiTuongData {
  ds_doi_tuong_tkb?: Array<{
    loai_doi_tuong: number;
    ten_doi_tuong?: string;
  }>;
}

export async function fetchStudentGrades(): Promise<EiuGradesData> {
  const res = await authenticatedPost<EiuGradesData>(
    '/api/srm/w-locdsdiemsinhvien?hien_thi_mon_theo_hkdk=false',
    '',
  );
  return assertValidEiuEnvelope(res, 'Không lấy được bảng điểm từ cổng AAO.');
}

/**
 * Calls the EIU portal's "In" button API (`/api/srm/w-inbangdiemqtmd`) which returns
 * a Base64-encoded PDF transcript containing grades before detailed rows unlock.
 */
export async function fetchPrintedTranscriptPdfBytes(loaiNganh = 1): Promise<Uint8Array> {
  const res = await authenticatedPost<unknown>('/api/srm/w-inbangdiemqtmd', {
    NHHK: 0,
    loai_nganh: loaiNganh,
  });
  const payload = assertValidEiuEnvelope(
    res,
    'Không lấy được file PDF bản in bảng điểm từ cổng AAO.',
  );
  if (typeof payload !== 'string' || !payload.trim()) {
    throw new Error('Cổng AAO không trả về nội dung PDF bảng điểm hợp lệ.');
  }
  let bytes: Uint8Array;
  try {
    bytes = decodeBase64ToBytes(payload);
  } catch {
    throw new Error('Dữ liệu PDF bảng điểm từ cổng AAO bị lỗi mã hóa Base64.');
  }
  const hasPdfMagic =
    bytes.length >= 5 &&
    bytes[0] === 0x25 && // %
    bytes[1] === 0x50 && // P
    bytes[2] === 0x44 && // D
    bytes[3] === 0x46 && // F
    bytes[4] === 0x2d; // -
  if (!hasPdfMagic) {
    throw new Error('Phản hồi từ nút In cổng AAO không phải file PDF hợp lệ.');
  }
  return bytes;
}

export async function fetchStudentCtdt(): Promise<EiuCtdtData> {
  let loaiCtdt: number | string = 1;
  try {
    const combo = await authenticatedPost<ComboOption[]>(
      '/api/sch/w-locdschuongtrinhdaotao',
      '',
    );
    if (Array.isArray(combo) && combo.length > 0 && combo[0]?.gia_tri !== undefined) {
      loaiCtdt = combo[0].gia_tri;
    } else if (Array.isArray(combo?.data) && combo.data.length > 0) {
      loaiCtdt = combo.data[0].gia_tri;
    }
  } catch {
    // Fallback to default type 1
  }

  const res = await authenticatedPost<EiuCtdtData>('/api/sch/w-locdsctdtsinhvien', {
    filter: { loai_chuong_trinh_dao_tao: loaiCtdt },
    additional: {
      paging: { limit: 500, page: 1 },
      ordering: [{ name: null, order_type: null }],
    },
  });
  return assertValidEiuEnvelope(res, 'Không lấy được chương trình đào tạo từ cổng AAO.');
}

export async function fetchRegisteredSections(): Promise<{
  sections: OpenCourseSection[];
  minCredits: number | null;
}> {
  const res = await authenticatedPost<EiuDkmhRegisteredData>(
    '/api/dkmh/w-locdskqdkmhsinhvien',
    { is_CVHT: false, is_Clear: false },
  );
  const data = assertValidEiuEnvelope(
    res,
    'Không lấy được kết quả đăng ký môn học từ cổng AAO.',
  );

  const sections: OpenCourseSection[] = [];
  for (const row of data.ds_kqdkmh ?? []) {
    if (!row.ngay_dang_ky || !row.to_hoc?.id_to_hoc) continue;
    const sec = normalizeSingleDkmhSection({
      ...row.to_hoc,
      is_dk: true,
      enable: row.enable_xoa !== false,
      gc_enable: row.dien_giai_enable_xoa ?? '',
    });
    if (sec) sections.push(sec);
  }

  return {
    sections,
    minCredits: typeof data.so_tin_chi_min === 'number' ? data.so_tin_chi_min : null,
  };
}

export async function fetchOpenOfferings(
  preferredSemesterCode?: number | null,
): Promise<OpenOfferingsSnapshot> {
  const nowIso = new Date().toISOString();

  // 1. Primary source: live DKMH offerings with real-time seat counts (`sl_cl`)
  try {
    const dkmhRes = await authenticatedPost<EiuDkmhOfferingsData>(
      '/api/dkmh/w-locdsnhomto',
      {
        is_CVHT: false,
        additional: {
          paging: { limit: 99999, page: 1 },
          ordering: [{ name: '', order_type: '' }],
        },
      },
    );

    if (dkmhRes.code === 200 && dkmhRes.data && Array.isArray(dkmhRes.data.ds_nhom_to) && dkmhRes.data.ds_nhom_to.length > 0) {
      const sections = normalizeDkmhOfferings(dkmhRes.data);
      const semName = String(dkmhRes.data.hoc_ky_dang_ky ?? '').trim() || 'Học kỳ đăng ký hiện tại';
      return {
        semesterCode: preferredSemesterCode ?? null,
        semesterName: semName,
        isLiveRegistrationOpen: dkmhRes.data.trong_thoi_gian_dang_ky === true,
        sourceLabel: 'Cổng ĐKMH AAO (sĩ số realtime)',
        sections,
        fetchedAt: nowIso,
        note: String(dkmhRes.data.ghi_chu_dkmh ?? '').trim() || undefined,
      };
    }
  } catch {
    // Fall through to semester timetable read-only fallback
  }

  // 2. Fallback source: semester timetable (`/api/sch/w-locdstkbhockytheodoituong`) when DKMH is closed
  const semRes = await authenticatedPost<EiuSemesterData>('/api/sch/w-locdshockytkbuser', {
    filter: { is_tieng_anh: null },
    additional: {
      paging: { limit: 100, page: 1 },
      ordering: [{ name: 'hoc_ky', order_type: 1 }],
    },
  });
  const semData = assertValidEiuEnvelope(
    semRes,
    'Không lấy được danh sách học kỳ để tra cứu môn mở.',
  );

  const todayYmd = formatDateInHoChiMinh(new Date());
  const selectedSem =
    (preferredSemesterCode
      ? semData.ds_hoc_ky?.find((s) => s.hoc_ky === preferredSemesterCode)
      : undefined) ?? selectActiveSemester(semData, todayYmd);

  if (!selectedSem) {
    return {
      semesterCode: null,
      semesterName: 'Chưa có học kỳ mở',
      isLiveRegistrationOpen: false,
      sourceLabel: 'Chưa có dữ liệu môn mở',
      sections: [],
      fetchedAt: nowIso,
    };
  }

  let loaiDoiTuong = 1;
  try {
    const dtRes = await authenticatedPost<TkbDoiTuongData>(
      '/api/sch/w-locdsdoituongthoikhoabieuhocky',
      '',
    );
    const first = dtRes.data?.ds_doi_tuong_tkb?.[0];
    if (first && typeof first.loai_doi_tuong === 'number') {
      loaiDoiTuong = first.loai_doi_tuong;
    }
  } catch {
    // Use default loai_doi_tuong = 1
  }

  const tkbRes = await authenticatedPost<EiuTkbHocKyData>(
    '/api/sch/w-locdstkbhockytheodoituong',
    {
      hoc_ky: selectedSem.hoc_ky,
      loai_doi_tuong: loaiDoiTuong,
      id_du_lieu: null,
    },
  );
  const tkbData = assertValidEiuEnvelope(
    tkbRes,
    'Cổng trường chưa công bố danh sách lớp học kỳ này.',
  );

  return {
    semesterCode: selectedSem.hoc_ky,
    semesterName: selectedSem.ten_hoc_ky,
    isLiveRegistrationOpen: false,
    sourceLabel: 'TKB Học kỳ AAO (chưa mở sĩ số ĐKMH)',
    sections: normalizeTkbHocKyFallback(tkbData),
    fetchedAt: nowIso,
    note: 'Cổng ĐKMH hiện chưa mở — app đang hiển thị danh sách lớp dự kiến để bạn xếp lịch nháp trước.',
  };
}

export interface RegistrationMutationOutcome {
  success: boolean;
  needsChoice: boolean;
  message: string;
  prerequisiteNotice: string;
  removedSectionIds: string[];
  registeredCode?: string;
}

/**
 * Calls `/api/dkmh/w-xulydkmhsinhvien` and parses `envelope.data` directly
 * (WITHOUT `assertValidEiuEnvelope`) so detailed portal messages like
 * `thong_bao_loi` and `thong_bao_tien_quyet` are preserved even when `result === false`.
 */
export async function submitSectionRegistration(
  idToHoc: string,
  isChecked: boolean,
  svNganh = 1,
): Promise<RegistrationMutationOutcome> {
  const envelope = await authenticatedPost<EiuDkmhMutationData>(
    '/api/dkmh/w-xulydkmhsinhvien',
    {
      filter: {
        id_to_hoc: idToHoc,
        is_checked: isChecked,
        sv_nganh: svNganh,
      },
    },
  );

  const data = envelope.data;
  if (!data) {
    return {
      success: false,
      needsChoice: false,
      message: envelope.message || envelope.error || 'Cổng AAO không trả về kết quả xử lý.',
      prerequisiteNotice: '',
      removedSectionIds: [],
    };
  }

  const removedIds = data.id_to_hoc_xoa
    ? String(data.id_to_hoc_xoa)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    : [];

  const registeredCode = data.ket_qua_dang_ky?.to_hoc?.ma_mon
    ? normalizeCourseCode(data.ket_qua_dang_ky.to_hoc.ma_mon)
    : undefined;

  return {
    success: data.is_thanh_cong === true,
    needsChoice: data.is_choose === true,
    message: String(data.thong_bao_loi ?? envelope.message ?? '').trim(),
    prerequisiteNotice: String(data.thong_bao_tien_quyet ?? '').trim(),
    removedSectionIds: removedIds,
    registeredCode,
  };
}
