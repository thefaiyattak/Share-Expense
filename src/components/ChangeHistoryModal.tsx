import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  StyleSheet, 
  View, 
  Text, 
  TouchableOpacity, 
  FlatList, 
  ActivityIndicator 
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { DocumentData, QueryDocumentSnapshot } from 'firebase/firestore';
import { useShallow } from 'zustand/react/shallow';
import { createThemedStyles, getThemeColors } from '../utils/theme';
import { useStore } from '../store/useStore';
import { EditHistory } from '../models/types';
import { expenseService, DEFAULT_EDIT_HISTORY_PAGE_SIZE } from '../services/expenseService';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useKeyboardVisible } from '../utils/useKeyboardVisible';
import AccessibleModal, { AccessibleModalCloseButton, AccessibleModalHeading } from './AccessibleModal';
import { IconButton } from './ui';
import { StatusRegion } from './StatusRegion';

interface ChangeHistoryModalProps {
  visible: boolean;
  onClose: () => void;
  entityId?: string; // If provided, shows history for specific item; else shows team history
  triggerRef?: React.RefObject<any>;
}

export default function ChangeHistoryModal({ visible, onClose, entityId, triggerRef }: ChangeHistoryModalProps) {
  const insets = useSafeAreaInsets();
  const isKeyboardVisible = useKeyboardVisible();
  const modalBottomPadding = isKeyboardVisible ? 14 : Math.max(insets.bottom + 6, 18);
  const { darkMode, activeTeamId, currency, members } = useStore(
    useShallow((s) => ({
      darkMode: s.darkMode,
      activeTeamId: s.activeTeamId,
      currency: s.currency,
      members: s.members,
    }))
  );
  const colors = getThemeColors(darkMode);
  const styles = themedStyles(darkMode);

  const [liveHistory, setLiveHistory] = useState<EditHistory[]>([]);
  const [olderHistory, setOlderHistory] = useState<EditHistory[]>([]);
  const [cursor, setCursor] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const hasLoadedOlderRef = useRef(false);

  const historyList = useMemo(() => {
    if (olderHistory.length === 0) return liveHistory;
    const seen = new Set<string>();
    const combined: EditHistory[] = [];
    for (const item of [...liveHistory, ...olderHistory]) {
      const key = item.id || `${item.entityId}_${item.timestamp?.getTime?.() || 0}`;
      if (!seen.has(key)) {
        seen.add(key);
        combined.push(item);
      }
    }
    return combined;
  }, [liveHistory, olderHistory]);

  useEffect(() => {
    if (!visible) return;
    setLoading(true);
    setLiveHistory([]);
    setOlderHistory([]);
    setCursor(null);
    setHasMore(false);
    setLoadingMore(false);
    hasLoadedOlderRef.current = false;

    let unsub: (() => void) | undefined;
    if (entityId) {
      unsub = expenseService.getEditHistory(
        entityId,
        (data, meta) => {
          setLiveHistory(data);
          if (!hasLoadedOlderRef.current) {
            setCursor(meta?.lastDoc ?? null);
            setHasMore(Boolean(meta?.hasMore));
          }
          setLoading(false);
        },
        DEFAULT_EDIT_HISTORY_PAGE_SIZE,
        activeTeamId || undefined
      );
    } else if (activeTeamId) {
      unsub = expenseService.getTeamEditHistory(
        activeTeamId,
        (data, meta) => {
          setLiveHistory(data);
          if (!hasLoadedOlderRef.current) {
            setCursor(meta?.lastDoc ?? null);
            setHasMore(Boolean(meta?.hasMore));
          }
          setLoading(false);
        },
        DEFAULT_EDIT_HISTORY_PAGE_SIZE
      );
    } else {
      setLoading(false);
    }

    return () => {
      if (unsub) unsub();
    };
  }, [visible, entityId, activeTeamId]);

  const handleLoadMore = async () => {
    if (loadingMore || !hasMore || !cursor) return;
    setLoadingMore(true);
    try {
      const page = entityId
        ? await expenseService.getEditHistoryPage(entityId, cursor, DEFAULT_EDIT_HISTORY_PAGE_SIZE)
        : activeTeamId
        ? await expenseService.getTeamEditHistoryPage(activeTeamId, cursor, DEFAULT_EDIT_HISTORY_PAGE_SIZE)
        : null;

      if (page) {
        hasLoadedOlderRef.current = true;
        setOlderHistory((prev) => [...prev, ...page.items]);
        setCursor(page.lastDoc);
        setHasMore(page.hasMore);
      }
    } catch (err) {
      console.warn('Failed to load older edit history:', err);
    } finally {
      setLoadingMore(false);
    }
  };

  const formatTime = (d: Date) => {
    if (!d || isNaN(d.getTime())) return '';
    const dateStr = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    const timeStr = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
    return `${dateStr} at ${timeStr}`;
  };

  const getActionBadge = (item: EditHistory) => {
    const act = item.action || 'updated';
    if (act === 'created') return { label: 'Added', bg: '#E8F5E9', color: colors.primary };
    if (act === 'deleted') return { label: 'Deleted', bg: '#FFEBEE', color: colors.error };
    return { label: 'Modified', bg: '#E3F2FD', color: '#1565C0' };
  };

  const renderHistoryItem = ({ item }: { item: EditHistory }) => {
    const badge = getActionBadge(item);
    const prev = item.previousData || {};
    const curr = item.newData || {};
    const title = item.itemName || prev.itemName || curr.itemName || item.entityType.toUpperCase();

    // Compute change details summary
    const changes: string[] = [];
    if (prev.itemName && curr.itemName && prev.itemName !== curr.itemName) {
      changes.push(`Name: "${prev.itemName}" ➔ "${curr.itemName}"`);
    }
    if (prev.price !== undefined && curr.price !== undefined && prev.price !== curr.price) {
      changes.push(`Price: ${currency} ${prev.price} ➔ ${currency} ${curr.price}`);
    }
    if (prev.quantity && curr.quantity && prev.quantity !== curr.quantity) {
      changes.push(`Qty: ${prev.quantity} ➔ ${curr.quantity}`);
    }
    if (prev.walletBalance !== undefined && curr.walletBalance !== undefined && prev.walletBalance !== curr.walletBalance) {
      if (item.entityType === 'wallet_adjustment') {
        const typeLabel = curr.adjustmentType === 'debit' ? 'Debit (-)' : 'Credit (+)';
        const reasonText = curr.reason ? ` · Reason: "${curr.reason}"` : '';
        changes.push(`${typeLabel}: ${currency} ${curr.amount || Math.abs(curr.walletBalance - prev.walletBalance)}${reasonText}`);
        changes.push(`New Balance: ${currency} ${curr.walletBalance}`);
      } else if (item.entityType === 'month_end_transfer') {
        const sign = curr.isPositive ? '+' : '-';
        changes.push(`Transferred ${curr.fromMonth || 'Month'} ${sign}${currency} ${curr.transferAmount || Math.abs(curr.netTransfer || 0)} to active wallet`);
        changes.push(`New Balance: ${currency} ${curr.walletBalance}`);
      } else {
        changes.push(`Wallet Deposit: ${currency} ${prev.walletBalance} ➔ ${currency} ${curr.walletBalance}`);
      }
    }
    if (prev.splitUserIds && curr.splitUserIds && JSON.stringify(prev.splitUserIds) !== JSON.stringify(curr.splitUserIds)) {
      const prevIds: string[] = prev.splitUserIds || [];
      const currIds: string[] = curr.splitUserIds || [];
      const addedIds = currIds.filter(id => !prevIds.includes(id));
      const removedIds = prevIds.filter(id => !currIds.includes(id));

      const addedNames = addedIds.map(id => members.find(m => m.id === id)?.name || id).filter(Boolean);
      const removedNames = removedIds.map(id => members.find(m => m.id === id)?.name || id).filter(Boolean);

      if (addedNames.length > 0) {
        changes.push(`Added to split: ${addedNames.join(', ')} (${currIds.length} members total)`);
      } else if (removedNames.length > 0) {
        changes.push(`Removed from split: ${removedNames.join(', ')} (${currIds.length} members total)`);
      } else {
        changes.push(`Split Participants: ${prevIds.length} ➔ ${currIds.length} members`);
      }
    }

    return (
      <View style={styles.historyCard}>
        <View style={styles.cardHeader}>
          <View style={{ flex: 1 }}>
            <Text style={styles.itemNameText}>{title}</Text>
            <Text style={styles.userMetaText}>
              By <Text style={styles.userNameBold}>{item.userName}</Text> · {formatTime(item.timestamp)}
            </Text>
          </View>

          <View style={[styles.badge, { backgroundColor: badge.bg }]}>
            <Text style={[styles.badgeText, { color: badge.color }]}>{badge.label}</Text>
          </View>
        </View>

        {changes.length > 0 && (
          <View style={styles.diffContainer}>
            {changes.map((c, i) => (
              <Text key={i} style={styles.diffLine}>• {c}</Text>
            ))}
          </View>
        )}
      </View>
    );
  };

  return (
    <AccessibleModal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
      title="Change Audit History"
      triggerRef={triggerRef}
    >
      <View style={styles.overlay}>
        <View style={[styles.modalContent, { paddingBottom: modalBottomPadding }]}>
          {/* Modal Header */}
          <View style={styles.headerRow}>
            <View style={styles.headerTitleGroup}>
              <Ionicons name="time" size={22} color={colors.primary} accessible={false} importantForAccessibility="no-hide-descendants" />
              <AccessibleModalHeading style={styles.modalTitle}>Change Audit History</AccessibleModalHeading>
            </View>
            <IconButton
              accessibilityLabel="Close change audit history"
              iconName="close"
              iconSize={22}
              iconColor={colors.textSecondary}
              onPress={onClose}
              style={styles.closeBtn}
            />
          </View>

          {loading || historyList.length === 0 ? (
            <StatusRegion
              style={loading ? styles.loaderCenter : styles.emptyCenter}
              message={loading ? 'Loading history log...' : 'No modification history recorded yet.'}
              announceOnMount={true}
            >
              {loading ? (
                <>
                  <ActivityIndicator
                    size="large"
                    color={colors.primary}
                    accessibilityRole="progressbar"
                    accessibilityLabel="Loading history log..."
                  />
                  <Text style={styles.loadingText}>Loading history log...</Text>
                </>
              ) : (
                <>
                  <Ionicons name="document-text-outline" size={48} color={colors.textTertiary} />
                  <Text style={styles.emptyText}>No modification history recorded yet.</Text>
                </>
              )}
            </StatusRegion>
          ) : (
            <FlatList
              data={historyList}
              keyExtractor={(item) => item.id || Math.random().toString()}
              renderItem={renderHistoryItem}
              contentContainerStyle={{ paddingBottom: 20 }}
              showsVerticalScrollIndicator={false}
              ListFooterComponent={
                hasMore ? (
                  <TouchableOpacity
                    style={styles.loadMoreBtn}
                    onPress={handleLoadMore}
                    disabled={loadingMore}
                  >
                    {loadingMore ? (
                      <ActivityIndicator size="small" color={colors.primary} />
                    ) : (
                      <Text style={styles.loadMoreText}>Load Older History</Text>
                    )}
                  </TouchableOpacity>
                ) : null
              }
            />
          )}

          <TouchableOpacity 
            accessibilityRole="button"
            accessibilityLabel="Done"
            style={{ backgroundColor: colors.primary, borderRadius: 12, paddingVertical: 14, alignItems: 'center', marginTop: 12, width: '100%' }}
            onPress={onClose}
          >
            <Text style={{ fontWeight: 'bold', color: '#FFFFFF', fontSize: 15 }}>Done</Text>
          </TouchableOpacity>
        </View>
      </View>
    </AccessibleModal>
  );
}

const themedStyles = createThemedStyles((colors) => StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: colors.cardBg,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    maxHeight: '85%',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: colors.textPrimary,
    marginLeft: 8,
  },
  closeBtn: {
    marginRight: -8,
  },
  loaderCenter: {
    padding: 40,
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 10,
    color: colors.textSecondary,
    fontSize: 13,
  },
  emptyCenter: {
    padding: 40,
    alignItems: 'center',
  },
  emptyText: {
    marginTop: 10,
    color: colors.textTertiary,
    fontSize: 13,
  },
  historyCard: {
    backgroundColor: colors.background,
    borderRadius: 12,
    padding: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  itemNameText: {
    fontSize: 14,
    fontWeight: 'bold',
    color: colors.textPrimary,
  },
  userMetaText: {
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 2,
  },
  userNameBold: {
    fontWeight: 'bold',
    color: colors.textPrimary,
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: 'bold',
  },
  diffContainer: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 0.5,
    borderTopColor: colors.divider,
  },
  diffLine: {
    fontSize: 11,
    color: colors.textSecondary,
    marginVertical: 1,
  },
  loadMoreBtn: {
    marginTop: 6,
    marginBottom: 8,
    paddingVertical: 11,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
  loadMoreText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.primary,
  },
}));
