import { View } from "react-native";
import { useRouter } from "expo-router";
import {
  SettingsChoiceRow,
  SettingsGroup,
  SettingsScreen,
  SettingsSeparator,
} from "@/components/settings/settings-list";
import { useToast } from "@/components/ui/Toast";
import useAppSettings from "@/lib/settings";
import { BOOKMARK_VIEW_LABELS } from "@/lib/settings-display";

export default function BookmarkDefaultViewSettings() {
  const router = useRouter();
  const { toast } = useToast();
  const { settings, setSettings } = useAppSettings();

  const handleUpdate = async (
    mode: "reader" | "browser" | "externalBrowser",
  ) => {
    try {
      await setSettings({
        ...settings,
        defaultBookmarkView: mode,
      });
      toast({
        message: "글을 여는 방식을 바꿨습니다",
        showProgress: false,
      });
      router.back();
    } catch {
      toast({
        message: "설정을 저장하지 못했습니다. 다시 시도해 주세요.",
        variant: "destructive",
        showProgress: false,
      });
    }
  };

  const modes = ["reader", "browser", "externalBrowser"] as const;

  return (
    <SettingsScreen>
      <SettingsGroup footer="글을 눌렀을 때 여는 화면입니다. 번역 상태가 있는 글은 저장한 본문을 먼저 엽니다.">
        {modes.map((mode, index) => (
          <View key={mode}>
            {index > 0 ? <SettingsSeparator /> : null}
            <SettingsChoiceRow
              label={BOOKMARK_VIEW_LABELS[mode]}
              onPress={() => void handleUpdate(mode)}
              selected={settings.defaultBookmarkView === mode}
            />
          </View>
        ))}
      </SettingsGroup>
    </SettingsScreen>
  );
}
