import React, { useState, useEffect } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  Image,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useStore } from '../store/useStore';
import { createThemedStyles, getThemeColors } from '../utils/theme';
import AccessibleModal, { AccessibleModalCloseButton, AccessibleModalHeading } from './AccessibleModal';
import { IconButton } from './ui';
import HeadingText from './HeadingText';

const appStorage = (AsyncStorage as any)?.default || AsyncStorage;

export const defaultTutorialsList = [
  {
    id: 'def_1',
    title: '01. Understand Your Dashboard',
    description: 'See balances, manage private lending, and record daily entries from one screen. Switch teams, open tutorials, check personal & collective wallet balances, manage Money Circle, and add daily category breakdown entries.',
    imageSource: require('../../assets/tutorials/01_understand_your_dashboard.png'),
    isDefault: true,
  },
  {
    id: 'def_2',
    title: '02. Switch Between Groups',
    description: 'Move between personal and team workspaces, or create and join a new group. Select workspaces, verify your role (Personal, Admin, or Member), create a group, or join with an invite code.',
    imageSource: require('../../assets/tutorials/02_switch_between_groups.png'),
    isDefault: true,
  },
  {
    id: 'def_3',
    title: '03. Update Your Wallet',
    description: 'Add or subtract funds and set an optional monthly spending target. Choose Add or Subtract action, enter the amount, set a target, and save the update.',
    imageSource: require('../../assets/tutorials/03_update_your_wallet.png'),
    isDefault: true,
  },
  {
    id: 'def_4',
    title: '04. Add a Breakfast Expense',
    description: 'Enter purchase details, choose who shared it, and save the expense. Confirm target date, enter item details (name, quantity, price), attach receipts, add multiple items, and select splitting members.',
    imageSource: require('../../assets/tutorials/04_add_a_breakfast_expense.png'),
    isDefault: true,
  },
  {
    id: 'def_5',
    title: '05. Use Money Circle',
    description: 'Track private one-to-one lending, borrowing, and personal balances. Review net circle balance (To Collect / To Pay), record Lent (Give) money, record Borrow (Take) money, and filter transaction history.',
    imageSource: require('../../assets/tutorials/05_use_money_circle.png'),
    isDefault: true,
  },
  {
    id: 'def_6',
    title: '06. Manage Notifications',
    description: 'Review wallet and expense activity, open details, or manage alerts. Read activity timestamps, check WALLET vs EXPENSE type badges, and tap Open to inspect related actions.',
    imageSource: require('../../assets/tutorials/06_manage_notifications.png'),
    isDefault: true,
  },
  {
    id: 'def_7',
    title: '07. Review Shared Expenses',
    description: 'Compare totals, inspect each member\'s share, and prepare settlement reports. Choose period or check History, review collective deposits & left amount, inspect donut spending distribution, and open Settlement Plan or export PDF/CSV.',
    imageSource: require('../../assets/tutorials/07_review_shared_expenses.png'),
    isDefault: true,
  },
  {
    id: 'def_8',
    title: '08. Review Member Details',
    description: 'Check a member\'s monthly balance, spending breakdown, and expense history. Choose month, understand deposits vs out-of-pocket payments vs fair share and net balance, inspect category breakdown & wallet usage gauge, and review individual entries.',
    imageSource: require('../../assets/tutorials/08_review_member_details.png'),
    isDefault: true,
  },
  {
    id: 'def_9',
    title: '09. Review the Settlement Plan',
    description: 'Choose a settlement method, verify each member\'s balance, and share the plan. Check collected pool vs group spent, inspect member refund/owes breakdown, and share directly via WhatsApp.',
    imageSource: require('../../assets/tutorials/09_review_the_settlement_plan.png'),
    isDefault: true,
  },
  {
    id: 'def_10',
    title: '10. Use Direct Peer-to-Peer',
    description: 'Follow optimized transfers to settle member balances with minimum payments. Review total group spending and optimized single transfers directly between teammates, then share plan to WhatsApp or finish.',
    imageSource: require('../../assets/tutorials/10_use_direct_peer_to_peer.png'),
    isDefault: true,
  },
  {
    id: 'def_11',
    title: '11. Analyze Spending Statistics',
    description: 'Compare time ranges and explore where your team\'s money was spent. Choose Daily, Weekly, Monthly, or Custom, check total amount and count, compare categories, and inspect interactive donut segment breakdowns.',
    imageSource: require('../../assets/tutorials/11_analyze_spending_statistics.png'),
    isDefault: true,
  },
  {
    id: 'def_12',
    title: '12. Explore Detailed Statistics',
    description: 'Inspect daily category activity and compare spending across members. Follow color-coded category legends, tap any day on the trend line graph to reveal daily totals, and review member spending percentage progress bars.',
    imageSource: require('../../assets/tutorials/12_explore_detailed_statistics.png'),
    isDefault: true,
  },
  {
    id: 'def_13',
    title: '13. Configure Your Settings',
    description: 'Manage your profile, preferences, security, guides, and account access. Edit profile info & bio, manage groups, change currency, toggle Dark Mode, manage notifications, reset password, and access tutorials.',
    imageSource: require('../../assets/tutorials/13_configure_your_settings.png'),
    isDefault: true,
  },
];

