import { useState } from "react";
import { View } from "react-native";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import type { LocalRecord } from "@/lib/localFirst/model";

export function TranslationReview({
  translation,
}: {
  translation: NonNullable<LocalRecord["translation"]>;
}) {
  const [expanded, setExpanded] = useState(false);
  const [details, setDetails] = useState(false);
  const [showSkipped, setShowSkipped] = useState(false);
  const { review, stats, skipped } = translation;
  return (
    <View className="gap-2">
      {stats && (
        <View className="gap-1">
          <View className="flex-row flex-wrap items-center justify-between gap-2">
            <Text className="text-xs text-muted-foreground">
              번역 {Math.ceil(stats.elapsedMs / 1000)}초
            </Text>
            <Button
              variant="plain"
              size="sm"
              accessibilityState={{ expanded: details }}
              onPress={() => setDetails(!details)}
            >
              <Text className="text-xs text-muted-foreground">
                {details ? "번역 정보 접기" : "번역 정보"}
              </Text>
            </Button>
          </View>
          {details && (
            <Text selectable className="text-xs text-muted-foreground">
              요청 {stats.requests}회 · 보완 {stats.repairs}회
              {stats.firstTextMs !== undefined
                ? ` · 첫 응답 ${Math.ceil(stats.firstTextMs / 1000)}초`
                : ""}
            </Text>
          )}
        </View>
      )}
      {skipped && (
        <View className="gap-3 border-t border-border py-3">
          <Text className="font-semibold">
            {skipped.count}부분은 원문으로 남겼습니다
          </Text>
          <Text>
            나머지는 번역해 저장했습니다. 번역하지 못한 부분은 본문에서 원문으로
            읽을 수 있습니다.
          </Text>
          <Button
            variant="secondary"
            accessibilityState={{ expanded: showSkipped }}
            onPress={() => setShowSkipped((value) => !value)}
          >
            <Text>
              {showSkipped ? "원문 부분 접기" : "원문으로 남은 부분 보기"}
            </Text>
          </Button>
          {showSkipped &&
            skipped.examples.map((example) => (
              <View
                key={example.id}
                className="gap-2 border-t border-border pt-3"
              >
                <Text selectable>{example.source}</Text>
              </View>
            ))}
          {showSkipped && skipped.count > skipped.examples.length && (
            <Text>
              처음 {skipped.examples.length}부분을 표시했습니다. 나머지 원문도
              본문에 그대로 남아 있습니다.
            </Text>
          )}
        </View>
      )}
      {review && (
        <View className="gap-3 border-t border-border py-3">
          <Text className="font-semibold">
            숫자·날짜 {review.count}부분 확인 필요
          </Text>
          <Text>
            번역을 저장했습니다. 표기 차이일 수 있으니 원문과 비교해 주세요.
          </Text>
          <Button
            variant="secondary"
            accessibilityState={{ expanded }}
            onPress={() => setExpanded((value) => !value)}
          >
            <Text>{expanded ? "비교 접기" : "원문과 비교"}</Text>
          </Button>
          {expanded &&
            review.examples.map((example) => (
              <View
                key={example.id}
                className="gap-2 border-t border-border pt-3"
              >
                <Text className="font-semibold">원문</Text>
                <Text selectable>{example.source}</Text>
                <Text className="font-semibold">번역</Text>
                <Text selectable>{example.text}</Text>
              </View>
            ))}
          {expanded && review.count > review.examples.length && (
            <Text>
              처음 {review.examples.length}부분을 표시했습니다. 나머지는 위의
              원문 버튼으로 확인할 수 있습니다.
            </Text>
          )}
        </View>
      )}
    </View>
  );
}
