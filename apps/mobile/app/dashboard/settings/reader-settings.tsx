import { useCallback, useEffect, useRef, useState } from "react";
import { View } from "react-native";
import Slider from "@react-native-community/slider";
import {
  ReaderPreview,
  ReaderPreviewRef,
} from "@/components/reader/ReaderPreview";
import {
  SettingsActionRow,
  SettingsChoiceRow,
  SettingsGroup,
  SettingsScreen,
  SettingsSeparator,
} from "@/components/settings/settings-list";
import { Text } from "@/components/ui/Text";
import { MOBILE_FONT_FAMILIES, useReaderSettings } from "@/lib/readerSettings";
import { useColorScheme } from "@/lib/useColorScheme";
import { RotateCcw } from "lucide-react-native";

import {
  formatFontSize,
  formatLineHeight,
  READER_SETTING_CONSTRAINTS,
} from "@karakeep/shared/types/readers";
import { ZReaderFontFamily } from "@karakeep/shared/types/users";

export default function ReaderSettingsPage() {
  const { isDarkColorScheme: isDark } = useColorScheme();

  const {
    settings,
    localOverrides,
    hasLocalOverrides,
    hasServerDefaults,
    updateLocal,
    clearAllLocal,
    saveAsDefault,
    clearAllDefaults,
  } = useReaderSettings();

  const {
    fontSize: effectiveFontSize,
    lineHeight: effectiveLineHeight,
    fontFamily: effectiveFontFamily,
  } = settings;

  // Display values for showing rounded values while dragging
  const [displayFontSize, setDisplayFontSize] = useState(effectiveFontSize);
  const [displayLineHeight, setDisplayLineHeight] =
    useState(effectiveLineHeight);

  // Refs to track latest display values (avoids stale closures in callbacks)
  const displayFontSizeRef = useRef(displayFontSize);
  displayFontSizeRef.current = displayFontSize;
  const displayLineHeightRef = useRef(displayLineHeight);
  displayLineHeightRef.current = displayLineHeight;

  // Ref for the WebView preview component
  const previewRef = useRef<ReaderPreviewRef>(null);

  // Functions to update preview styles
  const updatePreviewFontSize = useCallback(
    (fontSize: number) => {
      setDisplayFontSize(fontSize);
      previewRef.current?.updateStyles(
        effectiveFontFamily,
        fontSize,
        displayLineHeightRef.current,
      );
    },
    [effectiveFontFamily],
  );

  const updatePreviewLineHeight = useCallback(
    (lineHeight: number) => {
      setDisplayLineHeight(lineHeight);
      previewRef.current?.updateStyles(
        effectiveFontFamily,
        displayFontSizeRef.current,
        lineHeight,
      );
    },
    [effectiveFontFamily],
  );

  // Sync display values with effective settings
  useEffect(() => {
    setDisplayFontSize(effectiveFontSize);
  }, [effectiveFontSize]);

  useEffect(() => {
    setDisplayLineHeight(effectiveLineHeight);
  }, [effectiveLineHeight]);

  const handleFontFamilyChange = (fontFamily: ZReaderFontFamily) => {
    updateLocal({ fontFamily });
    // Update preview immediately with new font family
    previewRef.current?.updateStyles(
      fontFamily,
      displayFontSize,
      displayLineHeight,
    );
  };

  const handleFontSizeChange = (value: number) => {
    updateLocal({ fontSize: Math.round(value) });
  };

  const handleLineHeightChange = (value: number) => {
    updateLocal({ lineHeight: Math.round(value * 10) / 10 });
  };

  const handleSaveAsDefault = () => {
    saveAsDefault();
    // Note: clearAllLocal is called automatically in the shared hook's onSuccess
  };

  const handleClearLocalOverrides = () => {
    clearAllLocal();
  };

  const handleClearServerDefaults = () => {
    clearAllDefaults();
  };

  const fontFamilyOptions: ZReaderFontFamily[] = ["serif", "sans", "mono"];

  return (
    <SettingsScreen>
      <View className="w-full gap-2">
        <Text className="px-1 text-sm font-medium text-muted-foreground">
          글꼴
          {localOverrides.fontFamily !== undefined && (
            <Text className="text-blue-500"> (이 기기)</Text>
          )}
        </Text>
        <SettingsGroup>
          {fontFamilyOptions.map((fontFamily, index) => {
            const isChecked = effectiveFontFamily === fontFamily;
            return (
              <View key={fontFamily}>
                {index > 0 ? <SettingsSeparator /> : null}
                <SettingsChoiceRow
                  label={
                    {
                      serif: "명조 계열",
                      sans: "고딕 계열",
                      mono: "고정 너비",
                    }[fontFamily]
                  }
                  labelStyle={{
                    fontFamily: MOBILE_FONT_FAMILIES[fontFamily],
                  }}
                  onPress={() => handleFontFamilyChange(fontFamily)}
                  selected={isChecked}
                />
              </View>
            );
          })}
        </SettingsGroup>
      </View>

      <View className="w-full gap-2">
        <Text className="px-1 text-sm font-medium text-muted-foreground">
          글자 크기 ({formatFontSize(displayFontSize)})
          {localOverrides.fontSize !== undefined && (
            <Text className="text-blue-500"> (이 기기)</Text>
          )}
        </Text>
        <SettingsGroup>
          <View className="flex-row items-center gap-3 px-4 py-1">
            <Text className="text-muted-foreground">
              {READER_SETTING_CONSTRAINTS.fontSize.min}
            </Text>
            <Slider
              style={{ height: 40, flex: 1 }}
              accessibilityLabel="글자 크기"
              value={displayFontSize}
              minimumValue={READER_SETTING_CONSTRAINTS.fontSize.min}
              maximumValue={READER_SETTING_CONSTRAINTS.fontSize.max}
              onValueChange={(value) =>
                updatePreviewFontSize(Math.round(value))
              }
              onSlidingComplete={(value) =>
                handleFontSizeChange(Math.round(value))
              }
            />
            <Text className="text-muted-foreground">
              {READER_SETTING_CONSTRAINTS.fontSize.max}
            </Text>
          </View>
        </SettingsGroup>
      </View>

      <View className="w-full gap-2">
        <Text className="px-1 text-sm font-medium text-muted-foreground">
          줄 간격 ({formatLineHeight(displayLineHeight)})
          {localOverrides.lineHeight !== undefined && (
            <Text className="text-blue-500"> (이 기기)</Text>
          )}
        </Text>
        <SettingsGroup>
          <View className="flex-row items-center gap-3 px-4 py-1">
            <Text className="text-muted-foreground">
              {READER_SETTING_CONSTRAINTS.lineHeight.min}
            </Text>
            <Slider
              style={{ height: 40, flex: 1 }}
              accessibilityLabel="줄 간격"
              value={displayLineHeight}
              minimumValue={READER_SETTING_CONSTRAINTS.lineHeight.min}
              maximumValue={READER_SETTING_CONSTRAINTS.lineHeight.max}
              onValueChange={(value) =>
                updatePreviewLineHeight(Math.round(value * 10) / 10)
              }
              onSlidingComplete={handleLineHeightChange}
            />
            <Text className="text-muted-foreground">
              {READER_SETTING_CONSTRAINTS.lineHeight.max}
            </Text>
          </View>
        </SettingsGroup>
      </View>

      <View className="w-full gap-2">
        <Text className="px-1 text-sm font-medium text-muted-foreground">
          미리보기
        </Text>
        <ReaderPreview
          ref={previewRef}
          initialFontFamily={effectiveFontFamily}
          initialFontSize={effectiveFontSize}
          initialLineHeight={effectiveLineHeight}
        />
      </View>

      <SettingsGroup>
        <SettingsActionRow
          centered
          disabled={!hasLocalOverrides}
          label="모든 기기의 기본값으로 저장"
          onPress={handleSaveAsDefault}
          tone="primary"
        />
        {hasLocalOverrides ? (
          <>
            <SettingsSeparator />
            <SettingsActionRow
              centered
              label="이 기기의 변경만 초기화"
              leading={
                <RotateCcw size={16} color={isDark ? "#9ca3af" : "#6b7280"} />
              }
              onPress={handleClearLocalOverrides}
              tone="default"
            />
          </>
        ) : null}
        {hasServerDefaults ? (
          <>
            <SettingsSeparator />
            <SettingsActionRow
              centered
              label="모든 기기의 기본값 초기화"
              leading={
                <RotateCcw size={16} color={isDark ? "#9ca3af" : "#6b7280"} />
              }
              onPress={handleClearServerDefaults}
              tone="default"
            />
          </>
        ) : null}
      </SettingsGroup>
    </SettingsScreen>
  );
}
