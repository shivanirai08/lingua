import { useUser } from "@clerk/expo";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import { useEffect } from "react";
import {
  Alert,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import Animated, {
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";

import { images } from "@/constants/images";
import { colors } from "@/constants/theme";
import { LANGUAGES } from "@/data/languages";
import { LESSONS } from "@/data/lessons";
import { UNITS } from "@/data/units";
import { posthog } from "@/lib/posthog";
import { useLanguageStore } from "@/store/languageStore";
import { useLearningStore } from "@/store/learningStore";
import { LanguageCode, Lesson } from "@/types/learning";

function getGreeting(langCode: LanguageCode | null): string {
  switch (langCode) {
    case "es":
      return "Hola";
    case "fr":
      return "Bonjour";
    case "ja":
      return "こんにちは";
    case "de":
      return "Hallo";
    default:
      return "Hello";
  }
}

function getTodayKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export default function HomeScreen() {
  const router = useRouter();
  const { user } = useUser();
  const { selectedLanguage } = useLanguageStore();
  const {
    xpToday,
    dailyGoal,
    streak,
    completedLessonIds,
    sessionHistory,
    ensureToday,
  } = useLearningStore();

  useEffect(() => {
    ensureToday();
  }, [ensureToday]);

  const activeLanguageCode = selectedLanguage ?? "es";
  const language = LANGUAGES.find((l) => l.code === activeLanguageCode);
  const unit = UNITS.find((u) => u.languageCode === activeLanguageCode);

  const unitLessons: Lesson[] = unit
    ? (unit.lessonIds
        .map((lessonId) => LESSONS.find((l) => l.id === lessonId))
        .filter(Boolean) as Lesson[])
    : [];

  const completedInUnit = unitLessons.filter((l) =>
    completedLessonIds.includes(l.id),
  );
  const nextLesson =
    unitLessons.find((l) => !completedLessonIds.includes(l.id)) ??
    unitLessons[0];

  const unitVocabCount = unitLessons.reduce(
    (sum, lesson) => sum + lesson.vocabulary.length,
    0,
  );

  const todayKey = getTodayKey();
  const practicedVoiceToday = sessionHistory.some((s) =>
    s.completedAt.startsWith(todayKey),
  );

  const firstName = user?.firstName ?? "Learner";
  const greeting = getGreeting(activeLanguageCode);
  const xpProgress =
    dailyGoal > 0 ? Math.min((xpToday / dailyGoal) * 100, 100) : 0;

  const progressWidth = useSharedValue(xpProgress);

  useEffect(() => {
    progressWidth.value = withTiming(xpProgress, { duration: 550 });
  }, [xpProgress, progressWidth]);

  const animatedBarStyle = useAnimatedStyle(() => ({
    width: `${progressWidth.value}%`,
  }));

  function handleOpenLesson(lesson: Lesson | undefined) {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    if (lesson) {
      router.push(`/lesson/${lesson.id}`);
    } else {
      router.push("/learn");
    }
  }

  function handleNotificationsPress() {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    const remaining = Math.max(dailyGoal - xpToday, 0);
    Alert.alert(
      remaining === 0 ? "Daily Goal Reached! 🎉" : "Daily Learning Reminder",
      remaining === 0
        ? `Awesome job! You earned ${xpToday} XP today with a ${streak}-day streak.`
        : `You're ${remaining} XP away from today's ${dailyGoal} XP goal. Complete a quick voice lesson to keep your streak going!`,
    );
  }

  const planItems = [
    {
      id: "lesson",
      icon: "book" as const,
      iconBg: "#EDE9FE",
      iconColor: colors.primary.purple,
      title: "Lesson",
      subtitle: nextLesson?.title ?? "Start your first lesson",
      ctaIcon: "play" as const,
      completed: completedInUnit.length > 0,
      onPress: () => handleOpenLesson(nextLesson),
    },
    {
      id: "ai-conversation",
      icon: "headset" as const,
      iconBg: "#EDE9FE",
      iconColor: colors.primary.purple,
      title: "AI Conversation",
      subtitle: nextLesson
        ? `Practice ${nextLesson.title.toLowerCase()}`
        : "Talk with your AI teacher",
      ctaIcon: "mic" as const,
      completed: practicedVoiceToday,
      onPress: () => handleOpenLesson(nextLesson),
    },
    {
      id: "new-words",
      icon: "chatbubble-ellipses" as const,
      iconBg: "#FEE2E2",
      iconColor: "#EF4444",
      title: "New words",
      subtitle: `${unitVocabCount} words in Unit ${unit?.order ?? 1}`,
      ctaIcon: "book" as const,
      completed:
        unitLessons.length > 0 &&
        completedInUnit.length === unitLessons.length,
      onPress: () => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        router.push("/learn");
      },
    },
  ];

  const nextUpPlan = planItems.find((item) => !item.completed) ?? null;

  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: colors.neutral.background }}
    >
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {/* ── Header ── */}
        <Animated.View
          entering={FadeInDown.duration(300)}
          className="flex-row items-center justify-between mb-5"
        >
          <TouchableOpacity
            activeOpacity={0.75}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(
                () => {},
              );
              router.push("/language-select");
            }}
            className="flex-row items-center gap-[10px]"
          >
            {language ? (
              <Image
                source={{ uri: language.flag }}
                className="w-[34px] h-[34px] rounded-full"
              />
            ) : (
              <View className="w-[34px] h-[34px] rounded-full bg-surface" />
            )}
            <View className="flex-row items-center gap-1">
              <Text className="font-poppins-semibold text-base text-text-primary">
                {greeting}, {firstName}! 👋
              </Text>
              <Ionicons
                name="chevron-down"
                size={15}
                color={colors.neutral.textSecondary}
              />
            </View>
          </TouchableOpacity>

          <View className="flex-row items-center gap-[14px]">
            <View className="flex-row items-center gap-1">
              <Image source={images.streakFire} className="w-[22px] h-[22px]" />
              <Text className="font-poppins-semibold text-[15px] text-streak">
                {streak}
              </Text>
            </View>
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={handleNotificationsPress}
            >
              <Ionicons
                name="notifications-outline"
                size={24}
                color={colors.neutral.textPrimary}
              />
            </TouchableOpacity>
          </View>
        </Animated.View>

        {/* ── Daily Goal Card ── */}
        <Animated.View
          entering={FadeInDown.delay(60).duration(320)}
          className="flex-row items-center bg-[#FFF5E8] rounded-[20px] py-4 pl-5 pr-3 mb-4"
        >
          <View className="flex-1 pr-2">
            <Text className="font-poppins text-xs text-text-secondary mb-1">
              Daily goal
            </Text>
            <Text>
              <Text className="font-poppins-bold text-[28px] text-text-primary leading-[34px]">
                {xpToday}
              </Text>
              <Text className="font-poppins text-sm text-text-secondary leading-[34px]">
                {` / ${dailyGoal} XP`}
              </Text>
            </Text>
            <View className="h-2 bg-border rounded mt-[10px] overflow-hidden">
              <Animated.View style={[styles.progressFill, animatedBarStyle]} />
            </View>
          </View>
          <Image
            source={images.treasure}
            className="w-20 h-20"
            resizeMode="contain"
          />
        </Animated.View>

        {/* ── Continue Learning Card ── */}
        <Animated.View
          entering={FadeInDown.delay(120).duration(320)}
          className="flex-row bg-lingua-purple rounded-[20px] h-[160px] mb-6 overflow-hidden"
        >
          <View className="flex-1 py-5 pl-5 pr-2 justify-between">
            <View>
              <Text className="font-poppins text-[11px] text-white/75 mb-0.5">
                Continue learning
              </Text>
              <Text className="font-poppins-bold text-[22px] text-white leading-7">
                {language?.name ?? "Pick a language"}
              </Text>
              <Text
                className="font-poppins text-xs text-white/75 mt-0.5"
                numberOfLines={1}
              >
                A1 · Unit {unit?.order ?? 1}
                {nextLesson ? ` · ${nextLesson.title}` : ""}
              </Text>
            </View>
            <TouchableOpacity
              className="bg-white rounded-xl py-2 px-[22px] self-start"
              activeOpacity={0.85}
              testID="continue-learning-button"
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(
                  () => {},
                );
                posthog.capture("continue_learning_tapped", {
                  language_code: activeLanguageCode,
                  unit_order: unit?.order ?? 1,
                  xp_today: xpToday,
                  streak,
                });
                handleOpenLesson(nextLesson);
              }}
            >
              <Text className="font-poppins-semibold text-[13px] text-lingua-purple">
                Continue
              </Text>
            </TouchableOpacity>
          </View>
          <Image
            source={images.palace}
            className="w-[130px] h-[160px]"
            resizeMode="cover"
          />
        </Animated.View>

        {/* ── Today's Plan Header ── */}
        <Animated.View
          entering={FadeInDown.delay(180).duration(320)}
          className="flex-row items-center justify-between mb-3"
        >
          <Text className="font-poppins-semibold text-[17px] text-text-primary">
            {"Today's plan"}
          </Text>
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(
                () => {},
              );
              router.push("/learn");
            }}
          >
            <Text className="font-poppins-medium text-[13px] text-lingua-blue">
              View all
            </Text>
          </TouchableOpacity>
        </Animated.View>

        {/* ── Today's Plan Card ── */}
        <Animated.View
          entering={FadeInDown.delay(220).duration(320)}
          className="bg-white rounded-[20px] border border-border mb-4 overflow-hidden"
          style={styles.planCardShadow}
        >
          {planItems.map((item, index) => (
            <View key={item.id}>
              {index > 0 && <View className="h-px bg-border mx-4" />}
              <TouchableOpacity
                activeOpacity={0.75}
                onPress={item.onPress}
                className="flex-row items-center px-4 py-[14px]"
              >
                <View
                  className="w-11 h-11 rounded-xl items-center justify-center"
                  style={{ backgroundColor: item.iconBg }}
                >
                  <Ionicons name={item.icon} size={20} color={item.iconColor} />
                </View>
                <View className="flex-1 ml-3">
                  <Text className="font-poppins-semibold text-sm text-text-primary mb-0.5">
                    {item.title}
                  </Text>
                  <Text
                    className="font-poppins text-xs text-text-secondary"
                    numberOfLines={1}
                  >
                    {item.subtitle}
                  </Text>
                </View>
                {item.completed ? (
                  <View className="w-[26px] h-[26px] rounded-full bg-lingua-blue items-center justify-center">
                    <Ionicons name="checkmark" size={14} color="#fff" />
                  </View>
                ) : (
                  <View className="w-[26px] h-[26px] rounded-full border-2 border-border" />
                )}
              </TouchableOpacity>
            </View>
          ))}
        </Animated.View>

        {/* ── Next Up: Dynamic next item from Today's Plan ── */}
        <Animated.View entering={FadeInDown.delay(280).duration(320)}>
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() =>
              nextUpPlan ? nextUpPlan.onPress() : handleOpenLesson(nextLesson)
            }
            className="flex-row items-center bg-[#F0F9F1] rounded-[20px] px-5 py-4 mb-4 border border-[#DCFCE7]"
          >
            <View className="flex-1 pr-3">
              <Text className="font-poppins text-xs text-text-secondary mb-0.5">
                {nextUpPlan ? "Next up" : "All caught up!"}
              </Text>
              <Text
                className="font-poppins-bold text-base text-text-primary"
                numberOfLines={1}
              >
                {nextUpPlan ? nextUpPlan.title : "Practice again"}
              </Text>
              <Text
                className="font-poppins text-xs text-text-secondary mt-0.5"
                numberOfLines={1}
              >
                {nextUpPlan
                  ? nextUpPlan.subtitle
                  : "Keep your streak going with a quick review"}
              </Text>
            </View>

            <View className="flex-row items-center gap-3">
              <View className="w-14 h-14 rounded-full bg-white items-center justify-center overflow-hidden border border-[#DCFCE7]">
                <Image
                  source={images.mascotWelcome}
                  className="w-12 h-12"
                  resizeMode="contain"
                />
              </View>
              <View className="w-11 h-11 rounded-full bg-lingua-green items-center justify-center">
                <Ionicons
                  name={nextUpPlan ? nextUpPlan.ctaIcon : "checkmark"}
                  size={20}
                  color="#fff"
                />
              </View>
            </View>
          </TouchableOpacity>
        </Animated.View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 100,
  },
  progressFill: {
    height: 8,
    backgroundColor: colors.semantic.streak,
    borderRadius: 4,
  },
  planCardShadow: {
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
});
