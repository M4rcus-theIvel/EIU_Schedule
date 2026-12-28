import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type {
  DraftSchedulePlan,
  OpenCourseSection,
  OpenOfferingsSnapshot,
  WatchedSectionItem,
} from '../../registration/types.ts';
import type { AppTheme } from '../../theme.ts';
import { BellIcon, CloseIcon, ShieldCheckIcon } from '../Icons.tsx';
import { GlassSurface } from '../LiquidGlass.tsx';
import { LiveRegistrationConfirmModal } from './LiveRegistrationConfirmModal.tsx';
import { WeeklyScheduleGrid } from './WeeklyScheduleGrid.tsx';

interface DraftPlansAndLiveRegViewProps {
  theme: AppTheme;
  offerings: OpenOfferingsSnapshot | null;
  registeredSections: OpenCourseSection[];
  draftPlans: DraftSchedulePlan[];
  activeDraftId: string | null;
  watchlist: WatchedSectionItem[];
  onSelectDraft: (draftId: string) => void;
  onCreateEmptyDraft: () => void;
  onDeleteDraft: (draftId: string) => void;
  onRemoveSectionFromDraft: (sectionId: string) => void;
  onSwapWithBackup: (oldId: string, backupId: string) => void;
  onRemoveWatch: (idToHoc: string) => void;
  onCheckWatchlistNow: () => Promise<void>;
  onAfterMutations: () => Promise<void>;
}

