import { memo } from "react";
import { Linking, View } from "react-native";
import Markdown, { renderRules } from "react-native-markdown-display";
import { imageSource } from "@/lib/localFirst/images";
import type { ImageLibrary } from "@/lib/localFirst/images";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useColorScheme } from "@/lib/useColorScheme";
import { createBodyMarkdown, resolveBodyLink } from "@/lib/localFirst/links";

const bodyMarkdown = createBodyMarkdown();
export const roles = { admin: "관리자", editor: "편집자", viewer: "읽기 전용" };
export function Action({
  title,
  onPress,
  disabled = false,
  secondary = false,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  secondary?: boolean;
}) {
  return (
    <Button
      size="lg"
      variant={secondary ? "secondary" : "primary"}
      disabled={disabled}
      onPress={onPress}
    >
      <Text>{title}</Text>
    </Button>
  );
}
export function GroupError({ error }: { error?: { message: string } | null }) {
  return error ? (
    <Text
      accessibilityRole="alert"
      className="rounded-lg border border-destructive p-3 text-destructive"
    >
      {/fetch failed|failed to fetch|network request failed|UnknownHostException/i.test(
        error.message,
      )
        ? "서버에 연결할 수 없습니다. 인터넷과 서버 연결을 확인한 뒤 다시 시도해 주세요."
        : error.message}
    </Text>
  ) : null;
}
export const GroupMarkdown = memo(function GroupMarkdown({
  children,
  fontSize = 17,
  lineHeight = 28,
  fontFamily,
  images,
  sourceUrl,
  onLinkError,
}: {
  children: string;
  fontSize?: number;
  lineHeight?: number;
  fontFamily?: string;
  images?: ImageLibrary;
  sourceUrl?: string | null;
  onLinkError?: (message: string) => void;
}) {
  const { colors } = useColorScheme();
  return (
    <View>
      <Markdown
        markdownit={bodyMarkdown}
        rules={
          images
            ? {
                image: (node, children, parent, styles, allowed, fallback) =>
                  renderRules.image?.(
                    {
                      ...node,
                      attributes: {
                        ...node.attributes,
                        src: imageSource(String(node.attributes.src), images),
                      },
                    },
                    children,
                    parent,
                    styles,
                    allowed,
                    fallback,
                  ),
              }
            : undefined
        }
        style={{
          body: { color: colors.foreground, fontSize, lineHeight, fontFamily },
          link: { color: colors.primary, textDecorationLine: "underline" },
          fence: { color: colors.foreground, backgroundColor: colors.grey6 },
          code_block: {
            color: colors.foreground,
            backgroundColor: colors.grey6,
          },
          code_inline: {
            color: colors.foreground,
            backgroundColor: colors.grey6,
          },
        }}
        allowedImageHandlers={[
          "data:image/webp;base64,",
          "data:image/png;base64,",
          "data:image/jpeg;base64,",
          "data:image/gif;base64,",
        ]}
        defaultImageHandler={null}
        onLinkPress={(url) => {
          const safe = resolveBodyLink(url, sourceUrl ?? undefined);
          if (!safe) onLinkError?.("열 수 없는 본문 링크입니다.");
          else {
            onLinkError?.("");
            void Linking.openURL(safe).catch(() =>
              onLinkError?.(
                "본문 링크를 열지 못했습니다. 연결과 브라우저를 확인해 주세요.",
              ),
            );
          }
          return false;
        }}
      >
        {children}
      </Markdown>
    </View>
  );
});
