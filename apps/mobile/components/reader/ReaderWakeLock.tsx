import { useIsFocused } from "expo-router";
import { useKeepAwake } from "expo-keep-awake";
import useAppSettings from "@/lib/settings";

function ActiveReaderWakeLock() {
  useKeepAwake();
  return null;
}

export default function ReaderWakeLock() {
  const focused = useIsFocused();
  const { settings } = useAppSettings();
  return focused && settings.keepScreenOnWhileReading ? (
    <ActiveReaderWakeLock />
  ) : null;
}
