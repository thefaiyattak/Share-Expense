import { GestureHandlerRootView } from 'react-native-gesture-handler';
import React, { useEffect, useMemo, useState } from 'react';
import { View, ActivityIndicator, StyleSheet, LogBox, Animated, Text, Alert, TouchableOpacity } from 'react-native';

LogBox.ignoreLogs([
  'InteractionManager has been deprecated',
]);
import { NavigationContainer, DefaultTheme } from '@react-navigation/native';
import { createStackNavigator } from '@react-navigation/stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Platform } from 'react-native';
import { StatusBar } from 'expo-status-bar';

let SplashScreen: any = null;
try {
  SplashScreen = require('expo-splash-screen');
  SplashScreen.preventAutoHideAsync().catch(() => {});
} catch (e) {}

import { authService } from './src/services/authService';
import { AppUser } from './src/models/types';
import { expenseService } from './src/services/expenseService';
import { notificationService } from './src/services/notificationService';
import { useShallow } from 'zustand/react/shallow';
import { useStore } from './src/store/useStore';
import { createThemedStyles, getThemeColors } from './src/utils/theme';
import { getLiveExpensesWindowStart } from './src/utils/expenseRange';

import CustomToast from './src/components/CustomToast';
import AccessibleModal, { AccessibleModalHeading } from './src/components/AccessibleModal';
import { AccessibleImage } from './src/components/AccessibleImage';

// Import Screens
import LoginScreen from './src/screens/auth/LoginScreen';
import DashboardTab from './src/screens/home/DashboardTab';
import ExpensesScreen from './src/screens/expenses/ExpensesScreen';
import StatisticsScreen from './src/screens/statistics/StatisticsScreen';
import SettingsScreen from './src/screens/settings/SettingsScreen';
import AddExpenseScreen from './src/screens/data_entry/AddExpenseScreen';
import UserDetailScreen from './src/screens/expenses/UserDetailScreen';
import MoneyCircleScreen from './src/screens/home/MoneyCircleScreen';

const Stack = createStackNavigator();
const Tab = createBottomTabNavigator();

function TabNavigator() {
  const darkMode = useStore((s) => s.darkMode);
  const colors = getThemeColors(darkMode);
  const insets = useSafeAreaInsets();

  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarIcon: ({ color, size }) => {
          let iconName: any = 'home';
          if (route.name === 'Dashboard') {
            iconName = 'home-outline';
          } else if (route.name === 'Expenses') {
            iconName = 'card-outline';
          } else if (route.name === 'Stats') {
            iconName = 'stats-chart-outline';
          } else if (route.name === 'Settings') {
            iconName = 'settings-outline';
          }
          return <Ionicons name={iconName} size={size} color={color} />;
        },
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopWidth: 1,
          borderTopColor: colors.divider,
          minHeight: 58 + (insets.bottom > 0 ? insets.bottom : 8),
          paddingBottom: insets.bottom > 0 ? insets.bottom : 8,
          paddingTop: 8,
          paddingLeft: insets.left,
          paddingRight: insets.right,
        },
      })}
    >
      <Tab.Screen
        name="Dashboard"
        component={DashboardTab}
        options={{ title: 'Dashboard', tabBarAccessibilityLabel: 'Dashboard' }}
      />
      <Tab.Screen
        name="Expenses"
        component={ExpensesScreen}
        options={{ title: 'Expenses', tabBarAccessibilityLabel: 'Expenses' }}
      />
      <Tab.Screen
        name="Stats"
        component={StatisticsScreen}
        options={{ title: 'Statistics', tabBarAccessibilityLabel: 'Statistics' }}
      />
      <Tab.Screen
        name="Settings"
        component={SettingsScreen}
        options={{ title: 'Settings', tabBarAccessibilityLabel: 'Settings' }}
      />
    </Tab.Navigator>
  );
}

