import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { LanguageCode } from "@/types/learning";

export interface ChatTranscriptMessage {
  id: string;
  speaker: "agent" | "user";
  text: string;
  timestamp: number;
}

export interface CompletedSession {
  id: string;
  lessonId: string;
  lessonTitle: string;
  languageCode: LanguageCode | null;
  completedAt: string;
  xpEarned: number;
  messages: ChatTranscriptMessage[];
}

function getLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getYesterdayKey(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return getLocalDateKey(d);
}

interface LearningState {
  xpToday: number;
  totalXp: number;
  dailyGoal: number;
  streak: number;
  lastActiveDate: string | null;
  completedLessonIds: string[];
  sessionHistory: CompletedSession[];
  ensureToday: () => void;
  setDailyGoal: (goal: number) => void;
  addXP: (amount: number) => void;
  completeLesson: (
    lessonId: string,
    xpReward?: number,
    session?: CompletedSession,
  ) => void;
}

export const useLearningStore = create<LearningState>()(
  persist(
    (set) => ({
      xpToday: 0,
      totalXp: 0,
      dailyGoal: 20,
      streak: 0,
      lastActiveDate: null,
      completedLessonIds: [],
      sessionHistory: [],

      ensureToday: () =>
        set((state) => {
          const today = getLocalDateKey();
          if (state.lastActiveDate === today) return state;

          const yesterday = getYesterdayKey();
          const keepStreak = state.lastActiveDate === yesterday;

          return {
            xpToday: 0,
            streak: keepStreak ? state.streak : 0,
          };
        }),

      setDailyGoal: (goal) =>
        set(() => ({
          dailyGoal: Math.max(10, goal),
        })),

      addXP: (amount) =>
        set((state) => {
          const today = getLocalDateKey();
          const yesterday = getYesterdayKey();
          const isSameDay = state.lastActiveDate === today;
          const isConsecutiveDay = state.lastActiveDate === yesterday;

          const nextXpToday = (isSameDay ? state.xpToday : 0) + amount;
          const nextStreak = isSameDay
            ? Math.max(state.streak, 1)
            : isConsecutiveDay
              ? state.streak + 1
              : 1;

          return {
            xpToday: nextXpToday,
            totalXp: state.totalXp + amount,
            streak: nextStreak,
            lastActiveDate: today,
          };
        }),

      completeLesson: (lessonId, xpReward = 0, session) =>
        set((state) => {
          const today = getLocalDateKey();
          const yesterday = getYesterdayKey();
          const isSameDay = state.lastActiveDate === today;
          const isConsecutiveDay = state.lastActiveDate === yesterday;

          const nextCompleted = state.completedLessonIds.includes(lessonId)
            ? state.completedLessonIds
            : [...state.completedLessonIds, lessonId];

          const nextXpToday = (isSameDay ? state.xpToday : 0) + xpReward;
          const nextTotalXp = state.totalXp + xpReward;
          const nextStreak =
            xpReward > 0 || session
              ? isSameDay
                ? Math.max(state.streak, 1)
                : isConsecutiveDay
                  ? state.streak + 1
                  : 1
              : state.streak;

          const nextHistory = session
            ? [session, ...state.sessionHistory].slice(0, 20)
            : state.sessionHistory;

          return {
            completedLessonIds: nextCompleted,
            xpToday: nextXpToday,
            totalXp: nextTotalXp,
            streak: nextStreak,
            lastActiveDate:
              xpReward > 0 || session ? today : state.lastActiveDate,
            sessionHistory: nextHistory,
          };
        }),
    }),
    {
      name: "learning-storage",
      storage: createJSONStorage(() => AsyncStorage),
    },
  ),
);
