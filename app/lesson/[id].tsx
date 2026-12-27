import { LanguageCode, Lesson } from "@/types/learning";
import { useAuth, useUser } from "@clerk/expo";
import { Ionicons } from "@expo/vector-icons";
import {
  Call,
  StreamCall,
  StreamVideo,
  StreamVideoClient,
  useCallStateHooks,
} from "@stream-io/video-react-native-sdk";
import * as Haptics from "expo-haptics";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import Animated, {
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";

import { images } from "@/constants/images";
import { colors } from "@/constants/theme";
import { LESSONS } from "@/data/lessons";
import { posthog } from "@/lib/posthog";
import { useLanguageStore } from "@/store/languageStore";
import {
  ChatTranscriptMessage,
  useLearningStore,
} from "@/store/learningStore";

type CallStatus = "idle" | "connecting" | "joined" | "error";
type AgentStatus = "idle" | "connecting" | "connected" | "failed";
type StreamingCaption = { speaker: "agent" | "user"; text: string };

interface StreamCustomEvent {
  custom?: {
    type?: string;
    speaker?: "agent" | "user";
    text?: string;
  };
}

export default function LessonScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { user, isLoaded } = useUser();
  const { getToken } = useAuth();
  const { selectedLanguage } = useLanguageStore();
  const { completeLesson } = useLearningStore();

  const lesson = LESSONS.find((l) => l.id === id);

  const [client, setClient] = useState<StreamVideoClient | null>(null);
  const [call, setCall] = useState<Call | null>(null);
  const [callStatus, setCallStatus] = useState<CallStatus>("idle");
  const [agentStatus, setAgentStatus] = useState<AgentStatus>("idle");
  const [showCompleteModal, setShowCompleteModal] = useState(false);
  const [turnCount, setTurnCount] = useState(0);

  const callRef = useRef<Call | null>(null);
  const clientRef = useRef<StreamVideoClient | null>(null);
  const agentSessionRef = useRef<string | null>(null);
  const lessonStartTimeRef = useRef<number | null>(null);
  const abandonedRef = useRef(false);
  const transcriptRef = useRef<ChatTranscriptMessage[]>([]);

  const handleTranscriptUpdate = useCallback(
    (messages: ChatTranscriptMessage[]) => {
      transcriptRef.current = messages;
      setTurnCount(messages.length);
    },
    [],
  );

  useEffect(() => {
    if (!isLoaded || !user || !lesson) return;

    lessonStartTimeRef.current = Date.now();
    abandonedRef.current = false;
    const lessonNumber = LESSONS.findIndex((l) => l.id === lesson.id) + 1;
    posthog.capture("lesson_started", {
      lesson_id: lesson.id,
      language: selectedLanguage ?? lesson.id.split("-")[0],
      lesson_number: lessonNumber,
    });

    startCall();

    return () => {
      if (!abandonedRef.current) {
        abandonedRef.current = true;
        posthog.capture("lesson_abandoned", {
          lesson_id: lesson.id,
          time_into_lesson_seconds: lessonStartTimeRef.current
            ? Math.floor((Date.now() - lessonStartTimeRef.current) / 1000)
            : 0,
          last_question_index: 0,
        });
      }
      callRef.current?.leave().catch(console.error);
      clientRef.current?.disconnectUser().catch(console.error);
      stopAgentSession(callRef.current?.id ?? null, agentSessionRef.current);
    };
  }, [isLoaded, user, lesson]);

  async function startCall() {
    if (!user || !lesson) return;
    setCallStatus("connecting");

    try {
      const clerkToken = await getToken();
      if (!clerkToken) throw new Error("Not authenticated");
      const res = await fetch("/api/stream-token", {
        headers: { Authorization: `Bearer ${clerkToken}` },
      });
      if (!res.ok) throw new Error("Token fetch failed");
      const { token, apiKey } = await res.json();

      const streamClient = StreamVideoClient.getOrCreateInstance({
        apiKey,
        token,
        user: {
          id: user.id,
          name: user.fullName ?? user.id,
          image: user.imageUrl || undefined,
        },
      });

      const callId = `lesson-${lesson.id}-${user.id}`;
      const streamCall = streamClient.call("default", callId);
      await streamCall.join({ create: true });

      // This lesson uses voice only; don't publish a camera track.
      await streamCall.camera.disable();

      // Mute mic immediately — push-to-talk mode prevents echo
      try {
        await streamCall.microphone.disable();
      } catch {}

      const language = selectedLanguage ?? (lesson.id.split("-")[0] as string);
      try {
        await streamCall.update({
          custom: {
            lesson_id: lesson.id,
            lesson_title: lesson.title,
            language,
            goals: lesson.goals.map((g) => g.description),
            vocabulary: lesson.vocabulary.map(
              (v) => `${v.word}: ${v.translation}`,
            ),
            phrases: lesson.phrases.map((p) => p.text),
            topics: lesson.aiTeacherPrompt.topics,
            system_prompt: lesson.aiTeacherPrompt.systemPrompt,
            intro_message: lesson.aiTeacherPrompt.introMessage,
          },
        });
      } catch (updateErr) {
        console.warn(
          "[lesson] call.update failed (agent will use default prompts):",
          updateErr,
        );
      }

      // Start live captions — transcribes both teacher and student speech in real time
      try {
        await streamCall.startClosedCaptions();
      } catch (e) {
        console.warn("[lesson] startClosedCaptions failed:", e);
      }

      callRef.current = streamCall;
      clientRef.current = streamClient;
      setClient(streamClient);
      setCall(streamCall);
      setCallStatus("joined");

      startAgentSession(callId);
    } catch (err) {
      console.error("Stream call error:", err);
      setCallStatus("error");
    }
  }

  async function startAgentSession(callId: string) {
    setAgentStatus("connecting");
    try {
      const res = await fetch("/api/agent-session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ callId, callType: "default" }),
      });
      if (res.ok) {
        const { session_id } = await res.json();
        agentSessionRef.current = session_id ?? null;
        setAgentStatus("connected");
      } else {
        const errBody = await res.json().catch(() => ({}));
        console.error("[lesson] agent-session failed:", res.status, errBody);
        setAgentStatus("failed");
      }
    } catch (err) {
      console.error("[lesson] agent-session network error:", err);
      setAgentStatus("failed");
    }
  }

  function stopAgentSession(callId: string | null, sessionId: string | null) {
    if (!callId || !sessionId) return;
    fetch(
      `/api/agent-session?callId=${encodeURIComponent(callId)}&sessionId=${encodeURIComponent(sessionId)}`,
      { method: "DELETE" },
    ).catch(() => {});
  }

  async function disconnectCall() {
    const callId = callRef.current?.id ?? null;
    const sessionId = agentSessionRef.current;
    try {
      await callRef.current?.leave();
      clientRef.current?.disconnectUser();
    } catch {}
    callRef.current = null;
    clientRef.current = null;
    agentSessionRef.current = null;
    stopAgentSession(callId, sessionId);
  }

  async function handleLeave() {
    if (!abandonedRef.current) {
      abandonedRef.current = true;
      posthog.capture("lesson_abandoned", {
        lesson_id: lesson?.id ?? id,
        time_into_lesson_seconds: lessonStartTimeRef.current
          ? Math.floor((Date.now() - lessonStartTimeRef.current) / 1000)
          : 0,
        last_question_index: 0,
      });
    }
    await disconnectCall();
    router.back();
  }

  async function handleFinishLesson() {
    if (!lesson) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
      () => {},
    );
    abandonedRef.current = true;

    const languageCode =
      selectedLanguage ?? (lesson.id.split("-")[0] as LanguageCode);
    completeLesson(lesson.id, lesson.xpReward, {
      id: `${lesson.id}-${Date.now()}`,
      lessonId: lesson.id,
      lessonTitle: lesson.title,
      languageCode,
      completedAt: new Date().toISOString(),
      xpEarned: lesson.xpReward,
      messages: transcriptRef.current,
    });

    posthog.capture("lesson_completed", {
      lesson_id: lesson.id,
      language: languageCode,
      xp_earned: lesson.xpReward,
      turns_count: transcriptRef.current.length,
    });

    await disconnectCall();
    setShowCompleteModal(true);
  }

  if (!lesson) {
    return (
      <SafeAreaView
        style={{ flex: 1, backgroundColor: colors.neutral.background }}
      >
        <View className="flex-1 items-center justify-center">
          <Text className="font-poppins text-sm text-text-secondary">
            Lesson not found
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  const displayStatus = getDisplayStatus(callStatus, agentStatus);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#fff" }}>
      {/* Header — back left, lesson title center, Finish pill right */}
      <View className="flex-row items-center justify-between px-4 pt-2 pb-2 border-b border-border">
        <TouchableOpacity
          onPress={handleLeave}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          className="w-10 h-10 rounded-full items-center justify-center bg-surface"
        >
          <Ionicons
            name="chevron-back"
            size={22}
            color={colors.neutral.textPrimary}
          />
        </TouchableOpacity>

        <View className="flex-1 items-center px-2">
          <Text
            className="font-poppins-semibold text-base text-text-primary"
            numberOfLines={1}
          >
            AI Voice Teacher
          </Text>
          <View className="flex-row items-center gap-1.5 mt-0.5">
            <View
              className="w-2 h-2 rounded-full"
              style={{ backgroundColor: displayStatus.color }}
            />
            <Text
              className="font-poppins-medium text-[11px]"
              style={{ color: displayStatus.color }}
            >
              {displayStatus.label}
            </Text>
          </View>
        </View>

        <TouchableOpacity
          onPress={handleFinishLesson}
          activeOpacity={0.85}
          className="bg-lingua-green rounded-full px-3.5 py-2"
        >
          <Text className="font-poppins-semibold text-xs text-white">
            Finish
          </Text>
        </TouchableOpacity>
      </View>

      {/* Main voice + persistent chat transcript area */}
      {callStatus === "joined" && client && call ? (
        <StreamVideo client={client}>
          <StreamCall call={call}>
            <ActiveCallContent
              agentStatus={agentStatus}
              lesson={lesson}
              call={call}
              onRetry={() => startAgentSession(call.id)}
              onTranscriptUpdate={handleTranscriptUpdate}
            />
          </StreamCall>
        </StreamVideo>
      ) : (
        <View className="flex-1 justify-between">
          <View className="flex-1 items-center justify-center px-6">
            <Image
              source={images.mascotWelcome}
              contentFit="contain"
              style={styles.preJoinMascot}
            />
            {callStatus === "connecting" && (
              <View className="flex-row items-center bg-surface rounded-2xl px-5 py-4 mt-4 border border-border">
                <ActivityIndicator
                  size="small"
                  color={colors.primary.purple}
                  style={{ marginRight: 12 }}
                />
                <View>
                  <Text className="font-poppins-semibold text-sm text-text-primary">
                    Connecting to AI Teacher...
                  </Text>
                  <Text className="font-poppins text-xs text-text-secondary">
                    Setting up your voice lesson
                  </Text>
                </View>
              </View>
            )}
            {callStatus === "error" && (
              <View className="flex-row items-center bg-surface rounded-2xl px-5 py-4 mt-4 border border-border gap-3">
                <View>
                  <Text className="font-poppins-semibold text-sm text-text-primary">
                    Connection failed
                  </Text>
                  <Text className="font-poppins text-xs text-text-secondary">
                    Tap to retry joining the lesson
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={startCall}
                  className="w-10 h-10 rounded-full bg-white items-center justify-center border border-border"
                >
                  <Ionicons
                    name="refresh-outline"
                    size={20}
                    color={colors.primary.purple}
                  />
                </TouchableOpacity>
              </View>
            )}
          </View>
          <View className="items-center pb-6 pt-3 border-t border-border bg-white">
            <DisabledMicButton callStatus={callStatus} />
          </View>
        </View>
      )}

      {/* Lesson Completion Modal */}
      <Modal
        visible={showCompleteModal}
        transparent
        animationType="fade"
        onRequestClose={() => {
          setShowCompleteModal(false);
          router.back();
        }}
      >
        <View style={styles.modalBackdrop}>
          <View className="bg-white rounded-3xl p-6 mx-6 items-center w-[86%]">
            <Image
              source={images.treasure}
              contentFit="contain"
              style={{ width: 96, height: 96, marginBottom: 12 }}
            />
            <Text className="font-poppins-bold text-[22px] text-text-primary text-center">
              Lesson Complete!
            </Text>
            <Text className="font-poppins text-sm text-text-secondary text-center mt-1 mb-5">
              You practiced {lesson.title} with your AI Teacher.
            </Text>

            <View className="flex-row w-full gap-3 mb-6">
              <View className="flex-1 bg-[#FFF5E8] rounded-2xl py-3 items-center">
                <Text className="font-poppins text-xs text-text-secondary">
                  XP Earned
                </Text>
                <Text className="font-poppins-bold text-xl text-streak mt-0.5">
                  +{lesson.xpReward} XP
                </Text>
              </View>
              <View className="flex-1 bg-[#EDE9FE] rounded-2xl py-3 items-center">
                <Text className="font-poppins text-xs text-text-secondary">
                  Messages
                </Text>
                <Text className="font-poppins-bold text-xl text-lingua-purple mt-0.5">
                  {turnCount}
                </Text>
              </View>
            </View>

            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => {
                setShowCompleteModal(false);
                router.back();
              }}
              className="w-full bg-lingua-purple rounded-2xl py-3.5 items-center"
            >
              <Text className="font-poppins-semibold text-base text-white">
                Continue
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

// Rendered inside StreamCall — accesses mic state & live transcript custom events
function ActiveCallContent({
  agentStatus,
  lesson,
  call,
  onRetry,
  onTranscriptUpdate,
}: {
  agentStatus: AgentStatus;
  lesson: Lesson;
  call: Call;
  onRetry: () => void;
  onTranscriptUpdate: (messages: ChatTranscriptMessage[]) => void;
}) {
  const { useMicrophoneState } = useCallStateHooks();
  const {
    microphone,
    isEnabled: micIsEnabled,
    mediaStream,
  } = useMicrophoneState();

  const [isHeld, setIsHeld] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatTranscriptMessage[]>([]);
  const [streaming, setStreaming] = useState<StreamingCaption | null>(null);

  const streamingRef = useRef<StreamingCaption | null>(null);
  const commitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const micOperationRef = useRef(0);
  const listRef = useRef<FlatList<ChatTranscriptMessage>>(null);

  // Reanimated pulse for active teacher avatar & mic button
  const avatarPulse = useSharedValue(1);
  const micPulse = useSharedValue(1);

  const isTeacherSpeaking = streaming?.speaker === "agent";

  useEffect(() => {
    if (isTeacherSpeaking) {
      avatarPulse.value = withRepeat(
        withSequence(
          withTiming(1.16, { duration: 550 }),
          withTiming(1, { duration: 550 }),
        ),
        -1,
        false,
      );
    } else {
      avatarPulse.value = withTiming(1, { duration: 200 });
    }
  }, [isTeacherSpeaking, avatarPulse]);

  useEffect(() => {
    if (isHeld) {
      micPulse.value = withRepeat(
        withSequence(
          withTiming(1.18, { duration: 450 }),
          withTiming(1.04, { duration: 450 }),
        ),
        -1,
        false,
      );
    } else {
      micPulse.value = withTiming(1, { duration: 180 });
    }
  }, [isHeld, micPulse]);

  const avatarRingStyle = useAnimatedStyle(() => ({
    transform: [{ scale: avatarPulse.value }],
    opacity: isTeacherSpeaking ? 0.35 : 0,
  }));

  const micRingStyle = useAnimatedStyle(() => ({
    transform: [{ scale: micPulse.value }],
    opacity: isHeld ? 0.3 : 0,
  }));

  const commitMessage = useCallback((speaker: "agent" | "user", raw: string) => {
    const text = raw.trim();
    if (!text) return;
    setMessages((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.speaker === speaker && last.text === text) {
        return prev;
      }
      return [
        ...prev,
        {
          id: `${speaker}-${Date.now()}-${prev.length}`,
          speaker,
          text,
          timestamp: Date.now(),
        },
      ];
    });
  }, []);

  useEffect(() => {
    onTranscriptUpdate(messages);
  }, [messages, onTranscriptUpdate]);

  useEffect(() => {
    const unsubscribe = call.on("custom", (event: StreamCustomEvent) => {
      const data = event?.custom ?? {};
      const speaker: "agent" | "user" =
        data.speaker === "user" ? "user" : "agent";
      const text = data.text ?? "";

      if (data.type === "transcript_partial" && text) {
        // If the other speaker had an uncommitted partial, commit it first
        if (streamingRef.current && streamingRef.current.speaker !== speaker) {
          commitMessage(
            streamingRef.current.speaker,
            streamingRef.current.text,
          );
        }
        const next: StreamingCaption = { speaker, text };
        streamingRef.current = next;
        setStreaming(next);

        if (commitTimerRef.current) clearTimeout(commitTimerRef.current);
        commitTimerRef.current = setTimeout(() => {
          if (streamingRef.current) {
            commitMessage(
              streamingRef.current.speaker,
              streamingRef.current.text,
            );
            streamingRef.current = null;
            setStreaming(null);
          }
        }, 4000);
      } else if (data.type === "transcript_final" && text) {
        if (commitTimerRef.current) clearTimeout(commitTimerRef.current);
        commitMessage(speaker, text);
        if (streamingRef.current?.speaker === speaker) {
          streamingRef.current = null;
          setStreaming(null);
        }
      }
    });

    return () => {
      unsubscribe();
      if (commitTimerRef.current) clearTimeout(commitTimerRef.current);
    };
  }, [call, commitMessage]);

  useEffect(() => {
    if (messages.length > 0 || streaming) {
      const timer = setTimeout(() => {
        listRef.current?.scrollToEnd({ animated: true });
      }, 60);
      return () => clearTimeout(timer);
    }
  }, [messages, streaming]);

  const isReady = agentStatus === "connected";
  const hasLiveAudioTrack =
    mediaStream?.getAudioTracks().some(
      (track) => track.enabled && track.readyState === "live",
    ) ?? false;
  const highlightWords = lesson.vocabulary.map((v) => v.word);

  async function handlePressIn() {
    if (!isReady) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    const operation = ++micOperationRef.current;
    setIsHeld(true);
    setMicError(null);
    try {
      await microphone.enable();
      // A quick release can happen while Android is still opening the mic.
      if (operation !== micOperationRef.current) {
        await microphone.disable();
      }
    } catch (error) {
      if (operation !== micOperationRef.current) return;
      console.error("[lesson] microphone enable failed:", error);
      setIsHeld(false);
      setMicError(
        "Mic didn’t start. Check app microphone permission and try again.",
      );
    }
  }

  async function handlePressOut() {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    ++micOperationRef.current;
    setIsHeld(false);
    try {
      await microphone.disable();
    } catch (error) {
      console.error("[lesson] microphone disable failed:", error);
      setMicError("Mic couldn’t stop cleanly. Try pressing the mic again.");
    }
  }

  return (
    <View className="flex-1 bg-surface">
      {/* Compact Voice Teacher Banner */}
      <View className="bg-white px-4 py-3 border-b border-border">
        <View className="flex-row items-center gap-3">
          <View className="w-14 h-14 items-center justify-center">
            <Animated.View style={[styles.avatarPulseRing, avatarRingStyle]} />
            <View className="w-12 h-12 rounded-full bg-[#EDE9FE] items-center justify-center overflow-hidden">
              <Image
                source={images.mascotWelcome}
                contentFit="contain"
                style={{ width: 42, height: 42 }}
              />
            </View>
          </View>

          <View className="flex-1">
            <Text className="font-poppins-semibold text-sm text-text-primary">
              AI Voice Teacher
            </Text>
            <Text className="font-poppins text-xs text-text-secondary">
              {isTeacherSpeaking
                ? "Speaking..."
                : isHeld
                  ? "Listening to you..."
                  : agentStatus === "connected"
                    ? "Hold the mic below to reply"
                    : "Joining your lesson..."}
            </Text>
          </View>

          {isTeacherSpeaking && <SpeakingBars />}

          {agentStatus === "failed" && (
            <TouchableOpacity
              onPress={onRetry}
              className="flex-row items-center gap-1 bg-[#EDE9FE] rounded-full px-3 py-1.5"
            >
              <Ionicons
                name="refresh-outline"
                size={15}
                color={colors.primary.purple}
              />
              <Text className="font-poppins-semibold text-xs text-lingua-purple">
                Retry
              </Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Scrollable Persistent Chat Transcript */}
      <FlatList
        ref={listRef}
        data={messages}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.chatListContent}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          !streaming && agentStatus === "connecting" ? (
            <View className="items-center justify-center py-10 px-6">
              <View className="flex-row items-center bg-white rounded-2xl px-5 py-4 border border-border">
                <ActivityIndicator
                  size="small"
                  color={colors.primary.purple}
                  style={{ marginRight: 12 }}
                />
                <View>
                  <Text className="font-poppins-semibold text-sm text-text-primary">
                    Starting lesson...
                  </Text>
                  <Text className="font-poppins text-xs text-text-secondary">
                    Your AI teacher will greet you shortly
                  </Text>
                </View>
              </View>
            </View>
          ) : null
        }
        renderItem={({ item }) => (
          <ChatBubble
            speaker={item.speaker}
            text={item.text}
            highlightWords={highlightWords}
          />
        )}
        ListFooterComponent={
          streaming ? (
            <ChatBubble
              speaker={streaming.speaker}
              text={streaming.text}
              highlightWords={highlightWords}
              isStreaming
            />
          ) : null
        }
      />

      {/* Push-to-Talk Bottom Bar */}
      <View className="bg-white border-t border-border pt-3 pb-4 px-5 items-center">
        <View className="items-center justify-center w-24 h-24">
          <Animated.View style={[styles.micPulseRing, micRingStyle]} />
          <Pressable
            onPressIn={handlePressIn}
            onPressOut={handlePressOut}
            disabled={!isReady}
            style={({ pressed }) => [
              styles.micButtonOuter,
              (pressed || isHeld) && styles.micButtonOuterActive,
            ]}
          >
            <View
              style={[
                styles.micButtonInner,
                !isReady && styles.micButtonDisabled,
                isHeld && styles.micButtonActive,
              ]}
            >
              <Ionicons name="mic" size={30} color="#fff" />
            </View>
          </Pressable>
        </View>

        <Text
          className="font-poppins-semibold text-xs mt-1"
          style={{
            color: isHeld
              ? colors.primary.purple
              : colors.neutral.textSecondary,
          }}
        >
          {isHeld
            ? micIsEnabled && hasLiveAudioTrack
              ? "Listening — speak now"
              : "Starting microphone..."
            : isReady
              ? "Hold to speak"
              : "Waiting for teacher..."}
        </Text>

        {micError ? (
          <Text className="font-poppins text-xs text-error mt-1 text-center">
            {micError}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

function SpeakingBars() {
  const bar1 = useSharedValue(8);
  const bar2 = useSharedValue(18);
  const bar3 = useSharedValue(10);

  useEffect(() => {
    bar1.value = withRepeat(
      withSequence(
        withTiming(20, { duration: 280 }),
        withTiming(7, { duration: 280 }),
      ),
      -1,
      false,
    );
    bar2.value = withRepeat(
      withSequence(
        withTiming(9, { duration: 220 }),
        withTiming(24, { duration: 220 }),
      ),
      -1,
      false,
    );
    bar3.value = withRepeat(
      withSequence(
        withTiming(18, { duration: 310 }),
        withTiming(6, { duration: 310 }),
      ),
      -1,
      false,
    );
  }, [bar1, bar2, bar3]);

  const s1 = useAnimatedStyle(() => ({ height: bar1.value }));
  const s2 = useAnimatedStyle(() => ({ height: bar2.value }));
  const s3 = useAnimatedStyle(() => ({ height: bar3.value }));

  return (
    <View className="flex-row items-center gap-1 h-7 px-2.5 rounded-full bg-[#EDE9FE]">
      <Animated.View style={[styles.speakingBar, s1]} />
      <Animated.View style={[styles.speakingBar, s2]} />
      <Animated.View style={[styles.speakingBar, s3]} />
    </View>
  );
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function renderFormattedTranscript(
  text: string,
  highlightWords: string[],
  isTeacher: boolean,
) {
  if (!isTeacher) {
    return text;
  }

  // Highlight quoted words ("Hola", 'Hola') and any lesson vocabulary words
  const vocabPattern = highlightWords
    .filter((w) => w.trim().length > 1)
    .sort((a, b) => b.length - a.length)
    .map(escapeRegExp);

  const partsPattern = [
    `"[^"]+"`,
    `¡[^!]+!`,
    `¿[^?]+\\?`,
    ...(vocabPattern.length > 0 ? [`\\b(?:${vocabPattern.join("|")})\\b`] : []),
  ].join("|");

  const regex = new RegExp(`(${partsPattern})`, "gi");
  const segments = text.split(regex);

  return segments.map((segment, index) => {
    if (!segment) return null;
    const isHighlighted = index % 2 === 1;
    if (isHighlighted) {
      return (
        <Text
          key={index}
          className="font-poppins-bold text-lingua-purple"
        >
          {segment}
        </Text>
      );
    }
    return <Text key={index}>{segment}</Text>;
  });
}

function ChatBubble({
  speaker,
  text,
  highlightWords = [],
  isStreaming = false,
}: {
  speaker: "agent" | "user";
  text: string;
  highlightWords?: string[];
  isStreaming?: boolean;
}) {
  const isTeacher = speaker === "agent";

  return (
    <Animated.View
      entering={FadeInDown.duration(180)}
      style={[
        styles.bubbleRow,
        isTeacher ? styles.bubbleRowLeft : styles.bubbleRowRight,
      ]}
    >
      <View
        className={`max-w-[84%] rounded-2xl px-4 py-3 ${
          isTeacher
            ? "bg-white border border-border rounded-tl-sm"
            : "bg-lingua-purple rounded-tr-sm"
        }`}
        style={isTeacher ? styles.teacherBubbleShadow : undefined}
      >
        <Text
          className={`font-poppins-semibold text-[11px] mb-1 ${
            isTeacher ? "text-lingua-purple" : "text-white/75"
          }`}
        >
          {isTeacher ? "AI Teacher" : "You"}
          {isStreaming ? " · ..." : ""}
        </Text>
        <Text
          className={`font-poppins text-sm leading-5 ${
            isTeacher ? "text-text-primary" : "text-white"
          }`}
        >
          {renderFormattedTranscript(text, highlightWords, isTeacher)}
        </Text>
      </View>
    </Animated.View>
  );
}

function DisabledMicButton({ callStatus }: { callStatus: CallStatus }) {
  return (
    <View className="items-center">
      <View style={styles.micButtonOuter}>
        <View style={[styles.micButtonInner, styles.micButtonDisabled]}>
          <Ionicons name="mic" size={30} color="#fff" />
        </View>
      </View>
      <Text className="font-poppins-medium text-xs text-text-secondary mt-2">
        {callStatus === "error"
          ? "Connection error"
          : "Connecting to lesson..."}
      </Text>
    </View>
  );
}

function getDisplayStatus(callStatus: CallStatus, agentStatus: AgentStatus) {
  if (callStatus === "error") {
    return { label: "Connection failed", color: colors.semantic.error };
  }
  if (callStatus !== "joined") {
    return { label: "Connecting...", color: colors.semantic.streak };
  }
  if (agentStatus === "connected") {
    return { label: "Online · Voice ready", color: colors.semantic.success };
  }
  if (agentStatus === "failed") {
    return { label: "Teacher unavailable", color: colors.semantic.error };
  }
  return { label: "Teacher joining...", color: colors.semantic.streak };
}

const styles = StyleSheet.create({
  preJoinMascot: {
    width: 160,
    height: 160,
    opacity: 0.7,
  },
  avatarPulseRing: {
    position: "absolute",
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: colors.primary.purple,
  },
  speakingBar: {
    width: 3.5,
    borderRadius: 2,
    backgroundColor: colors.primary.purple,
  },
  chatListContent: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    flexGrow: 1,
  },
  bubbleRow: {
    marginBottom: 10,
    flexDirection: "row",
  },
  bubbleRowLeft: {
    justifyContent: "flex-start",
  },
  bubbleRowRight: {
    justifyContent: "flex-end",
  },
  teacherBubbleShadow: {
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 1,
  },
  micPulseRing: {
    position: "absolute",
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: colors.primary.purple,
  },
  micButtonOuter: {
    width: 78,
    height: 78,
    borderRadius: 39,
    backgroundColor: "#EDE9FE",
    alignItems: "center",
    justifyContent: "center",
  },
  micButtonOuterActive: {
    backgroundColor: "#DDD6FE",
  },
  micButtonInner: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.primary.purple,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: colors.primary.purple,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 6,
  },
  micButtonActive: {
    backgroundColor: colors.primary.deepPurple,
    transform: [{ scale: 1.06 }],
  },
  micButtonDisabled: {
    backgroundColor: "#C4B5FD",
    shadowOpacity: 0,
    elevation: 0,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0, 19, 40, 0.55)",
    alignItems: "center",
    justifyContent: "center",
  },
});
