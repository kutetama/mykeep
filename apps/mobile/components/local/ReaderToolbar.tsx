import { useState } from "react";
import { Pressable, View, useWindowDimensions } from "react-native";
import {
  Archive,
  Bookmark,
  ExternalLink,
  Info,
  MoreVertical,
  Share2,
  Star,
  StickyNote,
  Trash2,
  Type,
} from "lucide-react-native";
import { Text } from "@/components/ui/Text";
import { LOCAL_ACTION_LABELS } from "@/lib/localFirst/preferences";
import type { ToolbarActionId } from "@/lib/settings";
import { LocalIcon } from "./LocalUI";

export const READER_ACTION_ICONS = {
  tags: StickyNote,
  info: Info,
  favourite: Star,
  archive: Archive,
  browser: ExternalLink,
  share: Share2,
  delete: Trash2,
  lists: Bookmark,
};

export function ReaderToolbar({
  actions,
  favourite,
  archived,
  onAction,
  onMore,
  onReadingSettings,
}: {
  actions: ToolbarActionId[];
  favourite: boolean;
  archived: boolean;
  onAction: (id: ToolbarActionId) => void;
  onMore: () => void;
  onReadingSettings: () => void;
}) {
  const { width, fontScale } = useWindowDimensions();
  const [layout, setLayout] = useState({ windowWidth: 0, width: 0 });
  const availableWidth =
    layout.windowWidth === width ? layout.width : width - 16;
  // Reserve enough room for the longest short Korean label at the system scale.
  // At very large scales, More and Reading can each occupy their own row.
  const minimumWidth = Math.max(
    64,
    Math.ceil(52 * Math.max(1, fontScale) + 16),
  );
  const capacity = Math.max(1, Math.floor(availableWidth / minimumWidth));
  const visible = actions
    .filter((id) => id !== "delete")
    .slice(0, Math.max(0, capacity - 2));
  const columns = Math.min(capacity, visible.length + 2);
  const itemStyle = { width: `${100 / columns}%` as `${number}%` };
  const itemClass =
    "min-h-16 items-center justify-center gap-1 rounded-xl px-2 py-2 active:bg-muted";
  return (
    <View className="shrink-0 border-t border-border bg-background px-2 py-1">
      <View
        accessibilityLabel="읽기 도구"
        className="flex-row flex-wrap"
        onLayout={({ nativeEvent }) => {
          if (nativeEvent.layout.width > 0)
            setLayout({ windowWidth: width, width: nativeEvent.layout.width });
        }}
      >
        {visible.map((id) => (
          <Pressable
            key={id}
            accessibilityRole="button"
            accessibilityLabel={LOCAL_ACTION_LABELS[id]}
            accessibilityState={
              id === "favourite"
                ? { selected: favourite }
                : id === "archive"
                  ? { selected: archived }
                  : {}
            }
            onPress={() => onAction(id)}
            className={itemClass}
            style={itemStyle}
          >
            <LocalIcon
              icon={READER_ACTION_ICONS[id]}
              active={
                (id === "favourite" && favourite) ||
                (id === "archive" && archived)
              }
            />
            <Text variant="caption1" className="text-center" numberOfLines={1}>
              {id === "tags"
                ? "메모"
                : id === "archive"
                  ? archived
                    ? "읽음"
                    : "읽기 완료"
                  : id === "browser"
                    ? "출처"
                    : id === "info"
                      ? "정보"
                      : LOCAL_ACTION_LABELS[id]}
            </Text>
          </Pressable>
        ))}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="읽기 도구 더보기"
          accessibilityHint="화면에 표시되지 않은 도구와 내보내기를 엽니다."
          className={itemClass}
          style={itemStyle}
          onPress={onMore}
        >
          <LocalIcon icon={MoreVertical} />
          <Text variant="caption1" className="text-center" numberOfLines={1}>
            더보기
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="글자와 읽기 설정"
          className={itemClass}
          style={itemStyle}
          onPress={onReadingSettings}
        >
          <LocalIcon icon={Type} />
          <Text variant="caption1" className="text-center" numberOfLines={1}>
            글자
          </Text>
        </Pressable>
      </View>
    </View>
  );
}
