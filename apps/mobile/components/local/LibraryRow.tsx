import { useMemo } from "react";
import { Pressable, View } from "react-native";
import { router } from "expo-router";
import {
  Star,
  FileText,
  Link as LinkIcon,
  StickyNote,
} from "lucide-react-native";
import { Text } from "@/components/ui/Text";
import { LocalIcon } from "./LocalUI";
import type { LocalRecord } from "@/lib/localFirst/model";
import { highlightParts, sourceLabel } from "@/lib/localFirst/presentation";
import useAppSettings from "@/lib/settings";
import { Linking } from "react-native";
import * as WebBrowser from "expo-web-browser";
import {
  savedContentStatus,
  savedContentKind,
} from "@/lib/localFirst/savedContent";
import { libraryPreview } from "@/lib/localFirst/libraryView";
import { translatedRecordTitle } from "@/lib/localFirst/xTitle";
import { estimatedReadingMinutes } from "@/lib/localFirst/libraryTools";

export function openLocalArticle(item: LocalRecord, mode = "reader") {
  const openReader = () =>
    router.push({
      pathname: "/local/[id]",
      params: { id: item.id, revision: item.revision },
    });
  if (!item.url || mode === "reader") return openReader();
  void (
    mode === "browser"
      ? WebBrowser.openBrowserAsync(item.url)
      : Linking.openURL(item.url)
  ).catch(openReader);
}
function Highlight({ text, query }: { text: string; query: string }) {
  return (
    <>
      {highlightParts(text, query).map((part, i) => (
        <Text
          key={i}
          className={
            part.match
              ? "bg-muted text-sm font-medium leading-5 text-foreground"
              : "text-sm leading-5 text-muted-foreground"
          }
        >
          {part.text}
        </Text>
      ))}
    </>
  );
}
export function LibraryRow({
  item,
  query = "",
  conflicts = false,
  showDate = true,
  compact = false,
  onFavourite,
}: {
  item: LocalRecord;
  query?: string;
  conflicts?: boolean;
  showDate?: boolean;
  compact?: boolean;
  onFavourite?: () => void;
}) {
  const { settings } = useAppSettings();
  const title = translatedRecordTitle(item);
  const minutes = useMemo(() => estimatedReadingMinutes(item), [item]);
  const context = libraryPreview(item, query, settings.showNotes);
  const excerpt = context.excerpt;
  if (compact) {
    const kind = savedContentKind(item);
    return (
      <View className="min-h-20 flex-row items-center border-b border-border">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${title} · ${savedContentStatus(item)}${item.tags.length ? ` · ${item.tags.join(", ")}` : ""}${conflicts ? " · 다른 수정본 있음" : ""}`}
          onPress={() =>
            openLocalArticle(
              item,
              item.state !== "ready" || conflicts
                ? "reader"
                : settings.defaultBookmarkView,
            )
          }
          className="min-h-20 min-w-0 flex-1 flex-row items-center gap-3 py-4 active:bg-muted"
        >
          <View className="w-7 items-center">
            <LocalIcon
              icon={
                kind === "link"
                  ? LinkIcon
                  : kind === "note"
                    ? StickyNote
                    : FileText
              }
              size={23}
            />
            {!item.archived && (
              <View className="absolute -left-2 top-2 h-1.5 w-1.5 rounded-full bg-primary" />
            )}
          </View>
          <View className="min-w-0 flex-1 gap-1">
            <Text
              className="text-[17px] font-semibold leading-6"
              numberOfLines={2}
            >
              {title}
            </Text>
            {settings.showNotes && !!item.note && (
              <Text className="text-sm text-muted-foreground" numberOfLines={1}>
                {item.url ? "내 메모 · " : ""}
                {item.note}
              </Text>
            )}
            <Text
              className={`text-[13px] leading-5 ${item.state === "error" ? "text-destructive" : "text-muted-foreground"}`}
              numberOfLines={1}
            >
              {kind === "link" ? "링크" : kind === "note" ? "메모" : "본문"}
              {kind === "article" ? ` · ${sourceLabel(item)}` : ""} ·{" "}
              {new Date(item.createdAt).toLocaleDateString("ko-KR", {
                month: "numeric",
                day: "numeric",
              })}
              {item.tags.length
                ? ` · ${item.tags[0]}${item.tags.length > 1 ? ` +${item.tags.length - 1}` : ""}`
                : ""}
              {item.state !== "ready" ? ` · ${savedContentStatus(item)}` : ""}
              {conflicts ? " · 다른 수정본" : ""}
            </Text>
            {!!minutes && (
              <Text className="text-xs text-muted-foreground">
                약 {minutes}분
              </Text>
            )}
          </View>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${title} 즐겨찾기 ${item.favourite ? "해제" : "추가"}`}
          accessibilityState={{ selected: item.favourite }}
          onPress={onFavourite}
          className="h-12 w-12 items-center justify-center active:bg-muted"
        >
          <LocalIcon icon={Star} active={item.favourite} size={23} />
        </Pressable>
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title} · ${sourceLabel(item)} · ${savedContentStatus(item)}${item.favourite ? " · 즐겨찾기" : ""}${item.archived ? " · 읽은 글" : ""}${conflicts ? " · 다른 수정본 있음" : ""}`}
      accessibilityHint={
        item.state === "error"
          ? "글을 열어 본문 수집을 다시 시도할 수 있습니다."
          : undefined
      }
      onPress={() =>
        openLocalArticle(
          item,
          item.state !== "ready" || conflicts
            ? "reader"
            : settings.defaultBookmarkView,
        )
      }
      className={
        settings.bookmarkLayout === "card"
          ? "mb-3 gap-2 rounded-xl bg-card p-4 active:bg-muted"
          : "gap-2 border-b border-border py-5 active:bg-muted"
      }
    >
      <View className="flex-row items-start gap-2">
        <Text
          className="flex-1 text-[17px] font-semibold leading-6"
          numberOfLines={2}
        >
          {title}
        </Text>
        {item.favourite && <LocalIcon icon={Star} active size={15} />}
      </View>
      {!!query && !!context.label && (
        <Text className="text-xs text-muted-foreground">{context.label}</Text>
      )}
      {!!excerpt && (
        <Text
          className="text-sm leading-5 text-muted-foreground"
          numberOfLines={query ? 3 : 2}
        >
          {!query && context.label === "내 메모" ? "내 메모 · " : ""}
          {query ? <Highlight text={excerpt} query={query} /> : excerpt}
        </Text>
      )}
      <View className="flex-row items-center gap-2 pt-1">
        <Text
          className="flex-1 text-xs text-muted-foreground"
          numberOfLines={1}
        >
          {sourceLabel(item)}
          {minutes ? ` · 약 ${minutes}분` : ""}
        </Text>
        {showDate && (
          <Text className="text-xs text-muted-foreground">
            {new Date(item.createdAt).toLocaleDateString("ko-KR", {
              month: "short",
              day: "numeric",
            })}
          </Text>
        )}
      </View>
      <Text
        className={
          item.state === "error"
            ? "text-xs text-destructive"
            : "text-xs text-muted-foreground"
        }
      >
        {savedContentStatus(item)}
        {item.archived ? " · 읽은 글" : ""}
        {item.excerpts?.length ? ` · 발췌 ${item.excerpts.length}개` : ""}
        {item.state === "error" ? " · 열어서 재시도" : ""}
      </Text>
      {conflicts && (
        <Text className="text-xs font-medium">다른 수정본 있음</Text>
      )}
      {!!item.tags.length && (
        <Text className="text-xs text-muted-foreground" numberOfLines={1}>
          {item.tags
            .slice(0, 3)
            .map((tag) => `#${tag}`)
            .join("  ")}
          {item.tags.length > 3 ? `  +${item.tags.length - 3}` : ""}
        </Text>
      )}
    </Pressable>
  );
}
