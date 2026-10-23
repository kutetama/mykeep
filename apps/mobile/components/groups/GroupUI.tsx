import { Linking, View } from "react-native";
import Markdown from "react-native-markdown-display";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useColorScheme } from "@/lib/useColorScheme";
import { normalizeCaptureUrl } from "@karakeep/shared/discovery";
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
      {error.message}
    </Text>
  ) : null;
}
export function GroupMarkdown({ children }: { children: string }) {
  const { colors } = useColorScheme();
  return (
    <View>
      <Markdown
        style={{
          body: { color: colors.foreground, fontSize: 17, lineHeight: 28 },
          link: { color: colors.primary },
          fence: { color: colors.foreground, backgroundColor: colors.grey6 },
          code_inline: {
            color: colors.foreground,
            backgroundColor: colors.grey6,
          },
        }}
        rules={{ image: () => null }}
        onLinkPress={(url) => {
          const safe = normalizeCaptureUrl(url);
          if (safe) void Linking.openURL(safe);
          return false;
        }}
      >
        {children}
      </Markdown>
    </View>
  );
}
