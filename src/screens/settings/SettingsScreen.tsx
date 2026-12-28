import React, { useState, useEffect } from 'react';
import {
  StyleSheet,
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  Share,
  Platform,
  ActivityIndicator,
  RefreshControl,
  KeyboardAvoidingView,
  Keyboard
} from 'react-native';
import { AccessibleImage } from '../../components/AccessibleImage';
import { AccessibleAvatar } from '../../components/AccessibleAvatar';
import { GlobalLoader } from '../../components/GlobalLoader';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import { updateDoc, doc, deleteDoc } from 'firebase/firestore';
import { auth, db } from '../../services/firebase';
import { useShallow } from 'zustand/react/shallow';
import { useStore } from '../../store/useStore';
import { authService, ReauthOptions } from '../../services/authService';
import { notificationService } from '../../services/notificationService';
import { feedbackService, AUTO_DISMISS_PREF_KEY } from '../../services/feedbackService';
import { createThemedStyles, getThemeColors, MIN_TOUCH_TARGET, MIN_TARGET_GAP } from '../../utils/theme';
import { Ionicons } from '@expo/vector-icons';
import PaginationDots from '../../components/ui/PaginationDots';
import { AppUser, UserRole } from '../../models/types';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useKeyboardVisible } from '../../utils/useKeyboardVisible';
import { defaultTutorialsList } from '../../components/AppTutorialModal';
import AccessibleModal, { AccessibleModalCloseButton, AccessibleModalHeading } from '../../components/AccessibleModal';
import { IconButton, AccessibleSwitchRow } from '../../components/ui';
import HeadingText from '../../components/HeadingText';
import AccessibleFormField from '../../components/AccessibleFormField';
import FormErrorSummary from '../../components/FormErrorSummary';

const appStorage = (AsyncStorage as any)?.default || AsyncStorage;

