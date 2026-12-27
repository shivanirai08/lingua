import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import { useEffect } from "react";
import {
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";

import { images } from "@/constants/images";
import { colors } from "@/constants/theme";
import { LANGUAGES } from "@/data/languages";
import { LESSONS } from "@/data/lessons";
import { UNITS } from "@/data/units";
import { posthog } from "@/lib/posthog";
import { useLanguageStore } from "@/store/languageStore";
import { useLearningStore } from "@/store/learningStore";
import { Lesson } from "@/types/learning";

export default function AITeacherScreen() {
  const router = useRouter();
  const { selectedLanguage } = useLanguageStore();
  const { completedLessonIds } = useLearningStore();

  useEffect(() => {
    posthog.capture("ai_teacher_viewed");
  }, []);

  const activeLanguageCode = selectedLanguage ?? "es";
  const language = LANGUAGES.find((l) => l.code === activeLanguageCode);
  const unit = UNITS.find((u) => u.languageCode === activeLanguageCode);
  const lessons: Lesson[] = unit
    ? (unit.lessonIds
        .map((id) => LESSONS.find((l) => l.id === id))
        .filter(Boolean) as Lesson[])
    : [];

  const nextLesson =
    lessons.find((l) => !completedLessonIds.includes(l.id)) ?? lessons[0];

  function openLesson(lessonId: string) {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    router.push(`/lesson/${lessonId}`);
  }

  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: colors.neutral.background }}
    >
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        <Animated.View
          entering={FadeInDown.duration(260)}
          className="flex-row items-center justify-between mb-5"
        >
          <View>
            <Text className="font-poppins-bold text-2xl text-text-primary">
              AI Voice Teacher
            </Text>
            <Text className="font-poppins text-xs text-text-secondary">
              Real-time voice practice in {language?.name ?? "Spanish"}
            </Text>
          </View>
          {language && (
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={() => router.push("/language-select")}
              className="flex-row items-center gap-1.5 bg-surface px-3 py-1.5 rounded-full border border-border"
            >
              <Image
                source={{ uri: language.flag }}
                className="w-5 h-5 rounded-full"
              />
              <Text className="font-poppins-medium text-xs text-text-primary">
                {language.name}
              </Text>
            </TouchableOpacity>
          )}
        </Animated.View>

        {/* Hero Start Card */}
        {nextLesson && (
          <Animated.View
            entering={FadeInDown.delay(60).duration(300)}
            className="bg-lingua-purple rounded-3xl p-5 mb-6 overflow-hidden"
          >
            <View className="flex-row items-center">
              <View className="flex-1 pr-3">
                <View className="flex-row items-center gap-1.5 mb-2">
                  <View className="w-2 h-2 rounded-full bg-lingua-green" />
                  <Text className="font-poppins-medium text-xs text-white/85">
                    Online & ready
                  </Text>
                </View>
                <Text className="font-poppins-bold text-xl text-white leading-7">
                  {nextLesson.title}
                </Text>
                <Text className="font-poppins text-xs text-white/75 mt-1 mb-4">
                  {nextLesson.description}
                </Text>
                <TouchableOpacity
                  activeOpacity={0.85}
                  onPress={() => openLesson(nextLesson.id)}
                  className="flex-row items-center gap-2 bg-white rounded-2xl px-4 py-2.5 self-start"
                >
                  <Ionicons
                    name="mic"
                    size={16}
                    color={colors.primary.purple}
                  />
                  <Text className="font-poppins-semibold text-xs text-lingua-purple">
                    Start Voice Session
                  </Text>
                </TouchableOpacity>
              </View>
              <Image
                source={images.mascotWelcome}
                className="w-28 h-28"
                resizeMode="contain"
              />
            </View>
          </Animated.View>
        )}

        {/* Voice Scenarios List */}
        <Text className="font-poppins-semibold text-base text-text-primary mb-3">
          Practice Topics
        </Text>

        <View className="gap-3">
          {lessons.map((lesson, index) => {
            const isCompleted = completedLessonIds.includes(lesson.id);
            return (
              <Animated.View
                key={lesson.id}
                entering={FadeInDown.delay(100 + index * 50).duration(260)}
              >
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => openLesson(lesson.id)}
                  className="flex-row items-center bg-white rounded-2xl p-4 border border-border"
                  style={styles.cardShadow}
                >
                  <View className="w-12 h-12 rounded-2xl bg-[#EDE9FE] items-center justify-center">
                    <Text className="text-2xl">{lesson.icon}</Text>
                  </View>
                  <View className="flex-1 mx-3">
                    <Text className="font-poppins-semibold text-sm text-text-primary">
                      {lesson.title}
                    </Text>
                    <Text
                      className="font-poppins text-xs text-text-secondary mt-0.5"
                      numberOfLines={1}
                    >
                      {lesson.description}
                    </Text>
                  </View>
                  <View
                    className={`w-10 h-10 rounded-full items-center justify-center ${
                      isCompleted ? "bg-lingua-green" : "bg-lingua-purple"
                    }`}
                  >
                    <Ionicons
                      name={isCompleted ? "checkmark" : "mic"}
                      size={18}
                      color="#fff"
                    />
                  </View>
                </TouchableOpacity>
              </Animated.View>
            );
          })}
        </View>
      </ScrollView>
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
});
