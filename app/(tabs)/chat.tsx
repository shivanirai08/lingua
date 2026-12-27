import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  FlatList,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";

import { colors } from "@/constants/theme";
import { posthog } from "@/lib/posthog";
import { CompletedSession, useLearningStore } from "@/store/learningStore";

function formatSessionDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function ChatScreen() {
  const router = useRouter();
  const { sessionHistory } = useLearningStore();
  const [selectedSession, setSelectedSession] =
    useState<CompletedSession | null>(null);

  useEffect(() => {
    posthog.capture("chat_viewed");
  }, []);

  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: colors.neutral.background }}
    >
      <View className="px-5 pt-4 pb-3 border-b border-border">
        <Text className="font-poppins-bold text-2xl text-text-primary">
          Lesson Transcripts
        </Text>
        <Text className="font-poppins text-xs text-text-secondary mt-0.5">
          Review everything you practiced with your AI Voice Teacher
        </Text>
      </View>

      {sessionHistory.length === 0 ? (
        <View className="flex-1 items-center justify-center px-8">
          <View className="w-16 h-16 rounded-full bg-[#EDE9FE] items-center justify-center mb-4">
            <Ionicons
              name="chatbubbles-outline"
              size={30}
              color={colors.primary.purple}
            />
          </View>
          <Text className="font-poppins-semibold text-base text-text-primary text-center">
            No transcripts yet
          </Text>
          <Text className="font-poppins text-xs text-text-secondary text-center mt-1 mb-5">
            Finish a voice lesson with your AI Teacher and your full conversation
            will be saved here for easy review.
          </Text>
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(
                () => {},
              );
              router.push("/ai-teacher");
            }}
            className="bg-lingua-purple rounded-2xl px-6 py-3"
          >
            <Text className="font-poppins-semibold text-sm text-white">
              Start a Voice Lesson
            </Text>
          </TouchableOpacity>
        </View>
      ) : (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
        >
          <View className="gap-3">
            {sessionHistory.map((session, index) => (
              <Animated.View
                key={session.id}
                entering={FadeInDown.delay(index * 50).duration(240)}
              >
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => {
                    Haptics.impactAsync(
                      Haptics.ImpactFeedbackStyle.Light,
                    ).catch(() => {});
                    setSelectedSession(session);
                  }}
                  className="bg-white rounded-2xl p-4 border border-border"
                  style={styles.cardShadow}
                >
                  <View className="flex-row items-center justify-between mb-1">
                    <Text className="font-poppins-semibold text-sm text-text-primary flex-1 pr-2">
                      {session.lessonTitle}
                    </Text>
                    <View className="bg-[#FFF5E8] rounded-full px-2.5 py-0.5">
                      <Text className="font-poppins-semibold text-[11px] text-streak">
                        +{session.xpEarned} XP
                      </Text>
                    </View>
                  </View>
                  <View className="flex-row items-center justify-between mt-1">
                    <Text className="font-poppins text-xs text-text-secondary">
                      {formatSessionDate(session.completedAt)} ·{" "}
                      {session.messages.length} messages
                    </Text>
                    <Ionicons
                      name="chevron-forward"
                      size={16}
                      color={colors.neutral.textSecondary}
                    />
                  </View>
                </TouchableOpacity>
              </Animated.View>
            ))}
          </View>
        </ScrollView>
      )}

      {/* Full Transcript Modal */}
      <Modal
        visible={selectedSession !== null}
        animationType="slide"
        onRequestClose={() => setSelectedSession(null)}
      >
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.neutral.surface }}>
          <View className="flex-row items-center justify-between px-4 py-3 bg-white border-b border-border">
            <TouchableOpacity
              onPress={() => setSelectedSession(null)}
              className="w-10 h-10 rounded-full bg-surface items-center justify-center"
            >
              <Ionicons
                name="close"
                size={22}
                color={colors.neutral.textPrimary}
              />
            </TouchableOpacity>
            <View className="flex-1 items-center px-2">
              <Text
                className="font-poppins-semibold text-base text-text-primary"
                numberOfLines={1}
              >
                {selectedSession?.lessonTitle}
              </Text>
              <Text className="font-poppins text-[11px] text-text-secondary">
                {selectedSession
                  ? formatSessionDate(selectedSession.completedAt)
                  : ""}
              </Text>
            </View>
            <View className="w-10" />
          </View>

          <FlatList
            data={selectedSession?.messages ?? []}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.transcriptList}
            ListEmptyComponent={
              <View className="items-center py-12">
                <Text className="font-poppins text-sm text-text-secondary">
                  No messages were recorded in this session.
                </Text>
              </View>
            }
            renderItem={({ item }) => {
              const isTeacher = item.speaker === "agent";
              return (
                <View
                  style={[
                    styles.bubbleRow,
                    isTeacher ? styles.bubbleLeft : styles.bubbleRight,
                  ]}
                >
                  <View
                    className={`max-w-[84%] rounded-2xl px-4 py-3 ${
                      isTeacher
                        ? "bg-white border border-border rounded-tl-sm"
                        : "bg-lingua-purple rounded-tr-sm"
                    }`}
                  >
                    <Text
                      className={`font-poppins-semibold text-[11px] mb-1 ${
                        isTeacher ? "text-lingua-purple" : "text-white/75"
                      }`}
                    >
                      {isTeacher ? "AI Teacher" : "You"}
                    </Text>
                    <Text
                      className={`font-poppins text-sm leading-5 ${
                        isTeacher ? "text-text-primary" : "text-white"
                      }`}
                    >
                      {item.text}
                    </Text>
                  </View>
                </View>
              );
            }}
          />
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 100,
  },
  cardShadow: {
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  transcriptList: {
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  bubbleRow: {
    marginBottom: 10,
    flexDirection: "row",
  },
  bubbleLeft: {
    justifyContent: "flex-start",
  },
  bubbleRight: {
    justifyContent: "flex-end",
  },
});
