import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { submitSectionRegistration } from '../../registration/aaoRegistrationApi.ts';
import type { OpenCourseSection } from '../../registration/types.ts';
import type { AppTheme } from '../../theme.ts';
import { CloseIcon, ShieldCheckIcon } from '../Icons.tsx';
import { GlassSurface } from '../LiquidGlass.tsx';

interface LiveRegistrationConfirmModalProps {
  visible: boolean;
  theme: AppTheme;
  toRegister: OpenCourseSection[];
  toDrop: OpenCourseSection[];
  backupsByCourse: Record<string, OpenCourseSection[]>;
  onClose: () => void;
  onAfterMutations: () => Promise<void>;
}

interface ItemResult {
  idToHoc: string;
  label: string;
  action: 'register' | 'drop';
  ok: boolean;
  message: string;
  backups: OpenCourseSection[];
}

export function LiveRegistrationConfirmModal({
  visible,
  theme,
  toRegister,
  toDrop,
  backupsByCourse,
  onClose,
  onAfterMutations,
}: LiveRegistrationConfirmModalProps) {
  const [confirmDropsChecked, setConfirmDropsChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<ItemResult[] | null>(null);
  const inFlightRef = useRef(false);

  const handleClose = () => {
    if (inFlightRef.current) return;
    setResults(null);
    setConfirmDropsChecked(false);
    onClose();
  };

  const executeBatch = async (customRegister?: OpenCourseSection[]) => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setBusy(true);

    const registerQueue = customRegister ?? toRegister;
    const dropQueue = !customRegister && confirmDropsChecked ? toDrop : [];
    const batchResults: ItemResult[] = [];

    try {
      for (const sec of dropQueue) {
        try {
          const outcome = await submitSectionRegistration(sec.idToHoc, false, 1);
          batchResults.push({
            idToHoc: sec.idToHoc,
            label: `${sec.subjectCode} (${sec.group || '-'})`,
            action: 'drop',
            ok: outcome.success,
            message: outcome.message || (outcome.success ? 'Đã hủy đăng ký.' : 'Hủy thất bại.'),
            backups: [],
          });
        } catch (err) {
          batchResults.push({
            idToHoc: sec.idToHoc,
            label: `${sec.subjectCode} (${sec.group || '-'})`,
            action: 'drop',
            ok: false,
            message: `Lỗi mạng (không tự gửi lại để tránh sai trạng thái): ${err instanceof Error ? err.message : 'Lỗi kết nối'}`,
            backups: [],
          });
        }
      }

      for (const sec of registerQueue) {
        try {
          const outcome = await submitSectionRegistration(sec.idToHoc, true, 1);
          const msg =
            outcome.prerequisiteNotice ||
            outcome.message ||
            (outcome.success ? 'Đăng ký thành công!' : 'Đăng ký không thành công.');
          batchResults.push({
            idToHoc: sec.idToHoc,
            label: `${sec.subjectCode} (${sec.group || '-'})`,
            action: 'register',
            ok: outcome.success,
            message: msg,
            backups: outcome.success ? [] : backupsByCourse[sec.normalizedCode] ?? [],
          });
        } catch (err) {
          batchResults.push({
            idToHoc: sec.idToHoc,
            label: `${sec.subjectCode} (${sec.group || '-'})`,
            action: 'register',
            ok: false,
            message: `Lỗi mạng — vui lòng kiểm tra lại Kết quả ĐKMH trước khi gửi lại: ${err instanceof Error ? err.message : 'Lỗi kết nối'}`,
            backups: [],
          });
        }
      }

      setResults((prev) => (customRegister && prev ? [...prev, ...batchResults] : batchResults));
      // Always refresh registered sections and timetable cache after any mutation
      try {
        await onAfterMutations();
      } catch {
        // Keep modal results visible even if refresh lags
      }
    } finally {
      inFlightRef.current = false;
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={handleClose}>
      <View style={[styles.scrim, { backgroundColor: theme.scrim }]}>
        <GlassSurface theme={theme} variant="modal" radius={26} style={styles.box} contentStyle={styles.inner}>
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <ShieldCheckIcon size={18} color={theme.accent} />
              <Text style={[styles.title, { color: theme.textPrimary }]}>
                Xác nhận gửi đăng ký lên AAO
              </Text>
            </View>
            <Pressable onPress={handleClose} disabled={busy} hitSlop={8}>
              <CloseIcon size={16} color={theme.textPrimary} />
            </Pressable>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.body}>
            {results === null ? (
              <>
                <Text style={[styles.notice, { color: theme.textSecondary }]}>
                  Hệ thống chỉ gửi các lớp bạn xác nhận ngay dưới đây lên cổng `aao.eiu.edu.vn`. Nếu một lớp hết chỗ, các lớp khác vẫn được giữ nguyên.
                </Text>

                {toRegister.length > 0 ? (
                  <View style={styles.section}>
                    <Text style={[styles.secTitle, { color: theme.successText }]}>
                      Đăng ký mới ({toRegister.length} lớp):
                    </Text>
                    {toRegister.map((s) => (
                      <View
                        key={s.idToHoc}
                        style={[styles.row, { backgroundColor: theme.successSoftBg, borderColor: theme.successSoftBorder }]}
                      >
                        <Text style={[styles.rowTitle, { color: theme.textPrimary }]}>
                          + {s.subjectCode} · Nhóm {s.group || '-'} ({s.credits} TC)
                        </Text>
                        <Text style={[styles.rowSub, { color: theme.textSecondary }]}>{s.subjectName}</Text>
                      </View>
                    ))}
                  </View>
                ) : null}

                {toDrop.length > 0 ? (
                  <View style={styles.section}>
                    <Text style={[styles.secTitle, { color: theme.dangerText }]}>
                      Hủy đăng ký ({toDrop.length} lớp — mặc định tắt để an toàn):
                    </Text>
                    {toDrop.map((s) => (
                      <View
                        key={s.idToHoc}
                        style={[styles.row, { backgroundColor: theme.dangerSoftBg, borderColor: theme.dangerSoftBorder }]}
                      >
                        <Text style={[styles.rowTitle, { color: theme.dangerText }]}>
                          − {s.subjectCode} · Nhóm {s.group || '-'}
                        </Text>
                      </View>
                    ))}
                    <Pressable
                      onPress={() => setConfirmDropsChecked((p) => !p)}
                      style={[
                        styles.optInRow,
                        { backgroundColor: theme.wellBg, borderColor: confirmDropsChecked ? theme.danger : theme.wellBorder },
                      ]}
                    >
                      <Text style={[styles.optInText, { color: confirmDropsChecked ? theme.dangerText : theme.textSecondary }]}>
                        {confirmDropsChecked ? '☑ ' : '☐ '}Tôi xác nhận đồng ý hủy {toDrop.length} lớp ở trên
                      </Text>
                    </Pressable>
                  </View>
                ) : null}
              </>
            ) : (
              <View style={styles.section}>
                <Text style={[styles.secTitle, { color: theme.textPrimary }]}>
                  Kết quả xử lý từ cổng AAO:
                </Text>
                {results.map((r, i) => (
                  <View
                    key={`${r.idToHoc}-${i}`}
                    style={[
                      styles.row,
                      {
                        backgroundColor: r.ok ? theme.successSoftBg : theme.dangerSoftBg,
                        borderColor: r.ok ? theme.successSoftBorder : theme.dangerSoftBorder,
                      },
                    ]}
                  >
                    <Text style={[styles.rowTitle, { color: r.ok ? theme.successText : theme.dangerText }]}>
                      {r.ok ? '✓' : '✗'} {r.action === 'drop' ? '[Hủy] ' : '[ĐK] '}
                      {r.label}
                    </Text>
                    <Text style={[styles.rowSub, { color: theme.textSecondary }]}>{r.message}</Text>
                    {!r.ok && r.backups.length > 0 ? (
                      <View style={styles.backupWrap}>
                        <Text style={[styles.backupLabel, { color: theme.textMuted }]}>
                          Thử nhanh nhóm dự phòng:
                        </Text>
                        {r.backups.map((bk) => (
                          <Pressable
                            key={bk.idToHoc}
                            disabled={busy}
                            onPress={() => void executeBatch([bk])}
                            style={[styles.bkBtn, { backgroundColor: theme.accentSoftBg, borderColor: theme.accent }]}
                          >
                            <Text style={[styles.bkBtnText, { color: theme.accentText }]}>
                              ĐK {bk.subjectCode} Nhóm {bk.group || '-'}{' '}
                              {bk.remainingSeats !== null ? `(còn ${bk.remainingSeats})` : ''}
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                    ) : null}
                  </View>
                ))}
              </View>
            )}
          </ScrollView>

          <View style={styles.footer}>
            <Pressable
              onPress={handleClose}
              disabled={busy}
              style={[styles.btn, { backgroundColor: theme.wellBg, borderColor: theme.wellBorder }]}
            >
              <Text style={[styles.btnText, { color: theme.textPrimary }]}>
                {results === null ? 'Hủy' : 'Đóng'}
              </Text>
            </Pressable>
            {results === null ? (
              <Pressable
                onPress={() => void executeBatch()}
                disabled={busy || (toRegister.length === 0 && (!confirmDropsChecked || toDrop.length === 0))}
                style={[styles.btnPrimary, { backgroundColor: theme.accentStrong, opacity: busy ? 0.7 : 1 }]}
              >
                {busy ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.btnPrimaryText}>Gửi đăng ký ngay</Text>
                )}
              </Pressable>
            ) : null}
          </View>
        </GlassSurface>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 16 },
  box: { width: '100%', maxWidth: 480, maxHeight: '86%' },
  inner: { padding: 18, gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontSize: 15, fontWeight: '800' },
  body: { gap: 10 },
  notice: { fontSize: 12, fontWeight: '500', lineHeight: 17 },
  section: { gap: 7 },
  secTitle: { fontSize: 12.5, fontWeight: '800' },
  row: { borderRadius: 12, borderWidth: 1, padding: 10, gap: 3 },
  rowTitle: { fontSize: 12.5, fontWeight: '800' },
  rowSub: { fontSize: 11.5, fontWeight: '500' },
  optInRow: { borderRadius: 10, borderWidth: 1, padding: 9 },
  optInText: { fontSize: 12, fontWeight: '700' },
  backupWrap: { gap: 5, marginTop: 4 },
  backupLabel: { fontSize: 10.5, fontWeight: '700' },
  bkBtn: { borderRadius: 10, borderWidth: 1, paddingVertical: 6, paddingHorizontal: 10 },
  bkBtnText: { fontSize: 11.5, fontWeight: '700' },
  footer: { flexDirection: 'row', gap: 10 },
  btn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnText: { fontSize: 13, fontWeight: '700' },
  btnPrimary: {
    flex: 1.4,
    paddingVertical: 11,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnPrimaryText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
});
