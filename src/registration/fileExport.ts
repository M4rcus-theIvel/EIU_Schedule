import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

const XLSX_MIME =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const PDF_MIME = 'application/pdf';

function sanitizeFilenameWithExt(
  rawName: string,
  fallbackBase: string,
  ext: '.xlsx' | '.pdf',
): string {
  const base = rawName
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, '_')
    .replace(/\.\.+/g, '_')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .trim();
  const clean = base || fallbackBase;
  return clean.toLowerCase().endsWith(ext) ? clean : `${clean}${ext}`;
}

export function sanitizeExportFilename(rawName: string): string {
  return sanitizeFilenameWithExt(rawName, 'EIU_Audit', '.xlsx');
}

export function sanitizePdfFilename(rawName: string): string {
  return sanitizeFilenameWithExt(rawName, 'EIU_InBangDiem', '.pdf');
}

export async function exportXlsxBytes(
  bytes: Uint8Array,
  rawFilename: string,
  dialogTitle = 'Lưu hoặc chia sẻ file Excel',
): Promise<{ ok: boolean; filename: string; method: 'web_download' | 'native_share' }> {
  const filename = sanitizeExportFilename(rawFilename);

  if (Platform.OS === 'web') {
    const safeBytes = new Uint8Array(bytes.byteLength);
    safeBytes.set(bytes);
    const blob = new Blob([safeBytes], { type: XLSX_MIME });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    // Delay revocation so Safari/Chrome finishes initiating download
    setTimeout(() => {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // Ignore
      }
    }, 1500);
    return { ok: true, filename, method: 'web_download' };
  }

  const targetFile = new File(Paths.cache, filename);
  targetFile.create({ intermediates: true, overwrite: true });
  targetFile.write(bytes);

  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) {
    throw new Error('Thiết bị chưa hỗ trợ hộp thoại lưu/chia sẻ file Excel.');
  }

  await Sharing.shareAsync(targetFile.uri, {
    mimeType: XLSX_MIME,
    UTI: 'org.openxmlformats.spreadsheetml.sheet',
    dialogTitle,
  });

  return { ok: true, filename, method: 'native_share' };
}

export async function exportPdfBytes(
  bytes: Uint8Array,
  rawFilename: string,
  dialogTitle = 'Xem hoặc lưu Bảng điểm PDF (Bản In AAO)',
): Promise<{ ok: boolean; filename: string; method: 'web_open' | 'web_download' | 'native_share' }> {
  const filename = sanitizePdfFilename(rawFilename);

  if (Platform.OS === 'web') {
    const safeBytes = new Uint8Array(bytes.byteLength);
    safeBytes.set(bytes);
    const blob = new Blob([safeBytes], { type: PDF_MIME });
    const url = URL.createObjectURL(blob);
    // Do NOT pass 'noopener' in windowFeatures or browsers return null even when the tab opens
    let opened = false;
    try {
      const win = window.open(url, '_blank');
      if (win) {
        opened = true;
        try {
          win.opener = null;
        } catch {
          // Ignore cross-origin opener guard
        }
      }
    } catch {
      opened = false;
    }

    if (!opened) {
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }

    setTimeout(() => {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // Ignore
      }
    }, 60_000);

    return { ok: true, filename, method: opened ? 'web_open' : 'web_download' };
  }

  const targetFile = new File(Paths.cache, filename);
  targetFile.create({ intermediates: true, overwrite: true });
  targetFile.write(bytes);

  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) {
    throw new Error('Thiết bị chưa hỗ trợ mở hoặc chia sẻ file PDF.');
  }

  await Sharing.shareAsync(targetFile.uri, {
    mimeType: PDF_MIME,
    UTI: 'com.adobe.pdf',
    dialogTitle,
  });

  return { ok: true, filename, method: 'native_share' };
}
