import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

const XLSX_MIME =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export function sanitizeExportFilename(rawName: string): string {
  const base = rawName
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, '_')
    .replace(/\.\.+/g, '_')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .trim();
  const clean = base || 'EIU_Audit';
  return clean.toLowerCase().endsWith('.xlsx') ? clean : `${clean}.xlsx`;
}

export async function exportXlsxBytes(
  bytes: Uint8Array,
  rawFilename: string,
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
    dialogTitle: 'Lưu hoặc chia sẻ file Audit Excel',
  });

  return { ok: true, filename, method: 'native_share' };
}