export default function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const isKeyboardVisible = useKeyboardVisible();
  const modalBottomPadding = isKeyboardVisible ? 14 : Math.max(insets.bottom + 6, 18);
  const {
    currentAppUser,
    currency,
    darkMode,
    autoDismissNotices,
    activeTeamId,
    userTeams,
  } = useStore(
    useShallow((s) => ({
      currentAppUser: s.currentAppUser,
      currency: s.currency,
      darkMode: s.darkMode,
      autoDismissNotices: s.autoDismissNotices,
      activeTeamId: s.activeTeamId,
      userTeams: s.userTeams,
    }))
  );
  const { setCurrency, setDarkMode, setAutoDismissNotices, setCurrentAppUser, setUserTeams } = useStore.getState();

  const colors = getThemeColors(darkMode);
  const styles = themedStyles(darkMode);

  const [currencyModalVisible, setCurrencyModalVisible] = useState(false);
  const [createModalVisible, setCreateModalVisible] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const onRefresh = React.useCallback(() => {
    setRefreshing(true);
    setTimeout(() => setRefreshing(false), 1000);
  }, []);
  const [joinModalVisible, setJoinModalVisible] = useState(false);

  // Unified Groups modal state
  const [groupsModalVisible, setGroupsModalVisible] = useState(false);

  const [newGroupName, setNewGroupName] = useState('');
  const [inviteCodeInput, setInviteCodeInput] = useState('');
  const [createGroupError, setCreateGroupError] = useState('');
  const [joinGroupError, setJoinGroupError] = useState('');
  const [profileNameError, setProfileNameError] = useState('');
  const [profileFormError, setProfileFormError] = useState('');
  const [renameGroupError, setRenameGroupError] = useState('');
  const [addMemNameError, setAddMemNameError] = useState('');
  const [addMemEmailError, setAddMemEmailError] = useState('');
  const [groupEditorError, setGroupEditorError] = useState('');
  const [loading, setLoading] = useState(false);

  // Profile editing
  const [profileModalVisible, setProfileModalVisible] = useState(false);
  const [editName, setEditName] = useState(currentAppUser?.name || '');
  const [editPhone, setEditPhone] = useState((currentAppUser as any)?.phone || '');
  const [editBio, setEditBio] = useState((currentAppUser as any)?.bio || '');
  const [editAvatarColor, setEditAvatarColor] = useState((currentAppUser as any)?.avatarColor || colors.primary);
  const [profileImageUri, setProfileImageUri] = useState(currentAppUser?.profileImageUrl || '');
  const [aboutModalVisible, setAboutModalVisible] = useState(false);

  // Account Security state
  const [securityModalVisible, setSecurityModalVisible] = useState(false);
  const [currentPasswordInput, setCurrentPasswordInput] = useState('');
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [reauthModalVisible, setReauthModalVisible] = useState(false);
  const [reauthPasswordInput, setReauthPasswordInput] = useState('');
  const [pendingSensitiveAction, setPendingSensitiveAction] = useState<'deactivate' | 'delete' | null>(null);

  const hasPasswordSet = React.useMemo(() => {
    const providerData = auth.currentUser?.providerData;
    if (!Array.isArray(providerData)) return false;
    return providerData.some((provider: any) => provider?.providerId === 'password');
  }, [currentAppUser, securityModalVisible, reauthModalVisible]);

  // Tutorial State
  const [tutorialModalVisible, setTutorialModalVisible] = useState(false);
  const [activeTutorialIndex, setActiveTutorialIndex] = useState(0);
  const [customTutorials, setCustomTutorials] = useState<any[]>([]);
  const [addTutorialModalVisible, setAddTutorialModalVisible] = useState(false);
  const [newTutorialTitle, setNewTutorialTitle] = useState('');
  const [newTutorialDesc, setNewTutorialDesc] = useState('');
  const [newTutorialImageUri, setNewTutorialImageUri] = useState('');
  const [fullScreenImageSource, setFullScreenImageSource] = useState<any>(null);

  useEffect(() => {
    appStorage.getItem('custom_tutorial_slides').then((val: any) => {
      if (val) {
        try {
          setCustomTutorials(JSON.parse(val));
        } catch (e) {}
      }
    });
  }, []);

  const defaultTutorials = defaultTutorialsList;

  const combinedTutorials = React.useMemo(() => {
    return [...defaultTutorials, ...customTutorials];
  }, [defaultTutorials, customTutorials]);

  const handlePickTutorialImage = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      feedbackService.showError('Permission needed', 'Media library access is required to pick a tutorial image.', { type: 'warning' });
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.8,
    });
    if (!result.canceled && result.assets?.[0]?.uri) {
      setNewTutorialImageUri(result.assets[0].uri);
    }
  };

  const handleAddCustomTutorial = async () => {
    if (!newTutorialImageUri) {
      feedbackService.showError('Image Required', 'Please select a tutorial image from your gallery.');
      return;
    }
    const newSlide = {
      id: `custom_${Date.now()}`,
      title: newTutorialTitle.trim() || 'Tutorial Guide',
      description: newTutorialDesc.trim() || 'Custom tutorial image step.',
      imageUri: newTutorialImageUri,
      isDefault: false,
      createdAt: new Date().toISOString(),
    };

    const updated = [...customTutorials, newSlide];
    setCustomTutorials(updated);
    try {
      await appStorage.setItem('custom_tutorial_slides', JSON.stringify(updated));
    } catch (e) {
      console.error(e);
    }

    const newIndex = defaultTutorials.length + updated.length - 1;
    setNewTutorialTitle('');
    setNewTutorialDesc('');
    setNewTutorialImageUri('');
    setAddTutorialModalVisible(false);
    setActiveTutorialIndex(newIndex);
    feedbackService.showStatus('Success', 'Tutorial image added successfully!', { type: 'success' });
  };

  const handleDeleteCustomTutorial = (id: string) => {
    feedbackService.showDialog(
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



  const joinedDateLabel = React.useMemo(() => {
    if (!currentAppUser?.createdAt) return 'Recently';
    const d = typeof (currentAppUser.createdAt as any)?.toDate === 'function'
      ? (currentAppUser.createdAt as any).toDate()
      : new Date(currentAppUser.createdAt);
    if (isNaN(d.getTime())) return 'Recently';
    return d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
  }, [currentAppUser?.createdAt]);

  useEffect(() => {
    if (currentAppUser) {
      setEditName(currentAppUser.name);
      setProfileImageUri(currentAppUser.profileImageUrl || '');
      setEditPhone((currentAppUser as any).phone || '');
      setEditBio((currentAppUser as any).bio || '');
      setEditAvatarColor((currentAppUser as any).avatarColor || colors.primary);
    }
  }, [currentAppUser]);

  // Group settings
  const [selectedGroup, setSelectedGroup] = useState<any>(null);
  const [groupEditModalVisible, setGroupEditModalVisible] = useState(false);
  const [groupViewModalVisible, setGroupViewModalVisible] = useState(false);
  const [editGroupName, setEditGroupName] = useState('');
  const [groupMembers, setGroupMembers] = useState<any[]>([]);
  const [newMemName, setNewMemName] = useState('');
  const [newMemEmail, setNewMemEmail] = useState('');

  // Preferences & Notification Toggles
  const [notifModalVisible, setNotifModalVisible] = useState(false);
  const [notifSettings, setNotifSettings] = useState({
    masterEnabled: true,
    newExpense: true,
    editExpense: true,
    newMember: true,
    walletUpdates: true,
    adjustments: true,
    transfers: true,
    monthlyReports: true,
    moneyCircle: true,
  });

  useEffect(() => {
    appStorage.getItem('notif_settings').then((val: any) => {
      if (val) {
        try {
          const parsed = JSON.parse(val);
          setNotifSettings(prev => ({
            ...prev,
            ...parsed,
            moneyCircle: parsed.moneyCircle !== undefined ? parsed.moneyCircle : true,
          }));
        } catch (e) { }
      }
    });
  }, []);

  const updateNotifSetting = (key: keyof typeof notifSettings, val: boolean) => {
    const updated = { ...notifSettings, [key]: val };
    setNotifSettings(updated);
    appStorage.setItem('notif_settings', JSON.stringify(updated)).catch(console.error);
    appStorage.setItem('@app_notification_settings', JSON.stringify(updated)).catch(console.error);

    notificationService.syncNotificationSettings(updated).catch(() => {});
  };

  useEffect(() => {
    if (currentAppUser) {
      setEditName(currentAppUser.name);
      setProfileImageUri(currentAppUser.profileImageUrl || '');
    }
  }, [currentAppUser]);

  // Subscribe to clicked team's members
  useEffect(() => {
    if (!selectedGroup) {
      setGroupMembers([]);
      return;
    }
    const unsub = authService.getTeamMembers(selectedGroup.teamId, (data) => {
      setGroupMembers(data);
    });
    return unsub;
  }, [selectedGroup]);

  const initials = currentAppUser?.name
    ? currentAppUser.name.split(' ').map(n => n[0]).join('').toUpperCase().substring(0, 2)
    : 'U';

  const handleSignOut = () => {
    feedbackService.showDialog(
      'Sign Out',
      'Are you sure you want to sign out?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Sign Out',
          style: 'destructive',
          onPress: async () => {
            await authService.signOut();
            setCurrentAppUser(null);
            setUserTeams([]);
          }
        }
      ]
    );
  };

  const handleCopyTeamId = async (inviteToken?: string | null, isTeamAdmin: boolean = false) => {
    if (!inviteToken) {
      feedbackService.showError(
        'No Active Invite',
        isTeamAdmin
          ? 'No active invite code. Open Manage Group to generate a new invite code.'
          : 'No active invite code. Ask a group admin to generate one.'
      );
      return;
    }
    await Clipboard.setStringAsync(inviteToken);
    feedbackService.showStatus('Copied', 'Invite code copied to clipboard!', { type: 'success' });
  };

  const handleShareTeamId = (inviteToken?: string | null, isTeamAdmin: boolean = false) => {
    if (!inviteToken) {
      feedbackService.showError(
        'No Active Invite',
        isTeamAdmin
          ? 'No active invite code. Open Manage Group to generate a new invite code.'
          : 'No active invite code. Ask a group admin to generate one.'
      );
      return;
    }
    Share.share({
      message: `Join my group on Share Expense!\n\nInvite Code:\n${inviteToken}`,
    });
  };

  const handleRotateInviteCode = async (team: any) => {
    if (!team || (team.role || '').toLowerCase() !== 'admin') {
      feedbackService.showError('Access Denied', 'Only team admins can rotate invite codes.');
      return;
    }
    setLoading(true);
    try {
      const newInvite = await authService.rotateTeamInvite(team.teamId);
      const uid = currentAppUser?.authUid || authService.getCurrentUser()?.uid;
      if (uid) {
        const teams = await authService.getUserTeams(uid);
        setUserTeams(teams);
        const updatedTeam = teams.find(t => t.teamId === team.teamId);
        if (updatedTeam && selectedGroup?.teamId === team.teamId) {
          setSelectedGroup(updatedTeam);
        }
      } else if (selectedGroup?.teamId === team.teamId) {
        setSelectedGroup({
          ...selectedGroup,
          inviteToken: newInvite.token,
          inviteExpiresAt: newInvite.expiresAt.toISOString(),
        });
      }
      feedbackService.showStatus('Invite Code Updated', 'A new invite code has been generated and any previous code has been revoked.', { type: 'success' });
    } catch (e: any) {
      feedbackService.showError('Error', e.message || 'Failed to rotate invite code');
    } finally {
      setLoading(false);
    }
  };

  const handleRevokeInviteCode = (team: any) => {
    if (!team || (team.role || '').toLowerCase() !== 'admin') {
      feedbackService.showError('Access Denied', 'Only team admins can revoke invite codes.');
      return;
    }
    feedbackService.showDialog(
      'Revoke Invite Code',
      'Revoking this invite code will immediately prevent anyone from joining with it until you generate a new one.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Revoke',
          style: 'destructive',
          onPress: async () => {
            setLoading(true);
            try {
              await authService.revokeTeamInvite(team.teamId);
              const uid = currentAppUser?.authUid || authService.getCurrentUser()?.uid;
              if (uid) {
                const teams = await authService.getUserTeams(uid);
                setUserTeams(teams);
                const updatedTeam = teams.find(t => t.teamId === team.teamId);
                if (updatedTeam && selectedGroup?.teamId === team.teamId) {
                  setSelectedGroup(updatedTeam);
                }
              } else if (selectedGroup?.teamId === team.teamId) {
                setSelectedGroup({
                  ...selectedGroup,
                  inviteToken: null,
                  inviteExpiresAt: null,
                });
              }
              feedbackService.showStatus('Invite Revoked', 'The active invite code has been revoked.', { type: 'success' });
            } catch (e: any) {
              feedbackService.showError('Error', e.message || 'Failed to revoke invite code');
            } finally {
              setLoading(false);
            }
          }
        }
      ]
    );
  };

  const selectCurrency = (symbol: string) => {
    setCurrency(symbol);
    setCurrencyModalVisible(false);
    feedbackService.showStatus('Currency Updated', `Default currency set to: ${symbol}`, { type: 'success' });
  };

  const handleSwitchGroup = async (team: any) => {
    if (team.teamId === activeTeamId) {
      setGroupsModalVisible(false);
      return;
    }
    setGroupsModalVisible(false);
    setLoading(true);
    try {
      const switchedUser = await authService.switchActiveTeam(team.userDocId);
      setCurrentAppUser(switchedUser);
      feedbackService.showStatus('Group Switched', `Active group set to: ${team.teamName}`, { type: 'success' });
    } catch (e: any) {
      feedbackService.showError('Error', e.message || 'Failed to switch group');
    } finally {
      setLoading(false);
    }
  };

  const handleCreateGroup = async () => {
    if (!newGroupName.trim()) {
      setCreateGroupError('Please enter a group name.');
      return;
    }
    setCreateGroupError('');
    setLoading(true);
    try {
      const teamId = await authService.createTeam(newGroupName.trim());
      const uid = currentAppUser?.authUid || authService.getCurrentUser()?.uid;
      if (uid) {
        const teams = await authService.getUserTeams(uid);
        setUserTeams(teams);

        const newTeam = teams.find(t => t.teamId === teamId);
        if (newTeam) {
          const switchedUser = await authService.switchActiveTeam(newTeam.userDocId);
          setCurrentAppUser(switchedUser);
        }
      }
      setNewGroupName('');
      setCreateGroupError('');
      setCreateModalVisible(false);
      feedbackService.showStatus('Success', 'Group created successfully!', { type: 'success' });
    } catch (e: any) {
      setCreateGroupError(e.message || 'Failed to create group');
    } finally {
      setLoading(false);
    }
  };

  const handleJoinGroup = async () => {
    const cleanCode = authService.extractInviteCode(inviteCodeInput);
    if (!cleanCode) {
      setJoinGroupError('Please enter an invite code.');
      return;
    }
    setJoinGroupError('');
    setLoading(true);
    try {
      const joinedUser = await authService.joinTeam(cleanCode);
      const uid = currentAppUser?.authUid || authService.getCurrentUser()?.uid;
      if (uid) {
        const teams = await authService.getUserTeams(uid);
        setUserTeams(teams);

        const newTeam = teams.find(t => t.teamId === joinedUser.teamId);
        if (newTeam) {
          const switchedUser = await authService.switchActiveTeam(newTeam.userDocId);
          setCurrentAppUser(switchedUser);
        }
      }
      setInviteCodeInput('');
      setJoinGroupError('');
      setJoinModalVisible(false);
      feedbackService.showStatus('Success', 'Joined group successfully!', { type: 'success' });
    } catch (e: any) {
      setJoinGroupError(e.message || 'Failed to join group');
    } finally {
      setLoading(false);
    }
  };

  // Profile settings handlers
  const handlePickProfileImage = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      feedbackService.showError('Permission needed', 'Media library access is required to choose a profile image.', { type: 'warning' });
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.8,
    });
    if (!result.canceled && result.assets?.[0]?.uri) {
      const uri = result.assets[0].uri;
      setProfileImageUri(uri);
      if (!currentAppUser) return;
      setLoading(true);
      try {
        const url = await authService.uploadProfileImage(currentAppUser.id, uri);
        setCurrentAppUser({
          ...currentAppUser,
          profileImageUrl: url
        });
        feedbackService.showStatus('Success', 'Profile image updated!', { type: 'success' });
      } catch (e: any) {
        feedbackService.showError('Error', e.message || 'Failed to upload profile image');
      } finally {
        setLoading(false);
      }
    }
  };

  const handleRemoveProfileImage = async () => {
    if (!currentAppUser) return;
    setLoading(true);
    try {
      await authService.updateProfile(currentAppUser.id, {
        profileImageUrl: ''
      });
      setProfileImageUri('');
      setCurrentAppUser({
        ...currentAppUser,
        profileImageUrl: ''
      });
      feedbackService.showStatus('Success', 'Profile picture removed.', { type: 'success' });
    } catch (e: any) {
      feedbackService.showError('Error', e.message || 'Failed to remove image');
    } finally {
      setLoading(false);
    }
  };

  const handleProfileImageOptions = () => {
    if (!profileImageUri) {
      handlePickProfileImage();
      return;
    }

    feedbackService.showDialog(
      'Profile Picture',
      'Choose an action:',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Choose New Picture', onPress: handlePickProfileImage },
        {
          text: 'Remove Picture',
          style: 'destructive',
          onPress: handleRemoveProfileImage
        }
      ]
    );
  };

  const handleSaveProfile = async () => {
    setProfileFormError('');
    if (!editName.trim()) {
      setProfileNameError('Name cannot be empty.');
      return;
    }
    setProfileNameError('');
    if (!currentAppUser) return;
    setLoading(true);
    try {
      await authService.updateProfile(currentAppUser.id, {
        name: editName.trim(),
        phone: editPhone.trim(),
        bio: editBio.trim(),
        avatarColor: editAvatarColor,
      });
      setCurrentAppUser({
        ...currentAppUser,
        name: editName.trim(),
        phone: editPhone.trim(),
        bio: editBio.trim(),
        avatarColor: editAvatarColor,
      } as any);
      setProfileModalVisible(false);
      feedbackService.showStatus('Success', 'Profile updated successfully!', { type: 'success' });
    } catch (e: any) {
      setProfileFormError(e.message || 'Failed to update profile');
    } finally {
      setLoading(false);
    }
  };

  const handleSendPasswordReset = async () => {
    if (!currentAppUser?.email) return;
    setLoading(true);
    try {
      await authService.sendPasswordReset(currentAppUser.email);
      feedbackService.showStatus('Password Reset Email Sent', `We sent a security password confirmation link to ${currentAppUser.email}. Please check your inbox to proceed.`, { type: 'success' });
    } catch (e: any) {
      feedbackService.showError('Error', e.message || 'Failed to send password reset email');
    } finally {
      setLoading(false);
    }
  };

  const obtainGoogleReauthToken = async (): Promise<string> => {
    try {
      const gsignin = require('@react-native-google-signin/google-signin');
      if (!gsignin?.GoogleSignin) {
        throw new Error('Google Sign-In is unavailable on this device.');
      }
      const res = await gsignin.GoogleSignin.signIn();
      const idToken = res?.data?.idToken || res?.idToken;
      if (!idToken) {
        throw new Error('Could not obtain a fresh Google authentication token.');
      }
      return idToken;
    } catch (err: any) {
      throw new Error(err?.message || 'Google re-authentication failed. Please sign out and sign back in.');
    }
  };

  const handleConfirmReauthAction = async () => {
    if (!currentAppUser || !pendingSensitiveAction) return;

    let reauthOptions: ReauthOptions;
    if (hasPasswordSet) {
      if (!reauthPasswordInput.trim()) {
        feedbackService.showError('Re-authentication Required', 'Please enter your current password to continue.');
        return;
      }
      reauthOptions = { currentPassword: reauthPasswordInput };
    } else {
      try {
        setLoading(true);
        const googleIdToken = await obtainGoogleReauthToken();
        reauthOptions = { googleIdToken };
      } catch (e: any) {
        setLoading(false);
        feedbackService.showError('Re-authentication Failed', e.message || 'Please re-authenticate and try again.');
        return;
      }
    }

    const action = pendingSensitiveAction;
    setReauthModalVisible(false);
    setReauthPasswordInput('');
    setPendingSensitiveAction(null);
    setLoading(true);
    try {
      if (action === 'deactivate') {
        await authService.deactivateAccount(currentAppUser.id, reauthOptions);
      } else {
        await authService.deleteAccount(currentAppUser.id, reauthOptions);
      }
      setCurrentAppUser(null);
      setUserTeams([]);
    } catch (e: any) {
      feedbackService.showError(
        'Error',
        e.message || (action === 'deactivate' ? 'Failed to deactivate account' : 'Failed to delete account')
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSecurityPasswordSubmit = async () => {
    if (!newPasswordInput.trim() || newPasswordInput.length < 6) {
      feedbackService.showError('Validation Error', 'New password must be at least 6 characters long.');
      return;
    }
    if (newPasswordInput !== confirmPasswordInput) {
      feedbackService.showError('Validation Error', 'New password and confirm password do not match.');
      return;
    }
    if (hasPasswordSet && !currentPasswordInput.trim()) {
      feedbackService.showError('Validation Error', 'Please enter your current password.');
      return;
    }
    if (!currentAppUser) return;

    setSecurityModalVisible(false);
    setLoading(true);
    try {
      if (hasPasswordSet) {
        await authService.changeUserPassword(currentPasswordInput, newPasswordInput, currentAppUser.id);
        feedbackService.showStatus('Password Updated', 'Your password has been successfully updated! A verification email has been sent to your inbox to confirm the change.', { type: 'success' });
      } else {
        const googleIdToken = await obtainGoogleReauthToken();
        await authService.setUserPassword(newPasswordInput, currentAppUser.id, { googleIdToken });
        setCurrentAppUser({ ...currentAppUser, hasPasswordSet: true });
        feedbackService.showStatus('Password Set', 'Your account password has been set successfully! A verification email has been sent to your inbox.', { type: 'success' });
      }
      setCurrentPasswordInput('');
      setNewPasswordInput('');
      setConfirmPasswordInput('');
    } catch (e: any) {
      feedbackService.showError('Security Error', e.message || 'Failed to update password. Please check your current password.');
    } finally {
      setLoading(false);
    }
  };

  // Group editing handlers
  const handlePickGroupImage = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      feedbackService.showError('Permission needed', 'Media library access is required to choose a group image.', { type: 'warning' });
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.8,
    });
    if (!result.canceled && result.assets?.[0]?.uri) {
      const uri = result.assets[0].uri;
      setLoading(true);
      try {
        const url = await authService.uploadProfileImage(`group_${selectedGroup.teamId}`, uri);
        await updateDoc(doc(db, 'teams', selectedGroup.teamId), {
          groupImageUrl: url
        });

        setSelectedGroup({
          ...selectedGroup,
          groupImageUrl: url
        });

        // Reload user teams list
        const uid = currentAppUser?.authUid || authService.getCurrentUser()?.uid;
        if (uid) {
          const teams = await authService.getUserTeams(uid);
          setUserTeams(teams);
        }
        feedbackService.showStatus('Success', 'Group image updated successfully!', { type: 'success' });
      } catch (e: any) {
        feedbackService.showError('Error', e.message || 'Failed to update group image');
      } finally {
        setLoading(false);
      }
    }
  };

  const handleRemoveGroupImage = async () => {
    if (!selectedGroup) return;
    setLoading(true);
    try {
      await updateDoc(doc(db, 'teams', selectedGroup.teamId), {
        groupImageUrl: ''
      });
      setSelectedGroup({
        ...selectedGroup,
        groupImageUrl: ''
      });
      const uid = currentAppUser?.authUid || authService.getCurrentUser()?.uid;
      if (uid) {
        const teams = await authService.getUserTeams(uid);
        setUserTeams(teams);
      }
      feedbackService.showStatus('Success', 'Group image removed.', { type: 'success' });
    } catch (e: any) {
      feedbackService.showError('Error', e.message || 'Failed to remove group image');
    } finally {
      setLoading(false);
    }
  };

  const handleGroupImageOptions = () => {
    if (!selectedGroup?.groupImageUrl) {
      handlePickGroupImage();
      return;
    }

    feedbackService.showDialog(
      'Group Picture',
      'Choose an action:',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Choose New Picture', onPress: handlePickGroupImage },
        {
          text: 'Remove Picture',
          style: 'destructive',
          onPress: handleRemoveGroupImage
        }
      ]
    );
  };

  const handleRenameGroup = async () => {
    setGroupEditorError('');
    if (!editGroupName.trim()) {
      setRenameGroupError('Group name cannot be empty.');
      return;
    }
    setRenameGroupError('');
    setLoading(true);
    try {
      await updateDoc(doc(db, 'teams', selectedGroup.teamId), {
        name: editGroupName.trim()
      });
      const uid = currentAppUser?.authUid || authService.getCurrentUser()?.uid;
      if (uid) {
        const teams = await authService.getUserTeams(uid);
        setUserTeams(teams);
      }
      setSelectedGroup({
        ...selectedGroup,
        teamName: editGroupName.trim()
      });
      feedbackService.showStatus('Success', 'Group renamed successfully!', { type: 'success' });
    } catch (e: any) {
      setGroupEditorError(e.message || 'Failed to rename group');
    } finally {
      setLoading(false);
    }
  };

  const handleAddMemberToGroup = async () => {
    setGroupEditorError('');
    let hasErr = false;
    if (!newMemName.trim()) {
      setAddMemNameError('Member name is required.');
      hasErr = true;
    } else {
      setAddMemNameError('');
    }
    if (!newMemEmail.trim()) {
      setAddMemEmailError('Email address is required.');
      hasErr = true;
    } else if (!newMemEmail.includes('@')) {
      setAddMemEmailError('Enter a valid email address.');
      hasErr = true;
    } else {
      setAddMemEmailError('');
    }
    if (hasErr) return;

    setLoading(true);
    try {
      await authService.addMemberByEmail({
        email: newMemEmail.trim(),
        name: newMemName.trim(),
        teamId: selectedGroup.teamId
      });
      setNewMemName('');
      setNewMemEmail('');
      setAddMemNameError('');
      setAddMemEmailError('');
      feedbackService.showStatus('Success', 'Member added successfully!', { type: 'success' });
    } catch (e: any) {
      setAddMemEmailError(e.message || 'Failed to add member');
    } finally {
      setLoading(false);
    }
  };

  const handleToggleMemberRole = (member: AppUser) => {
    const isTargetAdmin = member.role === 'admin';
    const newRole: UserRole = isTargetAdmin ? 'user' : 'admin';
    const actionLabel = isTargetAdmin ? 'Demote to Member' : 'Promote to Admin';
    const confirmMessage = isTargetAdmin
      ? `Are you sure you want to demote ${member.name} to a regular Member? They will no longer have admin privileges.`
      : `Are you sure you want to promote ${member.name} to Admin? They will have full administrative permissions for this group.`;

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
              await authService.updateMemberRole(member.id, newRole);
              // If current user is toggled, update local state as well
              if (currentAppUser && currentAppUser.id === member.id) {
                setCurrentAppUser({ ...currentAppUser, role: newRole });
              }
              feedbackService.showStatus('Success', `${member.name} is now ${newRole === 'admin' ? 'an Admin' : 'a Member'}.`, { type: 'success' });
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

  const handleRemoveMemberFromGroup = async (memberDocId: string) => {
    feedbackService.showDialog(
      'Remove Member',
      'Are you sure you want to remove this member from the group?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            setLoading(true);
            try {
              await authService.removeMember(memberDocId, selectedGroup.teamId);
              feedbackService.showStatus('Success', 'Member removed.', { type: 'success' });
            } catch (e: any) {
              feedbackService.showError('Error', e.message || 'Failed to remove member');
            } finally {
              setLoading(false);
            }
          }
        }
      ]
    );
  };

  const handleDeleteGroup = () => {
    feedbackService.showDialog(
      'Delete Group',
      'Are you sure you want to permanently delete this group? All members will be removed and their workspaces cleared.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete permanently',
          style: 'destructive',
          onPress: async () => {
            setGroupEditModalVisible(false);
            setGroupsModalVisible(false);
            setLoading(true);
            try {
              // 1. Clear teamId references for all other members first
              //    (keep admin's own membership intact until after teams/{teamId} is deleted)
              for (const member of groupMembers) {
                if (currentAppUser && member.id === currentAppUser.id) continue;
                await updateDoc(doc(db, 'users', member.id), {
                  teamId: ''
                });
              }

              // 2. Delete the team document from Firestore
              await deleteDoc(doc(db, 'teams', selectedGroup.teamId));

              // 3. Switch current user locally if active group is deleted
              if (currentAppUser && currentAppUser.teamId === selectedGroup.teamId) {
                const updatedUser = { ...currentAppUser, teamId: '' };
                await updateDoc(doc(db, 'users', currentAppUser.id), {
                  teamId: ''
                });
                setCurrentAppUser(updatedUser);
              }

              // 4. Reload user teams
              const uid = currentAppUser?.authUid || authService.getCurrentUser()?.uid;
              if (uid) {
                const teams = await authService.getUserTeams(uid);
                setUserTeams(teams);
              }

              setSelectedGroup(null);
              feedbackService.showStatus('Deleted', 'Group has been successfully deleted.', { type: 'success' });
            } catch (e: any) {
              feedbackService.showError('Error', e.message || 'Failed to delete group');
            } finally {
              setLoading(false);
            }
          }
        }
      ]
    );
  };

  const closeGroupEditModal = () => {
    setGroupEditModalVisible(false);
    setSelectedGroup(null);
    setNewMemName('');
    setNewMemEmail('');
  };

  const handleCloseProfileModal = () => {
    const isNameChanged = editName.trim() !== (currentAppUser?.name || '').trim();
    const isPhoneChanged = editPhone.trim() !== ((currentAppUser as any)?.phone || '').trim();
    const isBioChanged = editBio.trim() !== ((currentAppUser as any)?.bio || '').trim();

    if (isNameChanged || isPhoneChanged || isBioChanged) {
      feedbackService.showDialog(
        'Unsaved Changes',
        'You have unsaved changes in your profile. What would you like to do?',
        [
          { text: 'Keep Editing', style: 'cancel' },
          {
            text: 'Discard',
            style: 'destructive',
            onPress: () => {
              if (currentAppUser) {
                setEditName(currentAppUser.name);
                setEditPhone((currentAppUser as any).phone || '');
                setEditBio((currentAppUser as any).bio || '');
              }
              setProfileModalVisible(false);
            }
          },
          {
            text: 'Save',
            onPress: () => handleSaveProfile()
          }
        ]
      );
    } else {
      setProfileModalVisible(false);
    }
  };

  const handleCloseSecurityModal = () => {
    if (currentPasswordInput.trim() || newPasswordInput.trim() || confirmPasswordInput.trim()) {
      feedbackService.showDialog(
        'Unsaved Changes',
        'You have unsaved changes in password fields. What would you like to do?',
        [
          { text: 'Keep Editing', style: 'cancel' },
          {
            text: 'Discard',
            style: 'destructive',
            onPress: () => {
              setCurrentPasswordInput('');
              setNewPasswordInput('');
              setConfirmPasswordInput('');
              setSecurityModalVisible(false);
            }
          },
          {
            text: 'Save',
            onPress: () => handleSecurityPasswordSubmit()
          }
        ]
      );
    } else {
      setSecurityModalVisible(false);
    }
  };

  const handleCloseCreateModal = () => {
    if (newGroupName.trim()) {
      feedbackService.showDialog(
        'Unsaved Changes',
        'You have entered a group name. What would you like to do?',
        [
          { text: 'Keep Editing', style: 'cancel' },
          {
            text: 'Discard',
            style: 'destructive',
            onPress: () => {
              setNewGroupName('');
              setCreateModalVisible(false);
            }
          },
          {
            text: 'Save / Create',
            onPress: () => handleCreateGroup()
          }
        ]
      );
    } else {
      setCreateModalVisible(false);
    }
  };

  const handleCloseJoinModal = () => {
    if (inviteCodeInput.trim()) {
      feedbackService.showDialog(
        'Unsaved Changes',
        'You have entered an invite code. What would you like to do?',
        [
          { text: 'Keep Editing', style: 'cancel' },
          {
            text: 'Discard',
            style: 'destructive',
            onPress: () => {
              setInviteCodeInput('');
              setJoinModalVisible(false);
            }
          },
          {
            text: 'Save / Join',
            onPress: () => handleJoinGroup()
          }
        ]
      );
    } else {
      setJoinModalVisible(false);
    }
  };

  const handleCloseGroupEditModal = () => {
    const originalName = selectedGroup?.teamName || '';
    const isNameChanged = editGroupName.trim() !== originalName.trim();
    const isNewMemberEntered = newMemName.trim() !== '' || newMemEmail.trim() !== '';

    if (isNameChanged || isNewMemberEntered) {
      feedbackService.showDialog(
        'Unsaved Changes',
        'You have unsaved changes. What would you like to do?',
        [
          { text: 'Keep Editing', style: 'cancel' },
          {
            text: 'Discard',
            style: 'destructive',
            onPress: closeGroupEditModal
          },
          {
            text: 'Save',
            onPress: () => {
              if (isNameChanged) handleRenameGroup();
              if (isNewMemberEntered) handleAddMemberToGroup();
              closeGroupEditModal();
            }
          }
        ]
      );
    } else {
      closeGroupEditModal();
    }
  };

  const renderItem = (icon: string, label: string, onPress: () => void, rightElement?: React.ReactNode) => {
    return (
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={label}
        style={styles.itemRow}
        onPress={onPress}
      >
        <Ionicons name={icon as any} size={20} color={colors.primary} accessible={false} importantForAccessibility="no-hide-descendants" />
        <Text style={styles.itemLabel}>{label}</Text>
        {rightElement ? rightElement : <Ionicons name="chevron-forward" size={18} color={colors.textTertiary} accessible={false} importantForAccessibility="no-hide-descendants" />}
      </TouchableOpacity>
    );
  };

  const activeTeamIdVal = currentAppUser?.teamId || activeTeamId;

  const activeGroup = React.useMemo(() => {
    if (!activeTeamIdVal || !userTeams) return null;
    return userTeams.find(t => t.teamId === activeTeamIdVal) || null;
  }, [userTeams, activeTeamIdVal]);

  const otherAdminGroups = React.useMemo(() => {
    if (!userTeams) return [];
    return userTeams.filter(t => (t.role || '').toLowerCase() === 'admin' && t.teamId !== activeTeamIdVal);
  }, [userTeams, activeTeamIdVal]);

  const otherMemberGroups = React.useMemo(() => {
    if (!userTeams) return [];
    return userTeams.filter(t => (t.role || '').toLowerCase() !== 'admin' && t.teamId !== activeTeamIdVal);
  }, [userTeams, activeTeamIdVal]);

  const displayCurrency = React.useMemo(() => {
    const map: Record<string, string> = {
      'Rs.': 'PKR',
      '$': 'USD',
      '€': 'EUR',
      '£': 'GBP',
      '₹': 'INR',
      '¥': 'JPY',
    };
    return map[currency] || currency || 'PKR';
  }, [currency]);

  const currenciesList = [
    { s: 'PKR', n: 'Pakistani Rupee (PKR)', flag: '🇵🇰' },
    { s: 'USD', n: 'US Dollar (USD)', flag: '🇺🇸' },
    { s: 'EUR', n: 'Euro (EUR)', flag: '🇪🇺' },
    { s: 'GBP', n: 'British Pound (GBP)', flag: '🇬🇧' },
    { s: 'INR', n: 'Indian Rupee (INR)', flag: '🇮🇳' },
    { s: 'JPY', n: 'Japanese Yen (JPY)', flag: '🇯🇵' },
  ];

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <GlobalLoader message="Updating..." visible={loading} />
      <ScrollView
        contentContainerStyle={styles.container}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[colors.primary]}
            tintColor={colors.primary}
            progressBackgroundColor={colors.surface}
          />
        }
      >
        <HeadingText level={1} style={styles.screenHeader}>Profile & Settings</HeadingText>

        {/* Profile & Account Hero Section */}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <HeadingText level={2} style={[styles.sectionHeaderLabel, { marginBottom: 0 }]}>Profile & Account</HeadingText>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Edit profile"
            style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: colors.primary + '18', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 }}
            onPress={() => setProfileModalVisible(true)}
          >
            <Ionicons name="create-outline" size={13} color={colors.primary} style={{ marginRight: 4 }} accessible={false} importantForAccessibility="no-hide-descendants" />
            <Text style={{ fontSize: 12, fontWeight: '600', color: colors.primary }}>Edit Profile</Text>
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={`Edit profile for ${currentAppUser?.name || 'User'}`}
          style={styles.profileHeroCard}
          onPress={() => setProfileModalVisible(true)}
          activeOpacity={0.9}
        >
          <View style={styles.profileHeroTopRow}>
            {/* Avatar Ring */}
            <View style={[styles.avatarRing, { borderColor: editAvatarColor || colors.primary }]}>
              {profileImageUri ? (
                <AccessibleAvatar source={{ uri: profileImageUri }} imageStyle={styles.avatarHeroImg} />
              ) : (
                <View style={[styles.avatarHeroPlaceholder, { backgroundColor: editAvatarColor || colors.primary }]}>
                  <Text style={styles.avatarHeroText}>{initials}</Text>
                </View>
              )}
              <View style={[styles.avatarCameraBadge, { backgroundColor: colors.primary }]}>
                <Ionicons name="camera" size={11} color="#FFFFFF" accessible={false} importantForAccessibility="no-hide-descendants" />
              </View>
            </View>

            {/* Main Info Box */}
            <View style={{ flex: 1, marginLeft: 14 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                <Text style={styles.profileHeroName}>{currentAppUser?.name || 'User'}</Text>
                <View style={[
                  styles.heroRolePill,
                  currentAppUser?.role === 'admin' ? styles.heroRolePillAdmin : styles.heroRolePillMember
                ]}>
                  <Text style={[
                    styles.heroRolePillText,
                    currentAppUser?.role === 'admin' ? styles.heroRolePillTextAdmin : styles.heroRolePillTextMember
                  ]}>
                    {currentAppUser?.role === 'admin' ? 'Admin' : 'Member'}
                  </Text>
                </View>
              </View>

              <Text style={styles.profileHeroEmail} numberOfLines={1}>
                {currentAppUser?.email || ''}
              </Text>

              {Boolean((currentAppUser as any)?.phone) && (
                <Text style={styles.profileHeroPhone} numberOfLines={1}>
                  <Ionicons name="call-outline" size={11} color={colors.textSecondary} /> {(currentAppUser as any).phone}
                </Text>
              )}
            </View>
          </View>

          {/* Bio / Tagline */}
          <Text style={styles.profileHeroBio} numberOfLines={2}>
            {(currentAppUser as any)?.bio || 'Tap to add bio & customize profile preferences.'}
          </Text>

          {/* Footer Metadata Badges */}
          <View style={styles.profileHeroFooter}>
            <View style={styles.heroMetaTag}>
              <Ionicons name="calendar-outline" size={11} color={colors.primary} style={{ marginRight: 4 }} accessible={false} importantForAccessibility="no-hide-descendants" />
              <Text style={styles.heroMetaTagText}>Joined {joinedDateLabel}</Text>
            </View>
          </View>
        </TouchableOpacity>

        {/* Groups Settings sub-menu */}
        <HeadingText level={2} style={styles.sectionHeaderLabel}>Groups Settings</HeadingText>
        <View style={styles.sectionContent}>
          {renderItem('people-outline', 'Groups', () => setGroupsModalVisible(true))}
        </View>

        {/* Preferences */}
        <HeadingText level={2} style={styles.sectionHeaderLabel}>Preferences</HeadingText>
        <View style={styles.sectionContent}>
          {renderItem('cash-outline', `Currency (${displayCurrency})`, () => setCurrencyModalVisible(true))}
          <AccessibleSwitchRow
            accessibilityLabel="Dark Mode"
            label="Dark Mode"
            value={darkMode}
            onValueChange={(val) => setDarkMode(val)}
            iconName="moon-outline"
            iconSize={20}
            iconColor={colors.primary}
            trackColor={{ false: '#EEEEEE', true: colors.primary }}
            style={styles.itemRow}
            labelStyle={styles.itemLabel}
          />
          <AccessibleSwitchRow
            accessibilityLabel="Auto-dismiss status notices"
            label="Auto-Dismiss Notices"
            value={autoDismissNotices}
            onValueChange={(val) => {
              setAutoDismissNotices(val);
              appStorage.setItem(AUTO_DISMISS_PREF_KEY, String(val)).catch(() => {});
            }}
            iconName="timer-outline"
            iconSize={20}
            iconColor={colors.primary}
            trackColor={{ false: '#EEEEEE', true: colors.primary }}
            style={styles.itemRow}
            labelStyle={styles.itemLabel}
          />
          {renderItem('notifications-outline', 'Notifications Settings', () => {
            setNotifModalVisible(true);
          })}
        </View>

        {/* Security */}
        <HeadingText level={2} style={styles.sectionHeaderLabel}>Security</HeadingText>
        <View style={styles.sectionContent}>
          {renderItem('lock-closed-outline', 'Forget / Change Password', () => {
            setSecurityModalVisible(true);
          })}
        </View>

        {/* Tutorial & Guide */}
        <HeadingText level={2} style={styles.sectionHeaderLabel}>Tutorial & Guide</HeadingText>
        <View style={styles.sectionContent}>
          {renderItem('book-outline', 'App Tutorial & Guides', () => {
            setActiveTutorialIndex(0);
            setTutorialModalVisible(true);
          })}
        </View>

        {/* About App */}
        <HeadingText level={2} style={styles.sectionHeaderLabel}>About</HeadingText>
        <View style={styles.sectionContent}>
          {renderItem('information-circle-outline', 'About app', () => {
            setAboutModalVisible(true);
          })}
        </View>

        {/* Account Management Action Buttons */}
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 14, width: '100%' }}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Sign out"
            style={[styles.accountActionBtn, { backgroundColor: '#D32F2F' }]}
            onPress={handleSignOut}
          >
            <Ionicons name="log-out-outline" size={16} color="#FFFFFF" accessible={false} importantForAccessibility="no-hide-descendants" />
            <Text style={styles.accountActionBtnText}>Sign out</Text>
          </TouchableOpacity>

          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Deactivate account"
            style={[styles.accountActionBtn, { backgroundColor: '#F57C00' }]}
            onPress={() => {
              feedbackService.showDialog(
                'Deactivate Account',
                'Are you sure you want to deactivate your account? It will pause your account until your next login, and your profile will be hidden from groups.',
                [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Deactivate',
                    style: 'destructive',
                    onPress: () => {
                      if (currentAppUser) {
                        setPendingSensitiveAction('deactivate');
                        setReauthPasswordInput('');
                        setReauthModalVisible(true);
                      }
                    }
                  }
                ]
              );
            }}
          >
            <Ionicons name="pause-circle-outline" size={16} color="#FFFFFF" accessible={false} importantForAccessibility="no-hide-descendants" />
            <Text style={styles.accountActionBtnText}>Deactivate</Text>
          </TouchableOpacity>

          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Delete account"
            style={[styles.accountActionBtn, { backgroundColor: '#C62828' }]}
            onPress={() => {
              feedbackService.showDialog(
                'Delete Account',
                'Are you sure you want to permanently delete your account? All your data will be permanently deleted after 30 days. Your expenses will remain visible to other group members with a countdown timer.',
                [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Delete Permanently',
                    style: 'destructive',
                    onPress: () => {
                      if (currentAppUser) {
                        setPendingSensitiveAction('delete');
                        setReauthPasswordInput('');
                        setReauthModalVisible(true);
                      }
                    }
                  }
                ]
              );
            }}
          >
            <Ionicons name="trash-outline" size={16} color="#FFFFFF" accessible={false} importantForAccessibility="no-hide-descendants" />
            <Text style={styles.accountActionBtnText}>Delete</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      {/* Unified Groups Modal */}
      <AccessibleModal
        animationType="slide"
        transparent={true}
        visible={groupsModalVisible}
        onRequestClose={() => setGroupsModalVisible(false)}
        title="Groups"
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { height: '80%', paddingBottom: modalBottomPadding }]}>
            <View style={styles.modalHeaderRow}>
              <AccessibleModalHeading style={styles.modalTitle}>Groups</AccessibleModalHeading>
              <IconButton
                iconName="close"
                iconSize={24}
                iconColor={colors.textPrimary}
                accessibilityLabel="Close groups dialog"
                onPress={() => setGroupsModalVisible(false)}
              />
            </View>

            <ScrollView style={{ width: '100%' }} contentContainerStyle={{ paddingBottom: 24 }}>
              {/* Action Buttons to Create / Join Group */}
              <View style={styles.actionsRow}>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Create group"
                  style={[styles.actionCard, { backgroundColor: darkMode ? '#152C3E' : '#E3F2FD' }]}
                  onPress={() => {
                    setGroupsModalVisible(false);
                    setCreateModalVisible(true);
                  }}
                >
                  <Ionicons name="add-circle" size={24} color={colors.primary} accessible={false} importantForAccessibility="no-hide-descendants" />
                  <Text style={[styles.actionCardText, { color: colors.primary }]}>Create Group</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Join group"
                  style={[styles.actionCard, { backgroundColor: colors.primaryLight }]}
                  onPress={() => {
                    setGroupsModalVisible(false);
                    setJoinModalVisible(true);
                  }}
                >
                  <Ionicons name="enter" size={24} color={colors.primary} accessible={false} importantForAccessibility="no-hide-descendants" />
                  <Text style={[styles.actionCardText, { color: colors.primary }]}>Join Group</Text>
                </TouchableOpacity>
              </View>

              {!activeGroup && otherAdminGroups.length === 0 && otherMemberGroups.length === 0 ? (
                <View style={styles.emptyGroupsBox}>
                  <Text style={styles.emptyGroupsText}>No groups found. Create or join one above!</Text>
                </View>
              ) : (
                <>
                  {/* Currently Active Group Section */}
                  {activeGroup && (
                    <View style={{ marginBottom: 14 }}>
                      <HeadingText level={3} style={[styles.sectionHeaderLabel, { fontSize: 11, letterSpacing: 0.8, color: colors.primary }]}>
                        CURRENTLY ACTIVE GROUP
                      </HeadingText>
                      {(() => {
                        const team = activeGroup;
                        const isAdmin = (team.role || '').toLowerCase() === 'admin';
                        return (
                          <View
                            key={team.teamId}
                            style={[styles.groupRow, styles.activeGroupRow]}
                          >
                            <TouchableOpacity
                              accessibilityRole="button"
                              accessibilityLabel={`${team.teamName}, ${isAdmin ? 'Admin' : 'Member'}, currently active group. Tap to ${isAdmin ? 'manage' : 'view'} group`}
                              style={styles.groupRowMain}
                              onPress={() => {
                                setGroupsModalVisible(false);
                                setSelectedGroup(team);
                                if (isAdmin) {
                                  setEditGroupName(team.teamName);
                                  setGroupEditModalVisible(true);
                                } else {
                                  setGroupViewModalVisible(true);
                                }
                              }}
                            >
                              {team.groupImageUrl ? (
                                <AccessibleAvatar source={{ uri: team.groupImageUrl }} imageStyle={styles.groupRowImg} />
                              ) : (
                                <View style={[styles.groupRowImgPlaceholder, { backgroundColor: colors.primary }]}>
                                  <Ionicons name="people" size={18} color="#FFFFFF" accessible={false} importantForAccessibility="no-hide-descendants" />
                                </View>
                              )}

                              <View style={styles.groupInfoCol}>
                                <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                                  <Text style={[styles.groupNameText, styles.activeGroupNameText]}>{team.teamName}</Text>
                                  <View style={[
                                    styles.groupRoleBadge,
                                    isAdmin ? styles.groupRoleBadgeAdmin : styles.groupRoleBadgeMember
                                  ]}>
                                    <Text style={[
                                      styles.groupRoleBadgeText,
                                      isAdmin ? styles.groupRoleBadgeTextAdmin : styles.groupRoleBadgeTextMember
                                    ]}>
                                      {isAdmin ? 'Admin' : 'Member'}
                                    </Text>
                                  </View>
                                </View>
                                <Text style={styles.inviteCodeLabel} numberOfLines={1} ellipsizeMode="middle">Invite Code: <Text style={styles.inviteCodeVal}>{team.inviteToken || 'No active invite'}</Text></Text>
                              </View>
                            </TouchableOpacity>

                            <View style={styles.groupActionsCol}>
                              <IconButton
                                iconName="copy-outline"
                                iconSize={16}
                                iconColor={colors.textSecondary}
                                accessibilityLabel={`Copy invite code for ${team.teamName}`}
                                onPress={() => handleCopyTeamId(team.inviteToken, isAdmin)}
                                style={styles.actionIconBtn}
                              />
                              <IconButton
                                iconName="share-social-outline"
                                iconSize={16}
                                iconColor={colors.textSecondary}
                                accessibilityLabel={`Share invite code for ${team.teamName}`}
                                onPress={() => handleShareTeamId(team.inviteToken, isAdmin)}
                                style={styles.actionIconBtn}
                              />
                              <IconButton
                                iconName="checkmark-circle"
                                iconSize={18}
                                iconColor={colors.primary}
                                accessibilityLabel={`${team.teamName} is currently active`}
                                accessibilityState={{ selected: true }}
                                onPress={() => handleSwitchGroup(team)}
                                style={[styles.switchActBtn, styles.switchActBtnActive]}
                              />
                            </View>
                          </View>
                        );
                      })()}
                    </View>
                  )}

                  {/* Admin Groups Category Section */}
                  {otherAdminGroups.length > 0 && (
                    <View style={{ marginBottom: 14 }}>
                      <HeadingText level={3} style={[styles.sectionHeaderLabel, { fontSize: 11, letterSpacing: 0.8 }]}>
                        ADMIN GROUPS ({otherAdminGroups.length})
                      </HeadingText>
                      {otherAdminGroups.map((team) => (
                        <View
                          key={team.teamId}
                          style={styles.groupRow}
                        >
                          <TouchableOpacity
                            accessibilityRole="button"
                            accessibilityLabel={`${team.teamName}, Admin. Tap to manage group`}
                            style={styles.groupRowMain}
                            onPress={() => {
                              setGroupsModalVisible(false);
                              setSelectedGroup(team);
                              setEditGroupName(team.teamName);
                              setGroupEditModalVisible(true);
                            }}
                          >
                            {team.groupImageUrl ? (
                              <AccessibleAvatar source={{ uri: team.groupImageUrl }} imageStyle={styles.groupRowImg} />
                            ) : (
                              <View style={[styles.groupRowImgPlaceholder, { backgroundColor: colors.primary }]}>
                                <Ionicons name="people" size={18} color="#FFFFFF" accessible={false} importantForAccessibility="no-hide-descendants" />
                              </View>
                            )}

                            <View style={styles.groupInfoCol}>
                              <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                                <Text style={styles.groupNameText}>{team.teamName}</Text>
                                <View style={[styles.groupRoleBadge, styles.groupRoleBadgeAdmin]}>
                                  <Text style={[styles.groupRoleBadgeText, styles.groupRoleBadgeTextAdmin]}>
                                    Admin
                                  </Text>
                                </View>
                              </View>
                              <Text style={styles.inviteCodeLabel} numberOfLines={1} ellipsizeMode="middle">Invite Code: <Text style={styles.inviteCodeVal}>{team.inviteToken || 'No active invite'}</Text></Text>
                            </View>
                          </TouchableOpacity>

                          <View style={styles.groupActionsCol}>
                            <IconButton
                              iconName="copy-outline"
                              iconSize={16}
                              iconColor={colors.textSecondary}
                              accessibilityLabel={`Copy invite code for ${team.teamName}`}
                              onPress={() => handleCopyTeamId(team.inviteToken, true)}
                              style={styles.actionIconBtn}
                            />
                            <IconButton
                              iconName="share-social-outline"
                              iconSize={16}
                              iconColor={colors.textSecondary}
                              accessibilityLabel={`Share invite code for ${team.teamName}`}
                              onPress={() => handleShareTeamId(team.inviteToken, true)}
                              style={styles.actionIconBtn}
                            />
                            <IconButton
                              iconName="swap-horizontal"
                              iconSize={18}
                              iconColor={colors.textSecondary}
                              accessibilityLabel={`Switch to ${team.teamName}`}
                              onPress={() => handleSwitchGroup(team)}
                              style={styles.switchActBtn}
                            />
                          </View>
                        </View>
                      ))}
                    </View>
                  )}

                  {/* Member Groups Category Section */}
                  {otherMemberGroups.length > 0 && (
                    <View style={{ marginBottom: 14 }}>
                      <HeadingText level={3} style={[styles.sectionHeaderLabel, { fontSize: 11, letterSpacing: 0.8 }]}>
                        MEMBER GROUPS ({otherMemberGroups.length})
                      </HeadingText>
                      {otherMemberGroups.map((team) => (
                        <View
                          key={team.teamId}
                          style={styles.groupRow}
                        >
                          <TouchableOpacity
                            accessibilityRole="button"
                            accessibilityLabel={`${team.teamName}, Member. Tap to view group`}
                            style={styles.groupRowMain}
                            onPress={() => {
                              setGroupsModalVisible(false);
                              setSelectedGroup(team);
                              setGroupViewModalVisible(true);
                            }}
                          >
                            {team.groupImageUrl ? (
                              <AccessibleAvatar source={{ uri: team.groupImageUrl }} imageStyle={styles.groupRowImg} />
                            ) : (
                              <View style={[styles.groupRowImgPlaceholder, { backgroundColor: colors.primary }]}>
                                <Ionicons name="people" size={18} color="#FFFFFF" accessible={false} importantForAccessibility="no-hide-descendants" />
                              </View>
                            )}

                            <View style={styles.groupInfoCol}>
                              <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                                <Text style={styles.groupNameText}>{team.teamName}</Text>
                                <View style={[styles.groupRoleBadge, styles.groupRoleBadgeMember]}>
                                  <Text style={[styles.groupRoleBadgeText, styles.groupRoleBadgeTextMember]}>
                                    Member
                                  </Text>
                                </View>
                              </View>
                              <Text style={styles.inviteCodeLabel} numberOfLines={1} ellipsizeMode="middle">Invite Code: <Text style={styles.inviteCodeVal}>{team.inviteToken || 'No active invite'}</Text></Text>
                            </View>
                          </TouchableOpacity>

                          <View style={styles.groupActionsCol}>
                            <IconButton
                              iconName="copy-outline"
                              iconSize={16}
                              iconColor={colors.textSecondary}
                              accessibilityLabel={`Copy invite code for ${team.teamName}`}
                              onPress={() => handleCopyTeamId(team.inviteToken, false)}
                              style={styles.actionIconBtn}
                            />
                            <IconButton
                              iconName="share-social-outline"
                              iconSize={16}
                              iconColor={colors.textSecondary}
                              accessibilityLabel={`Share invite code for ${team.teamName}`}
                              onPress={() => handleShareTeamId(team.inviteToken, false)}
                              style={styles.actionIconBtn}
                            />
                            <IconButton
                              iconName="swap-horizontal"
                              iconSize={18}
                              iconColor={colors.textSecondary}
                              accessibilityLabel={`Switch to ${team.teamName}`}
                              onPress={() => handleSwitchGroup(team)}
                              style={styles.switchActBtn}
                            />
                          </View>
                        </View>
                      ))}
                    </View>
                  )}
                </>
              )}
            </ScrollView>
          </View>
        </View>
      </AccessibleModal>

      {/* Profile Edit Modal */}
      <AccessibleModal
        animationType="slide"
        transparent={true}
        visible={profileModalVisible}
        onRequestClose={handleCloseProfileModal}
        title="Profile & Account Settings"
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={[styles.modalContent, { maxHeight: '90%', paddingBottom: modalBottomPadding }]}>
            <View style={styles.modalHeaderRow}>
              <AccessibleModalHeading style={styles.modalTitle}>Profile & Account Settings</AccessibleModalHeading>
              <IconButton
                iconName="close"
                iconSize={24}
                iconColor={colors.textPrimary}
                accessibilityLabel="Close profile settings"
                onPress={handleCloseProfileModal}
              />
            </View>

            <ScrollView style={{ width: '100%' }} contentContainerStyle={{ paddingBottom: 24 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              {/* Profile Image & Preset Colors */}
              <View style={styles.profileImagePickerContainer}>
                <AccessibleAvatar
                  onPress={handleProfileImageOptions}
                  containerStyle={styles.profileImageBtn}
                  uri={profileImageUri}
                  imageStyle={styles.profileModalImg}
                  accessibilityLabel={
                    profileImageUri ? 'Change profile picture' : 'Upload profile picture'
                  }
                  accessibilityHint="Opens options to choose or take a profile picture"
                  fallback={
                    <View style={[styles.profileModalPlaceholder, { backgroundColor: editAvatarColor || colors.primary }]}>
                      <Text style={{ fontSize: 26, fontWeight: 'bold', color: '#FFFFFF' }}>{initials}</Text>
                    </View>
                  }
                  badge={
                    <View style={styles.editImgBadge}>
                      <Ionicons name="camera" size={12} color="#FFFFFF" accessible={false} importantForAccessibility="no-hide-descendants" />
                    </View>
                  }
                />
                <Text style={styles.profilePickerText}>Tap to upload profile picture</Text>
                {Boolean(profileImageUri) && (
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel="Remove profile picture"
                    onPress={handleRemoveProfileImage}
                    style={styles.removePictureBtn}
                  >
                    <Text style={{ fontSize: 12, color: colors.error, fontWeight: '600' }}>Remove picture</Text>
                  </TouchableOpacity>
                )}
              </View>



              {/* Form Fields */}
              <FormErrorSummary
                error={profileFormError}
                onDismiss={() => setProfileFormError('')}
              />

              <AccessibleFormField
                label="Full Name"
                autofill="name"
                required
                placeholder="Full Name"
                value={editName}
                onChangeText={(txt) => {
                  setEditName(txt);
                  if (profileNameError) setProfileNameError('');
                  if (profileFormError) setProfileFormError('');
                }}
                error={profileNameError}
              />

              <AccessibleFormField
                label="Phone Number (Optional)"
                autofill="phone"
                placeholder="Phone Number (e.g. +92 300 1234567)"
                value={editPhone}
                onChangeText={setEditPhone}
              />

              <AccessibleFormField
                label="Bio / Status Tagline"
                placeholder="Short bio or tagline..."
                value={editBio}
                onChangeText={setEditBio}
                multiline={true}
                numberOfLines={2}
                inputStyle={{ height: 65, textAlignVertical: 'top', paddingTop: 10 }}
              />

              {/* Account Security Action */}
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Forget or change password"
                style={styles.accountSecurityCard}
                onPress={() => {
                  setProfileModalVisible(false);
                  setSecurityModalVisible(true);
                }}
                activeOpacity={0.8}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
                  <Ionicons name="shield-checkmark-outline" size={18} color={colors.primary} style={{ marginRight: 8 }} accessible={false} importantForAccessibility="no-hide-descendants" />
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 13, fontWeight: 'bold', color: colors.textPrimary }}>Forget / Change Password</Text>
                    <Text style={{ fontSize: 11, color: colors.textSecondary }}>
                      Send a password reset link to your email to update your password
                    </Text>
                  </View>
                </View>
                <View style={styles.securityActionBtn}>
                  <Text style={styles.securityActionBtnText}>Manage</Text>
                </View>
              </TouchableOpacity>

              <View style={styles.modalBtnRow}>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Cancel"
                  style={[styles.modalSubmitBtnSmall, { backgroundColor: colors.inputBg, borderWidth: 1, borderColor: colors.border }]}
                  onPress={handleCloseProfileModal}
                >
                  <Text style={[styles.modalSubmitBtnTextSmall, { color: colors.textSecondary }]}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Save profile"
                  style={[styles.modalSubmitBtnSmall, { backgroundColor: colors.primary }]}
                  onPress={handleSaveProfile}
                >
                  <Text style={[styles.modalSubmitBtnTextSmall, { color: '#FFFFFF' }]}>Save Profile</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </AccessibleModal>

      {/* Account Security Modal */}
      <AccessibleModal
        animationType="slide"
        transparent={true}
        visible={securityModalVisible}
        onRequestClose={() => setSecurityModalVisible(false)}
        title="Forget / Change Password"
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={[styles.modalContent, { maxHeight: '90%', paddingBottom: modalBottomPadding }]}>
            <View style={styles.modalHeaderRow}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Ionicons name="key-outline" size={20} color={colors.primary} style={{ marginRight: 8 }} accessible={false} importantForAccessibility="no-hide-descendants" />
                <AccessibleModalHeading style={styles.modalTitle}>Forget / Change Password</AccessibleModalHeading>
              </View>
              <IconButton
                iconName="close"
                iconSize={24}
                iconColor={colors.textPrimary}
                accessibilityLabel="Close password settings"
                onPress={() => setSecurityModalVisible(false)}
              />
            </View>

            <ScrollView style={{ width: '100%' }} contentContainerStyle={{ paddingBottom: 24 }} showsVerticalScrollIndicator={false}>
              {/* Security Status Card */}
              <View style={[styles.secStatusCard, { backgroundColor: colors.primary + '12', borderColor: colors.primary + '30', marginBottom: 16 }]}>
                <Ionicons name="mail-unread-outline" size={22} color={colors.primary} style={{ marginRight: 10 }} />
                <Text style={{ fontSize: 13, color: colors.textPrimary, flex: 1, lineHeight: 18 }}>
                  To set or change your account password, we will send a password reset link to your registered email address:{'\n'}
                  <Text style={{ fontWeight: 'bold', color: colors.primary }}>{currentAppUser?.email || ''}</Text>
                </Text>
              </View>

              <Text style={{ fontSize: 12, color: colors.textSecondary, marginBottom: 20, lineHeight: 18 }}>
                Clicking the button below will send an email containing a secure link. Open the link in your email to safely create or change your password.
              </Text>

              {/* Submit Button */}
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Send password reset email"
                style={[styles.modalSubmitBtn, { backgroundColor: colors.primary, width: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }]}
                onPress={() => {
                  setSecurityModalVisible(false);
                  handleSendPasswordReset();
                }}
              >
                <Ionicons name="paper-plane-outline" size={18} color="#FFFFFF" style={{ marginRight: 8 }} accessible={false} importantForAccessibility="no-hide-descendants" />
                <Text style={styles.modalSubmitBtnText}>Send Password Reset Email</Text>
              </TouchableOpacity>

              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Cancel"
                style={[styles.modalCancelBtn, { marginTop: 12 }]}
                onPress={() => setSecurityModalVisible(false)}
              >
                <Text style={styles.modalCancelBtnText}>Cancel</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </AccessibleModal>

      {/* Re-authentication Modal for Sensitive Account Actions */}
      <AccessibleModal
        animationType="slide"
        transparent={true}
        visible={reauthModalVisible}
        onRequestClose={() => {
          setReauthModalVisible(false);
          setReauthPasswordInput('');
          setPendingSensitiveAction(null);
        }}
        title={pendingSensitiveAction === 'delete' ? 'Confirm Account Deletion' : 'Confirm Deactivation'}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={[styles.modalContent, { maxHeight: '85%', paddingBottom: modalBottomPadding }]}>
            <View style={styles.modalHeaderRow}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Ionicons name="shield-checkmark-outline" size={20} color={colors.error} style={{ marginRight: 8 }} accessible={false} importantForAccessibility="no-hide-descendants" />
                <AccessibleModalHeading style={styles.modalTitle}>
                  {pendingSensitiveAction === 'delete' ? 'Confirm Account Deletion' : 'Confirm Deactivation'}
                </AccessibleModalHeading>
              </View>
              <AccessibleModalCloseButton
                onPress={() => {
                  setReauthModalVisible(false);
                  setReauthPasswordInput('');
                  setPendingSensitiveAction(null);
                }}
              />
            </View>

            <Text style={{ fontSize: 13, color: colors.textSecondary, marginBottom: 16, lineHeight: 18 }}>
              {hasPasswordSet
                ? 'For your security, please enter your current password to verify your identity before continuing.'
                : 'For your security, please re-authenticate with your Google account to verify your identity before continuing.'}
            </Text>

            {hasPasswordSet && (
              <AccessibleFormField
                label="Current Password"
                autofill="password"
                required
                placeholder="Enter current password"
                secureTextEntry
                value={reauthPasswordInput}
                onChangeText={setReauthPasswordInput}
                autoCapitalize="none"
              />
            )}

            <TouchableOpacity
              accessibilityRole="button"
              style={[styles.modalSubmitBtn, { backgroundColor: colors.error, width: '100%' }]}
              onPress={handleConfirmReauthAction}
            >
              <Text style={styles.modalSubmitBtnText}>
                {hasPasswordSet
                  ? (pendingSensitiveAction === 'delete' ? 'Verify & Delete Account' : 'Verify & Deactivate Account')
                  : 'Re-authenticate with Google'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Cancel"
              style={[styles.modalCancelBtn, { marginTop: 12 }]}
              onPress={() => {
                setReauthModalVisible(false);
                setReauthPasswordInput('');
                setPendingSensitiveAction(null);
              }}
            >
              <Text style={styles.modalCancelBtnText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </AccessibleModal>

      {/* Admin Group Editor Modal */}
      <AccessibleModal
        animationType="slide"
        transparent={true}
        visible={groupEditModalVisible}
        onRequestClose={handleCloseGroupEditModal}
        title="Manage Group"
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={[styles.modalContent, { maxHeight: '85%', paddingBottom: modalBottomPadding }]}>
            <View style={[styles.modalHeaderRow, { marginBottom: 4 }]}>
              <AccessibleModalHeading style={styles.modalTitle}>Manage Group</AccessibleModalHeading>
              <IconButton
                iconName="close"
                iconSize={24}
                iconColor={colors.textPrimary}
                accessibilityLabel="Close manage group dialog"
                onPress={handleCloseGroupEditModal}
              />
            </View>
            <Text style={styles.modalSubtitle}>Configure name, picture, and members.</Text>

            <ScrollView style={{ width: '100%' }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 20 }}>

              {/* Group Image Picker Option */}
              <View style={styles.groupImagePickerWrapper}>
                <AccessibleAvatar
                  onPress={handleGroupImageOptions}
                  containerStyle={styles.groupImageBtn}
                  uri={selectedGroup?.groupImageUrl}
                  imageStyle={styles.groupModalImg}
                  accessibilityLabel={
                    selectedGroup?.groupImageUrl
                      ? `Change ${selectedGroup.teamName} group picture`
                      : `Set ${selectedGroup?.teamName || 'group'} picture`
                  }
                  accessibilityHint="Opens options to choose or take a group picture"
                  fallback={
                    <View style={styles.groupModalPlaceholder}>
                      <Ionicons name="camera" size={32} color="#FFFFFF" accessible={false} importantForAccessibility="no-hide-descendants" />
                    </View>
                  }
                  badge={
                    <View style={styles.editImgBadge}>
                      <Ionicons name="pencil" size={12} color="#FFFFFF" accessible={false} importantForAccessibility="no-hide-descendants" />
                    </View>
                  }
                />
                <Text style={styles.groupImagePickerText}>Tap to set group image</Text>
                {Boolean(selectedGroup?.groupImageUrl) && (
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel="Remove group image"
                    onPress={handleRemoveGroupImage}
                    style={{ marginTop: 6, paddingVertical: 4 }}
                  >
                    <Text style={{ fontSize: 12, color: colors.error, fontWeight: '600' }}>Remove picture</Text>
                  </TouchableOpacity>
                )}
              </View>

              <FormErrorSummary
                error={groupEditorError}
                onDismiss={() => setGroupEditorError('')}
              />

              {/* Group renaming */}
              <View style={styles.editorSection}>
                <View style={[styles.row, { alignItems: 'flex-start' }]}>
                  <AccessibleFormField
                    label="Group Name"
                    required
                    placeholder="Enter group name"
                    value={editGroupName}
                    onChangeText={(txt) => {
                      setEditGroupName(txt);
                      if (renameGroupError) setRenameGroupError('');
                      if (groupEditorError) setGroupEditorError('');
                    }}
                    error={renameGroupError}
                    containerStyle={{ flex: 1, marginRight: 8, marginBottom: 0 }}
                  />
                  <TouchableOpacity accessibilityRole="button" accessibilityLabel="Rename group" style={[styles.renameBtn, { marginTop: 22 }]} onPress={handleRenameGroup}>
                    <Text style={styles.renameBtnText}>Rename</Text>
                  </TouchableOpacity>
                </View>
              </View>

              {/* Admin-only Invite Code Management */}
              {(selectedGroup?.role || '').toLowerCase() === 'admin' && (
                <View style={styles.editorSection}>
                  <Text style={styles.editorSecTitle}>Group Invite Code</Text>
                  <View style={[styles.modalInput, { marginBottom: 8, paddingVertical: 10 }]}>
                    <Text style={[styles.inviteCodeVal, { fontSize: 13 }]} selectable>
                      {selectedGroup?.inviteToken || 'No active invite code'}
                    </Text>
                    {selectedGroup?.inviteToken && selectedGroup?.inviteExpiresAt && (
                      <Text style={{ fontSize: 11, color: colors.textSecondary, marginTop: 4 }}>
                        Expires: {new Date(selectedGroup.inviteExpiresAt).toLocaleDateString()}
                      </Text>
                    )}
                  </View>
                  <View style={[styles.row, { gap: 8, flexWrap: 'wrap' }]}>
                    {selectedGroup?.inviteToken && (
                      <>
                        <TouchableOpacity
                          style={[styles.renameBtn, { backgroundColor: colors.inputBg, borderWidth: 1, borderColor: colors.border }]}
                          onPress={() => handleCopyTeamId(selectedGroup.inviteToken, true)}
                        >
                          <Text style={[styles.renameBtnText, { color: colors.textPrimary }]}>Copy</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[styles.renameBtn, { backgroundColor: colors.inputBg, borderWidth: 1, borderColor: colors.border }]}
                          onPress={() => handleShareTeamId(selectedGroup.inviteToken, true)}
                        >
                          <Text style={[styles.renameBtnText, { color: colors.textPrimary }]}>Share</Text>
                        </TouchableOpacity>
                      </>
                    )}
                    <TouchableOpacity
                      style={styles.renameBtn}
                      onPress={() => handleRotateInviteCode(selectedGroup)}
                    >
                      <Text style={styles.renameBtnText}>
                        {selectedGroup?.inviteToken ? 'Rotate Code' : 'Generate Code'}
                      </Text>
                    </TouchableOpacity>
                    {selectedGroup?.inviteToken && (
                      <TouchableOpacity
                        style={[styles.renameBtn, { backgroundColor: colors.error }]}
                        onPress={() => handleRevokeInviteCode(selectedGroup)}
                      >
                        <Text style={styles.renameBtnText}>Revoke</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </View>
              )}

              {/* Add member to group */}
              <View style={styles.editorSection}>
                <HeadingText level={3} style={styles.editorSecTitle}>Add New Member</HeadingText>
                <AccessibleFormField
                  label="Member Full Name"
                  autofill="name"
                  required
                  placeholder="Full Name"
                  value={newMemName}
                  onChangeText={(txt) => {
                    setNewMemName(txt);
                    if (addMemNameError) setAddMemNameError('');
                    if (groupEditorError) setGroupEditorError('');
                  }}
                  error={addMemNameError}
                  containerStyle={{ marginBottom: 8 }}
                />
                <View style={[styles.row, { alignItems: 'flex-start' }]}>
                  <AccessibleFormField
                    label="Member Email Address"
                    autofill="email"
                    required
                    placeholder="Email Address"
                    value={newMemEmail}
                    onChangeText={(txt) => {
                      setNewMemEmail(txt);
                      if (addMemEmailError) setAddMemEmailError('');
                      if (groupEditorError) setGroupEditorError('');
                    }}
                    error={addMemEmailError}
                    containerStyle={{ flex: 1, marginRight: 8, marginBottom: 0 }}
                  />
                  <TouchableOpacity accessibilityRole="button" accessibilityLabel="Add member to group" style={[styles.renameBtn, { marginTop: 22 }]} onPress={handleAddMemberToGroup}>
                    <Text style={styles.renameBtnText}>Add</Text>
                  </TouchableOpacity>
                </View>
              </View>

              {/* Members list */}
              <View style={styles.editorSection}>
                <HeadingText level={3} style={styles.editorSecTitle}>Group Members ({groupMembers.length})</HeadingText>
                {groupMembers.map((m) => {
                  let displayName = m.name;
                  if (m.deleted && m.deleteAt) {
                    const deleteAtDate = m.deleteAt.toDate ? m.deleteAt.toDate() : new Date(m.deleteAt);
                    const remainingDays = Math.ceil((deleteAtDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
                    if (remainingDays > 0) {
                      displayName = `${m.name} (Deleting in ${remainingDays}d)`;
                    }
                  }
                  return (
                    <View key={m.id} style={styles.memberListRow}>
                      <View style={styles.memberInfoCol}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <Text style={styles.memberNameText}>{displayName}</Text>
                          <View style={[styles.roleBadge, { backgroundColor: m.role === 'admin' ? (darkMode ? '#152C3E' : '#E3F2FD') : (darkMode ? '#2D2D2D' : '#F5F5F5') }]}>
                            <Text style={[styles.roleBadgeText, { color: m.role === 'admin' ? colors.primary : colors.textSecondary }]}>
                              {m.role === 'admin' ? 'Admin' : 'Member'}
                            </Text>
                          </View>
                        </View>
                        <Text style={styles.memberEmailText}>{m.email}</Text>
                      </View>
                      
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        {m.email !== currentAppUser?.email && (
                          <TouchableOpacity 
                            accessibilityRole="button"
                            accessibilityLabel={m.role === 'admin' ? `Demote ${m.name} to member` : `Promote ${m.name} to admin`}
                            onPress={() => handleToggleMemberRole(m)} 
                            style={{
                              flexDirection: 'row',
                              alignItems: 'center',
                              paddingHorizontal: 8,
                              paddingVertical: 5,
                              borderRadius: 8,
                              backgroundColor: m.role === 'admin' ? (darkMode ? '#3E2723' : '#FFEBEE') : (darkMode ? '#152C3E' : '#E8F5E9'),
                              borderWidth: 1,
                              borderColor: m.role === 'admin' ? (darkMode ? '#D32F2F' : '#FFCDD2') : (darkMode ? '#2E7D32' : '#C8E6C9')
                            }}
                          >
                            <Ionicons 
                              name={m.role === 'admin' ? 'arrow-down-circle-outline' : 'shield-checkmark-outline'} 
                              size={14} 
                              color={m.role === 'admin' ? colors.error : colors.primary} 
                              style={{ marginRight: 4 }} 
                              accessible={false}
                              importantForAccessibility="no-hide-descendants"
                            />
                            <Text style={{ 
                              fontSize: 11, 
                              fontWeight: '700', 
                              color: m.role === 'admin' ? colors.error : colors.primary 
                            }}>
                              {m.role === 'admin' ? 'Demote' : 'Promote'}
                            </Text>
                          </TouchableOpacity>
                        )}
                        {m.email !== currentAppUser?.email && (
                          <IconButton
                            iconName="trash-outline"
                            iconSize={18}
                            iconColor={colors.error}
                            accessibilityLabel={`Remove ${m.name} from group`}
                            onPress={() => handleRemoveMemberFromGroup(m.id)}
                            style={styles.removeMemBtn}
                          />
                        )}
                      </View>
                    </View>
                  );
                })}
              </View>

              {/* Action Buttons Row */}
              <View style={styles.modalBtnRow}>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Delete group"
                  style={[styles.modalSubmitBtnSmall, { backgroundColor: colors.error }]}
                  onPress={handleDeleteGroup}
                >
                  <Ionicons name="trash-bin-outline" size={16} color="#FFFFFF" style={{ marginRight: 6 }} accessible={false} importantForAccessibility="no-hide-descendants" />
                  <Text style={[styles.modalSubmitBtnTextSmall, { color: '#FFFFFF' }]}>Delete Group</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Done"
                  style={[styles.modalSubmitBtnSmall, { backgroundColor: colors.primary }]}
                  onPress={closeGroupEditModal}
                >
                  <Ionicons name="checkmark-circle-outline" size={16} color="#FFFFFF" style={{ marginRight: 6 }} accessible={false} importantForAccessibility="no-hide-descendants" />
                  <Text style={[styles.modalSubmitBtnTextSmall, { color: '#FFFFFF' }]}>Done</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </AccessibleModal>

      {/* Member Group Viewer Modal */}
      <AccessibleModal
        animationType="slide"
        transparent={true}
        visible={groupViewModalVisible}
        onRequestClose={() => {
          setGroupViewModalVisible(false);
          setSelectedGroup(null);
        }}
        title={selectedGroup?.teamName || 'Group Members'}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { paddingBottom: modalBottomPadding }]}>
            <AccessibleModalHeading style={styles.modalTitle}>{selectedGroup?.teamName}</AccessibleModalHeading>
            <Text style={styles.modalSubtitle}>View group members</Text>

            <ScrollView style={{ width: '100%', marginVertical: 12 }}>
              {groupMembers.map((m) => {
                let displayName = m.name;
                if (m.deleted && m.deleteAt) {
                  const deleteAtDate = m.deleteAt.toDate ? m.deleteAt.toDate() : new Date(m.deleteAt);
                  const remainingDays = Math.ceil((deleteAtDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
                  if (remainingDays > 0) {
                    displayName = `${m.name} (Deleting in ${remainingDays}d)`;
                  }
                }
                return (
                  <View key={m.id} style={styles.memberListRow}>
                    <View style={styles.memberInfoCol}>
                      <Text style={styles.memberNameText}>{displayName}</Text>
                      <Text style={styles.memberEmailText}>{m.email}</Text>
                    </View>
                    <View style={[styles.roleBadge, { backgroundColor: m.role === 'admin' ? (darkMode ? '#152C3E' : '#E3F2FD') : (darkMode ? '#2D2D2D' : '#F5F5F5') }]}>
                      <Text style={[styles.roleBadgeText, { color: m.role === 'admin' ? colors.primary : colors.textSecondary }]}>
                        {m.role === 'admin' ? 'Admin' : 'Member'}
                      </Text>
                    </View>
                  </View>
                );
              })}
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Done"
                style={[styles.modalSubmitBtn, { backgroundColor: colors.primary, marginTop: 12 }]}
                onPress={() => {
                  setGroupViewModalVisible(false);
                  setSelectedGroup(null);
                }}
              >
                <Text style={styles.modalSubmitBtnText}>Done</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </AccessibleModal>

      {/* Custom About App Modal (Modern compact design) */}
      <AccessibleModal
        animationType="fade"
        transparent={true}
        visible={aboutModalVisible}
        onRequestClose={() => setAboutModalVisible(false)}
        title="About Share Expense"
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
              width: 64,
              height: 64,
              borderRadius: 18,
              backgroundColor: colors.primary + '15',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: 14,
              borderWidth: 1,
              borderColor: colors.primary + '30'
            }}>
              <AccessibleImage
                source={require('../../../assets/icon.png')}
                decorative={true}
                style={{ width: 44, height: 44, borderRadius: 12 }}
              />
            </View>

            <AccessibleModalHeading style={{ fontSize: 18, fontWeight: '700', color: colors.textPrimary, marginBottom: 4, textAlign: 'center' }}>
              Share Expense
            </AccessibleModalHeading>

            <View style={{ backgroundColor: colors.primary + '15', paddingHorizontal: 10, paddingVertical: 3, borderRadius: 8, marginBottom: 12 }}>
              <Text style={{ fontSize: 12, fontWeight: '700', color: colors.primary }}>
                Version 1.9.0
              </Text>
            </View>

            <Text style={{ fontSize: 13, color: colors.textSecondary, textAlign: 'center', lineHeight: 18, marginBottom: 20 }}>
              Smart shared expense tracker & wallet manager.{'\n'}Developed by <Text style={{ fontWeight: '600', color: colors.textPrimary }}>DigitalAppsStudio</Text>
            </Text>

            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="OK"
              style={{
                backgroundColor: colors.primary,
                paddingVertical: 12,
                borderRadius: 12,
                width: '100%',
                alignItems: 'center',
                shadowColor: colors.primary,
                shadowOffset: { width: 0, height: 2 },
                shadowOpacity: 0.2,
                shadowRadius: 4,
                elevation: 2
              }}
              onPress={() => setAboutModalVisible(false)}
            >
              <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 15 }}>OK</Text>
            </TouchableOpacity>
          </View>
        </View>
      </AccessibleModal>

      {/* Currency Modal Selector */}
      <AccessibleModal
        animationType="slide"
        transparent={true}
        visible={currencyModalVisible}
        onRequestClose={() => setCurrencyModalVisible(false)}
        title="Select currency"
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { paddingBottom: modalBottomPadding }]}>
            <View style={[styles.modalHeaderRow, { marginBottom: 12 }]}>
              <AccessibleModalHeading style={styles.modalTitle}>Select currency</AccessibleModalHeading>
              <IconButton
                iconName="close"
                iconSize={24}
                iconColor={colors.textPrimary}
                accessibilityLabel="Close currency selector"
                onPress={() => setCurrencyModalVisible(false)}
              />
            </View>

            {currenciesList.map((c) => {
              const isSelected = displayCurrency === c.s;
              return (
                <TouchableOpacity
                  key={c.s}
                  accessibilityRole="radio"
                  accessibilityLabel={c.n}
                  accessibilityState={{ selected: isSelected }}
                  style={[
                    styles.currencyOption,
                    isSelected && { backgroundColor: colors.primary + '14' }
                  ]}
                  onPress={() => selectCurrency(c.s)}
                >
                  <Text style={styles.currencyFlag}>{c.flag}</Text>
                  <Text style={[styles.currencyName, isSelected && { fontWeight: 'bold', color: colors.primary }]}>
                    {c.n}
                  </Text>
                  {isSelected && (
                    <Ionicons name="checkmark-circle" size={22} color={colors.primary} accessible={false} importantForAccessibility="no-hide-descendants" />
                  )}
                </TouchableOpacity>
              );
            })}

            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Done"
              style={[styles.modalSubmitBtn, { backgroundColor: colors.primary, marginTop: 16 }]}
              onPress={() => setCurrencyModalVisible(false)}
            >
              <Text style={styles.modalSubmitBtnText}>Done</Text>
            </TouchableOpacity>
          </View>
        </View>
      </AccessibleModal>

      {/* Create Group Modal */}
      <AccessibleModal
        animationType="slide"
        transparent={true}
        visible={createModalVisible}
        onRequestClose={handleCloseCreateModal}
        title="Create a new group"
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={[styles.modalContent, { maxHeight: '85%', paddingBottom: modalBottomPadding }]}>
            <ScrollView style={{ width: '100%' }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              <AccessibleModalHeading style={styles.modalTitle}>Create a new group</AccessibleModalHeading>
              <Text style={styles.modalSubtitle}>You will be the administrator of this group.</Text>

              <AccessibleFormField
                label="Group Name"
                required
                placeholder="Group Name (e.g. My Family)"
                value={newGroupName}
                onChangeText={(txt) => {
                  setNewGroupName(txt);
                  if (createGroupError) setCreateGroupError('');
                }}
                error={createGroupError}
              />

              <View style={styles.modalBtnRow}>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Cancel"
                  style={[styles.modalSubmitBtnSmall, { backgroundColor: colors.inputBg, borderWidth: 1, borderColor: colors.border }]}
                  onPress={() => {
                    setCreateGroupError('');
                    handleCloseCreateModal();
                  }}
                >
                  <Text style={[styles.modalSubmitBtnTextSmall, { color: colors.textSecondary }]}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Create group"
                  style={[styles.modalSubmitBtnSmall, { backgroundColor: colors.primary }]}
                  onPress={handleCreateGroup}
                >
                  <Text style={[styles.modalSubmitBtnTextSmall, { color: '#FFFFFF' }]}>Create Group</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </AccessibleModal>

      {/* Join Group Modal */}
      <AccessibleModal
        animationType="slide"
        transparent={true}
        visible={joinModalVisible}
        onRequestClose={handleCloseJoinModal}
        title="Join a group"
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={[styles.modalContent, { maxHeight: '85%', paddingBottom: modalBottomPadding }]}>
            <ScrollView style={{ width: '100%' }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              <AccessibleModalHeading style={styles.modalTitle}>Join a group</AccessibleModalHeading>
              <Text style={styles.modalSubtitle}>Enter the invite code provided by the group admin.</Text>

              <AccessibleFormField
                label="Invite Code"
                required
                placeholder="Paste invite code"
                value={inviteCodeInput}
                onChangeText={(txt) => {
                  setInviteCodeInput(authService.extractInviteCode(txt));
                  if (joinGroupError) setJoinGroupError('');
                }}
                autoCapitalize="characters"
                error={joinGroupError}
                rightElement={
                  <TouchableOpacity
                    onPress={async () => {
                      try {
                        const text = await Clipboard.getStringAsync();
                        if (text) {
                          const extracted = authService.extractInviteCode(text);
                          if (extracted) {
                            setInviteCodeInput(extracted);
                            if (joinGroupError) setJoinGroupError('');
                          } else {
                            setJoinGroupError('No valid invite code found in clipboard.');
                          }
                        } else {
                          setJoinGroupError('Clipboard is empty.');
                        }
                      } catch (_) {}
                    }}
                    accessibilityRole="button"
                    accessibilityLabel="Paste invite code from clipboard"
                    style={{
                      paddingVertical: 6,
                      paddingHorizontal: 8,
                      backgroundColor: colors.primaryLight,
                      borderRadius: 6,
                      flexDirection: 'row',
                      alignItems: 'center',
                    }}
                    activeOpacity={0.7}
                  >
                    <Ionicons name="clipboard-outline" size={13} color={colors.primaryDark} style={{ marginRight: 3 }} accessible={false} importantForAccessibility="no-hide-descendants" />
                    <Text style={{ fontSize: 11, fontWeight: '700', color: colors.primaryDark }}>Paste</Text>
                  </TouchableOpacity>
                }
              />

              <View style={styles.modalBtnRow}>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Cancel"
                  style={[styles.modalSubmitBtnSmall, { backgroundColor: colors.inputBg, borderWidth: 1, borderColor: colors.border }]}
                  onPress={() => {
                    setJoinGroupError('');
                    handleCloseJoinModal();
                  }}
                >
                  <Text style={[styles.modalSubmitBtnTextSmall, { color: colors.textSecondary }]}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Join group"
                  style={[styles.modalSubmitBtnSmall, { backgroundColor: '#2E7D32' }]}
                  onPress={handleJoinGroup}
                >
                  <Text style={[styles.modalSubmitBtnTextSmall, { color: '#FFFFFF' }]}>Join Group</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </AccessibleModal>

      {/* Notification Settings Modal */}
      <AccessibleModal
        animationType="slide"
        transparent={true}
        visible={notifModalVisible}
        onRequestClose={() => setNotifModalVisible(false)}
        title="Notification Settings"
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { paddingBottom: modalBottomPadding }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', width: '100%', marginBottom: 16 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Ionicons name="notifications-outline" size={22} color={colors.primary} accessible={false} importantForAccessibility="no-hide-descendants" />
                <AccessibleModalHeading style={[styles.modalTitle, { marginLeft: 8, marginBottom: 0 }]}>Notification Settings</AccessibleModalHeading>
              </View>
              <IconButton
                iconName="close"
                iconSize={22}
                iconColor={colors.textSecondary}
                accessibilityLabel="Close notification settings"
                onPress={() => setNotifModalVisible(false)}
              />
            </View>

            <ScrollView style={{ maxHeight: 420, width: '100%' }}>
              {/* Master Switch */}
              <AccessibleSwitchRow
                accessibilityLabel="All Notifications. Master enable or disable all push notifications"
                label="All Notifications"
                subtitle="Master enable / disable all push notifications"
                value={notifSettings.masterEnabled}
                onValueChange={(val) => updateNotifSetting('masterEnabled', val)}
                trackColor={{ false: '#EEEEEE', true: colors.primary }}
                style={{ paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.border }}
                textContainerStyle={{ paddingRight: 8 }}
                labelStyle={{ fontSize: 14, fontWeight: 'bold', color: colors.textPrimary }}
                subtitleStyle={{ fontSize: 11, color: colors.textSecondary }}
              />

              {/* New Expense Entries */}
              <AccessibleSwitchRow
                accessibilityLabel="New Expense Entries. Notify when a member logs a new expense item"
                label="New Expense Entries"
                subtitle="Notify when a member logs a new expense item"
                disabled={!notifSettings.masterEnabled}
                value={notifSettings.newExpense}
                onValueChange={(val) => updateNotifSetting('newExpense', val)}
                trackColor={{ false: '#EEEEEE', true: colors.primary }}
                style={{ paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.border, opacity: notifSettings.masterEnabled ? 1 : 0.4 }}
                textContainerStyle={{ paddingRight: 8 }}
                labelStyle={{ fontSize: 14, fontWeight: '600', color: colors.textPrimary }}
                subtitleStyle={{ fontSize: 11, color: colors.textSecondary }}
              />

              {/* Expense Edits & Deletions */}
              <AccessibleSwitchRow
                accessibilityLabel="Expense Edits and Deletions. Notify when an expense is updated or deleted"
                label="Expense Edits & Deletions"
                subtitle="Notify when an expense is updated or deleted"
                disabled={!notifSettings.masterEnabled}
                value={notifSettings.editExpense}
                onValueChange={(val) => updateNotifSetting('editExpense', val)}
                trackColor={{ false: '#EEEEEE', true: colors.primary }}
                style={{ paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.border, opacity: notifSettings.masterEnabled ? 1 : 0.4 }}
                textContainerStyle={{ paddingRight: 8 }}
                labelStyle={{ fontSize: 14, fontWeight: '600', color: colors.textPrimary }}
                subtitleStyle={{ fontSize: 11, color: colors.textSecondary }}
              />

              {/* New Member Joins */}
              <AccessibleSwitchRow
                accessibilityLabel="New Member Joins. Notify when a new member joins or is added to group"
                label="New Member Joins"
                subtitle="Notify when a new member joins or is added to group"
                disabled={!notifSettings.masterEnabled}
                value={notifSettings.newMember}
                onValueChange={(val) => updateNotifSetting('newMember', val)}
                trackColor={{ false: '#EEEEEE', true: colors.primary }}
                style={{ paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.border, opacity: notifSettings.masterEnabled ? 1 : 0.4 }}
                textContainerStyle={{ paddingRight: 8 }}
                labelStyle={{ fontSize: 14, fontWeight: '600', color: colors.textPrimary }}
                subtitleStyle={{ fontSize: 11, color: colors.textSecondary }}
              />

              {/* Wallet & Balance Updates */}
              <AccessibleSwitchRow
                accessibilityLabel="Wallet and Balance Updates. Notify when wallet deposits or split selections change"
                label="Wallet & Balance Updates"
                subtitle="Notify when wallet deposits or split selections change"
                disabled={!notifSettings.masterEnabled}
                value={notifSettings.walletUpdates}
                onValueChange={(val) => updateNotifSetting('walletUpdates', val)}
                trackColor={{ false: '#EEEEEE', true: colors.primary }}
                style={{ paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.border, opacity: notifSettings.masterEnabled ? 1 : 0.4 }}
                textContainerStyle={{ paddingRight: 8 }}
                labelStyle={{ fontSize: 14, fontWeight: '600', color: colors.textPrimary }}
                subtitleStyle={{ fontSize: 11, color: colors.textSecondary }}
              />

              {/* Admin Adjustments (+/-) */}
              <AccessibleSwitchRow
                accessibilityLabel="Admin Adjustments. Notify when an admin credits, debits, or adjusts a wallet balance"
                label="Admin Adjustments (+ / -)"
                subtitle="Notify when an admin credits (+), debits (-), or adjusts a wallet balance"
                disabled={!notifSettings.masterEnabled}
                value={notifSettings.adjustments}
                onValueChange={(val) => updateNotifSetting('adjustments', val)}
                trackColor={{ false: '#EEEEEE', true: colors.primary }}
                style={{ paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.border, opacity: notifSettings.masterEnabled ? 1 : 0.4 }}
                textContainerStyle={{ paddingRight: 8 }}
                labelStyle={{ fontSize: 14, fontWeight: '600', color: colors.textPrimary }}
                subtitleStyle={{ fontSize: 11, color: colors.textSecondary }}
              />

              {/* Month-End Balance Transfers */}
              <AccessibleSwitchRow
                accessibilityLabel="Month-End Balance Transfers. Notify when surplus or deficit balances are carried over to next month"
                label="Month-End Balance Transfers"
                subtitle="Notify when surplus or deficit balances are carried over to next month"
                disabled={!notifSettings.masterEnabled}
                value={notifSettings.transfers}
                onValueChange={(val) => updateNotifSetting('transfers', val)}
                trackColor={{ false: '#EEEEEE', true: colors.primary }}
                style={{ paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.border, opacity: notifSettings.masterEnabled ? 1 : 0.4 }}
                textContainerStyle={{ paddingRight: 8 }}
                labelStyle={{ fontSize: 14, fontWeight: '600', color: colors.textPrimary }}
                subtitleStyle={{ fontSize: 11, color: colors.textSecondary }}
              />

              {/* Monthly Reports */}
              <AccessibleSwitchRow
                accessibilityLabel="Monthly Reports and Statements. Notify when monthly statement reports are ready"
                label="Monthly Reports & Statements"
                subtitle="Notify when monthly statement reports are ready"
                disabled={!notifSettings.masterEnabled}
                value={notifSettings.monthlyReports}
                onValueChange={(val) => updateNotifSetting('monthlyReports', val)}
                trackColor={{ false: '#EEEEEE', true: colors.primary }}
                style={{ paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.border, opacity: notifSettings.masterEnabled ? 1 : 0.4 }}
                textContainerStyle={{ paddingRight: 8 }}
                labelStyle={{ fontSize: 14, fontWeight: '600', color: colors.textPrimary }}
                subtitleStyle={{ fontSize: 11, color: colors.textSecondary }}
              />

              {/* Money Circle Transactions */}
              <AccessibleSwitchRow
                accessibilityLabel="Money Circle Loans and Khata. Notify when a member records, settles, or deletes a circle transaction"
                label="Money Circle (Loans & Khata)"
                subtitle="Notify when a member records, settles, or deletes a circle transaction"
                disabled={!notifSettings.masterEnabled}
                value={notifSettings.moneyCircle}
                onValueChange={(val) => updateNotifSetting('moneyCircle', val)}
                trackColor={{ false: '#EEEEEE', true: colors.primary }}
                style={{ paddingVertical: 12, opacity: notifSettings.masterEnabled ? 1 : 0.4 }}
                textContainerStyle={{ paddingRight: 8 }}
                labelStyle={{ fontSize: 14, fontWeight: '600', color: colors.textPrimary }}
                subtitleStyle={{ fontSize: 11, color: colors.textSecondary }}
              />
            </ScrollView>

            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Send test push notification"
              style={{
                backgroundColor: colors.surface,
                borderWidth: 1,
                borderColor: colors.primary,
                borderRadius: 12,
                paddingVertical: 12,
                alignItems: 'center',
                justifyContent: 'center',
                marginTop: 12,
                width: '100%',
                flexDirection: 'row'
              }}
              onPress={async () => {
                if (!currentAppUser?.id) return;
                const result = await notificationService.sendTestPushNotification(currentAppUser.id);
                if (result.success) {
                  feedbackService.showStatus('Push Test Sent', `Push token registered:\n${(result.token || '').substring(0, 30)}...\n\nTest notification sent! Check device notification bar.`, { type: 'success' });
                } else {
                  feedbackService.showError('Push Test Failed', result.message || 'Could not register push token.');
                }
              }}
            >
              <Ionicons name="paper-plane-outline" size={18} color={colors.primary} style={{ marginRight: 6 }} accessible={false} importantForAccessibility="no-hide-descendants" />
              <Text style={{ color: colors.primary, fontWeight: '700', fontSize: 14 }}>Send Test Push Notification</Text>
            </TouchableOpacity>

            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Done"
              style={[styles.modalSubmitBtn, { backgroundColor: colors.primary, marginTop: 10, width: '100%' }]}
              onPress={() => setNotifModalVisible(false)}
            >
              <Text style={styles.modalSubmitBtnText}>Done</Text>
            </TouchableOpacity>
          </View>
        </View>
      </AccessibleModal>

      {/* App Tutorial Viewer Modal */}
      <AccessibleModal
        animationType="slide"
        transparent={true}
        visible={tutorialModalVisible}
        onRequestClose={() => setTutorialModalVisible(false)}
        title="App Tutorial & Guide"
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
                iconName="close"
                iconSize={24}
                iconColor={colors.textPrimary}
                accessibilityLabel="Close app tutorial"
                onPress={() => setTutorialModalVisible(false)}
              />
            </View>

            {/* Action Bar (Guide Step Count) */}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', width: '100%', marginBottom: 12 }}>
              <Text style={{ fontSize: 12, fontWeight: '600', color: colors.textSecondary }}>
                Step {activeTutorialIndex + 1} of {combinedTutorials.length}
              </Text>
            </View>

            {/* Card Viewer */}
            <ScrollView style={{ width: '100%', flex: 1 }} contentContainerStyle={{ alignItems: 'center', paddingBottom: 16 }} showsVerticalScrollIndicator={false}>
              {combinedTutorials.length > 0 && (() => {
                const currentItem = combinedTutorials[activeTutorialIndex] || combinedTutorials[0];
                const itemImgSrc = currentItem.imageSource ? currentItem.imageSource : (currentItem.imageUri ? { uri: currentItem.imageUri } : null);
                return (
                  <View style={{ width: '100%', backgroundColor: colors.inputBg, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: colors.border, alignItems: 'center' }}>
                    {itemImgSrc ? (
                      <View style={{ width: '100%', position: 'relative' }}>
                        <TouchableOpacity
                          accessibilityRole="button"
                          accessibilityLabel={`Expand image for ${currentItem.title}`}
                          activeOpacity={0.9}
                          onPress={() => setFullScreenImageSource(itemImgSrc)}
                          style={{ width: '100%', height: 380, borderRadius: 12, overflow: 'hidden', backgroundColor: colors.surface, marginBottom: 14 }}
                        >
                          <AccessibleImage
                            source={itemImgSrc}
                            alt={`Tutorial screenshot: ${currentItem.title}`}
                            style={{ width: '100%', height: '100%' }}
                            resizeMode="contain"
                          />
                          <View style={{ position: 'absolute', bottom: 8, right: 8, backgroundColor: 'rgba(0,0,0,0.6)', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, flexDirection: 'row', alignItems: 'center' }}>
                            <Ionicons name="expand-outline" size={14} color="#FFFFFF" style={{ marginRight: 4 }} accessible={false} importantForAccessibility="no-hide-descendants" />
                            <Text style={{ fontSize: 11, color: '#FFFFFF', fontWeight: '600' }}>Tap to expand</Text>
                          </View>
                        </TouchableOpacity>
                        {!currentItem.isDefault && (
                          <IconButton
                            iconName="trash-outline"
                            iconSize={16}
                            iconColor="#FFFFFF"
                            accessibilityLabel={`Delete custom tutorial ${currentItem.title}`}
                            style={{ position: 'absolute', top: 8, right: 8, backgroundColor: '#D32F2F', borderRadius: 22 }}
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
            <PaginationDots
              count={combinedTutorials.length}
              activeIndex={activeTutorialIndex}
              activeColor={colors.primary}
              inactiveColor={colors.textSecondary + '40'}
              onSelect={setActiveTutorialIndex}
            />

            {/* Navigation Controls */}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', width: '100%', gap: 10 }}>
              <TouchableOpacity
                disabled={activeTutorialIndex === 0}
                accessibilityRole="button"
                accessibilityLabel="Previous step"
                accessibilityState={{ disabled: activeTutorialIndex === 0 }}
                style={{
                  flex: 1,
                  minHeight: MIN_TOUCH_TARGET,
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
                accessibilityLabel={activeTutorialIndex < combinedTutorials.length - 1 ? 'Next step' : 'Done'}
                style={{
                  flex: 1,
                  minHeight: MIN_TOUCH_TARGET,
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
                    setTutorialModalVisible(false);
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
            iconName="close"
            iconSize={26}
            iconColor="#FFFFFF"
            accessibilityLabel="Close fullscreen image"
            style={{ position: 'absolute', top: 50, right: 20, zIndex: 10, backgroundColor: 'rgba(255,255,255,0.3)', borderRadius: 22 }}
            onPress={() => setFullScreenImageSource(null)}
          />
          {fullScreenImageSource && (
            <AccessibleImage
              source={fullScreenImageSource}
              alt={
                combinedTutorials[activeTutorialIndex]?.title
                  ? `Full screen tutorial screenshot: ${combinedTutorials[activeTutorialIndex].title}`
                  : 'Full screen tutorial screenshot'
              }
              style={{ width: '100%', height: '90%' }}
              resizeMode="contain"
            />
          )}
        </View>
      </AccessibleModal>
    </SafeAreaView>
  );
}

const themedStyles = createThemedStyles((colors) => StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  container: {
    padding: 16,
    paddingBottom: 40,
  },
  globalLoader: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(255,255,255,0.7)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 999,
  },
  screenHeader: {
    fontSize: 20,
    fontWeight: 'bold',
    color: colors.textPrimary,
    textAlign: 'center',
    marginBottom: 14,
  },
  profileHeroCard: {
    backgroundColor: colors.cardBg,
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 14,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
  },
  profileHeroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatarRing: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 2.5,
    padding: 2,
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarHeroImg: {
    width: '100%',
    height: '100%',
    borderRadius: 28,
  },
  avatarHeroPlaceholder: {
    width: '100%',
    height: '100%',
    borderRadius: 28,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarHeroText: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#FFFFFF',
  },
  avatarCameraBadge: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    width: 22,
    height: 22,
    borderRadius: 11,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: colors.surface,
  },
  profileHeroName: {
    fontSize: 17,
    fontWeight: 'bold',
    color: colors.textPrimary,
  },
  heroRolePill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  heroRolePillAdmin: {
    backgroundColor: colors.primary + '20',
  },
  heroRolePillMember: {
    backgroundColor: colors.border,
  },
  heroRolePillText: {
    fontSize: 12,
    fontWeight: 'bold',
  },
  heroRolePillTextAdmin: {
    color: colors.primary,
  },
  heroRolePillTextMember: {
    color: colors.textSecondary,
  },
  profileHeroEmail: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },
  profileHeroPhone: {
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 2,
  },
  profileHeroBio: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 8,
    fontStyle: 'italic',
    lineHeight: 16,
  },
  profileHeroFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
  heroMetaTag: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primary + '12',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  heroMetaTagText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.primary,
  },
  inputFieldLabel: {
    fontSize: 12,
    fontWeight: 'bold',
    color: colors.textPrimary,
    marginBottom: 4,
    alignSelf: 'flex-start',
  },
  accountSecurityCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.inputBg,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 16,
  },
  themeSelectorSection: {
    width: '100%',
    marginBottom: 16,
    backgroundColor: colors.inputBg,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
  },
  themePillItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  themePillDot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 6,
  },
  themePillText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  securityActionBtn: {
    backgroundColor: colors.primary + '18',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    marginLeft: 8,
  },
  securityActionBtnText: {
    fontSize: 11,
    fontWeight: 'bold',
    color: colors.primary,
  },
  secStatusCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 16,
  },
  forgotPassBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 16,
    paddingVertical: 10,
  },
  forgotPassBtnText: {
    fontSize: 12,
    fontWeight: '600',
  },
  profileCard: {
    backgroundColor: colors.primaryLight,
    padding: 16,
    borderRadius: 18,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
  },
  avatar: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  avatarImg: {
    width: '100%',
    height: '100%',
  },
  avatarText: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#FFFFFF',
  },
  profileDetails: {
    marginLeft: 14,
    flex: 1,
  },
  profileName: {
    fontSize: 17,
    fontWeight: 'bold',
    color: colors.textPrimary,
  },
  profileEmail: {
    fontSize: 12,
    color: colors.primaryDark,
    marginTop: 2,
  },
  tapToEdit: {
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 3,
    fontStyle: 'italic',
  },
  actionsRow: {
    flexDirection: 'row',
    marginBottom: 16,
    justifyContent: 'space-between',
    width: '100%',
  },
  actionCard: {
    flex: 1,
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: 4,
    elevation: 1,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
  },
  actionCardText: {
    marginTop: 6,
    fontWeight: '700',
    fontSize: 12,
  },
  section: {
    marginBottom: 16,
  },
  subModalSection: {
    marginBottom: 14,
    width: '100%',
  },
  sectionHeaderLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textSecondary,
    marginBottom: 6,
    marginTop: 2,
    paddingLeft: 4,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  sectionContent: {
    backgroundColor: colors.cardBg,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    marginBottom: 14,
  },
  emptyGroupsBox: {
    backgroundColor: colors.cardBg,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 16,
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
  },
  emptyGroupsText: {
    color: colors.textTertiary,
    fontSize: 13,
  },
  groupRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.cardBg,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginBottom: 8,
    elevation: 1,
    shadowColor: '#000',
    shadowOpacity: 0.02,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    width: '100%',
  },
  groupRowMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: MIN_TOUCH_TARGET,
    paddingRight: MIN_TARGET_GAP,
  },
  groupRowImg: {
    width: 38,
    height: 38,
    borderRadius: 19,
  },
  groupRowImgPlaceholder: {
    width: 38,
    height: 38,
    borderRadius: 19,
    justifyContent: 'center',
    alignItems: 'center',
  },
  activeGroupRow: {
    borderColor: colors.primary,
    borderWidth: 1.5,
  },
  groupInfoCol: {
    flex: 1,
    marginLeft: 12,
  },
  groupNameText: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  activeGroupNameText: {
    color: colors.primary,
  },
  inviteCodeLabel: {
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 2,
  },
  inviteCodeVal: {
    fontWeight: 'bold',
    color: '#E65100',
  },
  groupActionsCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: MIN_TARGET_GAP,
  },
  actionIconBtn: {
    borderRadius: 10,
  },
  switchActBtn: {
    borderRadius: 10,
  },
  switchActBtnActive: {
    backgroundColor: colors.primaryLight,
    borderRadius: 10,
  },
  itemRow: {
    flexDirection: 'row',
    paddingHorizontal: 14,
    paddingVertical: 12,
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: colors.divider,
  },
  itemLabel: {
    flex: 1,
    fontSize: 13.5,
    color: colors.textPrimary,
    marginLeft: 12,
  },
  accountActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 10,
    elevation: 1,
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 },
  },
  accountActionBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
    marginLeft: 5,
  },
  logoutBtn: {
    flexDirection: 'row',
    height: 44,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 12,
  },
  logoutBtnText: {
    color: '#FFFFFF',
    fontWeight: 'bold',
    fontSize: 13,
    marginLeft: 6,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalOverlayCentered: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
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
  modalHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    width: '100%',
    marginBottom: 20,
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
    gap: 10,
    marginTop: 12,
  },
  modalSubmitBtnSmall: {
    flex: 1,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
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
    flexDirection: 'row',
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
    fontSize: 13,
  },
  currencyOption: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.divider,
    width: '100%',
  },
  currencyFlag: {
    fontSize: 22,
    marginRight: 14,
    width: 32,
    textAlign: 'center',
  },
  currencyName: {
    flex: 1,
    fontSize: 14,
    color: colors.textPrimary,
    fontWeight: '500',
  },
  modalCloseBtn: {
    backgroundColor: colors.inputBg,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 16,
    width: '100%',
  },
  modalCloseBtnText: {
    fontWeight: 'bold',
    color: colors.textPrimary,
  },
  profileImagePickerContainer: {
    alignItems: 'center',
    marginVertical: 20,
  },
  profileImageBtn: {
    width: 90,
    height: 90,
    borderRadius: 45,
    backgroundColor: colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
    overflow: 'hidden',
  },
  profileModalImg: {
    width: '100%',
    height: '100%',
  },
  profileModalPlaceholder: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  editImgBadge: {
    position: 'absolute',
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.6)',
    width: '100%',
    alignItems: 'center',
    paddingVertical: 2,
  },
  profilePickerText: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 8,
  },
  removePictureBtn: {
    marginTop: 4,
    minHeight: MIN_TOUCH_TARGET,
    paddingHorizontal: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  groupImagePickerWrapper: {
    alignItems: 'center',
    marginVertical: 14,
    width: '100%',
  },
  groupImageBtn: {
    width: 90,
    height: 90,
    borderRadius: 45,
    backgroundColor: '#888888',
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
    overflow: 'hidden',
  },
  groupModalImg: {
    width: '100%',
    height: '100%',
  },
  groupModalPlaceholder: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  groupImagePickerText: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 8,
  },
  editorSection: {
    width: '100%',
    marginBottom: 20,
    borderBottomWidth: 1,
    borderBottomColor: colors.divider,
    paddingBottom: 16,
  },
  editorSecTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textSecondary,
    marginBottom: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  renameBtn: {
    backgroundColor: colors.primary,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  renameBtnText: {
    color: '#FFFFFF',
    fontWeight: 'bold',
    fontSize: 13,
  },
  memberListRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.divider,
  },
  memberInfoCol: {
    flex: 1,
  },
  memberNameText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  memberEmailText: {
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 2,
  },
  removeMemBtn: {
    padding: 8,
  },
  roleBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  roleBadgeText: {
    fontSize: 11,
    fontWeight: '600',
  },
  groupRoleBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  groupRoleBadgeAdmin: {
    backgroundColor: '#E3F2FD',
  },
  groupRoleBadgeMember: {
    backgroundColor: '#F5F5F5',
  },
  groupRoleBadgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  groupRoleBadgeTextAdmin: {
    color: colors.primary,
  },
  groupRoleBadgeTextMember: {
    color: colors.textSecondary,
  },
}));
