import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useState } from "react";
import {
  Image as RNImage,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";

import { LessonCard } from "@/components/LessonCard";
import { images } from "@/constants/images";
import { colors } from "@/constants/theme";
import { LESSONS } from "@/data/lessons";
import { UNITS } from "@/data/units";
import { useLanguageStore } from "@/store/languageStore";
import { useLearningStore } from "@/store/learningStore";
import { Lesson } from "@/types/learning";

export default function LearnScreen() {
  const router = useRouter();
  const { selectedLanguage } = useLanguageStore();
  const { completedLessonIds } = useLearningStore();
  const [activeTab, setActiveTab] = useState<"lessons" | "practice">("lessons");
  const [revealedWords, setRevealedWords] = useState<Record<string, boolean>>(
    {},
  );

  const unit = UNITS.find(
    (u) => u.languageCode === (selectedLanguage ?? "es"),
  );
  const lessons = unit
    ? (unit.lessonIds
        .map((id) => LESSONS.find((l) => l.id === id))
        .filter(Boolean) as Lesson[])
    : [];

  const completedCount = lessons.filter((l) =>
    completedLessonIds.includes(l.id),
  ).length;

  const inProgressIndex = lessons.findIndex(
    (l) => !completedLessonIds.includes(l.id),
  );

  const practiceWords = lessons.flatMap((lesson) =>
    lesson.vocabulary.map((v) => ({
      ...v,
      lessonId: lesson.id,
      lessonTitle: lesson.title,
      key: `${lesson.id}-${v.word}`,
    })),
  );

  function toggleReveal(key: string) {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setRevealedWords((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  if (!unit) {
    return (
      <SafeAreaView
        style={{ flex: 1, backgroundColor: colors.neutral.background }}
      >
        <View className="flex-1 items-center justify-center px-8">
          <Text className="h3 text-center mb-2">No language selected</Text>
          <Text className="body-md text-text-secondary text-center">
            Go to the home screen and pick a language to start learning.
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: colors.neutral.background }}
    >
      {/* Header */}
      <View className="px-5 pt-2 pb-3">
        <View className="flex-row items-center mb-1">
          <TouchableOpacity
            onPress={() => router.navigate("/")}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Ionicons
              name="chevron-back"
              size={24}
              color={colors.neutral.textPrimary}
            />
          </TouchableOpacity>

          <Text
            className="flex-1 text-center font-poppins-semibold text-base text-text-primary"
            numberOfLines={1}
          >
            {unit.title}
          </Text>

          <TouchableOpacity
            onPress={() => router.push("/language-select")}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Ionicons
              name="globe-outline"
              size={22}
              color={colors.neutral.textPrimary}
            />
          </TouchableOpacity>
        </View>

        <Text className="caption text-center">
          Unit {unit.order} · {completedCount}/{lessons.length} lessons
        </Text>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {/* Hero Section */}
        <Animated.View
          entering={FadeInDown.duration(300)}
          style={styles.heroContainer}
        >
          <Image
            source={images.palace}
            contentFit="contain"
            style={styles.heroImage}
          />
          <RNImage
            source={images.mascotWelcome}
            style={styles.mascotImage}
            resizeMode="contain"
          />
        </Animated.View>

        {/* Lessons / Practice tabs */}
        <View className="flex-row border-b border-border mb-5">
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(
                () => {},
              );
              setActiveTab("lessons");
            }}
            className={`pb-3 mr-6 border-b-2 ${
              activeTab === "lessons"
                ? "border-lingua-purple"
                : "border-transparent"
            }`}
          >
            <Text
              className={`font-poppins-semibold text-sm ${
                activeTab === "lessons"
                  ? "text-lingua-purple"
                  : "text-text-secondary"
              }`}
            >
              Lessons
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(
                () => {},
              );
              setActiveTab("practice");
            }}
            className={`pb-3 border-b-2 ${
              activeTab === "practice"
                ? "border-lingua-purple"
                : "border-transparent"
            }`}
          >
            <Text
              className={`font-poppins-semibold text-sm ${
                activeTab === "practice"
                  ? "text-lingua-purple"
                  : "text-text-secondary"
              }`}
            >
              Practice ({practiceWords.length})
            </Text>
          </TouchableOpacity>
        </View>

        {activeTab === "lessons" ? (
          <View className="gap-3">
            {lessons.map((lesson, index) => (
              <Animated.View
                key={lesson.id}
                entering={FadeInDown.delay(index * 60).duration(280)}
              >
                <LessonCard
                  lesson={lesson}
                  index={index}
                  isCompleted={completedLessonIds.includes(lesson.id)}
                  isInProgress={
                    !completedLessonIds.includes(lesson.id) &&
                    index === inProgressIndex
                  }
                  onPress={() => {
                    Haptics.impactAsync(
                      Haptics.ImpactFeedbackStyle.Light,
                    ).catch(() => {});
                    router.push(`/lesson/${lesson.id}`);
                  }}
                />
              </Animated.View>
            ))}
          </View>
        ) : (
          <View className="gap-3">
            <Text className="font-poppins text-xs text-text-secondary mb-1">
              Tap any card to reveal its English meaning and pronunciation.
            </Text>
            {practiceWords.map((item, index) => {
              const isRevealed = Boolean(revealedWords[item.key]);
              return (
                <Animated.View
                  key={item.key}
                  entering={FadeInDown.delay(Math.min(index * 40, 320)).duration(
                    240,
                  )}
                >
                  <TouchableOpacity
                    activeOpacity={0.8}
                    onPress={() => toggleReveal(item.key)}
                    className={`rounded-2xl p-4 border ${
                      isRevealed
                        ? "bg-[#F5F3FF] border-lingua-purple"
                        : "bg-white border-border"
                    }`}
                  >
                    <View className="flex-row items-center justify-between">
                      <View className="flex-row items-center gap-3 flex-1">
                        <Text className="text-2xl">{item.emoji ?? "💬"}</Text>
                        <View className="flex-1">
                          <Text className="font-poppins-bold text-base text-text-primary">
                            {item.word}
                          </Text>
                          {isRevealed ? (
                            <View className="mt-1">
                              <Text className="font-poppins-semibold text-sm text-lingua-purple">
                                {item.translation}
                              </Text>
                              <Text className="font-poppins text-xs text-text-secondary">
                                /{item.pronunciation}/
                              </Text>
                            </View>
                          ) : (
                            <Text className="font-poppins text-xs text-text-secondary mt-0.5">
                              Tap to reveal translation
                            </Text>
                          )}
                        </View>
                      </View>
                      <Ionicons
                        name={isRevealed ? "eye-off-outline" : "eye-outline"}
                        size={18}
                        color={
                          isRevealed
                            ? colors.primary.purple
                            : colors.neutral.textSecondary
                        }
                      />
                    </View>
                  </TouchableOpacity>
                </Animated.View>
              );
            })}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: 20,
    paddingBottom: 100,
  },
  heroContainer: {
    height: 180,
    borderRadius: 20,
    overflow: "hidden",
    backgroundColor: "#EEF2FF",
    marginBottom: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  heroImage: {
    position: "absolute",
    width: "100%",
    height: "100%",
    opacity: 0.3,
  },
  mascotImage: {
    width: 140,
    height: 140,
  },
});
