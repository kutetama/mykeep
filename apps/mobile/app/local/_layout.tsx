import { Stack } from "expo-router";
export default function LocalLayout() {
  return (
    <Stack
      screenOptions={{
        headerLargeTitle: false,
        headerTransparent: false,
        headerBackTitle: "보관함",
      }}
    >
      <Stack.Screen name="index" options={{ title: "mykeep" }} />
      <Stack.Screen name="capture" options={{ title: "폰에 저장" }} />
      <Stack.Screen name="settings" options={{ title: "설정 · 동기화" }} />
      <Stack.Screen name="[id]" options={{ title: "읽기" }} />
    </Stack>
  );
}
