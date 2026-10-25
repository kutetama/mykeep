import { Image, Pressable, View } from "react-native";
import { router } from "expo-router";
import { Bookmark, Globe, Star, StickyNote } from "lucide-react-native";
import { Text } from "@/components/ui/Text";
import { LocalIcon } from "./LocalUI";
import type { LocalRecord } from "@/lib/localFirst/model";
import {
  highlightParts,
  searchContext,
  sourceLabel,
} from "@/lib/localFirst/presentation";
import useAppSettings from "@/lib/settings";
import { Linking } from "react-native";
import * as WebBrowser from "expo-web-browser";
import {
  savedContentKind,
  savedContentStatus,
} from "@/lib/localFirst/savedContent";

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
              ? "bg-primary/10 text-base font-semibold text-primary"
              : "text-base"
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
}: {
  item: LocalRecord;
  query?: string;
  conflicts?: boolean;
}) {
  const { settings } = useAppSettings();
  const context = searchContext(item, query);
  const excerpt =
    context.excerpt ||
    (savedContentKind(item) === "link" ? (item.url ?? "") : "");
  const thumbnail = !query ? Object.values(item.images ?? {})[0] : undefined;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${item.title} · ${sourceLabel(item)}`}
      onPress={() => openLocalArticle(item, settings.defaultBookmarkView)}
      className={
        settings.bookmarkLayout === "card"
          ? "mb-3 gap-2 rounded-2xl bg-card p-4 active:bg-muted"
          : "gap-2 border-b border-border py-4 active:bg-muted"
      }
    >
      <View className="flex-row items-center gap-2">
        <LocalIcon icon={item.url ? Globe : StickyNote} size={15} />
        <Text
          className="flex-1 text-xs text-muted-foreground"
          numberOfLines={1}
        >
          {sourceLabel(item)}
        </Text>
        {item.favourite && <LocalIcon icon={Star} active size={15} />}
        <Text className="text-xs text-muted-foreground">
          {new Date(item.createdAt).toLocaleDateString("ko-KR", {
            month: "short",
            day: "numeric",
          })}
        </Text>
      </View>
      <View className="flex-row gap-3">
        <View className="flex-1 gap-1.5">
          <Text
            className="text-[17px] font-semibold leading-6"
            numberOfLines={2}
          >
            {item.title}
          </Text>
          {!!query && !!context.label && (
            <Text className="text-xs font-medium text-primary">
              {context.label}
            </Text>
          )}
          {!!excerpt && (
            <Text
              className="text-sm leading-5 text-muted-foreground"
              numberOfLines={query ? 3 : 2}
            >
              {query ? <Highlight text={excerpt} query={query} /> : excerpt}
            </Text>
          )}
        </View>
        {!!thumbnail && (
          <Image
            source={{ uri: thumbnail }}
            style={{ width: 60, height: 64, borderRadius: 10 }}
            accessibilityLabel="저장된 본문 이미지"
            resizeMode="cover"
          />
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
        {item.state === "error" ? " · 열어서 재시도" : ""}
      </Text>
      {conflicts && (
        <Text className="text-xs text-primary">다른 수정본 있음</Text>
      )}
      {settings.showNotes && !!item.url && !!item.note && !query && (
        <View className="flex-row items-start gap-1.5">
          <LocalIcon icon={Bookmark} size={14} />
          <Text
            className="flex-1 text-xs text-muted-foreground"
            numberOfLines={2}
          >
            내 메모 · {item.note}
          </Text>
        </View>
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
