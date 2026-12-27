import { useAuth, useUser } from "@clerk/expo";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";

import { colors } from "@/constants/theme";
import { LANGUAGES } from "@/data/languages";
import { useLanguageStore } from "@/store/languageStore";
import { useLearningStore } from "@/store/learningStore";

const GOAL_OPTIONS = [10, 20, 30, 50];

export default function ProfileScreen() {
  const router = useRouter();
  const { user } = useUser();
  const { signOut } = useAuth();
  const { selectedLanguage } = useLanguageStore();
  const { totalXp, streak, completedLessonIds, dailyGoal, setDailyGoal } =
    useLearningStore();

  const language = LANGUAGES.find((l) => l.code === selectedLanguage);

  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: colors.neutral.background }}
    >
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        <Text className="font-poppins-bold text-2xl text-text-primary mb-5">
          Profile
        </Text>

        {/* User Card */}
        <Animated.View
          entering={FadeInDown.duration(260)}
          className="bg-surface rounded-2xl p-5 mb-5 border border-border"
        >
          <Text className="font-poppins-bold text-lg text-text-primary">
            {user?.fullName ?? user?.firstName ?? "Learner"}
          </Text>
          <Text className="font-poppins text-xs text-text-secondary mt-0.5">
            {user?.primaryEmailAddress?.emailAddress ?? ""}
          </Text>
        </Animated.View>

        {/* Stats Grid */}
        <Animated.View
          entering={FadeInDown.delay(60).duration(280)}
          className="flex-row gap-3 mb-5"
        >
          <View className="flex-1 bg-[#FFF5E8] rounded-2xl p-4 items-center">
            <Text className="font-poppins-bold text-xl text-streak">
              {streak}
            </Text>
            <Text className="font-poppins text-xs text-text-secondary mt-0.5">
              Day streak
            </Text>
          </View>
          <View className="flex-1 bg-[#EDE9FE] rounded-2xl p-4 items-center">
            <Text className="font-poppins-bold text-xl text-lingua-purple">
              {totalXp}
            </Text>
            <Text className="font-poppins text-xs text-text-secondary mt-0.5">
              Total XP
            </Text>
          </View>
          <View className="flex-1 bg-[#F0F9F1] rounded-2xl p-4 items-center">
            <Text className="font-poppins-bold text-xl text-lingua-green">
              {completedLessonIds.length}
            </Text>
            <Text className="font-poppins text-xs text-text-secondary mt-0.5">
              Lessons
            </Text>
          </View>
        </Animated.View>

        {/* Settings */}
        <Animated.View
          entering={FadeInDown.delay(120).duration(280)}
          className="bg-white rounded-2xl border border-border overflow-hidden mb-5"
        >
          <TouchableOpacity
            activeOpacity={0.75}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(
                () => {},
              );
              router.push("/language-select");
            }}
            className="flex-row items-center justify-between px-4 py-4"
          >
            <View className="flex-row items-center gap-3">
              <Ionicons
                name="globe-outline"
                size={20}
                color={colors.primary.purple}
              />
              <Text className="font-poppins-medium text-sm text-text-primary">
                Learning Language
              </Text>
            </View>
            <View className="flex-row items-center gap-1">
              <Text className="font-poppins text-sm text-text-secondary">
                {language?.name ?? "Select"}
              </Text>
              <Ionicons
                name="chevron-forward"
                size={16}
                color={colors.neutral.textSecondary}
              />
            </View>
          </TouchableOpacity>

          <View className="h-px bg-border mx-4" />

          <View className="px-4 py-4">
            <View className="flex-row items-center gap-3 mb-3">
              <Ionicons
                name="trophy-outline"
                size={20}
                color={colors.semantic.streak}
              />
              <Text className="font-poppins-medium text-sm text-text-primary">
                Daily XP Goal
              </Text>
            </View>
            <View className="flex-row gap-2">
              {GOAL_OPTIONS.map((goal) => {
                const isSelected = dailyGoal === goal;
                return (
                  <TouchableOpacity
                    key={goal}
                    activeOpacity={0.8}
                    onPress={() => {
                      Haptics.impactAsync(
                        Haptics.ImpactFeedbackStyle.Light,
                      ).catch(() => {});
                      setDailyGoal(goal);
                    }}
                    className={`flex-1 py-2 rounded-xl items-center border ${
                      isSelected
                        ? "bg-lingua-purple border-lingua-purple"
                        : "bg-surface border-border"
                    }`}
                  >
                    <Text
                      className={`font-poppins-semibold text-xs ${
                        isSelected ? "text-white" : "text-text-primary"
                      }`}
                    >
                      {goal} XP
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        </Animated.View>

        {/* Sign Out */}
        <Animated.View entering={FadeInDown.delay(180).duration(280)}>
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => signOut()}
            className="flex-row items-center justify-center gap-2 bg-[#FEE2E2] rounded-2xl py-3.5"
          >
            <Ionicons name="log-out-outline" size={20} color="#EF4444" />
            <Text className="font-poppins-semibold text-sm text-[#EF4444]">
              Sign Out
            </Text>
          </TouchableOpacity>
        </Animated.View>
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
});
