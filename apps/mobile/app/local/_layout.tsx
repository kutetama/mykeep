import { Redirect, Stack } from "expo-router";
import { useGoogleSession } from "@/lib/localFirst/auth";
import FullPageSpinner from "@/components/ui/FullPageSpinner";
import { LocalBackNavigation } from "@/components/local/LocalBackNavigation";
export default function LocalLayout() {
  const user = useGoogleSession();
  if (user === undefined) return <FullPageSpinner />;
  if (!user) return <Redirect href="/google-signin" />;
  return (
    <>
      <LocalBackNavigation />
      <Stack
        screenOptions={{
          headerShown: false,
          headerLargeTitle: false,
          headerTransparent: false,
          headerBackTitle: "보관함",
        }}
      >
        <Stack.Screen name="index" options={{ title: "mykeep" }} />
        <Stack.Screen name="search" options={{ title: "검색" }} />
        <Stack.Screen name="capture" options={{ title: "폰에 저장" }} />
        <Stack.Screen name="settings" options={{ title: "설정 · 동기화" }} />
        <Stack.Screen name="[id]" options={{ title: "읽기" }} />
      </Stack>
    </>
  );
}
