import type { ReactNode } from "react";
import { Image, Pressable, View } from "react-native";
import type { ViewProps } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { returnToLocalLibrary } from "@/lib/localFirst/navigation";
import {
  ArrowLeft,
  Bookmark,
  ChevronDown,
  ChevronRight,
  Search,
  Settings,
} from "lucide-react-native";
import type { LucideIcon } from "lucide-react-native";
import { Text } from "@/components/ui/Text";
import { useColorScheme } from "@/lib/useColorScheme";
import brandMark from "@/assets/mykeep-mark.png";
import { TranslationTaskStatus } from "./TranslationTaskStatus";
import { SaveFeedback } from "./SaveFeedback";

export function LocalIcon({
  icon: Icon,
  active = false,
  onPrimary = false,
  size = 22,
}: {
  icon: LucideIcon;
  active?: boolean;
  onPrimary?: boolean;
  size?: number;
}) {
  const { colors, isDarkColorScheme } = useColorScheme();
  return (
    <Icon
      size={size}
      strokeWidth={1.8}
      color={
        onPrimary
          ? isDarkColorScheme
            ? colors.background
            : "#ffffff"
          : active
            ? colors.primary
            : colors.foreground
      }
    />
  );
}
export function IconButton({
  icon,
  label,
  onPress,
  active = false,
}: {
  icon: LucideIcon;
  label: string;
  onPress: () => void;
  active?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      className="h-12 w-12 items-center justify-center rounded-full active:bg-muted"
    >
      <LocalIcon icon={icon} active={active} />
    </Pressable>
  );
}
export function LocalHeader({
  title,
  back = false,
  brand = false,
  children,
}: {
  title?: string;
  back?: boolean;
  brand?: boolean;
  children?: ReactNode;
}) {
  const { colors, isDarkColorScheme } = useColorScheme();
  return (
    <View className="min-h-16 flex-row items-center gap-1 px-3 py-1">
      {back && (
        <IconButton
          icon={ArrowLeft}
          label="뒤로"
          onPress={returnToLocalLibrary}
        />
      )}
      {brand && (
        <Image
          source={brandMark}
          style={{
            width: 22,
            height: 28,
            tintColor: isDarkColorScheme ? colors.primary : undefined,
          }}
          resizeMode="contain"
          accessibilityIgnoresInvertColors
        />
      )}
      {brand || title ? (
        <Text
          accessibilityRole="header"
          className="flex-1 px-1 text-[22px] font-semibold leading-7"
        >
          {brand ? "mykeep" : title}
        </Text>
      ) : (
        <View className="flex-1" />
      )}
      {children}
    </View>
  );
}
export function LocalFilter({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      className={`min-h-12 min-w-12 items-center justify-center rounded-full px-3 py-2 active:bg-muted ${selected ? "bg-secondary" : ""}`}
    >
      <Text
        className={
          selected
            ? "text-[15px] font-semibold leading-6 text-primary"
            : "text-[15px] leading-6 text-muted-foreground"
        }
      >
        {label}
      </Text>
    </Pressable>
  );
}
export function LocalNav({
  selected,
}: {
  selected: "library" | "search" | "settings";
}) {
  return (
    <View className="flex-row border-t border-border bg-background px-3 pt-1">
      {(
        [
          ["library", "보관함", Bookmark, "/local"],
          ["search", "검색", Search, "/local/search"],
          ["settings", "설정", Settings, "/local/settings"],
        ] as const
      ).map(([id, label, icon, href]) => (
        <Pressable
          key={id}
          accessibilityRole="tab"
          accessibilityLabel={label}
          accessibilityState={{ selected: selected === id }}
          onPress={() => {
            if (selected !== id) router.replace(href);
          }}
          className="min-h-16 flex-1 items-center justify-center gap-1 rounded-xl active:bg-muted"
        >
          <LocalIcon icon={icon} active={selected === id} />
          <Text
            className={
              selected === id
                ? "text-xs font-semibold text-primary"
                : "text-xs text-muted-foreground"
            }
          >
            {label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
export function LocalScreen({
  children,
  tab,
}: {
  children: ReactNode;
  tab?: "library" | "search" | "settings";
}) {
  return (
    <SafeAreaView
      edges={["top", "right", "bottom", "left"]}
      className="flex-1 bg-background"
    >
      <View className="flex-1">{children}</View>
      {tab && <SaveFeedback />}
      <TranslationTaskStatus />
      {tab && <LocalNav selected={tab} />}
    </SafeAreaView>
  );
}
export function SettingsSection({
  title,
  summary,
  icon,
  open,
  onPress,
  children,
  onLayout,
}: {
  title: string;
  summary?: string;
  icon: LucideIcon;
  open: boolean;
  onPress: () => void;
  children: ReactNode;
  onLayout?: ViewProps["onLayout"];
}) {
  return (
    <View onLayout={onLayout} className="border-b border-border bg-background">
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={onPress}
        className="min-h-16 flex-row items-center gap-3 py-4 active:bg-muted"
      >
        <LocalIcon icon={icon} size={20} />
        <View className="flex-1 gap-1">
          <Text className="text-base font-semibold">{title}</Text>
          {!!summary && (
            <Text className="text-xs leading-4 text-muted-foreground">
              {summary}
            </Text>
          )}
        </View>
        <LocalIcon icon={open ? ChevronDown : ChevronRight} size={18} />
      </Pressable>
      {open && <View className="gap-4 pb-5 pt-1">{children}</View>}
    </View>
  );
}
