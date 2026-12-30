import { AuthExpiredError, authenticatedPost } from '../eiuApi.ts';
import { assertValidEiuEnvelope } from '../timetableLogic.ts';
import type { EiuSemesterData } from '../types.ts';
import { normalizeExamSchedulePayload } from './examLogic.ts';
import type { EiuExamScheduleResponseData, SemesterExamRecord } from './types.ts';

export async function fetchExamSemesters(): Promise<EiuSemesterData> {
  const payload = {
    filter: { is_tieng_anh: null },
    additional: {
      paging: { limit: 100, page: 1 },
      ordering: [{ name: null, order_type: 1 }],
    },
  };

  try {
    const res = await authenticatedPost<EiuSemesterData>(
      '/api/report/w-locdshockylichthisinhvien',
      payload,
    );
    const data = assertValidEiuEnvelope(res, 'Không lấy được danh sách học kỳ lịch thi.');
    if (Array.isArray(data.ds_hoc_ky) && data.ds_hoc_ky.length > 0) {
      return data;
    }
  } catch (err) {
    if (err instanceof AuthExpiredError) throw err;
  }

  const fallbackRes = await authenticatedPost<EiuSemesterData>(
    '/api/sch/w-locdshockytkbuser',
    {
      filter: { is_tieng_anh: null },
      additional: {
        paging: { limit: 100, page: 1 },
        ordering: [{ name: 'hoc_ky', order_type: 1 }],
      },
    },
  );
  return assertValidEiuEnvelope(
    fallbackRes,
    'Không lấy được danh sách học kỳ từ cổng AAO.',
  );
}

export interface FetchedSemesterExamResult {
  record: SemesterExamRecord;
  hasFinalData: boolean;
  hasMidtermData: boolean;
}

export async function fetchSemesterExamRecord(
  semesterCode: number,
  semesterName: string,
): Promise<FetchedSemesterExamResult> {
  const makeBody = (isMidterm: boolean) => ({
    filter: { hoc_ky: semesterCode, is_giua_ky: isMidterm },
    additional: {
      paging: { limit: 100, page: 1 },
      ordering: [{ name: null, order_type: null }],
    },
  });

  const [finalRes, midtermRes] = await Promise.allSettled([
    authenticatedPost<EiuExamScheduleResponseData>(
      '/api/epm/w-locdslichthisvtheohocky',
      makeBody(false),
    ),
    authenticatedPost<EiuExamScheduleResponseData>(
      '/api/epm/w-locdslichthisvtheohocky',
      makeBody(true),
    ),
  ]);

  if (finalRes.status === 'rejected' && finalRes.reason instanceof AuthExpiredError) {
    throw finalRes.reason;
  }
  if (midtermRes.status === 'rejected' && midtermRes.reason instanceof AuthExpiredError) {
    throw midtermRes.reason;
  }

  if (finalRes.status === 'rejected' && midtermRes.status === 'rejected') {
    const err = finalRes.reason;
    throw err instanceof Error ? err : new Error('Không lấy được lịch thi từ cổng AAO.');
  }

  const hasFinalData =
    finalRes.status === 'fulfilled' &&
    finalRes.value.code === 200 &&
    Boolean(finalRes.value.data);
  const hasMidtermData =
    midtermRes.status === 'fulfilled' &&
    midtermRes.value.code === 200 &&
    Boolean(midtermRes.value.data);

  const record = normalizeExamSchedulePayload({
    semesterCode,
    semesterName,
    finalPayload: hasFinalData ? finalRes.value : null,
    midtermPayload: hasMidtermData ? midtermRes.value : null,
    fetchedAt: new Date().toISOString(),
  });

  return { record, hasFinalData, hasMidtermData };
}
