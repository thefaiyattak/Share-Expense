import React, { useState, useEffect } from 'react';
import { 
  StyleSheet, 
  View, 
  Text, 
  ScrollView, 
  TouchableOpacity, 
  TextInput,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  LayoutAnimation,
  UIManager,
  Keyboard
} from 'react-native';
import { AccessibleImage } from '../../components/AccessibleImage';
import { AccessibleAvatar } from '../../components/AccessibleAvatar';
import { AccessibleChartContainer } from '../../components/AccessibleChartContainer';
import { GlobalLoader } from '../../components/GlobalLoader';
import AccessibleModal, { AccessibleModalCloseButton, AccessibleModalHeading } from '../../components/AccessibleModal';
import HeadingText from '../../components/HeadingText';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental && !(globalThis as any).nativeFabricUIManager && !(globalThis as any).__turboModuleProxy) {
  try {
    UIManager.setLayoutAnimationEnabledExperimental(true);
  } catch (e) {}
}
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useShallow } from 'zustand/react/shallow';
import { useStore } from '../../store/useStore';
import { useExpenseRange } from '../../hooks/useExpenseRange';
import { getMonthBounds } from '../../utils/expenseRange';
import { createThemedStyles, getThemeColors, MIN_TOUCH_TARGET, MIN_TARGET_GAP } from '../../utils/theme';
import { formatCurrencyAmount } from '../../utils/formatters';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import Svg, { Circle } from 'react-native-svg';
import { db } from '../../services/firebase';
import { doc, updateDoc } from 'firebase/firestore';
import { expenseService } from '../../services/expenseService';
import { authService } from '../../services/authService';
import { feedbackService } from '../../services/feedbackService';
import { pdfService } from '../../services/pdfService';
import { notificationService } from '../../services/notificationService';
import { AppUser, UserRole } from '../../models/types';
import { calculateIntegerPercentages } from '../../utils/math';
import ChangeHistoryModal from '../../components/ChangeHistoryModal';
import ResponsiveMetricGrid from '../../components/ResponsiveMetricGrid';
import { useKeyboardVisible } from '../../utils/useKeyboardVisible';
import { IconButton, AccessibleTabBar, AccessibleCheckRow } from '../../components/ui';

