import { memo } from "react";
import { Linking, Text as NativeText, View } from "react-native";
import Markdown from "react-native-markdown-display";
import type { ASTNode } from "react-native-markdown-display";
import { SavedBodyImage } from "@/components/local/SavedBodyImage";
import { imageSource } from "@/lib/localFirst/images";
import type { ImageLibrary } from "@/lib/localFirst/images";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useColorScheme } from "@/lib/useColorScheme";
import { createBodyMarkdown, resolveBodyLink } from "@/lib/localFirst/links";
import { readerTypography } from "@/lib/editorialTypography";

const bodyMarkdown = createBodyMarkdown();
function inlineText(node: ASTNode): string {
  if (node.type === "image") return "";
  if (node.type === "softbreak" || node.type === "hardbreak") return "\n";
  return node.children.length
    ? node.children.map(inlineText).join("")
    : node.content;
}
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
  strongFontFamily,
  images,
  sourceUrl,
  onLinkError,
  onExcerpt,
}: {
  children: string;
  fontSize?: number;
  lineHeight?: number;
  fontFamily?: string;
  strongFontFamily?: string;
  images?: ImageLibrary;
  sourceUrl?: string | null;
  onLinkError?: (message: string) => void;
  onExcerpt?: (text: string) => void;
}) {
  const { colors, darkColors } = useColorScheme();
  const typography = readerTypography(fontSize, lineHeight);
  return (
    <View>
      <Markdown
        markdownit={bodyMarkdown}
        rules={{
          ...(onExcerpt && {
            textgroup: (node: ASTNode, children, _parent, styles) => {
              const openExcerpt = () => {
                const value = inlineText(node).trim();
                if (value) onExcerpt(value);
              };
              return (
                <NativeText
                  key={node.key}
                  style={styles.textgroup}
                  onLongPress={openExcerpt}
                  accessibilityActions={[
                    { name: "excerpt", label: "이 문단 발췌" },
                  ]}
                  onAccessibilityAction={(event) => {
                    if (event.nativeEvent.actionName === "excerpt")
                      openExcerpt();
                  }}
                >
                  {children}
                </NativeText>
              );
            },
          }),
          image: (node) => (
            <SavedBodyImage
              key={node.key}
              uri={imageSource(String(node.attributes.src), images)}
              alt={String(node.attributes.alt ?? "")}
            />
          ),
        }}
        style={{
          body: {
            color: colors.foreground,
            fontSize,
            lineHeight,
            fontFamily,
            textAlign: "left",
          },
          strong: {
            fontFamily: strongFontFamily ?? fontFamily,
            fontWeight: strongFontFamily ? "normal" : "600",
          },
          heading1: {
            fontSize: typography.heading1Size,
            lineHeight: typography.heading1LineHeight,
            marginTop: typography.headingGap,
            marginBottom: typography.headingAfterGap,
            fontFamily: strongFontFamily ?? fontFamily,
            fontWeight: strongFontFamily ? "normal" : "600",
          },
          heading2: {
            fontSize: typography.heading2Size,
            lineHeight: typography.heading2LineHeight,
            marginTop: typography.headingGap,
            marginBottom: typography.headingAfterGap,
            fontFamily: strongFontFamily ?? fontFamily,
            fontWeight: strongFontFamily ? "normal" : "600",
          },
          heading3: {
            fontSize,
            lineHeight,
            marginTop: typography.headingGap,
            marginBottom: typography.headingAfterGap,
            fontFamily: strongFontFamily ?? fontFamily,
            fontWeight: strongFontFamily ? "normal" : "600",
          },
          heading4: {
            fontSize,
            lineHeight,
            marginTop: typography.headingGap,
            marginBottom: typography.headingAfterGap,
            fontFamily: strongFontFamily ?? fontFamily,
            fontWeight: strongFontFamily ? "normal" : "600",
          },
          heading5: {
            fontSize,
            lineHeight,
            marginTop: typography.headingGap,
            marginBottom: typography.headingAfterGap,
            fontFamily: strongFontFamily ?? fontFamily,
            fontWeight: strongFontFamily ? "normal" : "600",
          },
          heading6: {
            fontSize,
            lineHeight,
            marginTop: typography.headingGap,
            marginBottom: typography.headingAfterGap,
            fontFamily: strongFontFamily ?? fontFamily,
            fontWeight: strongFontFamily ? "normal" : "600",
          },
          blockquote: {
            color: colors.foreground,
            backgroundColor: colors.grey6,
            borderColor: colors.grey5,
            borderLeftWidth: 1,
            marginLeft: 0,
            marginBottom: typography.paragraphGap,
            paddingHorizontal: typography.quoteInset,
            paddingVertical: typography.quotePadding,
          },
          bullet_list: { marginBottom: typography.paragraphGap },
          ordered_list: { marginBottom: typography.paragraphGap },
          list_item: { marginBottom: typography.listItemGap },
          bullet_list_icon: {
            marginLeft: 0,
            marginRight: typography.listMarkerGap,
          },
          ordered_list_icon: {
            marginLeft: 0,
            marginRight: typography.listMarkerGap,
          },
          hr: { backgroundColor: colors.grey5 },
          table: { borderColor: colors.grey5 },
          th: { borderColor: colors.grey5 },
          tr: { borderColor: colors.grey5 },
          td: { borderColor: colors.grey5 },
          blocklink: { borderColor: colors.grey5 },
          link: { color: colors.primary, textDecorationLine: "underline" },
          paragraph: {
            marginTop: 0,
            marginBottom: typography.paragraphGap,
          },
          fence: {
            fontFamily: "monospace",
            fontSize: typography.codeSize,
            lineHeight: typography.codeLineHeight,
            color: darkColors.foreground,
            backgroundColor: darkColors.background,
            borderWidth: 0,
            borderRadius: 10,
            padding: typography.codePadding,
            marginBottom: typography.paragraphGap,
          },
          code_block: {
            fontFamily: "monospace",
            fontSize: typography.codeSize,
            lineHeight: typography.codeLineHeight,
            color: darkColors.foreground,
            backgroundColor: darkColors.background,
            borderWidth: 0,
            borderRadius: 10,
            padding: typography.codePadding,
            marginBottom: typography.paragraphGap,
          },
          code_inline: {
            fontFamily: "monospace",
            fontSize: typography.codeSize,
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