export default function App() {
  const { currentAppUser, darkMode } = useStore(
    useShallow((s) => ({
      currentAppUser: s.currentAppUser,
      darkMode: s.darkMode,
    }))
  );
  const {
    setCurrentAppUser,
    setLiveWindow,
    setLiveExpenses,
    clearExpenseState,
    setMembers,
    setAttendance,
    setUserTeams,
  } = useStore.getState();
  const [initializing, setInitializing] = useState(true);
  const [splashMounted, setSplashMounted] = useState(true);
  const splashOpacity = React.useRef(new Animated.Value(1)).current;

  const [globalAlertVisible, setGlobalAlertVisible] = useState(false);
  const [globalAlertTitle, setGlobalAlertTitle] = useState('');
  const [globalAlertMessage, setGlobalAlertMessage] = useState('');
  const [globalAlertButtons, setGlobalAlertButtons] = useState<any[]>([]);

  useEffect(() => {
    Alert.alert = (title: string, message?: string, buttons?: any[]) => {
      // If it's a simple notification message with 0 or 1 'OK' button, show custom 3s toast!
      if (!buttons || buttons.length <= 1) {
        const typeStr = (title || '').toLowerCase();
        let type: 'success' | 'error' | 'warning' | 'info' = 'info';
        if (typeStr.includes('success')) type = 'success';
        else if (typeStr.includes('error') || typeStr.includes('failed') || typeStr.includes('validation')) type = 'error';
        else if (typeStr.includes('warning')) type = 'warning';

        const toastMsg = message || title;
        useStore.getState().showToast(toastMsg, type, title);
        if (buttons && buttons[0]?.onPress) {
          buttons[0].onPress();
        }
        return;
      }

      setGlobalAlertTitle(title || '');
      setGlobalAlertMessage(message || '');
      let sortedButtons = [...buttons];
      const cancelIndex = sortedButtons.findIndex(b => b.style === 'cancel' || (b.text && b.text.toLowerCase() === 'cancel'));
      if (cancelIndex > -1) {
        const [cancelBtn] = sortedButtons.splice(cancelIndex, 1);
        sortedButtons.push(cancelBtn);
      }
      setGlobalAlertButtons(sortedButtons);
      setGlobalAlertVisible(true);
    };
  }, []);

  const colors = getThemeColors(darkMode);
  const styles = themedStyles(darkMode);

  const navigationTheme = useMemo(
    () => ({
      ...DefaultTheme,
      colors: {
        ...DefaultTheme.colors,
        background: colors.background,
        card: colors.surface,
        text: colors.textPrimary,
        border: colors.divider,
      },
    }),
    [colors]
  );

  // Auth State Listener: cache-first startup with background coalesced Firestore refresh
  useEffect(() => {
    let isMounted = true;
    let activeSessionToken = 0;

    const buildFallbackUser = (user: any): AppUser => ({
      id: user.uid,
      name: user.displayName || user.email?.split('@')[0] || 'User',
      email: user.email || '',
      phone: user.phoneNumber || '',
      role: 'user',
      teamId: '',
      walletBalance: 0.0,
      currency: 'PKR',
      createdAt: new Date(),
    });

    const unsub = authService.onAuthStateChanged(async (user) => {
      const sessionToken = ++activeSessionToken;
      const isStale = () => !isMounted || sessionToken !== activeSessionToken;

      if (!user) {
        if (!isStale()) {
          setCurrentAppUser(null);
          setUserTeams([]);
          clearExpenseState();
          setMembers([]);
          setInitializing(false);
        }
        return;
      }

      const runRemoteBootstrap = async (cachedUser: AppUser | null) => {
        try {
          if (user.emailVerified === true) {
            await authService.claimPendingInvites().catch(() => []);
          }
          const { appUser, teams } = await authService.bootstrapUserSession(
            user.uid,
            user.email || undefined
          );
          if (isStale()) return;

          if (appUser) {
            setCurrentAppUser(appUser);
          } else if (!cachedUser) {
            setCurrentAppUser(buildFallbackUser(user));
          }

          if (teams !== null) {
            setUserTeams(teams);
          }

          const resolvedUserId = appUser?.id || cachedUser?.id;
          if (resolvedUserId) {
            notificationService.registerForPushNotificationsAsync(resolvedUserId).catch(() => {});
          }
        } catch (e) {
          if (isStale()) return;
          // Preserve cached user state on offline/network failures; only set fallback when uncached
          if (!cachedUser) {
            setCurrentAppUser(buildFallbackUser(user));
          }
        }
      };

      try {
        // 1. Read cached profile and cached team list in parallel
        const [cachedUser, cachedTeams] = await Promise.all([
          authService.getCachedAppUser(user.uid),
          user.uid ? authService.getCachedUserTeams(user.uid) : Promise.resolve(null),
        ]);
        if (isStale()) return;

        if (cachedUser) {
          // 2a. Cache hit: hydrate state and unblock splash screen immediately, then refresh in background
          setCurrentAppUser(cachedUser);
          if (cachedTeams) {
            setUserTeams(cachedTeams);
          }
          setInitializing(false);
          void runRemoteBootstrap(cachedUser);
          return;
        }

        // 2b. Cache miss: wait for the single coalesced remote bootstrap before dismissing splash
        await runRemoteBootstrap(null);
      } catch (e) {
        if (!isStale()) {
          setCurrentAppUser(buildFallbackUser(user));
        }
      } finally {
        if (!isStale()) {
          setInitializing(false);
        }
      }
    });

    return () => {
      isMounted = false;
      activeSessionToken++;
      unsub();
    };
  }, []);

  // Smoothly fade out splash screen once session initialization finishes
  useEffect(() => {
    if (!initializing) {
      if (SplashScreen?.hideAsync) {
        SplashScreen.hideAsync().catch(() => {});
      }
      Animated.timing(splashOpacity, {
        toValue: 0,
        duration: 280,
        useNativeDriver: true,
      }).start(() => {
        setSplashMounted(false);
      });
    }
  }, [initializing]);

  const currentUserId = currentAppUser?.id;
  const currentTeamId = currentAppUser?.teamId;

  // Real-time Database Listeners when logged in (keyed by id and teamId to prevent restarts on profile/wallet edits)
  useEffect(() => {
    if (!currentUserId) return;

    const teamIdToListen = currentTeamId || `personal_${currentUserId.split('_')[0]}`;
    const liveWindowStart = getLiveExpensesWindowStart();
    setLiveWindow(teamIdToListen, liveWindowStart);

    // 1. Single active real-time listener for Team Expenses bounded to rolling recent window
    const unsubExpenses = expenseService.getTeamExpenses(
      teamIdToListen,
      (data) => {
        setLiveExpenses(teamIdToListen, liveWindowStart, data);
      },
      { startDate: liveWindowStart }
    );

    // 2. Listen for Team Members
    let unsubMembers = () => {};
    if (currentTeamId) {
      unsubMembers = authService.getTeamMembers(currentTeamId, (data) => {
        setMembers(data);
      });
    }

    return () => {
      unsubExpenses();
      unsubMembers();
    };
  }, [currentUserId, currentTeamId]);

  // Keep personal-mode single-member list updated without re-subscribing getTeamExpenses
  useEffect(() => {
    if (currentAppUser && !currentAppUser.teamId) {
      setMembers([currentAppUser]);
    }
  }, [currentAppUser]);

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.surface }}>
      <SafeAreaProvider>
        <StatusBar style={darkMode ? 'light' : 'dark'} />
        <CustomToast />
        {!initializing && (
          <NavigationContainer
            theme={navigationTheme}
            documentTitle={{
              formatter: (options, route) => {
                const title = options?.title ?? route?.name;
                return title ? `Share Expense - ${title}` : 'Share Expense';
              },
            }}
          >
            <Stack.Navigator 
              screenOptions={{ 
                headerShown: false,
                cardStyleInterpolator: ({ current, layouts }) => ({
                  cardStyle: {
                    transform: [
                      {
                        translateX: current.progress.interpolate({
                          inputRange: [0, 1],
                          outputRange: [layouts.screen.width, 0],
                        }),
                      },
                    ],
                    opacity: current.progress.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0.5, 1],
                    }),
                  },
                }),
              }}
            >
              {currentAppUser ? (
                <>
                  <Stack.Screen name="MainTabs" component={TabNavigator} options={{ title: 'Dashboard' }} />
                  <Stack.Screen name="AddExpense" component={AddExpenseScreen} options={{ title: 'Add Expense' }} />
                  <Stack.Screen name="UserDetail" component={UserDetailScreen} options={{ title: 'User Details' }} />
                  <Stack.Screen name="MoneyCircle" component={MoneyCircleScreen} options={{ title: 'Money Circle' }} />
                </>
              ) : (
                <Stack.Screen name="Login" component={LoginScreen} options={{ title: 'Sign In' }} />
              )}
            </Stack.Navigator>
          </NavigationContainer>
        )}

        {/* Animated Splash Screen Overlay (prevents root component unmount flicker) */}
        {(initializing || splashMounted) && (
          <Animated.View 
            style={[
              styles.loadingContainer, 
              StyleSheet.absoluteFill,
              { 
                zIndex: 99999,
                elevation: 99999,
                opacity: splashOpacity,
                backgroundColor: colors.surface
              }
            ]}
            pointerEvents={initializing ? 'auto' : 'none'}
            accessibilityElementsHidden={!initializing}
            importantForAccessibility={initializing ? 'yes' : 'no-hide-descendants'}
          >
            <View style={{ width: 140, height: 140, backgroundColor: '#FFFFFF', borderRadius: 28, justifyContent: 'center', alignItems: 'center', shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.1, shadowRadius: 10, elevation: 4 }}>
              <AccessibleImage
                source={require('./assets/icon.png')}
                decorative={true}
                style={{
                  width: 120,
                  height: 120,
                  borderRadius: 24,
                  backgroundColor: '#FFFFFF',
                }}
              />
            </View>
            <Text style={{
              marginTop: 24,
              fontSize: 22,
              fontWeight: 'bold',
              color: colors.primary,
            }}>
              Share Expense
            </Text>
            <Text style={{
              marginTop: 6,
              fontSize: 12,
              fontWeight: '500',
              color: colors.textSecondary,
              textAlign: 'center',
            }}>
              Developed by DigitalAppsStudio
            </Text>
          </Animated.View>
        )}

        {/* Global Modern Alert Modal */}
        <AccessibleModal
          animationType="fade"
          transparent={true}
          visible={globalAlertVisible}
          onRequestClose={() => setGlobalAlertVisible(false)}
          title={globalAlertTitle || 'Alert'}
        >
          <View style={styles.modalOverlayCentered}>
            <View style={{ 
              backgroundColor: colors.surface, 
              borderRadius: 24, 
              padding: 22, 
              width: '82%', 
              maxWidth: 330,
              alignItems: 'center',
              borderWidth: 1,
              borderColor: colors.divider,
              shadowColor: '#000',
              shadowOffset: { width: 0, height: 8 },
              shadowOpacity: 0.18,
              shadowRadius: 16,
              elevation: 8
            }}>
              <View style={{
                width: 52,
                height: 52,
                borderRadius: 16,
                backgroundColor: colors.primary + '15',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: 12,
                borderWidth: 1,
                borderColor: colors.primary + '30'
              }}>
                <Ionicons name="information-circle" size={28} color={colors.primary} accessible={false} importantForAccessibility="no-hide-descendants" />
              </View>

              <AccessibleModalHeading style={{ fontSize: 17, fontWeight: '700', color: colors.textPrimary, marginBottom: !!globalAlertMessage ? 6 : 18, textAlign: 'center' }}>
                {globalAlertTitle}
              </AccessibleModalHeading>

              {!!globalAlertMessage && (
                <Text style={{ fontSize: 13, color: colors.textSecondary, textAlign: 'center', lineHeight: 18, marginBottom: 20 }}>
                  {globalAlertMessage}
                </Text>
              )}

              <View style={{ width: '100%', gap: 8 }}>
                {globalAlertButtons.map((btn, index) => {
                  const isDestructive = btn.style === 'destructive';
                  const isCancel = btn.style === 'cancel' || (btn.text && btn.text.toLowerCase() === 'cancel');

                  let btnBg = colors.primary;
                  let textColor = colors.onPrimary;

                  if (isDestructive) {
                    btnBg = colors.error;
                    textColor = colors.onError;
                  } else if (isCancel) {
                    btnBg = colors.background;
                    textColor = colors.textSecondary;
                  }

                  return (
                    <TouchableOpacity 
                      key={index}
                      accessibilityRole="button"
                      accessibilityLabel={btn.text || 'OK'}
                      style={{ 
                        backgroundColor: btnBg, 
                        paddingVertical: 12, 
                        borderRadius: 12, 
                        width: '100%', 
                        alignItems: 'center',
                        borderWidth: isCancel ? 1 : 0,
                        borderColor: colors.borderStrong
                      }}
                      onPress={() => {
                        setGlobalAlertVisible(false);
                        if (btn.onPress) {
                          setTimeout(() => btn.onPress(), 100);
                        }
                      }}
                    >
                      <Text style={{ 
                        color: textColor, 
                        fontWeight: '700', 
                        fontSize: 14 
                      }}>
                        {btn.text}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          </View>
        </AccessibleModal>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const themedStyles = createThemedStyles((colors) => StyleSheet.create({
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.background,
  },
  modalOverlayCentered: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
}));