export default function UserDetailScreen() {
  const insets = useSafeAreaInsets();
  const isKeyboardVisible = useKeyboardVisible();
  const modalBottomPadding = isKeyboardVisible ? 14 : Math.max(insets.bottom + 6, 18);
  const navigation = useNavigation();
  const route = useRoute<any>();
  const { currency, expenses, currentAppUser, members, darkMode, activeTeamId } = useStore(
    useShallow((s) => ({
      currency: s.currency,
      expenses: s.expenses,
      currentAppUser: s.currentAppUser,
      members: s.members,
      darkMode: s.darkMode,
      activeTeamId: s.activeTeamId,
    }))
  );
  const { setCurrentAppUser, setExpenses, setMembers } = useStore.getState();

  const colors = getThemeColors(darkMode);
  const styles = themedStyles(darkMode);

  const { 
    userId,
    userName, 
    userInitials, 
    spent, 
    wallet, 
    balance, 
    avatarBg, 
    avatarText,
    profileImageUrl
  } = route.params;

  const [loading, setLoading] = useState(false);
  const [historyModalVisible, setHistoryModalVisible] = useState(false);
  const [historyTab, setHistoryTab] = useState<'user' | 'team'>('user');

  const handleSwitchHistoryTab = (tab: 'user' | 'team') => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setHistoryTab(tab);
  };

  // Modal states
  const [walletModalVisible, setWalletModalVisible] = useState(false);
  const [walletInput, setWalletInput] = useState(wallet.toString());

  const [expenseModalVisible, setExpenseModalVisible] = useState(false);
  const [selectedExpense, setSelectedExpense] = useState<any>(null);
  const [editItemName, setEditItemName] = useState('');
  const [editQty, setEditQty] = useState('');
  const [editPrice, setEditPrice] = useState('');
  const [editSplitUserIds, setEditSplitUserIds] = useState<string[]>([]);
  const [editHistory, setEditHistory] = useState<any[]>([]);
  const [receiptPreviewUri, setReceiptPreviewUri] = useState<string | null>(null);
  const [receiptPreviewVisible, setReceiptPreviewVisible] = useState(false);

  // Admin Adjustment Modal State
  const [adjustModalVisible, setAdjustModalVisible] = useState(false);
  const [adjustType, setAdjustType] = useState<'credit' | 'debit'>('credit');
  const [adjustAmountInput, setAdjustAmountInput] = useState('');
  const [adjustReasonInput, setAdjustReasonInput] = useState('');
  const [adjustError, setAdjustError] = useState('');

  // Access Controls
  const isAuthorized = currentAppUser?.role === 'admin' || currentAppUser?.id === userId;

  const formatAmount = (val: number) => {
    return formatCurrencyAmount(currency, val);
  };

  const formatExactDateTime = (val: any) => {
    if (!val) return '';
    const d = val instanceof Date ? val : (typeof val?.toDate === 'function' ? val.toDate() : new Date(val));
    if (isNaN(d.getTime())) return '';
    const dateStr = d.toLocaleDateString('en-US', { month: 'numeric', day: 'numeric', year: 'numeric' });
    const timeStr = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
    return `${dateStr} at ${timeStr}`;
  };

  // User join date restriction logic
  const userJoinDate = React.useMemo(() => {
    if (!currentAppUser?.createdAt) return new Date(0);
    const d = typeof (currentAppUser.createdAt as any)?.toDate === 'function'
      ? (currentAppUser.createdAt as any).toDate()
      : new Date(currentAppUser.createdAt);
    return isNaN(d.getTime()) ? new Date(0) : d;
  }, [currentAppUser?.createdAt]);

  const initialDate = route.params?.initialMonthDate 
    ? new Date(route.params.initialMonthDate) 
    : new Date();

  // Month Selector State
  const [selectedMonthDate, setSelectedMonthDate] = useState<Date>(
    isNaN(initialDate.getTime()) ? new Date() : initialDate
  );

  const handlePrevMonth = () => {
    setSelectedMonthDate(prev => new Date(prev.getFullYear(), prev.getMonth() - 1, 1));
  };

  const handleNextMonth = () => {
    const today = new Date();
    setSelectedMonthDate(prev => {
      const next = new Date(prev.getFullYear(), prev.getMonth() + 1, 1);
      if (next.getFullYear() > today.getFullYear() || (next.getFullYear() === today.getFullYear() && next.getMonth() > today.getMonth())) {
        return prev;
      }
      return next;
    });
  };

  const teamIdForExpenses = React.useMemo(() => {
    if (!currentAppUser) return null;
    return activeTeamId || currentAppUser.teamId || `personal_${currentAppUser.id.split('_')[0]}`;
  }, [currentAppUser, activeTeamId]);

  const selectedMonthBounds = React.useMemo(() => getMonthBounds(selectedMonthDate), [selectedMonthDate]);
  const selectedMonthStart = selectedMonthBounds.start;
  const selectedMonthEnd = selectedMonthBounds.end;

  // All team expenses for the selected month (live window or cached historical range)
  const {
    expenses: monthTeamExpenses,
    isLoading: isLoadingMonthExpenses,
  } = useExpenseRange({
    teamId: teamIdForExpenses,
    startDate: selectedMonthStart,
    endDate: selectedMonthEnd,
    rangeKey: selectedMonthBounds.key,
    enabled: Boolean(teamIdForExpenses),
  });

  // Filter user specific expenses for selected month
  const userExpenses = React.useMemo(() => {
    return monthTeamExpenses.filter((e) => e.userId === userId);
  }, [monthTeamExpenses, userId]);

  // Out-of-pocket spent by user in selected month
  const monthUserSpent = React.useMemo(() => {
    return userExpenses.reduce((sum, e) => sum + (Number(e.price) || 0) * (parseFloat(e.quantity) || 1), 0);
  }, [userExpenses]);

  // Calculate member shares for the selected month
  const memberIds = React.useMemo(() => members.map(m => m.id), [members]);
  const monthShares = React.useMemo(() => {
    return memberIds.length > 0 ? expenseService.calculateShares({
      expenses: monthTeamExpenses,
      attendance: [],
      allIds: memberIds
    }) : {};
  }, [monthTeamExpenses, memberIds]);

  const userMonthShare = monthShares[userId] || 0;

  const isCurrentMonth = React.useMemo(() => {
    const now = new Date();
    return selectedMonthDate.getFullYear() === now.getFullYear() && selectedMonthDate.getMonth() === now.getMonth();
  }, [selectedMonthDate]);

  const selectedMonthKey = React.useMemo(() => {
    return `${selectedMonthDate.getFullYear()}-${String(selectedMonthDate.getMonth() + 1).padStart(2, '0')}`;
  }, [selectedMonthDate]);

  const userMemberObj = members.find(m => m.id === userId);
  
  const userWallet = React.useMemo(() => {
    // 1. If monthlyWallets exists and has this month recorded, use it
    if (userMemberObj?.monthlyWallets && userMemberObj.monthlyWallets[selectedMonthKey] !== undefined) {
      return userMemberObj.monthlyWallets[selectedMonthKey];
    }
    // 2. Legacy fallback for August 2026 (the active month before monthly separation)
    // if the user has not yet initialized monthlyWallets
    if (selectedMonthKey === '2026-08' && (!userMemberObj?.monthlyWallets || Object.keys(userMemberObj.monthlyWallets).length === 0)) {
      return userMemberObj ? userMemberObj.walletBalance : (wallet || 3575);
    }
    // 3. Every other month starts with 0 by default until carried over or deposited
    return 0;
  }, [userMemberObj, selectedMonthKey, wallet]);

  // Net balance / wallet deduction status for selected month
  let monthDisplayBalance = 0;
  let isMonthPositive = false;

  // Net position includes wallet deposit PLUS out-of-pocket spent minus calculated share
  const totalUserContribution = userWallet + monthUserSpent;
  const netPosition = totalUserContribution - userMonthShare;

  if (netPosition >= 0) {
    isMonthPositive = true;
    monthDisplayBalance = netPosition;
  } else {
    isMonthPositive = false;
    monthDisplayBalance = Math.abs(netPosition);
  }

  const left = userWallet > 0 ? userWallet - monthUserSpent : -monthUserSpent;

  const [selectedGaugeSegment, setSelectedGaugeSegment] = useState<'added' | 'spent' | 'left' | null>(null);

  const toggleGaugeSegment = (seg: 'added' | 'spent' | 'left') => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setSelectedGaugeSegment(prev => prev === seg ? null : seg);
  };

  // Math for category totals in selected month
  const { categoryTotals, totalCatSpent } = React.useMemo(() => {
    const totals: Record<string, number> = { breakfast: 0, lunch: 0, dinner: 0, utility: 0 };
    userExpenses.forEach((e) => {
      const cat = e.category || 'utility';
      if (totals[cat] !== undefined) {
        totals[cat] += (Number(e.price) || 0) * (parseFloat(e.quantity) || 1);
      }
    });
    const total = Object.values(totals).reduce((a, b) => a + b, 0);
    return { categoryTotals: totals, totalCatSpent: total };
  }, [userExpenses]);

  useEffect(() => {
    if (!selectedExpense) {
      setEditHistory([]);
      return;
    }
    const historyTeamId = selectedExpense.teamId || activeTeamId || currentAppUser?.teamId;
    const unsub = expenseService.getEditHistory(selectedExpense.id, (data) => {
      setEditHistory(data);
    }, historyTeamId);
    return unsub;
  }, [selectedExpense]);

  // SVG Gauge calculations
  const { spentPct, leftPct, radius, circumference, spentLength, leftLength, spentStrokeDashoffset, leftStrokeDashoffset } = React.useMemo(() => {
    const sPct = userWallet > 0 ? Math.max(0, Math.min(monthUserSpent / userWallet, 1)) : 0;
    const lPct = userWallet > 0 ? Math.max(0, Math.min(left / userWallet, 1)) : 0;
    const rad = 38;
    const circ = 2 * Math.PI * rad;
    const gap = 8; 
    const totalGaps = sPct > 0 && lPct > 0 ? 2 * gap : 0;
    const availableLength = circ - totalGaps;
    const sLen = sPct * availableLength;
    const lLen = lPct * availableLength;
    const sDashoffset = - (gap / 2);
    const lDashoffset = - (sLen + gap + (gap / 2));
    return {
      spentPct: sPct,
      leftPct: lPct,
      radius: rad,
      circumference: circ,
      spentLength: sLen,
      leftLength: lLen,
      spentStrokeDashoffset: sDashoffset,
      leftStrokeDashoffset: lDashoffset
    };
  }, [userWallet, monthUserSpent, left]);
  const usagePct = spentPct;

  // Handle Wallet Update
  const [walletOperation, setWalletOperation] = useState<'add' | 'subtract'>('add');
  const [walletError, setWalletError] = useState('');
  const handleUpdateWallet = async () => {
    if (!walletInput.trim()) {
      setWalletError('Amount is required');
      return;
    }
    const val = Number(walletInput);
    if (isNaN(val) || val <= 0) {
      setWalletError('Please enter a valid positive amount');
      return;
    }
    setWalletModalVisible(false);
    setLoading(true);
    try {
      const oldWallet = userWallet;
      const newWalletAmount = walletOperation === 'add'
        ? oldWallet + val
        : Math.max(0, oldWallet - val);

      const existingMonthlyWallets = userMemberObj?.monthlyWallets || {};
      const updatedMonthlyWallets = {
        ...existingMonthlyWallets,
        [selectedMonthKey]: newWalletAmount
      };

      await updateDoc(doc(db, 'users', userId), {
        monthlyWallets: updatedMonthlyWallets,
        ...(isCurrentMonth ? { walletBalance: newWalletAmount } : {})
      });

      // Log audit history
      await expenseService.logAuditLog({
        teamId: activeTeamId || currentAppUser?.teamId || '',
        entityId: userId,
        entityType: 'wallet',
        action: 'updated',
        itemName: `${userName}'s Wallet ${walletOperation === 'add' ? 'Added (+)' : 'Subtracted (-)'} for ${selectedMonthKey}`,
        userId: currentAppUser?.id || '',
        userName: currentAppUser?.name || 'Unknown',
        previousData: { walletBalance: oldWallet, monthKey: selectedMonthKey },
        newData: { walletBalance: newWalletAmount, operation: walletOperation, amount: val, monthKey: selectedMonthKey }
      });

      // Update local state if updating own wallet
      if (currentAppUser && currentAppUser.id === userId) {
        setCurrentAppUser({
          ...currentAppUser,
          monthlyWallets: updatedMonthlyWallets,
          ...(isCurrentMonth ? { walletBalance: newWalletAmount } : {})
        } as AppUser);
      }

      setWalletInput('');
      feedbackService.showStatus('Success', `Wallet deposit for ${selectedMonthDate.toLocaleDateString('en-US', { month: 'short', year: 'numeric' })} ${walletOperation === 'add' ? 'increased' : 'decreased'} successfully.`, { type: 'success' });
    } catch (e: any) {
      feedbackService.showError('Error', e.message || 'Failed to update wallet balance');
    } finally {
      setLoading(false);
    }
  };

  // Handle Admin Manual Adjustment (+ / -)
  const handleAdminAdjustBalance = async () => {
    if (currentAppUser?.role !== 'admin') {
      feedbackService.showError('Access Denied', 'Only the group admin can adjust member amounts or carry them to next month.');
      return;
    }
    const val = Number(adjustAmountInput);
    if (!adjustAmountInput.trim() || isNaN(val) || val <= 0) {
      setAdjustError('Please enter a valid positive adjustment amount');
      return;
    }

    setAdjustModalVisible(false);
    setLoading(true);
    try {
      const oldWallet = userWallet;
      const newWalletAmount = adjustType === 'credit'
        ? oldWallet + val
        : Math.max(0, oldWallet - val);

      const existingMonthlyWallets = userMemberObj?.monthlyWallets || {};
      const updatedMonthlyWallets = {
        ...existingMonthlyWallets,
        [selectedMonthKey]: newWalletAmount
      };

      await updateDoc(doc(db, 'users', userId), {
        monthlyWallets: updatedMonthlyWallets,
        ...(isCurrentMonth ? { walletBalance: newWalletAmount } : {})
      });

      // LOG HISTORY AUDIT
      const auditItemName = `Admin Adjustment for ${userName} (${adjustType === 'credit' ? '+' : '-'}${formatAmount(val)})`;
      await expenseService.logAuditLog({
        teamId: activeTeamId || currentAppUser?.teamId || '',
        entityId: userId,
        entityType: 'admin_adjustment',
        action: 'updated',
        itemName: auditItemName,
        userId: currentAppUser?.id || '',
        userName: currentAppUser?.name || 'Admin',
        previousData: { walletBalance: oldWallet, monthKey: selectedMonthKey },
        newData: {
          walletBalance: newWalletAmount,
          adjustType,
          amount: val,
          reason: adjustReasonInput.trim() || 'No reason provided',
          monthKey: selectedMonthKey
        }
      });

      // PUSH REAL-TIME NOTIFICATION
      const targetTeamId = activeTeamId || currentAppUser?.teamId;
      if (targetTeamId) {
        const notifTitle = 'Balance Adjusted by Admin';
        const notifDesc = `Admin ${currentAppUser?.name || ''} ${adjustType === 'credit' ? 'credited' : 'debited'} ${formatAmount(val)} to ${userName}'s ${selectedMonthDate.toLocaleDateString('en-US', { month: 'short' })} wallet.`;
        void notificationService.notify(targetTeamId, notifTitle, notifDesc, 'transfers')
          .catch(err => console.error('Failed to notify balance adjustment:', err));
      }

      if (currentAppUser?.id === userId) {
        setCurrentAppUser({
          ...currentAppUser,
          monthlyWallets: updatedMonthlyWallets,
          ...(isCurrentMonth ? { walletBalance: newWalletAmount } : {})
        } as AppUser);
      }

      setAdjustAmountInput('');
      setAdjustReasonInput('');
      feedbackService.showStatus(
        'Balance Adjusted',
        `Successfully ${adjustType === 'credit' ? 'credited' : 'debited'} ${formatAmount(val)} for ${userName}. New ${selectedMonthDate.toLocaleDateString('en-US', { month: 'short' })} wallet deposit: ${formatAmount(newWalletAmount)}.`,
        { type: 'success' }
      );
      navigation.goBack();
    } catch (e: any) {
      feedbackService.showError('Error', e.message || 'Failed to adjust balance');
    } finally {
      setLoading(false);
    }
  };

  // Handle Carrying Outstanding Balance (+ / -) to Next Month
  const handleTransferToNextMonth = () => {
    if (currentAppUser?.role !== 'admin') {
      feedbackService.showError('Access Denied', 'Only team admins can carry over balances.');
      return;
    }

    if (monthDisplayBalance === 0) {
      feedbackService.showError('No Balance', 'There is no remaining positive or negative balance for this month to transfer.', { type: 'warning' });
      return;
    }

    // Determine target next month
    const nextMonthDate = new Date(selectedMonthDate.getFullYear(), selectedMonthDate.getMonth() + 1, 1);
    const nextMonthKey = `${nextMonthDate.getFullYear()}-${String(nextMonthDate.getMonth() + 1).padStart(2, '0')}`;
    const nextMonthName = nextMonthDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

    const directionLabel = isMonthPositive ? 'Surplus (+)' : 'Deficit (-)';
    const amountFormatted = formatAmount(monthDisplayBalance);
    const selectedMonthName = selectedMonthDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

    feedbackService.showDialog(
      'Carry Over to Next Month',
      `Are you sure you want to transfer the ${directionLabel} of ${amountFormatted} from ${selectedMonthName} into ${userName}'s ${nextMonthName} wallet?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Transfer Balance',
          onPress: async () => {
            setLoading(true);
            try {
              const existingMonthlyWallets = userMemberObj?.monthlyWallets || {};
              const nextMonthCurrentWallet = existingMonthlyWallets[nextMonthKey] ?? 0;
              // If positive surplus: add to next month wallet (+). If negative deficit: deduct from wallet (-).
              const netTransfer = isMonthPositive ? monthDisplayBalance : -monthDisplayBalance;
              const nextMonthNewWallet = Math.max(0, nextMonthCurrentWallet + netTransfer);

              const updatedMonthlyWallets = {
                ...existingMonthlyWallets,
                [nextMonthKey]: nextMonthNewWallet
              };

              const now = new Date();
              const isTargetCurrentMonth = nextMonthDate.getFullYear() === now.getFullYear() && nextMonthDate.getMonth() === now.getMonth();

              await updateDoc(doc(db, 'users', userId), {
                monthlyWallets: updatedMonthlyWallets,
                ...(isTargetCurrentMonth ? { walletBalance: nextMonthNewWallet } : {})
              });

              // LOG HISTORY AUDIT
              const auditItemName = `${selectedMonthName} Balance Carried into ${nextMonthName} for ${userName}`;
              await expenseService.logAuditLog({
                teamId: activeTeamId || currentAppUser?.teamId || '',
                entityId: userId,
                entityType: 'month_end_transfer',
                action: 'updated',
                itemName: auditItemName,
                userId: currentAppUser?.id || '',
                userName: currentAppUser?.name || 'Admin',
                previousData: { targetMonthWallet: nextMonthCurrentWallet, targetMonthKey: nextMonthKey },
                newData: {
                  targetMonthWallet: nextMonthNewWallet,
                  netTransfer,
                  fromMonth: selectedMonthName,
                  toMonth: nextMonthName,
                  transferAmount: monthDisplayBalance,
                  isPositive: isMonthPositive
                }
              });

              // PUSH REAL-TIME NOTIFICATION
              const targetTeamId = activeTeamId || currentAppUser?.teamId;
              if (targetTeamId) {
                const notifTitle = 'Month-End Balance Transferred';
                const notifDesc = `Admin ${currentAppUser?.name || ''} transferred ${directionLabel} of ${amountFormatted} from ${selectedMonthName} into ${userName}'s ${nextMonthName} wallet.`;
                void notificationService.notify(targetTeamId, notifTitle, notifDesc, 'transfers')
                  .catch(err => console.error('Failed to notify balance transfer:', err));
              }

              if (currentAppUser?.id === userId) {
                setCurrentAppUser({
                  ...currentAppUser,
                  monthlyWallets: updatedMonthlyWallets,
                  ...(isTargetCurrentMonth ? { walletBalance: nextMonthNewWallet } : {})
                } as AppUser);
              }

              feedbackService.showStatus(
                'Transfer Complete',
                `Transferred ${isMonthPositive ? '+' : '-'}${amountFormatted} from ${selectedMonthName} into ${nextMonthName} wallet (New Balance: ${formatAmount(nextMonthNewWallet)}).`,
                { type: 'success' }
              );
              navigation.goBack();
            } catch (e: any) {
              feedbackService.showError('Error', e.message || 'Failed to transfer balance');
            } finally {
              setLoading(false);
            }
          }
        }
      ]
    );
  };

  // Handle Expense Editing
  const handleEditExpense = async () => {
    if (!editItemName.trim()) {
      feedbackService.showError('Error', 'Please enter an item name.');
      return;
    }
    if (!editPrice.trim() || isNaN(Number(editPrice))) {
      feedbackService.showError('Error', 'Please enter a valid price.');
      return;
    }
    setExpenseModalVisible(false);
    setLoading(true);
    try {
      const previousState = {
        itemName: selectedExpense.itemName,
        price: selectedExpense.price,
        quantity: selectedExpense.quantity,
        category: selectedExpense.category,
        splitUserIds: selectedExpense.splitUserIds || [],
        teamId: selectedExpense.teamId || activeTeamId || '',
      };

      await expenseService.updateExpense(
        selectedExpense.id,
        {
          itemName: editItemName.trim(),
          price: parseFloat(editPrice) || 0,
          quantity: editQty.trim() || '1',
          splitUserIds: editSplitUserIds,
        },
        currentAppUser?.id || '',
        currentAppUser?.name || 'Unknown',
        previousState
      );

      useStore.getState().invalidateHistoricalRanges();
      setSelectedExpense(null);
      feedbackService.showStatus('Success', 'Expense updated successfully.', { type: 'success' });
    } catch (e: any) {
      feedbackService.showError('Error', e.message || 'Failed to update expense');
    } finally {
      setLoading(false);
    }
  };

  // Handle Expense Deletion
  const handleDeleteExpense = () => {
    feedbackService.showDialog(
      'Delete Expense',
      'Are you sure you want to delete this expense?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            setExpenseModalVisible(false);
            setLoading(true);
            try {
              const prevData = {
                itemName: selectedExpense.itemName,
                price: selectedExpense.price,
                quantity: selectedExpense.quantity,
                category: selectedExpense.category,
                teamId: selectedExpense.teamId || activeTeamId || '',
              };
              await expenseService.deleteExpense(
                selectedExpense.id,
                prevData,
                currentAppUser?.id || '',
                currentAppUser?.name || 'Unknown'
              );
              useStore.getState().invalidateHistoricalRanges();
              setSelectedExpense(null);
              feedbackService.showStatus('Success', 'Expense deleted.', { type: 'success' });
            } catch (e: any) {
              feedbackService.showError('Error', e.message || 'Failed to delete expense');
            } finally {
              setLoading(false);
            }
          }
        }
      ]
    );
  };

  // Handle Member Promotion / Demotion
  const handleToggleRole = () => {
    if (!userMemberObj) return;
    const isTargetAdmin = userMemberObj.role === 'admin';
    const newRole: UserRole = isTargetAdmin ? 'user' : 'admin';
    const actionLabel = isTargetAdmin ? 'Demote to Member' : 'Promote to Admin';
    const confirmMessage = isTargetAdmin
      ? `Are you sure you want to demote ${userName} to a regular Member? They will no longer have admin privileges.`
      : `Are you sure you want to promote ${userName} to Admin? They will have full administrative permissions for this group.`;

    feedbackService.showDialog(
      actionLabel,
      confirmMessage,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: actionLabel,
          style: isTargetAdmin ? 'destructive' : 'default',
          onPress: async () => {
            setLoading(true);
            try {
              await authService.updateMemberRole(userId, newRole);
              // Update local state if editing own profile
              if (currentAppUser && currentAppUser.id === userId) {
                setCurrentAppUser({ ...currentAppUser, role: newRole });
              }
              // Update members array in store
              setMembers(members.map(m => m.id === userId ? { ...m, role: newRole } : m));
              feedbackService.showStatus('Success', `${userName} is now ${newRole === 'admin' ? 'an Admin' : 'a Member'}.`, { type: 'success' });
            } catch (e: any) {
              feedbackService.showError('Error', e.message || 'Failed to update member role');
            } finally {
              setLoading(false);
            }
          }
        }
      ]
    );
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <GlobalLoader message="Updating..." visible={loading} />

      <View style={[styles.header, { backgroundColor: avatarText }]}>
        <IconButton
          iconName="arrow-back"
          iconSize={22}
          iconColor="#FFFFFF"
          accessibilityLabel="Go back"
          onPress={() => navigation.goBack()}
          style={styles.backBtn}
        />
        <View style={styles.headerContentHorizontal}>
          <View style={styles.avatarCompact}>
            {profileImageUrl ? (
              <AccessibleAvatar source={{ uri: profileImageUrl }} imageStyle={styles.avatarCompactImg} />
            ) : (
              <Text style={styles.avatarCompactText}>{userInitials}</Text>
            )}
          </View>
          <View style={styles.headerTextCol}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <HeadingText level={1} style={styles.userNameCompact} numberOfLines={1}>{userName}</HeadingText>
              {userMemberObj && (
                <View style={{
                  paddingHorizontal: 6,
                  paddingVertical: 2,
                  borderRadius: 6,
                  backgroundColor: 'rgba(255, 255, 255, 0.25)',
                }}>
                  <Text style={{ fontSize: 12, fontWeight: '700', color: '#FFFFFF' }}>
                    {userMemberObj.role === 'admin' ? 'Admin' : 'Member'}
                  </Text>
                </View>
              )}
            </View>
          </View>

          {/* Month Selector Pill */}
          <View style={styles.monthPillContainer}>
            <IconButton
              iconName="chevron-back"
              iconSize={14}
              iconColor="#FFFFFF"
              accessibilityLabel="Previous month"
              onPress={handlePrevMonth}
              style={styles.monthPillBtn}
            />
            <Text style={styles.monthPillText}>
              {selectedMonthDate.toLocaleDateString('en-US', { month: 'short', year: '2-digit' })}
            </Text>
            <IconButton
              iconName="chevron-forward"
              iconSize={14}
              iconColor="#FFFFFF"
              accessibilityLabel="Next month"
              onPress={handleNextMonth}
              style={styles.monthPillBtn}
            />
          </View>

          {/* History Icon Button */}
          <IconButton
            iconName="time-outline"
            iconSize={20}
            iconColor="#FFFFFF"
            accessibilityLabel="View change history"
            onPress={() => setHistoryModalVisible(true)}
            style={{ marginLeft: 4 }}
          />
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.container}>
        {/* Finance Cards Grid (2x2 Layout, 1-column stack at large text) */}
        <View style={styles.financeGrid}>
          <ResponsiveMetricGrid columns={2} gap={8}>
            {/* Wallet Balance Card */}
            <TouchableOpacity 
              disabled={!isAuthorized}
              accessibilityRole="button"
              accessibilityLabel={`Wallet deposit ${formatAmount(userWallet)}`}
              accessibilityHint={isAuthorized ? 'Double tap to update wallet deposit' : undefined}
              accessibilityState={{ disabled: !isAuthorized }}
              style={[styles.fCard2x2, { backgroundColor: colors.financial.walletDepositLight }]}
              onPress={() => setWalletModalVisible(true)}
            >
              <View style={styles.cardHeaderRow}>
                <Ionicons name="wallet" size={18} color={colors.financial.walletDeposit} accessible={false} importantForAccessibility="no-hide-descendants" />
                {isAuthorized && <Ionicons name="create-outline" size={13} color={colors.financial.walletDeposit} style={{ marginLeft: 'auto' }} accessible={false} importantForAccessibility="no-hide-descendants" />}
              </View>
              <Text style={[styles.fValue, { color: colors.financial.walletDeposit }]}>{formatAmount(userWallet)}</Text>
              <Text style={[styles.fLabel, { color: colors.financial.walletDeposit }]}>Wallet Deposit</Text>
            </TouchableOpacity>

            {/* Spent Card */}
            <View style={[styles.fCard2x2, { backgroundColor: colors.financial.spentLight }]}>
              <View style={styles.cardHeaderRow}>
                <Ionicons name="cart" size={18} color={colors.financial.spent} />
              </View>
              <Text style={[styles.fValue, { color: colors.financial.spent }]}>{formatAmount(monthUserSpent)}</Text>
              <Text style={[styles.fLabel, { color: colors.financial.spent }]}>Paid Out of Pocket</Text>
            </View>

            {/* Share Owed Card */}
            <View style={[styles.fCard2x2, { backgroundColor: colors.financial.calculatedShareLight }]}>
              <View style={styles.cardHeaderRow}>
                <Ionicons name="pie-chart" size={18} color={colors.financial.calculatedShare} />
              </View>
              <Text style={[styles.fValue, { color: colors.financial.calculatedShare }]}>{formatAmount(userMonthShare)}</Text>
              <Text style={[styles.fLabel, { color: colors.financial.calculatedShare }]}>Your Share</Text>
            </View>

            {/* Net Status / Wallet Left Card */}
            <View style={[styles.fCard2x2, { backgroundColor: isMonthPositive ? colors.financial.walletDepositLight : colors.financial.deficitLight }]}>
              <View style={styles.cardHeaderRow}>
                <Ionicons name={isMonthPositive ? "arrow-up-circle" : "arrow-down-circle"} size={18} color={isMonthPositive ? colors.financial.walletDeposit : colors.financial.deficit} />
                {currentAppUser?.role === 'admin' && (
                  <IconButton
                    iconName="options-outline"
                    iconSize={16}
                    iconColor={isMonthPositive ? colors.financial.walletDeposit : colors.financial.deficit}
                    accessibilityLabel="Adjust pending balance"
                    onPress={() => setAdjustModalVisible(true)}
                    style={styles.adminAdjustIconBtn}
                  />
                )}
              </View>
              <Text style={[styles.fValue, { color: isMonthPositive ? colors.financial.walletDeposit : colors.financial.deficit }]}>
                {isMonthPositive ? '+' : '-'} {formatAmount(monthDisplayBalance)}
              </Text>
              <Text style={[styles.fLabel, { color: isMonthPositive ? colors.financial.walletDeposit : colors.financial.deficit }]}>
                {isMonthPositive ? 'Net Credit (To Receive)' : 'Net Deficit (To Pay)'}
              </Text>
            </View>
          </ResponsiveMetricGrid>

          {/* Settlement Math Formula Breakdown Helper */}
          <View style={{ marginTop: 8, paddingHorizontal: 10, paddingVertical: 6, backgroundColor: colors.surface, borderRadius: 8, flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: colors.border }}>
            <Ionicons name="information-circle-outline" size={14} color={colors.textSecondary} />
            <Text style={{ fontSize: 11, color: colors.textSecondary, flex: 1 }}>
              Net Balance = (Deposit + Out of Pocket) − Your Share
            </Text>
          </View>

          {/* Admin Month-End Settlement & Transfer Bar */}
          {currentAppUser?.role === 'admin' && (
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Adjust pending balance"
                style={{
                  flex: 1,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: colors.primary + '18',
                  borderWidth: 1,
                  borderColor: colors.primary + '40',
                  borderRadius: 10,
                  paddingVertical: 10,
                  paddingHorizontal: 8
                }}
                onPress={() => {
                  setAdjustAmountInput('');
                  setAdjustReasonInput('');
                  setAdjustModalVisible(true);
                }}
              >
                <Ionicons name="create-outline" size={15} color={colors.primary} style={{ marginRight: 5 }} accessible={false} importantForAccessibility="no-hide-descendants" />
                <Text style={{ fontSize: 12, fontWeight: '700', color: colors.primary }}>
                  Adjust Pending (+/-)
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Carry balance to next month"
                style={{
                  flex: 1,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: colors.primary,
                  borderRadius: 10,
                  paddingVertical: 10,
                  paddingHorizontal: 8,
                  elevation: 2
                }}
                onPress={handleTransferToNextMonth}
              >
                <Ionicons name="arrow-forward-circle-outline" size={16} color={colors.onPrimary} style={{ marginRight: 5 }} accessible={false} importantForAccessibility="no-hide-descendants" />
                <Text style={{ fontSize: 12, fontWeight: '700', color: colors.onPrimary }}>
                  Carry to Next Month
                </Text>
              </TouchableOpacity>
            </View>
          )}

          {/* Admin Member Role Management Button */}
          {currentAppUser?.role === 'admin' && currentAppUser?.id !== userId && userMemberObj && (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={userMemberObj.role === 'admin' ? 'Demote Admin to Member' : 'Promote Member to Admin'}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: userMemberObj.role === 'admin'
                  ? colors.errorSurface
                  : colors.primarySurface,
                borderWidth: 1,
                borderColor: userMemberObj.role === 'admin'
                  ? colors.error
                  : colors.primary,
                borderRadius: 10,
                paddingVertical: 10,
                paddingHorizontal: 12,
                marginTop: 8
              }}
              onPress={handleToggleRole}
            >
              <Ionicons 
                name={userMemberObj.role === 'admin' ? "arrow-down-circle-outline" : "shield-checkmark-outline"} 
                size={16} 
                color={userMemberObj.role === 'admin' ? colors.onErrorSurface : colors.onPrimarySurface} 
                style={{ marginRight: 6 }} 
                accessible={false}
                importantForAccessibility="no-hide-descendants"
              />
              <Text style={{ 
                fontSize: 12, 
                fontWeight: '700', 
                color: userMemberObj.role === 'admin' ? colors.onErrorSurface : colors.onPrimarySurface 
              }}>
                {userMemberObj.role === 'admin' ? 'Demote Admin to Member' : 'Promote Member to Admin'}
              </Text>
            </TouchableOpacity>
          )}
        </View>

        {/* Category Breakdown */}
        <View style={styles.sectionCard}>
          <HeadingText level={2} style={styles.sectionTitle}>Category breakdown</HeadingText>
          {(() => {
            const catItems = Object.entries(categoryTotals).map(([cat, amount]) => ({ id: cat, amount }));
            const catPctMap = calculateIntegerPercentages(catItems, c => c.amount);

            return Object.entries(categoryTotals).map(([cat, amount]) => {
              const pct = catPctMap[cat] || 0;
              if (amount === 0) return null;
              return (
                <View key={cat} style={styles.catBreakdownRow}>
                  <View style={styles.catBreakdownNameCol}>
                    <Text style={styles.catBreakdownName}>{cat.toUpperCase()}</Text>
                    <Text style={styles.catBreakdownPct}>{pct}%</Text>
                  </View>
                  <Text style={styles.catBreakdownAmt}>{formatAmount(amount)}</Text>
                </View>
              );
            });
          })()}
        </View>

        {/* Wallet usage Gauge */}
        <View style={styles.sectionCard}>
          <HeadingText level={2} style={styles.sectionTitle}>Wallet usage</HeadingText>
          <Text style={{ fontSize: 11, color: colors.textSecondary, marginBottom: 8, fontWeight: '500' }}>Tap gauge rows to inspect details</Text>
          <View style={styles.gaugeContainer}>
            <AccessibleChartContainer
              mode="summary"
              style={styles.gaugeSvg}
              contentStyle={{ position: 'relative', alignItems: 'center', justifyContent: 'center' }}
              summaryLabel={`Wallet usage chart. ${Math.round(usagePct * 100)}% used. Added ${formatAmount(userWallet)} (100%), spent ${formatAmount(monthUserSpent)} (${Math.round(spentPct * 100)}%), left ${formatAmount(left)} (${Math.round(leftPct * 100)}%).`}
            >
              <Svg height="100" width="100" viewBox="0 0 100 100">
                {/* Background base circle (Added - Green) */}
                <Circle
                  cx="50"
                  cy="50"
                  r={radius}
                  fill="transparent"
                  stroke={colors.financial.walletDeposit}
                  strokeWidth={selectedGaugeSegment === 'added' ? "12" : "8"}
                  opacity={0.3}
                  onPress={() => toggleGaugeSegment('added')}
                />
                {/* Spent Segment (Red) */}
                {spentPct > 0 && (
                  <Circle
                    cx="50"
                    cy="50"
                    r={radius}
                    fill="transparent"
                    stroke={colors.financial.spent}
                    strokeWidth={selectedGaugeSegment === 'spent' ? "12" : "8"}
                    strokeDasharray={`${spentLength} ${circumference}`}
                    strokeDashoffset={spentStrokeDashoffset}
                    strokeLinecap="round"
                    transform="rotate(-90, 50, 50)"
                    onPress={() => toggleGaugeSegment('spent')}
                  />
                )}
                {/* Left Segment (Orange) */}
                {leftPct > 0 && (
                  <Circle
                    cx="50"
                    cy="50"
                    r={radius}
                    fill="transparent"
                    stroke={colors.financial.walletLeft}
                    strokeWidth={selectedGaugeSegment === 'left' ? "12" : "8"}
                    strokeDasharray={`${leftLength} ${circumference}`}
                    strokeDashoffset={leftStrokeDashoffset}
                    strokeLinecap="round"
                    transform="rotate(-90, 50, 50)"
                    onPress={() => toggleGaugeSegment('left')}
                  />
                )}
              </Svg>
              <View style={styles.gaugeTextOverlay}>
                <Text style={styles.gaugeText}>{Math.round(usagePct * 100)}%</Text>
              </View>
            </AccessibleChartContainer>
            
            <View style={styles.gaugeDetails}>
              <TouchableOpacity
                style={[styles.gaugeRow, selectedGaugeSegment === 'added' && { backgroundColor: colors.financial.walletDepositLight, borderRadius: 6, paddingHorizontal: 4 }]}
                onPress={() => toggleGaugeSegment('added')}
                accessibilityRole="button"
                accessibilityState={{ selected: selectedGaugeSegment === 'added' }}
                accessibilityLabel={`Added, ${formatAmount(userWallet)}, 100%`}
                accessibilityHint={selectedGaugeSegment === 'added' ? 'Double tap to collapse details' : 'Double tap to inspect added wallet balance'}
              >
                <View style={[styles.gaugeDot, { backgroundColor: colors.financial.walletDeposit }]} />
                <Text style={styles.gaugeLabel}>Added (100%)</Text>
                <Text style={styles.gaugeValue}>{formatAmount(userWallet)}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.gaugeRow, selectedGaugeSegment === 'spent' && { backgroundColor: colors.financial.spentLight, borderRadius: 6, paddingHorizontal: 4 }]}
                onPress={() => toggleGaugeSegment('spent')}
                accessibilityRole="button"
                accessibilityState={{ selected: selectedGaugeSegment === 'spent' }}
                accessibilityLabel={`Spent, ${formatAmount(monthUserSpent)}, ${Math.round(spentPct * 100)}%`}
                accessibilityHint={selectedGaugeSegment === 'spent' ? 'Double tap to collapse details' : 'Double tap to inspect spent amount'}
              >
                <View style={[styles.gaugeDot, { backgroundColor: colors.financial.spent }]} />
                <Text style={styles.gaugeLabel}>Spent ({Math.round(spentPct * 100)}%)</Text>
                <Text style={styles.gaugeValue}>{formatAmount(monthUserSpent)}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.gaugeRow, styles.gaugeRowTotal, selectedGaugeSegment === 'left' && { backgroundColor: colors.financial.walletLeftLight, borderRadius: 6, paddingHorizontal: 4 }]}
                onPress={() => toggleGaugeSegment('left')}
                accessibilityRole="button"
                accessibilityState={{ selected: selectedGaugeSegment === 'left' }}
                accessibilityLabel={`Left, ${formatAmount(left)}, ${Math.round(leftPct * 100)}%`}
                accessibilityHint={selectedGaugeSegment === 'left' ? 'Double tap to collapse details' : 'Double tap to inspect remaining balance'}
              >
                <View style={[styles.gaugeDot, { backgroundColor: left >= 0 ? colors.financial.walletLeft : colors.financial.deficit }]} />
                <Text style={styles.gaugeLabel}>Left ({Math.round(leftPct * 100)}%)</Text>
                <Text style={[styles.gaugeValue, { fontWeight: 'bold', color: left >= 0 ? colors.financial.walletLeft : colors.financial.deficit }]}>{formatAmount(left)}</Text>
              </TouchableOpacity>
            </View>
          </View>

          {selectedGaugeSegment === 'added' && (
            <View style={{ backgroundColor: colors.financial.walletDepositLight, borderRadius: 8, padding: 8, marginTop: 8 }}>
              <Text style={{ fontSize: 11, fontWeight: 'bold', color: colors.financial.walletDeposit }}>Total Wallet Balance Added</Text>
              <Text style={{ fontSize: 13, fontWeight: 'bold', color: colors.financial.walletDeposit }}>{formatAmount(userWallet)}</Text>
            </View>
          )}

          {selectedGaugeSegment === 'spent' && (
            <View style={{ backgroundColor: colors.financial.spentLight, borderRadius: 8, padding: 8, marginTop: 8 }}>
              <Text style={{ fontSize: 11, fontWeight: 'bold', color: colors.financial.spent }}>Total Amount Spent</Text>
              <Text style={{ fontSize: 13, fontWeight: 'bold', color: colors.financial.spent }}>{formatAmount(monthUserSpent)} ({Math.round(spentPct * 100)}% of total wallet)</Text>
            </View>
          )}

          {selectedGaugeSegment === 'left' && (
            <View style={{ backgroundColor: colors.financial.walletLeftLight, borderRadius: 8, padding: 8, marginTop: 8 }}>
              <Text style={{ fontSize: 11, fontWeight: 'bold', color: colors.financial.walletLeft }}>Remaining Wallet Balance</Text>
              <Text style={{ fontSize: 13, fontWeight: 'bold', color: colors.financial.walletLeft }}>{formatAmount(left)} ({Math.round(leftPct * 100)}% available)</Text>
            </View>
          )}
        </View>

        {/* Expense History Section (Switchable User vs Team Expenses) */}
        <View style={styles.sectionCard}>
          <HeadingText level={2} style={styles.sectionTitle}>Expense History</HeadingText>

          {/* Segmented Switch Menu */}
          <AccessibleTabBar
            accessibilityLabel="Expense history filter"
            activeKey={historyTab}
            onSelect={handleSwitchHistoryTab}
            containerStyle={styles.historySegmentContainer}
            tabStyle={styles.historySegmentBtn}
            activeTabStyle={styles.historySegmentBtnActive}
            textStyle={styles.historySegmentText}
            activeTextStyle={styles.historySegmentTextActive}
            iconStyle={{ marginRight: 4 }}
            tabs={[
              {
                key: 'user',
                label: `${(userName || 'User').split(' ')[0]}'s (${userExpenses.length})`,
                accessibilityLabel: `${(userName || 'User').split(' ')[0]}'s expenses, ${userExpenses.length} items`,
                iconName: 'person',
                iconSize: 13,
                activeIconColor: '#FFFFFF',
                inactiveIconColor: colors.textSecondary,
              },
              {
                key: 'team',
                label: `Team Expenses (${monthTeamExpenses.length})`,
                accessibilityLabel: `Team expenses, ${monthTeamExpenses.length} items`,
                iconName: 'people',
                iconSize: 13,
                activeIconColor: '#FFFFFF',
                inactiveIconColor: colors.textSecondary,
              },
            ]}
          />

          {/* Render List based on Active Tab */}
          {(() => {
            const listToRender = historyTab === 'user' ? userExpenses : monthTeamExpenses;
            const userFirstName = (userName || 'User').split(' ')[0];

            if (listToRender.length === 0) {
              return (
                <Text style={styles.emptyText}>
                  {historyTab === 'user' ? `No expenses logged by ${userFirstName} in this month.` : 'No team expenses logged in this month.'}
                </Text>
              );
            }

            return listToRender.map((exp) => (
              <View key={exp.id} style={styles.expenseRow}>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={`${exp.itemName}, ${formatAmount((Number(exp.price) || 0) * (parseFloat(exp.quantity) || 1))}, paid by ${exp.userName}`}
                  accessibilityState={{ disabled: !isAuthorized }}
                  style={styles.expenseRowMainPressable}
                  disabled={!isAuthorized}
                  onPress={() => {
                    setSelectedExpense(exp);
                    setEditItemName(exp.itemName);
                    setEditQty(exp.quantity.toString());
                    setEditPrice(exp.price.toString());
                    const initialSplit = (exp.splitUserIds && exp.splitUserIds.length > 0) ? exp.splitUserIds : members.map(m => m.id);
                    setEditSplitUserIds(initialSplit);
                    setExpenseModalVisible(true);
                  }}
                >
                  <View style={styles.expenseMainCol}>
                    <Text style={styles.expenseName}>{exp.itemName}</Text>
                    <Text style={styles.expenseDate}>
                      {formatExactDateTime(exp.date)} · Qty: {exp.quantity} · Paid by <Text style={{ fontWeight: 'bold', color: colors.textPrimary }}>{exp.userName}</Text>
                    </Text>
                    {exp.isEdited && (
                      <Text style={styles.editedLabel}>
                        Edited by {exp.lastEditedBy}{exp.lastEditedAt ? ` at ${formatExactDateTime(exp.lastEditedAt)}` : ''}
                      </Text>
                    )}
                  </View>
                  <View style={styles.expenseRightCol}>
                    <Text style={styles.expenseAmount}>
                      {formatAmount((Number(exp.price) || 0) * (parseFloat(exp.quantity) || 1))}
                    </Text>
                    {isAuthorized && (
                      <Ionicons name="chevron-forward" size={14} color={colors.textTertiary} style={{ marginLeft: 8 }} accessible={false} importantForAccessibility="no-hide-descendants" />
                    )}
                  </View>
                </TouchableOpacity>
                {exp.receiptImageUrl ? (
                  <IconButton
                    iconName="receipt-outline"
                    iconSize={18}
                    iconColor={colors.primary}
                    onPress={() => {
                      feedbackService.showDialog(
                        'Receipt',
                        'View attached receipt?',
                        [
                          { text: 'Cancel', style: 'cancel' },
                          {
                            text: 'View',
                            onPress: () => {
                              setReceiptPreviewUri(exp.receiptImageUrl!);
                              setReceiptPreviewVisible(true);
                            }
                          }
                        ]
                      );
                    }}
                    accessibilityLabel={`View receipt for ${exp.itemName}`}
                    style={styles.expenseReceiptBtn}
                  />
                ) : null}
              </View>
            ));
          })()}
        </View>

        {/* Generate Statement */}
        <TouchableOpacity 
          accessibilityRole="button"
          accessibilityLabel="Generate statement"
          style={styles.statementBtn}
          onPress={async () => {
            if (currentAppUser?.role !== 'admin' && currentAppUser?.id !== userId) {
              feedbackService.showError('Access Denied', 'Standard members can only generate their own statement.');
              return;
            }
            
            const userObj: any = members.find(m => m.id === userId) || (currentAppUser?.id === userId ? currentAppUser : null);
            if (!userObj) {
              feedbackService.showError('Error', 'Member details not found.');
              return;
            }

            feedbackService.showDialog(
              'Generate Statement',
              'Choose format to download/share:',
              [
                { text: 'Cancel', style: 'cancel' },
                { 
                  text: 'PDF Statement', 
                  onPress: async () => {
                    try {
                      setLoading(true);
                      const uri = await pdfService.generatePdf({
                        users: [userObj as any],
                        expenses: expenses,
                        dateRange: 'All time',
                        teamName: (currentAppUser as any)?.teamName || 'Share Expense',
                        currency: currency,
                        targetUserId: userId,
                        skipShare: true
                      });
                      setTimeout(() => {
                        feedbackService.showDialog(
                          'PDF Statement Ready',
                          'What would you like to do?',
                          [
                            { text: 'Cancel', style: 'cancel' },
                            { 
                              text: 'Save to Device', 
                              onPress: () => pdfService.saveFileToDevice(uri, `Statement_${userObj.name}_${Date.now()}.pdf`, 'application/pdf') 
                            },
                            { 
                              text: 'Share', 
                              onPress: () => pdfService.shareFile(uri, 'application/pdf', 'Share PDF Statement') 
                            }
                          ]
                        );
                      }, 100);
                    } catch (err: any) {
                      feedbackService.showError('Error', err.message || 'Failed to generate PDF');
                    } finally {
                      setLoading(false);
                    }
                  }
                },
                { 
                  text: 'CSV Statement', 
                  onPress: async () => {
                    try {
                      setLoading(true);
                      const uri = await pdfService.generateCsv({
                        expenses: expenses,
                        currency: currency,
                        targetUserId: userId,
                        skipShare: true
                      });
                      setTimeout(() => {
                        feedbackService.showDialog(
                          'CSV Statement Ready',
                          'What would you like to do?',
                          [
                            { text: 'Cancel', style: 'cancel' },
                            { 
                              text: 'Save to Device', 
                              onPress: () => pdfService.saveFileToDevice(uri, `Statement_${userObj.name}_${Date.now()}.csv`, 'text/csv') 
                            },
                            { 
                              text: 'Share', 
                              onPress: () => pdfService.shareFile(uri, 'text/csv', 'Share CSV Statement') 
                            }
                          ]
                        );
                      }, 100);
                    } catch (err: any) {
                      feedbackService.showError('Error', err.message || 'Failed to generate CSV');
                    } finally {
                      setLoading(false);
                    }
                  }
                }
              ]
            );
          }}
        >
          <Ionicons name="document-text" size={20} color="#FFFFFF" style={{ marginRight: 8 }} accessible={false} importantForAccessibility="no-hide-descendants" />
          <Text style={styles.statementBtnText}>Generate Statement</Text>
        </TouchableOpacity>
      </ScrollView>

      {/* Receipt Image Preview Modal */}
      <AccessibleModal
        animationType="fade"
        transparent={true}
        visible={receiptPreviewVisible}
        onRequestClose={() => setReceiptPreviewVisible(false)}
        title="Receipt"
      >
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', justifyContent: 'center', alignItems: 'center' }}>
          <IconButton
            iconName="close"
            iconSize={22}
            iconColor="#FFFFFF"
            accessibilityLabel="Close receipt preview"
            onPress={() => setReceiptPreviewVisible(false)}
            style={{ position: 'absolute', top: 48, right: 20, zIndex: 10, backgroundColor: 'rgba(255,255,255,0.15)', borderRadius: 22 }}
          />
          <AccessibleModalHeading style={{ color: '#FFFFFF', fontSize: 13, fontWeight: '600', position: 'absolute', top: 54, left: 0, right: 0, textAlign: 'center' }}>Receipt</AccessibleModalHeading>
          {receiptPreviewUri ? (
            <AccessibleImage
              source={{ uri: receiptPreviewUri }}
              alt={`Attached expense receipt for ${userName}`}
              style={{ width: '90%', height: '75%', borderRadius: 12 }}
              resizeMode="contain"
            />
          ) : null}
        </View>
      </AccessibleModal>

      {/* Admin Balance Adjustment Modal */}
      <AccessibleModal
        animationType="slide"
        transparent={true}
        visible={adjustModalVisible}
        onRequestClose={() => setAdjustModalVisible(false)}
        title="Adjust Pending Amount"
      >
        <KeyboardAvoidingView 
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={[styles.modalContent, { paddingBottom: modalBottomPadding }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
              <Ionicons name="options-outline" size={20} color={colors.primary} style={{ marginRight: 6 }} />
              <AccessibleModalHeading style={styles.modalTitle}>Adjust Pending Amount</AccessibleModalHeading>
            </View>
            <Text style={styles.modalSubtitle}>Credit (+) or Debit (-) pending balance for {userName}.</Text>

            {/* Adjustment Type Switcher */}
            <AccessibleTabBar
              accessibilityLabel="Adjustment type"
              activeKey={adjustType}
              onSelect={setAdjustType}
              containerStyle={{ flexDirection: 'row', backgroundColor: colors.inputBg, borderRadius: 10, padding: 3, marginBottom: 16, width: '100%' }}
              tabStyle={{ flex: 1, paddingVertical: 8, borderRadius: 8, alignItems: 'center', backgroundColor: 'transparent' }}
              textStyle={{ fontSize: 13, fontWeight: '700', color: colors.textSecondary }}
              activeTextStyle={{ color: '#FFFFFF' }}
              tabs={[
                {
                  key: 'credit',
                  label: '+ Credit (Add)',
                  accessibilityLabel: 'Credit, add to pending balance',
                  activeTabStyle: { backgroundColor: colors.financial.walletDeposit },
                },
                {
                  key: 'debit',
                  label: '- Debit (Deduct)',
                  accessibilityLabel: 'Debit, deduct from pending balance',
                  activeTabStyle: { backgroundColor: colors.financial.deficit },
                },
              ]}
            />

            <TextInput 
              style={[styles.modalInput, adjustError ? { borderColor: colors.error, borderWidth: 1.5 } : null]}
              placeholder="Amount (e.g. 500)"
              placeholderTextColor={colors.textSecondary}
              value={adjustAmountInput}
              onChangeText={(txt) => {
                setAdjustAmountInput(txt);
                if (adjustError) setAdjustError('');
              }}
              keyboardType="numeric"
            />

            <TextInput 
              style={styles.modalInput}
              placeholder="Reason / Note (optional)"
              placeholderTextColor={colors.textSecondary}
              value={adjustReasonInput}
              onChangeText={setAdjustReasonInput}
            />

            {adjustError ? (
              <Text style={{ color: colors.error, fontSize: 11, fontWeight: '600', marginTop: -8, marginBottom: 12, marginLeft: 4 }}>
                {adjustError}
              </Text>
            ) : null}

            <View style={styles.modalBtnRow}>
              <TouchableOpacity 
                accessibilityRole="button"
                accessibilityLabel="Cancel"
                style={[styles.modalSubmitBtnSmall, { backgroundColor: colors.inputBg, borderWidth: 1, borderColor: colors.border }]}
                onPress={() => setAdjustModalVisible(false)}
              >
                <Text style={[styles.modalSubmitBtnTextSmall, { color: colors.textSecondary }]}>Cancel</Text>
              </TouchableOpacity>

              <TouchableOpacity 
                accessibilityRole="button"
                accessibilityLabel="Apply adjustment"
                style={[styles.modalSubmitBtnSmall, { backgroundColor: adjustType === 'credit' ? colors.financial.walletDeposit : colors.financial.deficit }]}
                onPress={handleAdminAdjustBalance}
              >
                <Text style={[styles.modalSubmitBtnTextSmall, { color: '#FFFFFF' }]}>Apply Adjustment</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </AccessibleModal>

      {/* Edit Wallet Modal */}
      <AccessibleModal
        animationType="slide"
        transparent={true}
        visible={walletModalVisible}
        onRequestClose={() => setWalletModalVisible(false)}
        title="Update Wallet Deposit"
      >
        <KeyboardAvoidingView 
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={[styles.modalContent, { paddingBottom: modalBottomPadding }]}>
            <AccessibleModalHeading style={styles.modalTitle}>Update Wallet Deposit</AccessibleModalHeading>
            <Text style={styles.modalSubtitle}>Add or subtract funds from {userName}'s wallet balance.</Text>

            {/* Add / Subtract Switcher */}
            <AccessibleTabBar
              accessibilityLabel="Wallet update operation"
              activeKey={walletOperation}
              onSelect={setWalletOperation}
              containerStyle={{ flexDirection: 'row', backgroundColor: colors.inputBg, borderRadius: 10, padding: 3, marginBottom: 14, width: '100%' }}
              tabStyle={{ flex: 1, paddingVertical: 8, borderRadius: 8, alignItems: 'center', backgroundColor: 'transparent' }}
              textStyle={{ fontSize: 13, fontWeight: '700', color: colors.textSecondary }}
              activeTextStyle={{ color: '#FFFFFF' }}
              tabs={[
                {
                  key: 'add',
                  label: '+ Add Funds',
                  accessibilityLabel: 'Add funds to wallet',
                  activeTabStyle: { backgroundColor: colors.financial.walletDeposit },
                },
                {
                  key: 'subtract',
                  label: '- Deduct Funds',
                  accessibilityLabel: 'Deduct funds from wallet',
                  activeTabStyle: { backgroundColor: colors.financial.deficit },
                },
              ]}
            />

            <TextInput 
              style={[styles.modalInput, walletError ? { borderColor: colors.error, borderWidth: 1.5 } : null]}
              placeholder="Amount (e.g. 500)"
              placeholderTextColor={colors.textSecondary}
              value={walletInput}
              onChangeText={(txt) => {
                setWalletInput(txt);
                if (walletError) setWalletError('');
              }}
              keyboardType="numeric"
            />
            {walletError ? (
              <Text style={{ color: colors.error, fontSize: 11, fontWeight: '600', marginTop: -8, marginBottom: 12, marginLeft: 4 }}>
                {walletError}
              </Text>
            ) : null}

            {/* Calculation Preview */}
            {(() => {
              const enteredVal = Number(walletInput.trim()) || 0;
              const calcResult = walletOperation === 'add' ? userWallet + enteredVal : Math.max(0, userWallet - enteredVal);
              return (
                <View style={{ backgroundColor: colors.inputBg, borderRadius: 8, padding: 10, marginBottom: 16, width: '100%' }}>
                  <Text style={{ fontSize: 11, color: colors.textSecondary, marginBottom: 2 }}>
                    Current Wallet: <Text style={{ fontWeight: '700', color: colors.textPrimary }}>{formatAmount(userWallet)}</Text>
                  </Text>
                  <Text style={{ fontSize: 12, fontWeight: '700', color: walletOperation === 'add' ? colors.financial.walletDeposit : colors.financial.deficit }}>
                    New Balance: {formatAmount(calcResult)} ({walletOperation === 'add' ? `+${formatAmount(enteredVal)}` : `-${formatAmount(enteredVal)}`})
                  </Text>
                </View>
              );
            })()}

            <View style={styles.modalBtnRow}>
              <TouchableOpacity 
                accessibilityRole="button"
                accessibilityLabel="Cancel"
                style={[styles.modalSubmitBtnSmall, { backgroundColor: colors.inputBg, borderWidth: 1, borderColor: colors.border }]}
                onPress={() => {
                  setWalletInput('');
                  setWalletModalVisible(false);
                }}
              >
                <Text style={[styles.modalSubmitBtnTextSmall, { color: colors.textSecondary }]}>Cancel</Text>
              </TouchableOpacity>

              <TouchableOpacity 
                accessibilityRole="button"
                accessibilityLabel="Confirm wallet update"
                style={[styles.modalSubmitBtnSmall, { backgroundColor: walletOperation === 'add' ? colors.financial.walletDeposit : colors.financial.deficit }]}
                onPress={handleUpdateWallet}
              >
                <Text style={[styles.modalSubmitBtnTextSmall, { color: '#FFFFFF' }]}>Confirm Update</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </AccessibleModal>

      {/* Edit/Delete Expense Modal */}
      <AccessibleModal
        animationType="slide"
        transparent={true}
        visible={expenseModalVisible}
        onRequestClose={() => {
          setExpenseModalVisible(false);
          setSelectedExpense(null);
        }}
        title="Modify Expense"
      >
        <KeyboardAvoidingView 
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={[styles.modalContent, { paddingBottom: modalBottomPadding }]}>
            <AccessibleModalHeading style={styles.modalTitle}>Modify Expense</AccessibleModalHeading>
            <Text style={styles.modalSubtitle}>Edit the details of this logged expense.</Text>

            <TextInput 
              style={styles.modalInput}
              placeholder="Item Name"
              placeholderTextColor={colors.textSecondary}
              value={editItemName}
              onChangeText={setEditItemName}
            />

            <View style={{ flexDirection: 'row', width: '100%' }}>
              <TextInput 
                style={[styles.modalInput, { flex: 1, marginRight: 8 }]}
                placeholder="Qty (e.g. 1 kg)"
                placeholderTextColor={colors.textSecondary}
                value={editQty}
                onChangeText={setEditQty}
              />
              <TextInput 
                style={[styles.modalInput, { flex: 2 }]}
                placeholder="Price"
                placeholderTextColor={colors.textSecondary}
                value={editPrice}
                onChangeText={setEditPrice}
                keyboardType="numeric"
              />
            </View>

            {/* Member Selection for Split */}
            {members.length > 0 && (
              <View style={{ width: '100%', marginVertical: 10 }}>
                <HeadingText level={3} style={{ fontSize: 12, fontWeight: 'bold', color: colors.textPrimary, marginBottom: 6 }}>
                  Split Expense Among ({editSplitUserIds.length}/{members.length}):
                </HeadingText>
                <View style={{ gap: 6, maxHeight: 150 }}>
                  <ScrollView nestedScrollEnabled style={{ maxHeight: 140 }}>
                    {members.map((m) => {
                      const isSelected = editSplitUserIds.includes(m.id);
                      return (
                        <AccessibleCheckRow
                          key={m.id}
                          accessibilityLabel={`Include ${m.name} in expense split`}
                          label={m.name}
                          checked={isSelected}
                          checkedIconColor={colors.primary}
                          uncheckedIconColor={colors.textTertiary}
                          checkboxSize={16}
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            backgroundColor: colors.inputBg,
                            paddingHorizontal: 10,
                            paddingVertical: 6,
                            borderRadius: 8,
                            borderWidth: 1,
                            borderColor: colors.border,
                            marginBottom: 4
                          }}
                          checkedStyle={{
                            backgroundColor: colors.primary + '18',
                            borderColor: colors.primary,
                          }}
                          labelStyle={{ flex: 1, fontSize: 12, color: colors.textPrimary, fontWeight: 'normal' }}
                          checkedLabelStyle={{ fontWeight: 'bold' }}
                          onPress={() => {
                            if (isSelected) {
                              if (editSplitUserIds.length === 1) {
                                feedbackService.showError('Validation Error', 'At least one member must be selected for the expense split.');
                                return;
                              }
                              setEditSplitUserIds(prev => prev.filter(id => id !== m.id));
                            } else {
                              setEditSplitUserIds(prev => [...prev, m.id]);
                            }
                          }}
                        />
                      );
                    })}
                  </ScrollView>
                </View>
              </View>
            )}

            {/* Display edit history list */}
            {editHistory.length > 0 && (
              <View style={{ width: '100%', marginTop: 12, borderTopWidth: 1, borderTopColor: colors.divider, paddingTop: 10 }}>
                <Text style={{ fontSize: 12, fontWeight: 'bold', color: colors.textPrimary, marginBottom: 6 }}>Modification History</Text>
                <ScrollView style={{ maxHeight: 120, width: '100%' }}>
                  {editHistory.map((hist, idx) => {
                    const prev = hist.previousData || {};
                    const curr = hist.newData || {};
                    const histDate = formatExactDateTime(hist.timestamp);

                    const changes: string[] = [];
                    if (prev.itemName && curr.itemName && prev.itemName !== curr.itemName) {
                      changes.push(`Name: "${prev.itemName}" ➔ "${curr.itemName}"`);
                    }
                    if (prev.price !== undefined && curr.price !== undefined && Number(prev.price) !== Number(curr.price)) {
                      changes.push(`Price: ${formatAmount(Number(prev.price))} ➔ ${formatAmount(Number(curr.price))}`);
                    }
                    if (prev.quantity && curr.quantity && prev.quantity !== curr.quantity) {
                      changes.push(`Qty: ${prev.quantity} ➔ ${curr.quantity}`);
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
                        changes.push(`Split members: ${prevIds.length} ➔ ${currIds.length} members`);
                      }
                    }

                    const itemName = curr.itemName || prev.itemName || hist.itemName || 'Expense';
                    const qty = curr.quantity || prev.quantity;
                    const priceVal = curr.price !== undefined ? curr.price : prev.price;
                    const priceFormatted = priceVal !== undefined && !isNaN(Number(priceVal)) ? formatAmount(Number(priceVal)) : '';

                    const fallbackText = `${itemName}${qty ? ` (${qty})` : ''}${priceFormatted ? ` - ${priceFormatted}` : ''}`;

                    return (
                      <View key={hist.id || idx} style={{ paddingVertical: 5, borderBottomWidth: 0.5, borderBottomColor: colors.divider }}>
                        <Text style={{ fontSize: 12, color: colors.textSecondary }}>
                          Modified by {hist.userName} on {histDate}
                        </Text>
                        {changes.length > 0 ? (
                          changes.map((c, i) => (
                            <Text key={i} style={{ fontSize: 11, color: colors.textPrimary, marginTop: 2 }}>
                              • {c}
                            </Text>
                          ))
                        ) : (
                          <Text style={{ fontSize: 11, color: colors.textPrimary, marginTop: 2 }}>
                            {fallbackText}
                          </Text>
                        )}
                      </View>
                    );
                  })}
                </ScrollView>
              </View>
            )}

            {/* Action Buttons Row */}
            <View style={styles.modalBtnRow}>
              <TouchableOpacity 
                accessibilityRole="button"
                accessibilityLabel="Delete expense"
                style={[styles.modalSubmitBtnSmall, { backgroundColor: colors.error }]}
                onPress={handleDeleteExpense}
              >
                <Ionicons name="trash-bin-outline" size={15} color="#FFFFFF" style={{ marginRight: 4 }} accessible={false} importantForAccessibility="no-hide-descendants" />
                <Text style={[styles.modalSubmitBtnTextSmall, { color: '#FFFFFF' }]}>Delete</Text>
              </TouchableOpacity>

              <TouchableOpacity 
                accessibilityRole="button"
                accessibilityLabel="Cancel"
                style={[styles.modalSubmitBtnSmall, { backgroundColor: colors.inputBg, borderWidth: 1, borderColor: colors.border }]}
                onPress={() => {
                  setExpenseModalVisible(false);
                  setSelectedExpense(null);
                }}
              >
                <Text style={[styles.modalSubmitBtnTextSmall, { color: colors.textSecondary }]}>Cancel</Text>
              </TouchableOpacity>

              <TouchableOpacity 
                accessibilityRole="button"
                accessibilityLabel="Save expense changes"
                style={[styles.modalSubmitBtnSmall, { backgroundColor: colors.primary }]}
                onPress={handleEditExpense}
              >
                <Ionicons name="checkmark" size={16} color="#FFFFFF" style={{ marginRight: 4 }} accessible={false} importantForAccessibility="no-hide-descendants" />
                <Text style={[styles.modalSubmitBtnTextSmall, { color: '#FFFFFF' }]}>Save</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </AccessibleModal>

      {/* Audit History Modal */}
      <ChangeHistoryModal
        visible={historyModalVisible}
        onClose={() => setHistoryModalVisible(false)}
      />
    </SafeAreaView>
  );
}

