import { useState } from "react";
import { View } from "react-native";
import { Image } from "expo-image";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";

function DecodedImage({ uri, alt }: { uri: string; alt: string }) {
  const [size, setSize] = useState<{ uri: string; ratio: number }>();
  const [failedFor, setFailedFor] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const ratio = size?.uri === uri ? size.ratio : 1;
  if (failedFor === uri)
    return (
      <View className="gap-2 rounded-xl bg-muted p-4">
        <Text className="text-sm">
          이미지를 표시하지 못했습니다. 저장된 파일로 다시 시도해 주세요.
        </Text>
        <Button
          variant="tonal"
          onPress={() => {
            setFailedFor(undefined);
            setAttempt(attempt + 1);
          }}
        >
          <Text>이미지 다시 표시</Text>
        </Button>
      </View>
    );
  return (
    <Image
      key={attempt}
      source={{ uri }}
      accessible
      accessibilityLabel={alt || "저장된 본문 이미지"}
      contentFit="contain"
      style={{ width: "100%", aspectRatio: ratio }}
      onLoad={({ source }) => {
        if (
          Number.isFinite(source.width) &&
          Number.isFinite(source.height) &&
          source.width > 0 &&
          source.height > 0
        )
          setSize({ uri, ratio: source.width / source.height });
      }}
      onError={() => setFailedFor(uri)}
    />
  );
}

export function SavedBodyImage({
  uri,
  alt = "",
}: {
  uri: string;
  alt?: string;
}) {
  // Saved attachments never need a network fetch. Give the decoder a real
  // layout before loading; the legacy FitImage can otherwise collapse to 0.
  if (!/^data:image\/(png|jpeg|webp|gif);base64,/i.test(uri))
    return (
      <Text className="text-sm text-muted-foreground">
        이 이미지는 기기에 보관되지 않았습니다.
      </Text>
    );
  return <DecodedImage uri={uri} alt={alt} />;
}