export function DraftPlansAndLiveRegView({
  theme,
  offerings,
  registeredSections,
  draftPlans,
  activeDraftId,
  watchlist,
  onSelectDraft,
  onCreateEmptyDraft,
  onDeleteDraft,
  onRemoveSectionFromDraft,
  onSwapWithBackup,
  onRemoveWatch,
  onCheckWatchlistNow,
  onAfterMutations,
}: DraftPlansAndLiveRegViewProps) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [dropCandidate, setDropCandidate] = useState<OpenCourseSection | null>(null);
  const [checkingWatch, setCheckingWatch] = useState(false);

  const sectionsById = useMemo(() => {
    const map = new Map<string, OpenCourseSection>();
    for (const s of offerings?.sections ?? []) map.set(s.idToHoc, s);
    for (const s of registeredSections) map.set(s.idToHoc, s);
    return map;
  }, [offerings, registeredSections]);

  const activeDraft =
    draftPlans.find((d) => d.id === activeDraftId) ?? draftPlans[0] ?? null;

  const activeSections = useMemo(
    () =>
      (activeDraft?.sectionIds ?? [])
        .map((id) => sectionsById.get(id))
        .filter((x): x is OpenCourseSection => Boolean(x)),
    [activeDraft, sectionsById],
  );

  const backupsByCourse = useMemo(() => {
    const out: Record<string, OpenCourseSection[]> = {};
    for (const [code, ids] of Object.entries(activeDraft?.backupSectionIdsByCourse ?? {})) {
      out[code] = ids
        .map((id) => sectionsById.get(id))
        .filter((x): x is OpenCourseSection => Boolean(x));
    }
    return out;
  }, [activeDraft, sectionsById]);

  const registeredIds = useMemo(
    () => new Set(registeredSections.map((s) => s.idToHoc)),
    [registeredSections],
  );

  const newToRegister = useMemo(
    () => activeSections.filter((s) => !registeredIds.has(s.idToHoc)),
    [activeSections, registeredIds],
  );

  const totalDraftCredits = activeSections.reduce((sum, s) => sum + s.credits, 0);
  const liveOpen = offerings?.isLiveRegistrationOpen === true;

  const handleCheckWatch = async () => {
    setCheckingWatch(true);
    try {
      await onCheckWatchlistNow();
    } finally {
      setCheckingWatch(false);
    }
  };

  return (
    <View style={styles.container}>
      {/* Draft Plan Selector */}
      <GlassSurface theme={theme} variant="card" radius={22} contentStyle={styles.cardPad}>
        <View style={styles.rowBetween}>
          <Text style={[styles.title, { color: theme.textPrimary }]}>
            Phương án nháp ({draftPlans.length})
          </Text>
          <Pressable
            onPress={onCreateEmptyDraft}
            style={[styles.miniBtn, { backgroundColor: theme.accentSoftBg, borderColor: theme.accentSoftBorder }]}
          >
            <Text style={[styles.miniBtnText, { color: theme.accentText }]}>+ Tạo mới</Text>
          </Pressable>
        </View>

        {draftPlans.length === 0 ? (
          <Text style={[styles.sub, { color: theme.textMuted }]}>
            Chưa có phương án nào. Hãy lưu từ tab "Gợi ý xếp lịch" hoặc bấm "+ Tạo mới" rồi thêm môn từ "Tìm theo giờ".
          </Text>
        ) : (
          <View style={styles.wrapRow}>
            {draftPlans.map((plan) => {
              const active = plan.id === activeDraft?.id;
              return (
                <View
                  key={plan.id}
                  style={[
                    styles.planChip,
                    {
                      backgroundColor: active ? theme.accentSoftBg : theme.wellBg,
                      borderColor: active ? theme.accent : theme.wellBorder,
                    },
                  ]}
                >
                  <Pressable onPress={() => onSelectDraft(plan.id)}>
                    <Text style={[styles.planChipText, { color: active ? theme.accentText : theme.textPrimary }]}>
                      {plan.name} ({plan.sectionIds.length})
                    </Text>
                  </Pressable>
                  <Pressable onPress={() => onDeleteDraft(plan.id)} hitSlop={6}>
                    <CloseIcon size={12} color={theme.textMuted} />
                  </Pressable>
                </View>
              );
            })}
          </View>
        )}

        {activeDraft ? (
          <>
            <WeeklyScheduleGrid theme={theme} sections={activeSections} selectionMode="preview" />

            <View style={styles.listGap}>
              {activeSections.map((sec) => {
                const alreadyReg = registeredIds.has(sec.idToHoc);
                const backups = backupsByCourse[sec.normalizedCode] ?? [];
                return (
                  <View
                    key={sec.idToHoc}
                    style={[styles.secRow, { backgroundColor: theme.wellBg, borderColor: theme.wellBorder }]}
                  >
                    <View style={styles.flex}>
                      <Text style={[styles.secTitle, { color: theme.textPrimary }]}>
                        {sec.subjectCode} · Nhóm {sec.group || '-'} ({sec.credits} TC){' '}
                        {alreadyReg ? '✓ Đã ĐK' : ''}
                      </Text>
                      <Text style={[styles.secSub, { color: theme.textMuted }]}>
                        {sec.subjectName} ·{' '}
                        {sec.remainingSeats === null ? 'Chưa mở sĩ số' : `Còn ${sec.remainingSeats} chỗ`}
                      </Text>
                      {backups.length > 0 ? (
                        <View style={styles.backupRow}>
                          {backups.map((bk) => (
                            <Pressable
                              key={bk.idToHoc}
                              onPress={() => onSwapWithBackup(sec.idToHoc, bk.idToHoc)}
                              style={[styles.bkChip, { backgroundColor: theme.tealSoftBg, borderColor: theme.tealSoftBorder }]}
                            >
                              <Text style={[styles.bkText, { color: theme.tealText }]}>
                                Đổi → Nhóm {bk.group || '-'}
                              </Text>
                            </Pressable>
                          ))}
                        </View>
                      ) : null}
                    </View>
                    <Pressable onPress={() => onRemoveSectionFromDraft(sec.idToHoc)} hitSlop={8}>
                      <CloseIcon size={15} color={theme.textMuted} />
                    </Pressable>
                  </View>
                );
              })}
            </View>

            <Pressable
              disabled={!liveOpen || newToRegister.length === 0}
              onPress={() => {
                setDropCandidate(null);
                setConfirmOpen(true);
              }}
              style={[
                styles.regBtn,
                {
                  backgroundColor: liveOpen && newToRegister.length > 0 ? theme.accentStrong : theme.wellBg,
                  borderColor: liveOpen && newToRegister.length > 0 ? theme.accent : theme.wellBorder,
                },
              ]}
            >
              <ShieldCheckIcon
                size={16}
                color={liveOpen && newToRegister.length > 0 ? '#FFFFFF' : theme.textMuted}
              />
              <Text
                style={[
                  styles.regBtnText,
                  { color: liveOpen && newToRegister.length > 0 ? '#FFFFFF' : theme.textMuted },
                ]}
              >
                {!liveOpen
                  ? 'Cổng ĐKMH chưa mở (xếp lịch nháp sẵn)'
                  : newToRegister.length === 0
                    ? `Đã đăng ký đủ (${totalDraftCredits} TC)`
                    : `Đăng ký ${newToRegister.length} lớp (${totalDraftCredits} TC)`}
              </Text>
            </Pressable>
          </>
        ) : null}
      </GlassSurface>

      {/* Slot Watchlist */}
      <GlassSurface theme={theme} variant="card" radius={22} contentStyle={styles.cardPad}>
        <View style={styles.rowBetween}>
          <View style={styles.titleRow}>
            <BellIcon size={15} color={theme.makeup} />
            <Text style={[styles.title, { color: theme.textPrimary }]}>
              Canh sĩ số ({watchlist.length})
            </Text>
          </View>
          <Pressable
            disabled={checkingWatch || watchlist.length === 0 || !liveOpen}
            onPress={() => void handleCheckWatch()}
            style={[styles.miniBtn, { backgroundColor: theme.makeupSoftBg, borderColor: theme.makeupSoftBorder }]}
          >
            <Text style={[styles.miniBtnText, { color: theme.makeupText }]}>
              {checkingWatch ? 'Đang kiểm...' : 'Kiểm tra ngay'}
            </Text>
          </Pressable>
        </View>

        {watchlist.length === 0 ? (
          <Text style={[styles.sub, { color: theme.textMuted }]}>
            Bấm nút "Canh" ở các nhóm lớp hết chỗ trong tab "Tìm theo giờ" để nhận thông báo ngay khi có người nhả slot.
          </Text>
        ) : (
          watchlist.map((item) => (
            <View
              key={item.idToHoc}
              style={[styles.secRow, { backgroundColor: theme.wellBg, borderColor: theme.wellBorder }]}
            >
              <View style={styles.flex}>
                <Text style={[styles.secTitle, { color: theme.textPrimary }]}>
                  {item.subjectCode} · Nhóm {item.group || '-'}
                </Text>
                <Text style={[styles.secSub, { color: theme.textMuted }]}>
                  {item.subjectName} · Sĩ số gần nhất:{' '}
                  {item.lastKnownRemaining === null ? '?' : item.lastKnownRemaining}
                </Text>
              </View>
              <Pressable onPress={() => onRemoveWatch(item.idToHoc)} hitSlop={8}>
                <CloseIcon size={14} color={theme.textMuted} />
              </Pressable>
            </View>
          ))
        )}
      </GlassSurface>

      {/* Currently Registered on AAO */}
      <GlassSurface theme={theme} variant="card" radius={22} contentStyle={styles.cardPad}>
        <Text style={[styles.title, { color: theme.textPrimary }]}>
          Đã đăng ký trên AAO ({registeredSections.length} môn)
        </Text>
        {registeredSections.length === 0 ? (
          <Text style={[styles.sub, { color: theme.textMuted }]}>
            Chưa có môn đăng ký trong đợt hiện tại hoặc cổng chưa trả dữ liệu.
          </Text>
        ) : (
          registeredSections.map((sec) => (
            <View
              key={sec.idToHoc}
              style={[styles.secRow, { backgroundColor: theme.successSoftBg, borderColor: theme.successSoftBorder }]}
            >
              <View style={styles.flex}>
                <Text style={[styles.secTitle, { color: theme.successText }]}>
                  ✓ {sec.subjectCode} · Nhóm {sec.group || '-'} ({sec.credits} TC)
                </Text>
                <Text style={[styles.secSub, { color: theme.textSecondary }]}>{sec.subjectName}</Text>
              </View>
              {liveOpen && sec.isEnabled ? (
                <Pressable
                  onPress={() => {
                    setDropCandidate(sec);
                    setConfirmOpen(true);
                  }}
                  style={[styles.miniBtn, { backgroundColor: theme.dangerSoftBg, borderColor: theme.dangerSoftBorder }]}
                >
                  <Text style={[styles.miniBtnText, { color: theme.dangerText }]}>Hủy</Text>
                </Pressable>
              ) : null}
            </View>
          ))
        )}
      </GlassSurface>

      <LiveRegistrationConfirmModal
        visible={confirmOpen}
        theme={theme}
        toRegister={dropCandidate ? [] : newToRegister}
        toDrop={dropCandidate ? [dropCandidate] : []}
        backupsByCourse={backupsByCourse}
        onClose={() => {
          setConfirmOpen(false);
          setDropCandidate(null);
        }}
        onAfterMutations={onAfterMutations}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  container: { gap: 12 },
  cardPad: { padding: 14, gap: 10 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { fontSize: 14.5, fontWeight: '800' },
  sub: { fontSize: 11.5, fontWeight: '500', lineHeight: 16 },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  miniBtn: { borderRadius: 999, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 5 },
  miniBtnText: { fontSize: 11, fontWeight: '700' },
  planChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  planChipText: { fontSize: 11.5, fontWeight: '700' },
  listGap: { gap: 7 },
  secRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 12,
    borderWidth: 1,
    padding: 10,
  },
  secTitle: { fontSize: 12.5, fontWeight: '800' },
  secSub: { fontSize: 11, fontWeight: '500' },
  backupRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: 4 },
  bkChip: { borderRadius: 8, borderWidth: 1, paddingHorizontal: 7, paddingVertical: 3 },
  bkText: { fontSize: 10, fontWeight: '700' },
  regBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  regBtnText: { fontSize: 13, fontWeight: '800' },
});