const themedStyles = createThemedStyles((colors) => StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 10,
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
  },
  backBtn: {
    marginRight: 4,
    borderRadius: 22,
  },
  headerContentHorizontal: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatarCompact: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.25)',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
    marginRight: 8,
  },
  avatarCompactImg: {
    width: 40,
    height: 40,
    borderRadius: 20,
  },
  avatarCompactText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: 'bold',
  },
  headerTextCol: {
    flex: 1,
    justifyContent: 'center',
  },
  userNameCompact: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: 'bold',
  },
  headerSelfLabelCompact: {
    fontSize: 11,
    color: 'rgba(255, 255, 255, 0.85)',
    fontStyle: 'italic',
    marginTop: 1,
  },
  monthPillContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    borderRadius: 22,
    marginLeft: 6,
  },
  monthPillBtn: {
    borderRadius: 22,
  },
  monthPillText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: 'bold',
  },
  historySegmentContainer: {
    flexDirection: 'row',
    backgroundColor: colors.background,
    borderRadius: 20,
    padding: 3,
    marginVertical: 10,
    borderWidth: 1,
    borderColor: colors.border,
  },
  historySegmentBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 7,
    borderRadius: 17,
  },
  historySegmentBtnActive: {
    backgroundColor: colors.primary,
  },
  historySegmentText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  historySegmentTextActive: {
    color: '#FFFFFF',
    fontWeight: 'bold',
  },
  container: {
    padding: 12,
    paddingBottom: 40,
  },
  financeGrid: {
    marginBottom: 12,
  },
  row: {
    flexDirection: 'row',
  },
  fCard: {
    flex: 1,
    padding: 12,
    borderRadius: 12,
  },
  fCard2x2: {
    flex: 1,
    padding: 12,
    borderRadius: 14,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 24,
  },
  adminAdjustIconBtn: {
    marginLeft: 'auto',
    marginTop: -6,
    marginRight: -6,
    borderRadius: 22,
  },
  fValue: {
    fontSize: 14,
    fontWeight: 'bold',
    marginVertical: 2,
  },
  fLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
  sectionCard: {
    backgroundColor: colors.cardBg,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.textPrimary,
    marginBottom: 8,
  },
  catBreakdownRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.divider,
  },
  catBreakdownNameCol: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  catBreakdownName: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  catBreakdownPct: {
    fontSize: 11,
    color: colors.textSecondary,
    marginLeft: 8,
  },
  catBreakdownAmt: {
    fontSize: 13,
    fontWeight: 'bold',
    color: colors.textPrimary,
  },
  gaugeContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  gaugeSvg: {
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
    marginRight: 20,
  },
  gaugeTextOverlay: {
    position: 'absolute',
    justifyContent: 'center',
    alignItems: 'center',
  },
  gaugeText: {
    fontSize: 18,
    fontWeight: 'bold',
    color: colors.textPrimary,
  },
  gaugeDetails: {
    flex: 1,
  },
  gaugeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  gaugeRowTotal: {
    borderTopWidth: 1,
    borderTopColor: colors.divider,
    paddingTop: 8,
  },
  gaugeDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 8,
  },
  gaugeLabel: {
    flex: 1,
    fontSize: 13,
    color: colors.textSecondary,
  },
  gaugeValue: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  expenseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: colors.divider,
  },
  expenseRowMainPressable: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    minHeight: MIN_TOUCH_TARGET,
  },
  expenseReceiptBtn: {
    marginLeft: MIN_TARGET_GAP,
    borderRadius: 10,
    backgroundColor: colors.primaryLight,
  },
  expenseMainCol: {
    flex: 1,
  },
  expenseName: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  expenseDate: {
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 2,
  },
  editedLabel: {
    fontSize: 12,
    color: colors.warning,
    fontStyle: 'italic',
    marginTop: 2,
  },
  expenseRightCol: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  expenseAmount: {
    fontSize: 14,
    fontWeight: 'bold',
    color: colors.textPrimary,
  },
  emptyText: {
    fontSize: 13,
    color: colors.textSecondary,
    fontWeight: '500',
    textAlign: 'center',
    paddingVertical: 20,
  },
  statementBtn: {
    backgroundColor: colors.primary,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 14,
    borderRadius: 12,
    marginTop: 12,
  },
  statementBtnText: {
    color: '#FFFFFF',
    fontWeight: 'bold',
    fontSize: 15,
  },
  globalLoader: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(255,255,255,0.7)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 999,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 24,
    paddingBottom: Platform.OS === 'ios' ? 24 : 20,
    alignItems: 'center',
    width: '100%',
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: colors.textPrimary,
    alignSelf: 'flex-start',
  },
  modalSubtitle: {
    fontSize: 12,
    color: colors.textSecondary,
    marginBottom: 20,
    alignSelf: 'flex-start',
  },
  modalInput: {
    width: '100%',
    backgroundColor: colors.inputBg,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 14,
    color: colors.textPrimary,
    marginBottom: 16,
  },
  modalBtnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    gap: 8,
    marginTop: 12,
  },
  modalSubmitBtnSmall: {
    flex: 1,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
  },
  modalSubmitBtnTextSmall: {
    fontWeight: '700',
    fontSize: 13,
  },
  modalSubmitBtn: {
    width: '100%',
    backgroundColor: colors.primary,
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 1,
  },
  modalSubmitBtnText: {
    fontWeight: 'bold',
    color: '#FFFFFF',
    fontSize: 14,
  },
  modalCancelBtn: {
    alignItems: 'center',
    paddingVertical: 10,
    marginTop: 6,
  },
  modalCancelBtnText: {
    fontWeight: '600',
    color: colors.textSecondary,
    fontSize: 14,
  },
}));
