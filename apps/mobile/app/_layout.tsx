import "@/globals.css";
import "expo-dev-client";

import ShareCaptureRouter from "@/components/ShareCaptureRouter";
import CloudSyncCoordinator from "@/components/CloudSyncCoordinator";
import CaptureQueueCoordinator from "@/components/CaptureQueueCoordinator";
import EditQueueCoordinator from "@/components/EditQueueCoordinator";
import ReadingPositionCoordinator from "@/components/ReadingPositionCoordinator";
import { Platform } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { ThemeProvider as NavThemeProvider } from "expo-router";
import { Stack } from "expo-router/stack";
import { usePathname } from "expo-router";
import LocalLibraryCoordinator from "@/components/LocalLibraryCoordinator";
import { ShareIntentProvider } from "expo-share-intent";
import { StatusBar } from "expo-status-bar";
import { StyledStack } from "@/components/navigation/stack";
import SplashScreenController from "@/components/SplashScreenController";
import { getFormSheetSurfaceOptions } from "@/lib/form-sheet-options";
import { isIOS26 } from "@/lib/ios";
import { Providers } from "@/lib/providers";
import { useColorScheme, useInitialAndroidBarSync } from "@/lib/useColorScheme";
import { cn } from "@/lib/utils";
import { navigationTheme } from "@/theme";
import PaletteProvider from "@/components/PaletteProvider";
import ReaderFontProvider from "@/components/ReaderFontProvider";

export default function RootLayout() {
  const pathname = usePathname();
  const deviceMode =
    pathname === "/" ||
    pathname === "/sharing" ||
    pathname === "/google-signin" ||
    pathname.startsWith("/local");
  useInitialAndroidBarSync();
  const { colorScheme, colors } = useColorScheme();
  const formSheetSurfaceOptions = getFormSheetSurfaceOptions(colors.background);

  return (
    <ReaderFontProvider>
      <PaletteProvider>
        <SafeAreaProvider>
          <KeyboardProvider
            statusBarTranslucent={Platform.OS !== "android" ? true : undefined}
            navigationBarTranslucent={
              Platform.OS !== "android" ? true : undefined
            }
          >
            <NavThemeProvider value={navigationTheme(colorScheme, colors)}>
              <SplashScreenController />
              <StyledStack
                layout={(props) => {
                  return (
                    <GestureHandlerRootView style={{ flex: 1 }}>
                      <ShareIntentProvider>
                        <Providers>
                          <ShareCaptureRouter />
                          {deviceMode ? (
                            <LocalLibraryCoordinator />
                          ) : (
                            <>
                              <CloudSyncCoordinator />
                              <CaptureQueueCoordinator />
                              <EditQueueCoordinator />
                              <ReadingPositionCoordinator />
                            </>
                          )}
                          {props.children}
                        </Providers>
                      </ShareIntentProvider>
                    </GestureHandlerRootView>
                  );
                }}
                contentClassName={cn(
                  "w-full flex-1 bg-background text-foreground",
                  colorScheme == "dark" ? "dark" : "light",
                )}
                screenOptions={{
                  ...Platform.select({
                    ios: {
                      headerTransparent: true,
                      headerBlurEffect: isIOS26 ? undefined : "systemMaterial",
                      headerLargeTitle: true,
                      headerLargeTitleShadowVisible: false,
                      headerLargeStyle: { backgroundColor: "transparent" },
                    },
                  }),
                  headerShadowVisible: false,
                }}
              >
                <Stack.Screen name="local" options={{ headerShown: false }} />
                <Stack.Screen
                  name="google-signin"
                  options={{ headerShown: false }}
                />
                <Stack.Screen
                  name="dashboard"
                  options={{
                    headerShown: false,
                  }}
                />
                <Stack.Screen
                  name="index"
                  options={{
                    headerShown: false,
                  }}
                />
                <Stack.Screen
                  name="signin"
                  options={{
                    headerShown: true,
                    headerBackVisible: true,
                    headerBackTitle: "뒤로",
                    title: "",
                  }}
                />
                <Stack.Screen
                  name="sharing"
                  options={{
                    headerShown: false,
                  }}
                />
                <Stack.Screen
                  name="+not-found"
                  options={{
                    headerShown: false,
                  }}
                />
                <Stack.Screen
                  name="server-address"
                  options={{
                    ...formSheetSurfaceOptions,
                    title: "서버 주소",
                    headerShown: true,
                    headerTransparent: false,
                    headerLargeTitle: false,
                    presentation: Platform.select({
                      ios: "formSheet" as const,
                      default: "modal" as const,
                    }),
                    sheetGrabberVisible: true,
                  }}
                />
                <Stack.Screen
                  name="test-connection"
                  options={{
                    ...formSheetSurfaceOptions,
                    title: "연결 확인",
                    headerShown: true,
                    headerTransparent: false,
                    headerLargeTitle: false,
                    presentation: Platform.select({
                      ios: "formSheet" as const,
                      default: "modal" as const,
                    }),
                    sheetGrabberVisible: true,
                  }}
                />
              </StyledStack>
            </NavThemeProvider>
          </KeyboardProvider>
          <StatusBar style={colorScheme === "dark" ? "light" : "dark"} />
        </SafeAreaProvider>
      </PaletteProvider>
    </ReaderFontProvider>
  );
}
