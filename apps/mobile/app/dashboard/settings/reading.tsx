import { useRouter } from "expo-router";
import {
  SettingsGroup,
  SettingsNavigationRow,
  SettingsScreen,
  SettingsSeparator,
  SettingsToggleRow,
} from "@/components/settings/settings-list";
import useAppSettings from "@/lib/settings";

export default function ReaderViewSettings() {
  const router = useRouter();
  const { settings, setSettings, isLoading } = useAppSettings();

  return (
    <SettingsScreen>
      <SettingsGroup header="읽기 화면">
        <SettingsNavigationRow
          label="글자와 줄 간격"
          onPress={() => router.push("/dashboard/settings/reader-settings")}
        />
        <SettingsSeparator />
        <SettingsNavigationRow
          label="읽기 도구 모음"
          onPress={() => router.push("/dashboard/settings/toolbar-settings")}
        />
      </SettingsGroup>

      <SettingsGroup header="읽는 동안">
        <SettingsToggleRow
          disabled={isLoading}
          label="읽기 화면 켜두기"
          onValueChange={(keepScreenOnWhileReading) =>
            setSettings({ ...settings, keepScreenOnWhileReading })
          }
          value={settings.keepScreenOnWhileReading}
        />
      </SettingsGroup>
    </SettingsScreen>
  );
}
