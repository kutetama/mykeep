import { Linking, ScrollView, View } from "react-native";
import { Stack, useLocalSearchParams } from "expo-router";
import Markdown from "react-native-markdown-display";
import { Text } from "@/components/ui/Text";
import { Button } from "@/components/ui/Button";
import useAppSettings from "@/lib/settings";
import { useColorScheme } from "@/lib/useColorScheme";
import { getOfflineLibraryScope } from "@/lib/offlineLibrary";
import { useCloudLibrary } from "@/lib/cloudLibrary";
import { normalizeCaptureUrl } from "@karakeep/shared/discovery";

export default function CloudReader() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { settings } = useAppSettings();
  const { colors } = useColorScheme();
  const library = useCloudLibrary(getOfflineLibraryScope(settings));
  const article = library.articles.find((a) => a.id === id);
  if (!article)
    return (
      <View className="flex-1 bg-background p-6">
        <Text>
          이 기기에 보관된 글이 없습니다. 클라우드 서재에서 먼저 동기화해
          주세요.
        </Text>
      </View>
    );
  const body = [
    ...(article.summary ? [`## 핵심 요약\n\n${article.summary}`] : []),
    article.bodyMarkdown,
    ...(article.note ? [`## 내 메모\n\n${article.note}`] : []),
  ].join("\n\n");
  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerStyle={{ padding: 20, paddingBottom: 60 }}
    >
      <Stack.Screen
        options={{
          title: "Drive 보관본",
          headerLargeTitle: false,
          headerTransparent: false,
        }}
      />
      <Text className="mb-4 text-2xl font-semibold" selectable>
        {article.title}
      </Text>
      {!!article.tags.length && (
        <Text className="mb-3 text-sm text-muted-foreground">
          {article.tags.map((t) => `#${t}`).join(" ")}
        </Text>
      )}
      <Text className="mb-4 text-xs text-muted-foreground">
        이 기기에 저장된 전문입니다. 내용 수정과 새 링크 번역은 기존 서버
        서재에서 할 수 있습니다.
      </Text>
      {article.url && (
        <Button
          variant="secondary"
          onPress={() => void Linking.openURL(article.url!)}
        >
          <Text>출처 열기</Text>
        </Button>
      )}
      <Markdown
        style={{
          body: { color: colors.foreground, fontSize: 17, lineHeight: 28 },
          link: { color: colors.primary },
          code_inline: {
            color: colors.foreground,
            backgroundColor: colors.grey6,
          },
          fence: { color: colors.foreground, backgroundColor: colors.grey6 },
        }}
        rules={{ image: () => null }}
        onLinkPress={(url) => {
          const safe = normalizeCaptureUrl(url);
          if (safe) void Linking.openURL(safe);
          return false;
        }}
      >
        {body}
      </Markdown>
    </ScrollView>
  );
}
