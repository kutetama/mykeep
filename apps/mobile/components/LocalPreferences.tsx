import { useState } from "react";
import { View, Switch } from "react-native";
import Slider from "@react-native-community/slider";
import { ArrowUp } from "lucide-react-native";
import { LocalIcon } from "@/components/local/LocalUI";
import { Text } from "@/components/ui/Text";
import { Button } from "@/components/ui/Button";
import useAppSettings from "@/lib/settings";
import type { Settings, ToolbarActionId } from "@/lib/settings";
import {
  LOCAL_ACTION_LABELS,
  localToolbar,
} from "@/lib/localFirst/preferences";

export default function LocalPreferences({
  group = "all",
}: {
  group?: "all" | "display" | "reading" | "capture";
}) {
  const { settings, setSettings } = useAppSettings();
  const [error, setError] = useState("");
  function save(patch: Partial<Settings>) {
    void setSettings({ ...settings, ...patch })
      .then(() => setError(""))
      .catch(() => setError("설정을 저장하지 못했습니다. 다시 시도해 주세요."));
  }
  function choices<K extends keyof Settings>(
    title: string,
    field: K,
    options: [Settings[K], string][],
  ) {
    return (
      <View className="gap-2">
        <Text className="font-semibold">{title}</Text>
        <View className="flex-row flex-wrap gap-2">
          {options.map(([value, label]) => (
            <Button
              key={String(value)}
              variant={settings[field] === value ? "primary" : "secondary"}
              accessibilityState={{ selected: settings[field] === value }}
              onPress={() => save({ [field]: value })}
            >
              <Text>{label}</Text>
            </Button>
          ))}
        </View>
      </View>
    );
  }
  const toolbar = localToolbar(
    settings.toolbarActions,
    settings.overflowActions,
  );
  function toolbarSave(visible: ToolbarActionId[], hidden = toolbar.hidden) {
    save({
      toolbarActions: visible,
      overflowActions: hidden.filter((id) => !visible.includes(id)),
    });
  }
  return (
    <View className="gap-5">
      {group === "all" && (
        <Text className="text-xl font-semibold">화면 · 읽기 설정</Text>
      )}
      {(group === "all" || group === "capture") && (
        <>
          {choices("가져올 이미지 화질", "captureImageMode", [
            ["balanced", "균형"],
            ["clear", "글자 선명하게"],
            ["original", "원본 유지"],
          ])}
          <Text>
            균형: 가로 최대 2048px · 글자 선명하게: 최대 3072px. 작은 이미지와
            GIF는 유지합니다. 새로 가져오는 글부터 적용하며, 이미지 합계는 글당
            20MB입니다.
          </Text>
        </>
      )}
      {(group === "all" || group === "display") && (
        <>
          {choices("화면 테마", "theme", [
            ["system", "시스템"],
            ["light", "밝게"],
            ["dark", "어둡게"],
          ])}
          {choices("보관함 보기", "bookmarkLayout", [
            ["list", "목록"],
            ["card", "카드"],
          ])}
          {choices("정렬", "bookmarkSortOrder", [
            ["desc", "최신순"],
            ["asc", "오래된 순"],
          ])}
          {choices("글을 여는 방식", "defaultBookmarkView", [
            ["reader", "저장한 본문"],
            ["browser", "앱 내 브라우저"],
            ["externalBrowser", "외부 브라우저"],
          ])}
          <View className="flex-row items-center justify-between">
            <Text>목록에서 내 메모 표시</Text>
            <Switch
              accessibilityLabel="목록에서 내 메모 표시"
              value={settings.showNotes}
              onValueChange={(value) => save({ showNotes: value })}
            />
          </View>
        </>
      )}
      {(group === "all" || group === "reading") && (
        <>
          <View className="flex-row items-center justify-between">
            <Text>읽는 동안 화면 켜두기</Text>
            <Switch
              accessibilityLabel="읽는 동안 화면 켜두기"
              value={settings.keepScreenOnWhileReading}
              onValueChange={(value) =>
                save({ keepScreenOnWhileReading: value })
              }
            />
          </View>
          {choices("본문 글꼴", "readerFontFamily", [
            ["sans", "기본"],
            ["serif", "명조"],
            ["mono", "고정폭"],
          ])}
          <Text>글자 크기 · {settings.readerFontSize ?? 17}</Text>
          <Slider
            accessibilityLabel="본문 글자 크기"
            minimumValue={12}
            maximumValue={24}
            step={1}
            value={settings.readerFontSize ?? 17}
            onSlidingComplete={(value) => save({ readerFontSize: value })}
          />
          <Text>
            줄 간격 · {(settings.readerLineHeight ?? 1.65).toFixed(2)}
          </Text>
          <Slider
            accessibilityLabel="본문 줄 간격"
            minimumValue={1.2}
            maximumValue={2.5}
            step={0.05}
            value={settings.readerLineHeight ?? 1.65}
            onSlidingComplete={(value) => save({ readerLineHeight: value })}
          />
          <Text
            style={{
              fontSize: settings.readerFontSize ?? 17,
              lineHeight:
                (settings.readerFontSize ?? 17) *
                (settings.readerLineHeight ?? 1.65),
              fontFamily:
                settings.readerFontFamily === "mono"
                  ? "monospace"
                  : settings.readerFontFamily === "serif"
                    ? "serif"
                    : undefined,
            }}
          >
            {
              "필요한 글을 모으고, 다시 읽으며 생각을 쌓습니다.\n지금 설정한 크기와 줄 간격으로 본문을 표시합니다."
            }
          </Text>
          <Button
            variant="secondary"
            onPress={() =>
              save({
                readerFontSize: undefined,
                readerLineHeight: undefined,
                readerFontFamily: undefined,
              })
            }
          >
            <Text>읽기 서식 기본값으로</Text>
          </Button>
          <Text className="font-semibold">읽기 도구 모음</Text>
          <Text>
            최대 6개를 바로 표시하고, 나머지는 ‘더보기’에서 사용합니다.
          </Text>
          {toolbar.visible.map((id, index) => (
            <View key={id} className="flex-row flex-wrap items-center gap-2">
              <Text>{LOCAL_ACTION_LABELS[id]}</Text>
              <Button
                variant="secondary"
                disabled={index === 0}
                accessibilityLabel={`${LOCAL_ACTION_LABELS[id]} 순서 올리기`}
                onPress={() => {
                  const next = [...toolbar.visible];
                  [next[index - 1], next[index]] = [
                    next[index],
                    next[index - 1],
                  ];
                  toolbarSave(next);
                }}
              >
                <LocalIcon icon={ArrowUp} size={18} />
              </Button>
              <Button
                variant="secondary"
                onPress={() =>
                  toolbarSave(
                    toolbar.visible.filter((v) => v !== id),
                    [...toolbar.hidden, id],
                  )
                }
              >
                <Text>더보기로</Text>
              </Button>
            </View>
          ))}
          {toolbar.hidden.map((id) => (
            <Button
              key={id}
              variant="secondary"
              disabled={toolbar.visible.length >= 6}
              onPress={() => toolbarSave([...toolbar.visible, id])}
            >
              <Text>{LOCAL_ACTION_LABELS[id]} · 바로 표시</Text>
            </Button>
          ))}
        </>
      )}
      {!!error && <Text accessibilityRole="alert">{error}</Text>}
    </View>
  );
}
