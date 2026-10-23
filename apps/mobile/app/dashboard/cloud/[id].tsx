import { useMemo, useRef, useState } from "react";
import { Linking, ScrollView, View } from "react-native";
import { Stack, router, useLocalSearchParams } from "expo-router";
import Markdown from "react-native-markdown-display";
import { Text } from "@/components/ui/Text";
import { Button } from "@/components/ui/Button";
import useAppSettings from "@/lib/settings";
import { useColorScheme } from "@/lib/useColorScheme";
import { getOfflineLibraryScope } from "@/lib/offlineLibrary";
import {
  useCloudLibrary,
  getCloudReadingPosition,
  createCloudPositionRecorder,
} from "@/lib/cloudLibrary";
import { useReaderSettings, MOBILE_FONT_FAMILIES } from "@/lib/readerSettings";
import { normalizeCaptureUrl } from "@karakeep/shared/discovery";
import { useReadingRecorder } from "@/lib/readingHistory";
import ReaderWakeLock from "@/components/reader/ReaderWakeLock";
import type {
  CloudArticle,
  CloudKnowledge,
} from "@karakeep/shared/cloud/types";

function Reader({
  article,
  scope,
  marks,
}: {
  article: CloudArticle;
  scope: string;
  marks: CloudKnowledge["highlights"];
}) {
  const { colors } = useColorScheme();
  const recordReading = useReadingRecorder(scope);
  const savePosition = useMemo(
    () => createCloudPositionRecorder(scope, article.id, article.revision),
    [scope, article.id, article.revision],
  );
  const { settings: reading } = useReaderSettings();
  const scroll = useRef<ScrollView>(null);
  const userScrolled = useRef(false);
  const positions = useRef<Record<string, number>>({});
  const [resume, setResume] = useState(() =>
    getCloudReadingPosition(scope, article.id, article.revision),
  );
  const style = {
    body: {
      color: colors.foreground,
      fontSize: reading.fontSize,
      lineHeight: reading.fontSize * reading.lineHeight,
      fontFamily: MOBILE_FONT_FAMILIES[reading.fontFamily],
    },
    link: { color: colors.primary },
    code_inline: { color: colors.foreground, backgroundColor: colors.grey6 },
    fence: { color: colors.foreground, backgroundColor: colors.grey6 },
    code_block: { color: colors.foreground, backgroundColor: colors.grey6 },
  };
  const section = (name: string, title: string, body: string) => (
    <View
      onLayout={(e) => {
        positions.current[name] = e.nativeEvent.layout.y;
      }}
      className="gap-3 py-4"
    >
      <Text accessibilityRole="header" className="text-xl font-semibold">
        {title}
      </Text>
      <Markdown
        style={style}
        allowedImageHandlers={[
          "data:image/webp;base64,",
          "data:image/png;base64,",
          "data:image/jpeg;base64,",
          "data:image/gif;base64,",
        ]}
        defaultImageHandler={null}
        onLinkPress={(url) => {
          const safe = normalizeCaptureUrl(url);
          if (safe) void Linking.openURL(safe);
          return false;
        }}
      >
        {body}
      </Markdown>
    </View>
  );
  return (
    <ScrollView
      ref={scroll}
      className="flex-1 bg-background"
      contentContainerStyle={{ padding: 20, paddingBottom: 60 }}
      scrollEventThrottle={500}
      onScrollBeginDrag={() => {
        userScrolled.current = true;
      }}
      onScroll={(e) => {
        if (!userScrolled.current) return;
        if (!savePosition(e.nativeEvent.contentOffset.y)) return;
        if (e.nativeEvent.contentOffset.y > 100)
          recordReading({
            id: article.id,
            title: article.title,
            source: "cloud",
          });
      }}
    >
      <ReaderWakeLock />
      <Stack.Screen
        options={{
          title: "내 서재",
          headerLargeTitle: false,
          headerTransparent: false,
        }}
      />
      <Text selectable className="mb-3 text-2xl font-semibold">
        {article.title}
      </Text>
      <Text className="mb-3 text-sm text-muted-foreground">
        오프라인으로 읽을 수 있습니다.
      </Text>
      {resume > 100 && (
        <Button
          variant="secondary"
          onPress={() => {
            scroll.current?.scrollTo({ y: resume, animated: false });
            setResume(0);
          }}
        >
          <Text>읽던 곳으로 이어 읽기</Text>
        </Button>
      )}
      <View className="my-3 flex-row flex-wrap gap-2">
        {[
          ...(article.summary ? [["summary", "요약"]] : []),
          ["body", "본문"],
          ...(article.note ? [["note", "내 메모"]] : []),
          ...(marks.length ? [["highlights", "밑줄"]] : []),
        ].map(([name, title]) => (
          <Button
            key={name}
            variant="secondary"
            onPress={() =>
              scroll.current?.scrollTo({
                y: positions.current[name] ?? 0,
                animated: true,
              })
            }
          >
            <Text>{title}</Text>
          </Button>
        ))}
        <Button
          variant="plain"
          onPress={() => router.push("/dashboard/settings/reader-settings")}
        >
          <Text>글자 설정</Text>
        </Button>
      </View>
      {!!article.tags.length && (
        <Text className="text-muted-foreground">
          {article.tags.map((t) => `#${t}`).join(" ")}
        </Text>
      )}
      {!!article.summary && section("summary", "핵심 요약", article.summary)}
      {section("body", "본문", article.bodyMarkdown)}
      {!!article.note && section("note", "내 메모", article.note)}
      {!!marks.length &&
        section(
          "highlights",
          "내 밑줄",
          marks
            .map((h) => `> ${h.text.replace(/\n/g, "\n> ")}\n\n${h.note}`)
            .join("\n\n---\n\n"),
        )}
      <Text className="mb-3 text-sm text-muted-foreground">
        메모와 밑줄 수정은 오프라인에서도 기기에 저장할 수 있습니다. 전송 결과는
        수정 보관함에서 확인하세요.
      </Text>
      <View className="flex-row flex-wrap gap-2">
        <Button
          onPress={() =>
            router.push({
              pathname: "/dashboard/cloud/edit",
              params: { kind: "note", id: article.id },
            })
          }
        >
          <Text>내 메모 수정</Text>
        </Button>
        {marks.map((h, i) => (
          <Button
            key={h.id}
            variant="secondary"
            onPress={() =>
              router.push({
                pathname: "/dashboard/cloud/edit",
                params: { kind: "highlight", id: h.id },
              })
            }
          >
            <Text>밑줄 {i + 1} 수정</Text>
          </Button>
        ))}
        <Button
          variant="secondary"
          onPress={() => router.push("/dashboard/edits")}
        >
          <Text>수정 보관함</Text>
        </Button>
        <Button
          variant="secondary"
          onPress={() => router.push(`/dashboard/bookmarks/${article.id}`)}
        >
          <Text>서버에서 수정하기</Text>
        </Button>
        {article.url && (
          <Button
            variant="plain"
            onPress={() => void Linking.openURL(article.url!)}
          >
            <Text>출처 열기</Text>
          </Button>
        )}
      </View>
    </ScrollView>
  );
}
export default function CloudReader() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { settings } = useAppSettings();
  const scope = getOfflineLibraryScope(settings);
  const library = useCloudLibrary(scope);
  const article = library.articles.find((a) => a.id === id);
  if (!article)
    return (
      <View className="flex-1 gap-4 bg-background p-6">
        <Text>
          아직 이 기기에 받은 글이 없습니다. 보관·동기화에서 자료를 받아 주세요.
        </Text>
        <Button onPress={() => router.replace("/dashboard/cloud")}>
          <Text>보관·동기화 열기</Text>
        </Button>
      </View>
    );
  return (
    <Reader
      key={`${scope}:${article.id}:${article.revision}`}
      article={article}
      scope={scope}
      marks={
        library.knowledge?.highlights.filter(
          (h) => h.bookmarkId === article.id,
        ) ?? []
      }
    />
  );
}