interface AppTutorialModalProps {
  visible: boolean;
  onClose: () => void;
  modalBottomPadding?: number;
  triggerRef?: React.RefObject<any>;
}

export default function AppTutorialModal({
  visible,
  onClose,
  modalBottomPadding = 20,
  triggerRef,
}: AppTutorialModalProps) {
  const darkMode = useStore((s) => s.darkMode);
  const colors = getThemeColors(darkMode);
  const styles = themedStyles(darkMode);

  const [activeTutorialIndex, setActiveTutorialIndex] = useState(0);
  const [customTutorials, setCustomTutorials] = useState<any[]>([]);
  const [fullScreenImageSource, setFullScreenImageSource] = useState<any>(null);

  useEffect(() => {
    if (visible) {
      appStorage.getItem('custom_tutorial_slides').then((val: any) => {
        if (val) {
          try {
            setCustomTutorials(JSON.parse(val));
          } catch (e) {
            console.error('Error parsing custom tutorials', e);
          }
        }
      }).catch(() => {});
    }
  }, [visible]);

  const combinedTutorials = React.useMemo(() => {
    return [...defaultTutorialsList, ...customTutorials];
  }, [customTutorials]);

  const handleDeleteCustomTutorial = (id: string) => {
    Alert.alert(
      'Delete Tutorial Image',
      'Are you sure you want to remove this tutorial image?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            const updated = customTutorials.filter((item) => item.id !== id);
            setCustomTutorials(updated);
            try {
              await appStorage.setItem('custom_tutorial_slides', JSON.stringify(updated));
            } catch (e) {
              console.error(e);
            }
            setActiveTutorialIndex(0);
          },
        },
      ]
    );
  };

  return (
    <>
      <AccessibleModal
        animationType="slide"
        transparent={true}
        visible={visible}
        onRequestClose={onClose}
        title="App Tutorial & Guide"
        triggerRef={triggerRef}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { height: '85%', paddingBottom: modalBottomPadding }]}>
            {/* Header */}
            <View style={styles.modalHeaderRow}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Ionicons name="book-outline" size={22} color={colors.primary} style={{ marginRight: 8 }} accessible={false} importantForAccessibility="no-hide-descendants" />
                <AccessibleModalHeading style={styles.modalTitle}>App Tutorial & Guide</AccessibleModalHeading>
              </View>
              <IconButton
                accessibilityLabel="Close tutorial"
                iconName="close"
                iconSize={24}
                iconColor={colors.textPrimary}
                onPress={onClose}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              />
            </View>

            {/* Action Bar (Guide Step Count) */}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', width: '100%', marginBottom: 12 }}>
              <Text style={{ fontSize: 12, fontWeight: '600', color: colors.textSecondary }}>
                Step {activeTutorialIndex + 1} of {combinedTutorials.length}
              </Text>
            </View>

            {/* Card Viewer */}
            <ScrollView
              style={{ width: '100%', flex: 1 }}
              contentContainerStyle={{ alignItems: 'center', paddingBottom: 16 }}
              showsVerticalScrollIndicator={false}
            >
              {combinedTutorials.length > 0 && (() => {
                const currentItem = combinedTutorials[activeTutorialIndex] || combinedTutorials[0];
                const itemImgSrc = currentItem.imageSource
                  ? currentItem.imageSource
                  : (currentItem.imageUri ? { uri: currentItem.imageUri } : null);

                return (
                  <View style={{ width: '100%', backgroundColor: colors.inputBg, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: colors.border, alignItems: 'center' }}>
                    {itemImgSrc ? (
                      <View style={{ width: '100%', position: 'relative' }}>
                        <TouchableOpacity
                          accessibilityRole="button"
                          accessibilityLabel={`Expand ${currentItem.title} image`}
                          activeOpacity={0.9}
                          onPress={() => setFullScreenImageSource(itemImgSrc)}
                          style={{ width: '100%', height: 380, borderRadius: 12, overflow: 'hidden', backgroundColor: colors.surface, marginBottom: 14 }}
                        >
                          <Image source={itemImgSrc} style={{ width: '100%', height: '100%' }} resizeMode="contain" />
                          <View style={{ position: 'absolute', bottom: 8, right: 8, backgroundColor: 'rgba(0,0,0,0.6)', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, flexDirection: 'row', alignItems: 'center' }}>
                            <Ionicons name="expand-outline" size={14} color="#FFFFFF" style={{ marginRight: 4 }} accessible={false} importantForAccessibility="no-hide-descendants" />
                            <Text style={{ fontSize: 11, color: '#FFFFFF', fontWeight: '600' }}>Tap to expand</Text>
                          </View>
                        </TouchableOpacity>
                        {!currentItem.isDefault && (
                          <IconButton
                            accessibilityLabel={`Delete custom tutorial slide ${currentItem.title}`}
                            iconName="trash-outline"
                            iconSize={16}
                            iconColor="#FFFFFF"
                            style={{ position: 'absolute', top: 8, right: 8, backgroundColor: '#D32F2F', padding: 8, borderRadius: 20 }}
                            onPress={() => handleDeleteCustomTutorial(currentItem.id)}
                          />
                        )}
                      </View>
                    ) : (
                      <View style={{ width: '100%', height: 160, borderRadius: 12, backgroundColor: (currentItem.color || colors.primary) + '15', justifyContent: 'center', alignItems: 'center', marginBottom: 14 }}>
                        <Ionicons name={(currentItem.icon as any) || 'book-outline'} size={64} color={currentItem.color || colors.primary} />
                      </View>
                    )}

                    <HeadingText level={3} style={{ fontSize: 18, fontWeight: 'bold', color: colors.textPrimary, textAlign: 'center', marginBottom: 8 }}>
                      {currentItem.title}
                    </HeadingText>

                    <Text style={{ fontSize: 13.5, color: colors.textSecondary, textAlign: 'center', lineHeight: 20, paddingHorizontal: 8 }}>
                      {currentItem.description}
                    </Text>
                  </View>
                );
              })()}
            </ScrollView>

            {/* Slide Dots Indicator */}
            <View
              accessibilityRole="tablist"
              accessibilityLabel="Tutorial steps"
              style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginVertical: 12, gap: 6 }}
            >
              {combinedTutorials.map((slide, idx) => {
                const isSelected = activeTutorialIndex === idx;
                return (
                  <TouchableOpacity
                    key={slide.id || idx}
                    accessible={true}
                    accessibilityRole="tab"
                    accessibilityLabel={`Step ${idx + 1} of ${combinedTutorials.length}: ${slide.title}`}
                    accessibilityState={{ selected: isSelected }}
                    onPress={() => setActiveTutorialIndex(idx)}
                    style={{
                      width: isSelected ? 20 : 8,
                      height: 8,
                      borderRadius: 4,
                      backgroundColor: isSelected ? colors.primary : colors.textSecondary + '40',
                    }}
                  />
                );
              })}
            </View>

            {/* Navigation Controls */}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', width: '100%', gap: 10 }}>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Previous tutorial step"
                accessibilityState={{ disabled: activeTutorialIndex === 0 }}
                disabled={activeTutorialIndex === 0}
                style={{
                  flex: 1,
                  paddingVertical: 12,
                  borderRadius: 12,
                  backgroundColor: activeTutorialIndex === 0 ? colors.inputBg : colors.surface,
                  borderWidth: 1,
                  borderColor: colors.border,
                  alignItems: 'center',
                  opacity: activeTutorialIndex === 0 ? 0.4 : 1,
                  flexDirection: 'row',
                  justifyContent: 'center',
                }}
                onPress={() => setActiveTutorialIndex(prev => Math.max(0, prev - 1))}
              >
                <Ionicons name="chevron-back" size={16} color={colors.textPrimary} style={{ marginRight: 4 }} accessible={false} importantForAccessibility="no-hide-descendants" />
                <Text style={{ fontWeight: '700', color: colors.textPrimary }}>Previous</Text>
              </TouchableOpacity>

              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={activeTutorialIndex < combinedTutorials.length - 1 ? 'Next tutorial step' : 'Finish tutorial'}
                style={{
                  flex: 1,
                  paddingVertical: 12,
                  borderRadius: 12,
                  backgroundColor: colors.primary,
                  alignItems: 'center',
                  flexDirection: 'row',
                  justifyContent: 'center',
                }}
                onPress={() => {
                  if (activeTutorialIndex < combinedTutorials.length - 1) {
                    setActiveTutorialIndex(prev => prev + 1);
                  } else {
                    onClose();
                  }
                }}
              >
                <Text style={{ fontWeight: '700', color: '#FFFFFF' }}>
                  {activeTutorialIndex < combinedTutorials.length - 1 ? 'Next' : 'Done'}
                </Text>
                {activeTutorialIndex < combinedTutorials.length - 1 && (
                  <Ionicons name="chevron-forward" size={16} color="#FFFFFF" style={{ marginLeft: 4 }} accessible={false} importantForAccessibility="no-hide-descendants" />
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </AccessibleModal>

      {/* Full Screen Image Viewer Modal */}
      <AccessibleModal
        animationType="fade"
        transparent={true}
        visible={Boolean(fullScreenImageSource)}
        onRequestClose={() => setFullScreenImageSource(null)}
        title="Full Screen Image Preview"
      >
        <View style={{ flex: 1, backgroundColor: '#000000', justifyContent: 'center', alignItems: 'center' }}>
          <AccessibleModalHeading visuallyHidden>Full Screen Image Preview</AccessibleModalHeading>
          <IconButton
            accessibilityLabel="Close full screen image"
            iconName="close"
            iconSize={26}
            iconColor="#FFFFFF"
            style={{ position: 'absolute', top: 50, right: 20, zIndex: 10, backgroundColor: 'rgba(255,255,255,0.3)', padding: 10, borderRadius: 20 }}
            onPress={() => setFullScreenImageSource(null)}
          />
          {fullScreenImageSource && (
            <Image source={fullScreenImageSource} style={{ width: '100%', height: '90%' }} resizeMode="contain" />
          )}
        </View>
      </AccessibleModal>
    </>
  );
}

const themedStyles = createThemedStyles((colors) =>
  StyleSheet.create({
    modalOverlay: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.6)',
      justifyContent: 'flex-end',
    },
    modalContent: {
      backgroundColor: colors.surface,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      padding: 20,
      alignItems: 'center',
    },
    modalHeaderRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      width: '100%',
      marginBottom: 12,
    },
    modalTitle: {
      fontSize: 18,
      fontWeight: 'bold',
      color: colors.textPrimary,
    },
  }));
