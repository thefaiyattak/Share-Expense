import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Alert,
  Image,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import * as Clipboard from 'expo-clipboard';
import Ionicons from '@expo/vector-icons/Ionicons';
import { QueryDocumentSnapshot, DocumentData } from 'firebase/firestore';
import { useStore } from '../../store/useStore';
import { useNetworkStore } from '../../offline/network';
import { getThemeColors } from '../../utils/theme';
import { useKeyboardVisible } from '../../utils/useKeyboardVisible';
import { ChatMessage } from '../../models/types';
import { chatService, CHAT_PAGE_SIZE, MAX_MESSAGE_LENGTH } from '../../services/chatService';
import { auth } from '../../services/firebase';

function formatTime(ms: number): string {
  const d = new Date(ms);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function getDateKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function formatDateLabel(ms: number): string {
  const d = new Date(ms);
  const now = new Date();
  const todayKey = getDateKey(now.getTime());
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayKey = getDateKey(yesterday.getTime());
  const msgKey = getDateKey(ms);

  if (msgKey === todayKey) return 'Today';
  if (msgKey === yesterdayKey) return 'Yesterday';
  return d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
}

function getInitials(name: string): string {
  return (name || 'M')
    .trim()
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .substring(0, 2)
    .toUpperCase();
}

interface MessageRowProps {
  item: ChatMessage;
  isOwn: boolean;
  showSenderHeader: boolean;
  showDateHeader: boolean;
  onLongPress: (msg: ChatMessage) => void;
  colors: ReturnType<typeof getThemeColors>;
  darkMode: boolean;
  styles: ReturnType<typeof getStyles>;
}

const MessageRow = React.memo(
  ({
    item,
    isOwn,
    showSenderHeader,
    showDateHeader,
    onLongPress,
    colors,
    darkMode,
    styles,
  }: MessageRowProps) => {
    const avatarBg = item.senderAvatarColor || (darkMode ? '#1B3B2B' : '#E8F5E9');
    const avatarTextColor = item.senderAvatarColor ? '#FFFFFF' : colors.primaryDark;

    return (
      <View style={styles.rowWrapper}>
        {showDateHeader && (
          <View style={styles.datePillContainer}>
            <View style={styles.datePill}>
              <Text style={styles.datePillText}>{formatDateLabel(item.createdAt)}</Text>
            </View>
          </View>
        )}

        <View style={[styles.msgRow, isOwn ? styles.msgRowOwn : styles.msgRowOther]}>
          {!isOwn && (
            <View style={styles.avatarSlot}>
              {showSenderHeader ? (
                <View style={[styles.avatar, { backgroundColor: avatarBg }]}>
                  {item.senderPhotoUrl ? (
                    <Image source={{ uri: item.senderPhotoUrl }} style={styles.avatarImage} />
                  ) : (
                    <Text style={[styles.avatarText, { color: avatarTextColor }]}>
                      {getInitials(item.senderName)}
                    </Text>
                  )}
                </View>
              ) : null}
            </View>
          )}

          <TouchableOpacity
            activeOpacity={0.85}
            onLongPress={() => onLongPress(item)}
            delayLongPress={300}
            style={[
              styles.bubble,
              isOwn ? styles.bubbleOwn : styles.bubbleOther,
              !showSenderHeader && styles.bubbleGrouped,
            ]}
          >
            {!isOwn && showSenderHeader && (
              <Text style={styles.senderName} numberOfLines={1}>
                {item.senderName}
              </Text>
            )}
            <Text style={[styles.messageText, isOwn ? styles.messageTextOwn : styles.messageTextOther]}>
              {item.text}
            </Text>
            <View style={styles.metaRow}>
              <Text style={[styles.timeText, isOwn ? styles.timeTextOwn : styles.timeTextOther]}>
                {formatTime(item.createdAt)}
              </Text>
              {isOwn && (
                <Ionicons
                  name={item.pending ? 'time-outline' : 'checkmark-done'}
                  size={13}
                  color={isOwn ? 'rgba(255,255,255,0.85)' : colors.textTertiary}
                  style={{ marginStart: 4 }}
                />
              )}
            </View>
          </TouchableOpacity>
        </View>
      </View>
    );
  }
);

export default function GroupChatScreen() {
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const isKeyboardVisible = useKeyboardVisible();

  const currentAppUser = useStore((s) => s.currentAppUser);
  const members = useStore((s) => s.members);
  const userTeams = useStore((s) => s.userTeams);
  const activeTeamId = useStore((s) => s.activeTeamId);
  const darkMode = useStore((s) => s.darkMode);
  const isOnline = useNetworkStore((s) => s.isOnline);

  const colors = getThemeColors(darkMode);
  const styles = useMemo(() => getStyles(colors, darkMode), [colors, darkMode]);

  const teamId = activeTeamId || currentAppUser?.teamId || '';
  const activeTeam = useMemo(
    () => userTeams.find((t: any) => t.teamId === teamId || t.id === teamId),
    [userTeams, teamId]
  );
  const groupName = activeTeam?.teamName || activeTeam?.name || 'Group Chat';
  const myAuthUid = auth.currentUser?.uid || currentAppUser?.id?.split('_')[0] || '';
  const isAdmin = currentAppUser?.role === 'admin';

  const [liveMessages, setLiveMessages] = useState<ChatMessage[]>([]);
  const [olderMessages, setOlderMessages] = useState<ChatMessage[]>([]);
  const [optimisticMessages, setOptimisticMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);

  const lastDocRef = useRef<QueryDocumentSnapshot<DocumentData> | null>(null);
  const listRef = useRef<FlatList<ChatMessage>>(null);

  // Merge optimistic + live + paginated older messages without duplicates (newest first)
  const messages = useMemo(() => {
    const map = new Map<string, ChatMessage>();
    for (const m of olderMessages) map.set(m.id, m);
    for (const m of liveMessages) map.set(m.id, m);
    for (const m of optimisticMessages) {
      if (!map.has(m.id)) map.set(m.id, m);
    }
    return Array.from(map.values()).sort((a, b) => b.createdAt - a.createdAt);
  }, [liveMessages, olderMessages, optimisticMessages]);

  // Hydrate SQLite cache immediately, then subscribe to live Firestore messages
  useEffect(() => {
    if (!teamId) {
      setLoading(false);
      return;
    }

    let mounted = true;
    chatService.markChatRead(teamId, Date.now());

    if (currentAppUser?.id) {
      chatService.loadCachedMessages(currentAppUser.id, teamId).then((cached) => {
        if (mounted && cached.length > 0) {
          setLiveMessages((prev) => (prev.length === 0 ? cached : prev));
          setLoading(false);
        }
      });
    }

    const unsub = chatService.subscribeToMessages(
      teamId,
      (msgs, lastDoc) => {
        if (!mounted) return;
        setLiveMessages(msgs);
        // Only update cursor if we haven't paginated further back yet
        if (olderMessages.length === 0) {
          lastDocRef.current = lastDoc;
          setHasMore(msgs.length === CHAT_PAGE_SIZE);
        }
        // Clear any optimistic messages that have now arrived from Firestore
        const liveIds = new Set(msgs.map((m) => m.id));
        setOptimisticMessages((prev) => prev.filter((o) => !liveIds.has(o.id)));
        setLoading(false);

        if (currentAppUser?.id) {
          chatService.saveCachedMessages(currentAppUser.id, teamId, msgs);
        }
        chatService.markChatRead(teamId, Date.now());
      },
      () => {
        if (mounted) setLoading(false);
      }
    );

    return () => {
      mounted = false;
      unsub();
      chatService.markChatRead(teamId, Date.now());
    };
  }, [teamId, currentAppUser?.id]);

  const handleLoadOlder = useCallback(async () => {
    if (!teamId || !lastDocRef.current || loadingOlder || !hasMore) return;
    setLoadingOlder(true);
    try {
      const res = await chatService.loadOlderMessages(teamId, lastDocRef.current);
      if (res.messages.length > 0) {
        setOlderMessages((prev) => [...prev, ...res.messages]);
      }
      lastDocRef.current = res.lastDoc;
      setHasMore(res.hasMore);
    } catch {
      // Silently ignore pagination error when offline
    } finally {
      setLoadingOlder(false);
    }
  }, [teamId, loadingOlder, hasMore]);

  const handleSend = useCallback(async () => {
    const trimmed = inputText.trim();
    if (!trimmed || !teamId || sending) return;
    if (!isOnline) {
      Alert.alert('Offline', 'Connect to the internet to send messages.');
      return;
    }
    if (trimmed.length > MAX_MESSAGE_LENGTH) {
      Alert.alert('Message Too Long', `Please keep messages under ${MAX_MESSAGE_LENGTH} characters.`);
      return;
    }

    const tempId = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const optimistic: ChatMessage = {
      id: tempId,
      teamId,
      senderId: myAuthUid,
      senderName: currentAppUser?.name || 'Member',
      senderAvatarColor: currentAppUser?.avatarColor,
      senderPhotoUrl: currentAppUser?.profileImageUrl,
      text: trimmed,
      createdAt: Date.now(),
      pending: true,
    };

    setInputText('');
    setOptimisticMessages((prev) => [optimistic, ...prev]);
    setSending(true);

    try {
      await chatService.sendMessage({
        teamId,
        teamName: groupName,
        senderName: currentAppUser?.name || 'Member',
        senderAvatarColor: currentAppUser?.avatarColor,
        senderPhotoUrl: currentAppUser?.profileImageUrl,
        text: trimmed,
        messageId: tempId,
      });
    } catch (err: any) {
      setOptimisticMessages((prev) => prev.filter((m) => m.id !== tempId));
      setInputText(trimmed);
      Alert.alert('Send Failed', err?.message || 'Could not send message. Please try again.');
    } finally {
      setSending(false);
    }
  }, [inputText, teamId, sending, isOnline, myAuthUid, currentAppUser, groupName]);

  const handleMessageLongPress = useCallback(
    (msg: ChatMessage) => {
      const canDelete = msg.senderId === myAuthUid || isAdmin;
      const buttons: any[] = [
        {
          text: 'Copy Text',
          onPress: async () => {
            await Clipboard.setStringAsync(msg.text);
            useStore.getState().showToast('Message copied', 'info');
          },
        },
      ];

      if (canDelete && !msg.pending) {
        buttons.push({
          text: 'Delete Message',
          style: 'destructive',
          onPress: async () => {
            try {
              await chatService.deleteMessage(teamId, msg.id);
              setOlderMessages((prev) => prev.filter((m) => m.id !== msg.id));
            } catch (e: any) {
              Alert.alert('Delete Failed', e?.message || 'Could not delete message.');
            }
          },
        });
      }

      buttons.push({ text: 'Cancel', style: 'cancel' });

      Alert.alert(msg.senderName, msg.text.length > 80 ? `${msg.text.slice(0, 77)}...` : msg.text, buttons);
    },
    [myAuthUid, isAdmin, teamId]
  );

  const renderItem = useCallback(
    ({ item, index }: { item: ChatMessage; index: number }) => {
      // In an inverted list, index + 1 is the chronologically PREVIOUS (older) message above this one
      const prevMsg = messages[index + 1];
      const isOwn = item.senderId === myAuthUid;
      const showDateHeader = !prevMsg || getDateKey(prevMsg.createdAt) !== getDateKey(item.createdAt);
      const showSenderHeader =
        showDateHeader ||
        !prevMsg ||
        prevMsg.senderId !== item.senderId ||
        item.createdAt - prevMsg.createdAt > 3 * 60 * 1000;

      return (
        <MessageRow
          item={item}
          isOwn={isOwn}
          showSenderHeader={showSenderHeader}
          showDateHeader={showDateHeader}
          onLongPress={handleMessageLongPress}
          colors={colors}
          darkMode={darkMode}
          styles={styles}
        />
      );
    },
    [messages, myAuthUid, handleMessageLongPress, colors, darkMode, styles]
  );

  const keyExtractor = useCallback((item: ChatMessage) => item.id, []);

  const renderListFooter = useCallback(() => {
    if (!hasMore) return <View style={{ height: 12 }} />;
    return (
      <TouchableOpacity
        style={styles.loadMoreBtn}
        onPress={handleLoadOlder}
        disabled={loadingOlder}
        activeOpacity={0.75}
      >
        {loadingOlder ? (
          <ActivityIndicator size="small" color={colors.primary} />
        ) : (
          <Text style={styles.loadMoreText}>Load older messages</Text>
        )}
      </TouchableOpacity>
    );
  }, [hasMore, loadingOlder, handleLoadOlder, styles, colors.primary]);

  const composerBottomPadding = isKeyboardVisible ? 8 : Math.max(insets.bottom, 10);

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          style={styles.backBtn}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons name="arrow-back" size={22} color={colors.textPrimary} />
        </TouchableOpacity>

        <View style={styles.headerAvatar}>
          <Ionicons name="chatbubbles" size={18} color={colors.primary} />
        </View>

        <View style={styles.headerInfo}>
          <Text style={styles.headerTitle} numberOfLines={1}>
            {groupName}
          </Text>
          <Text style={styles.headerSubtitle} numberOfLines={1}>
            {members.length} {members.length === 1 ? 'member' : 'members'}
            {!isOnline ? ' · Offline' : ''}
          </Text>
        </View>
      </View>

      {!isOnline && (
        <View style={styles.offlineBanner}>
          <Ionicons name="cloud-offline-outline" size={14} color={colors.warning} />
          <Text style={styles.offlineBannerText}>
            You're offline. Showing cached messages.
          </Text>
        </View>
      )}

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 0}
      >
        {loading ? (
          <View style={styles.centerContainer}>
            <ActivityIndicator size="large" color={colors.primary} />
          </View>
        ) : messages.length === 0 ? (
          <View style={styles.centerContainer}>
            <View style={styles.emptyIconCircle}>
              <Ionicons name="chatbubbles-outline" size={38} color={colors.primary} />
            </View>
            <Text style={styles.emptyTitle}>Start the conversation</Text>
            <Text style={styles.emptySubtitle}>
              Discuss shared expenses, bills, or settlements with {groupName} members right here.
            </Text>
          </View>
        ) : (
          <FlatList
            ref={listRef}
            data={messages}
            renderItem={renderItem}
            keyExtractor={keyExtractor}
            inverted
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            removeClippedSubviews={Platform.OS === 'android'}
            initialNumToRender={20}
            maxToRenderPerBatch={15}
            windowSize={11}
            ListFooterComponent={renderListFooter}
          />
        )}

        {/* Composer */}
        <View style={[styles.composerBar, { paddingBottom: composerBottomPadding }]}>
          <View style={styles.inputWrapper}>
            <TextInput
              style={styles.input}
              placeholder={isOnline ? 'Message group...' : 'Offline — reconnect to message'}
              placeholderTextColor={colors.textTertiary}
              value={inputText}
              onChangeText={setInputText}
              multiline
              maxLength={MAX_MESSAGE_LENGTH}
              editable={isOnline}
              returnKeyType="default"
            />
          </View>

          <TouchableOpacity
            style={[
              styles.sendBtn,
              (!inputText.trim() || !isOnline || sending) && styles.sendBtnDisabled,
            ]}
            onPress={handleSend}
            disabled={!inputText.trim() || !isOnline || sending}
            accessibilityRole="button"
            accessibilityLabel="Send message"
            activeOpacity={0.8}
          >
            {sending ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Ionicons name="send" size={18} color="#FFFFFF" />
            )}
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const getStyles = (colors: ReturnType<typeof getThemeColors>, darkMode: boolean) =>
  StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: colors.background,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 14,
      paddingVertical: 12,
      backgroundColor: colors.surface,
      borderBottomWidth: 1,
      borderBottomColor: colors.divider,
    },
    backBtn: {
      width: 38,
      height: 38,
      borderRadius: 19,
      alignItems: 'center',
      justifyContent: 'center',
      marginEnd: 8,
    },
    headerAvatar: {
      width: 38,
      height: 38,
      borderRadius: 19,
      backgroundColor: colors.primaryLight,
      alignItems: 'center',
      justifyContent: 'center',
      marginEnd: 10,
    },
    headerInfo: {
      flex: 1,
    },
    headerTitle: {
      fontSize: 16,
      fontWeight: '700',
      color: colors.textPrimary,
    },
    headerSubtitle: {
      fontSize: 12,
      color: colors.textSecondary,
      marginTop: 1,
    },
    offlineBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingVertical: 6,
      paddingHorizontal: 12,
      backgroundColor: darkMode ? '#332914' : '#FFF8E1',
      borderBottomWidth: 1,
      borderBottomColor: colors.divider,
    },
    offlineBannerText: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.warning,
    },
    centerContainer: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 32,
    },
    emptyIconCircle: {
      width: 76,
      height: 76,
      borderRadius: 38,
      backgroundColor: colors.primaryLight,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 16,
    },
    emptyTitle: {
      fontSize: 17,
      fontWeight: '700',
      color: colors.textPrimary,
      marginBottom: 6,
    },
    emptySubtitle: {
      fontSize: 13.5,
      color: colors.textSecondary,
      textAlign: 'center',
      lineHeight: 20,
    },
    listContent: {
      paddingHorizontal: 12,
      paddingVertical: 10,
    },
    rowWrapper: {
      width: '100%',
    },
    datePillContainer: {
      alignItems: 'center',
      marginVertical: 12,
    },
    datePill: {
      backgroundColor: darkMode ? '#262626' : '#E9ECEF',
      paddingHorizontal: 12,
      paddingVertical: 4,
      borderRadius: 12,
    },
    datePillText: {
      fontSize: 11,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    msgRow: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      marginBottom: 4,
    },
    msgRowOwn: {
      justifyContent: 'flex-end',
    },
    msgRowOther: {
      justifyContent: 'flex-start',
    },
    avatarSlot: {
      width: 32,
      marginEnd: 8,
      alignItems: 'center',
    },
    avatar: {
      width: 30,
      height: 30,
      borderRadius: 15,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
    },
    avatarImage: {
      width: 30,
      height: 30,
      borderRadius: 15,
    },
    avatarText: {
      fontSize: 11,
      fontWeight: '700',
    },
    bubble: {
      maxWidth: '78%',
      paddingHorizontal: 13,
      paddingVertical: 9,
      borderRadius: 16,
      marginTop: 4,
    },
    bubbleGrouped: {
      marginTop: 2,
    },
    bubbleOwn: {
      backgroundColor: colors.primaryDark,
      borderBottomEndRadius: 4,
    },
    bubbleOther: {
      backgroundColor: colors.surface,
      borderBottomStartRadius: 4,
      borderWidth: 1,
      borderColor: colors.border,
    },
    senderName: {
      fontSize: 11.5,
      fontWeight: '700',
      color: colors.primary,
      marginBottom: 3,
    },
    messageText: {
      fontSize: 14.5,
      lineHeight: 20,
    },
    messageTextOwn: {
      color: '#FFFFFF',
    },
    messageTextOther: {
      color: colors.textPrimary,
    },
    metaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-end',
      marginTop: 4,
    },
    timeText: {
      fontSize: 10.5,
    },
    timeTextOwn: {
      color: 'rgba(255,255,255,0.8)',
    },
    timeTextOther: {
      color: colors.textTertiary,
    },
    loadMoreBtn: {
      alignSelf: 'center',
      marginVertical: 10,
      paddingHorizontal: 16,
      paddingVertical: 8,
      borderRadius: 16,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      minHeight: 36,
      justifyContent: 'center',
      alignItems: 'center',
    },
    loadMoreText: {
      fontSize: 12.5,
      fontWeight: '600',
      color: colors.primary,
    },
    composerBar: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      paddingHorizontal: 12,
      paddingTop: 8,
      backgroundColor: colors.surface,
      borderTopWidth: 1,
      borderTopColor: colors.divider,
      gap: 8,
    },
    inputWrapper: {
      flex: 1,
      backgroundColor: colors.inputBg,
      borderRadius: 22,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: 14,
      paddingVertical: Platform.OS === 'ios' ? 9 : 4,
      maxHeight: 110,
      minHeight: 44,
      justifyContent: 'center',
    },
    input: {
      fontSize: 14.5,
      color: colors.textPrimary,
      maxHeight: 96,
      paddingVertical: Platform.OS === 'android' ? 4 : 0,
    },
    sendBtn: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    sendBtnDisabled: {
      opacity: 0.45,
    },
  });
