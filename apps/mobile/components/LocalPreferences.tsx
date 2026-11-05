import { useState } from "react";
import { View, Switch, Platform } from "react-native";
import Slider from "@react-native-community/slider";
import { ArrowUp } from "lucide-react-native";
import { LocalIcon } from "@/components/local/LocalUI";
import { Text } from "@/components/ui/Text";
import { Button } from "@/components/ui/Button";
import PalettePicker from "@/components/PalettePicker";
import { useColorScheme } from "@/lib/useColorScheme";
import useAppSettings from "@/lib/settings";
import type { Settings, ToolbarActionId } from "@/lib/settings";
import { useReaderFontStatus } from "@/lib/readerFontContext";
import {
  READER_FONT_OPTIONS,
  resolveReaderFontFamily,
} from "@/lib/readerFonts";
import { FONT_LICENSES } from "@/lib/fontLicenses";
import {
  READING_PRESETS,
  readerTypography,
  selectedReadingPreset,
} from "@/lib/editorialTypography";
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
  const { colors } = useColorScheme();
  const [error, setError] = useState("");
  const [showFontLicenses, setShowFontLicenses] = useState(false);
  const fonts = useReaderFontStatus();
  const selectedPreset = selectedReadingPreset(settings);
  const previewSize = settings.readerFontSize ?? 20;
  const previewLineHeight = previewSize * (settings.readerLineHeight ?? 1.85);
  const previewTypography = readerTypography(previewSize, previewLineHeight);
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
              androidRootClassName="max-w-full"
              variant={settings[field] === value ? "primary" : "secondary"}
              accessibilityState={{ selected: settings[field] === value }}
              onPress={() => save({ [field]: value })}
            >
              <Text className="min-w-0 shrink text-center">{label}</Text>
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
          <Text>
            링크만 저장하거나 본문도 함께 저장할 수 있습니다. 본문은 원문과 코드
            블록을 보관하며, 이미지는 가져오지 않습니다. 기존 저장 이미지도
            정리합니다. 코드 블록 안의 예시는 그대로 유지합니다.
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
          <PalettePicker
            value={settings.colorPalette}
            onChange={(colorPalette) => save({ colorPalette })}
          />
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
          <View className="flex-row items-center justify-between gap-3">
            <Text className="min-w-0 flex-1">목록에서 내 메모 표시</Text>
            <Switch
              trackColor={{ false: colors.grey5, true: colors.primary }}
              thumbColor={colors.card}
              accessibilityLabel="목록에서 내 메모 표시"
              value={settings.showNotes}
              onValueChange={(value) => save({ showNotes: value })}
            />
          </View>
        </>
      )}
      {(group === "all" || group === "reading") && (
        <>
          <View className="flex-row items-center justify-between gap-3">
            <Text className="min-w-0 flex-1">읽는 동안 화면 켜두기</Text>
            <Switch
              trackColor={{ false: colors.grey5, true: colors.primary }}
              thumbColor={colors.card}
              accessibilityLabel="읽는 동안 화면 켜두기"
              value={settings.keepScreenOnWhileReading}
              onValueChange={(value) =>
                save({ keepScreenOnWhileReading: value })
              }
            />
          </View>
          <View className="gap-2">
            <Text className="font-semibold">읽기 서식</Text>
            <Text variant="footnote" color="tertiary">
              {selectedPreset
                ? `${selectedPreset.label} 사용 중`
                : "직접 설정 · 현재 글꼴과 간격을 사용합니다"}
            </Text>
            <View className="flex-row flex-wrap gap-2">
              {READING_PRESETS.map((preset) => {
                const selected = selectedPreset?.id === preset.id;
                return (
                  <Button
                    key={preset.id}
                    androidRootClassName="max-w-full"
                    variant={selected ? "tonal" : "secondary"}
                    accessibilityLabel={`읽기 서식, ${preset.label}`}
                    accessibilityHint={preset.description}
                    accessibilityState={{ selected }}
                    onPress={() => save(preset.settings)}
                  >
                    <Text>{preset.label}</Text>
                  </Button>
                );
              })}
            </View>
            <Text variant="footnote" color="tertiary">
              출판형은 마루 부리 18 · 줄 간격 1.70, 담백형은 프리텐다드 17 · 줄
              간격 1.65로 바뀝니다. 아래에서 자유롭게 조절할 수 있습니다.
            </Text>
          </View>
          <View className="gap-2">
            <Text className="font-semibold">본문 글꼴</Text>
            <View className="flex-row flex-wrap gap-2">
              {READER_FONT_OPTIONS.map(([value, label]) => {
                const selected =
                  (settings.readerFontFamily ?? "maruBuri") === value;
                return (
                  <Button
                    key={value}
                    size="sm"
                    variant={selected ? "tonal" : "plain"}
                    accessibilityLabel={`본문 글꼴, ${label}`}
                    accessibilityState={{ selected }}
                    onPress={() => save({ readerFontFamily: value })}
                  >
                    <Text
                      style={{
                        fontFamily: resolveReaderFontFamily(
                          value,
                          fonts.loaded,
                          Platform.OS,
                        ),
                        fontWeight: "normal",
                      }}
                    >
                      {label}
                    </Text>
                  </Button>
                );
              })}
            </View>
            {fonts.error && (
              <Text
                variant="footnote"
                color="tertiary"
                accessibilityRole="alert"
              >
                추가 글꼴을 불러오지 못해 기본 글꼴로 표시합니다. 앱을 다시 열면
                다시 시도합니다.
              </Text>
            )}
          </View>
          <Text>글자 크기 · {settings.readerFontSize ?? 20}</Text>
          <Slider
            minimumTrackTintColor={colors.primary}
            maximumTrackTintColor={colors.grey5}
            thumbTintColor={colors.primary}
            accessibilityLabel="본문 글자 크기"
            minimumValue={12}
            maximumValue={24}
            step={1}
            value={settings.readerFontSize ?? 20}
            onSlidingComplete={(value) => save({ readerFontSize: value })}
          />
          <Text>
            줄 간격 · {(settings.readerLineHeight ?? 1.85).toFixed(2)}
          </Text>
          <Slider
            minimumTrackTintColor={colors.primary}
            maximumTrackTintColor={colors.grey5}
            thumbTintColor={colors.primary}
            accessibilityLabel="본문 줄 간격"
            minimumValue={1.2}
            maximumValue={2.5}
            step={0.05}
            value={settings.readerLineHeight ?? 1.85}
            onSlidingComplete={(value) => save({ readerLineHeight: value })}
          />
          <View className="gap-3 border-y border-border py-5">
            <Text variant="footnote" color="tertiary">
              미리 보기
            </Text>
            <Text
              style={{
                fontSize: previewSize,
                lineHeight: previewLineHeight,
                fontFamily: resolveReaderFontFamily(
                  settings.readerFontFamily ?? "maruBuri",
                  fonts.loaded,
                  Platform.OS,
                ),
                fontWeight: "normal",
                textAlign: "left",
              }}
            >
              {
                "필요한 글을 모으고, 천천히 다시 읽습니다.\nRead at your own pace. 123"
              }
            </Text>
            <Text
              style={{
                fontFamily: Platform.OS === "ios" ? "Courier" : "monospace",
                fontWeight: "normal",
                fontSize: previewTypography.codeSize,
                lineHeight: previewTypography.codeLineHeight,
                textAlign: "left",
              }}
            >
              {
                'const note = "Keep the original.";\n// 코드는 그대로 보관합니다.'
              }
            </Text>
          </View>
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
          <Button
            variant="plain"
            accessibilityState={{ expanded: showFontLicenses }}
            onPress={() => setShowFontLicenses(!showFontLicenses)}
          >
            <Text>글꼴 정보 {showFontLicenses ? "닫기" : "보기"}</Text>
          </Button>
          {showFontLicenses && (
            <View className="gap-4">
              <Text variant="footnote" color="tertiary">
                프리텐다드와 마루 부리는 앱에 포함되어 오프라인에서도 사용할 수
                있습니다. SIL Open Font License 1.1로 제공됩니다.
              </Text>
              {FONT_LICENSES.map(({ name, license }) => (
                <View key={name} className="gap-2">
                  <Text className="font-semibold">{name}</Text>
                  <Text variant="footnote" color="tertiary" selectable>
                    {license}
                  </Text>
                </View>
              ))}
            </View>
          )}
          <Text className="font-semibold">읽기 도구 모음</Text>
          <Text>
            최대 6개를 우선 표시하도록 정합니다. 화면 폭이나 글자 크기에 따라
            일부 도구는 ‘더보기’로 이동합니다.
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
                accessibilityLabel={`${LOCAL_ACTION_LABELS[id]} 더보기로 이동`}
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
