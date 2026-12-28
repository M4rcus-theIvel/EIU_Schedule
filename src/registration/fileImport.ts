import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { Platform } from 'react-native';

export interface PickedAuditFile {
  name: string;
  isCsv: boolean;
  bytes: Uint8Array;
}

export async function pickAuditSpreadsheetFile(): Promise<PickedAuditFile | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: [
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.ms-excel',
      'text/csv',
      'text/comma-separated-values',
      '*/*',
    ],
    copyToCacheDirectory: true,
    multiple: false,
  });

  if (result.canceled || !result.assets || result.assets.length === 0) {
    return null;
  }

  const asset = result.assets[0];
  const fileName = asset.name || 'audit.xlsx';
  const lowerName = fileName.toLowerCase();
  const isCsv = lowerName.endsWith('.csv') || (asset.mimeType ?? '').toLowerCase().includes('csv');

  let bytes: Uint8Array;
  if (Platform.OS === 'web') {
    if (asset.file) {
      const buf = await asset.file.arrayBuffer();
      bytes = new Uint8Array(buf);
    } else {
      const res = await fetch(asset.uri);
      const buf = await res.arrayBuffer();
      bytes = new Uint8Array(buf);
    }
  } else {
    const file = new File(asset.uri);
    const readBytes = await file.bytes();
    bytes = new Uint8Array(readBytes);
  }

  return { name: fileName, isCsv, bytes };
}

export async function fetchGoogleSheetAuditNative(sheetUrl: string): Promise<PickedAuditFile> {
  if (Platform.OS === 'web') {
    throw new Error(
      'Trên trình duyệt Web, vui lòng mở Google Sheets → Tệp → Tải xuống (.xlsx) rồi chọn file trực tiếp để tránh lỗi CORS.',
    );
  }
  let parsed: URL;
  try {
    parsed = new URL(sheetUrl.trim());
  } catch {
    throw new Error('Đường dẫn Google Sheets không hợp lệ.');
  }
  if (parsed.protocol !== 'https:' || parsed.hostname !== 'docs.google.com' || !parsed.pathname.startsWith('/spreadsheets/')) {
    throw new Error('Chỉ hỗ trợ đường dẫn https://docs.google.com/spreadsheets/...');
  }
  const idMatch = /\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/.exec(parsed.pathname);
  if (!idMatch) {
    throw new Error('Không tìm thấy ID bảng tính trong đường dẫn Google Sheets.');
  }
  const exportUrl = `https://docs.google.com/spreadsheets/d/${idMatch[1]}/export?format=xlsx`;
  const res = await fetch(exportUrl);
  if (!res.ok) {
    throw new Error(`Không tải được Google Sheets (HTTP ${res.status}). Hãy đảm bảo quyền chia sẻ là "Bất kỳ ai có liên kết".`);
  }
  const buf = await res.arrayBuffer();
  return {
    name: `google_sheet_${idMatch[1].slice(0, 8)}.xlsx`,
    isCsv: false,
    bytes: new Uint8Array(buf),
  };
}
