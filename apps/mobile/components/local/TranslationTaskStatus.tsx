import { Pressable, View } from "react-native";
import { router, usePathname } from "expo-router";
import { ChevronRight, X } from "lucide-react-native";
import { Text } from "@/components/ui/Text";
import { useColorScheme } from "@/lib/useColorScheme";
import {
  translationQueue,
  useTranslationTasks,
} from "@/lib/localFirst/translationRuntime";

export function TranslationTaskStatus() {
  const tasks = useTranslationTasks();
  const pathname = usePathname();
  const { colors } = useColorScheme();
  const running = tasks.find((task) => task.state === "running");
  const task =
    running ?? tasks.find((task) => task.state === "queued") ?? tasks[0];
  if (!task || pathname === `/local/${task.id}`) return null;
  const active = task.state === "running" || task.state === "queued";
  const queued = tasks.filter((item) => item.state === "queued").length;
  const label = active
    ? "번역 중"
    : task.state === "completed"
      ? "번역 완료"
      : task.state === "interrupted"
        ? "번역 중단"
        : "번역 확인 필요";
  return (
    <View className="flex-row items-center border-t border-border bg-muted px-3 py-1">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label} · ${task.title} · 글 열기`}
        onPress={() =>
          router.push({
            pathname: "/local/[id]",
            params: {
              id: task.id,
              translated: "1",
            },
          })
        }
        className="min-h-16 flex-1 flex-row items-center gap-3 px-2 py-2 active:bg-card"
      >
        <View className="flex-1 gap-1">
          <Text
            className="text-sm font-semibold"
            accessibilityLiveRegion="polite"
          >
            {label}
            {queued > 0 ? ` · ${queued}개 대기` : ""}
          </Text>
          <Text className="text-sm" numberOfLines={1}>
            {task.title}
          </Text>
          <Text className="text-xs text-muted-foreground" numberOfLines={2}>
            {task.message}
          </Text>
        </View>
        <ChevronRight size={18} strokeWidth={1.8} color={colors.foreground} />
      </Pressable>
      {!active && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="번역 안내 닫기"
          className="h-12 w-12 items-center justify-center rounded-full active:bg-card"
          onPress={() => translationQueue().dismiss(task.id)}
        >
          <X size={20} strokeWidth={1.8} color={colors.foreground} />
        </Pressable>
      )}
    </View>
  );
}
