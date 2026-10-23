import type { TextInputProps } from "react-native";
import { forwardRef, useRef, useState } from "react";
import { ActivityIndicator, Pressable, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { Redirect, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { BRAND } from "@/lib/brand";
import Logo from "@/components/Logo";
import { TailwindResolver } from "@/components/TailwindResolver";
import { Button } from "@/components/ui/Button";
import { GroupedSection, RowSeparator } from "@/components/ui/GroupedList";
import { Text } from "@/components/ui/Text";
import useAppSettings from "@/lib/settings";
import { cn } from "@/lib/utils";
import { useMutation } from "@tanstack/react-query";

import { useTRPC } from "@karakeep/shared-react/trpc";

enum LoginType {
  Password,
  ApiKey,
}

const DEFAULT_SERVER_ADDRESS = BRAND.defaultServer;
const CONNECTION_ERROR_MESSAGE =
  "서버에 연결하지 못했습니다. Tailscale 연결과 노트북의 서비스 상태를 확인해 주세요.";

function getLoginErrorMessage(
  error: { data?: { code?: string } | null; message: string },
  unauthorizedMessage: string,
) {
  if (error.data?.code === "UNAUTHORIZED") {
    return unauthorizedMessage;
  }

  if (error.message.toLowerCase().includes("fetch failed")) {
    return CONNECTION_ERROR_MESSAGE;
  }

  return error.message;
}

// Keep the personal mark square at small sizes.
const LOGO_HEIGHT = 52;
const LOGO_WIDTH = LOGO_HEIGHT;

/**
 * A grouped-list row pairing a leading label with an inline text field.
 */
const LABEL_WIDTH = 104;

const FieldRow = forwardRef<TextInput, { label: string } & TextInputProps>(
  ({ label, ...props }, ref) => (
    <View className="flex-row items-center px-4">
      <Text className="py-3.5" style={{ width: LABEL_WIDTH }}>
        {label}
      </Text>
      <TextInput
        ref={ref}
        className="flex-1 py-3.5 text-[17px] leading-6 text-foreground placeholder:text-muted-foreground/50"
        {...props}
      />
    </View>
  ),
);
FieldRow.displayName = "FieldRow";

export default function Signin() {
  const { settings, setSettings } = useAppSettings();
  const router = useRouter();
  const api = useTRPC();
  const [error, setError] = useState<string | undefined>();
  const [loginType, setLoginType] = useState<LoginType>(LoginType.Password);

  const emailRef = useRef<string>("");
  const passwordRef = useRef<string>("");
  const apiKeyRef = useRef<string>("");
  const passwordInputRef = useRef<TextInput>(null);

  const { mutate: login, isPending: userNamePasswordRequestIsPending } =
    useMutation(
      api.apiKeys.exchange.mutationOptions({
        onSuccess: (resp) => {
          setSettings({ ...settings, apiKey: resp.key, apiKeyId: resp.id });
        },
        onError: (e) => {
          setError(
            getLoginErrorMessage(e, "이메일 또는 비밀번호를 확인해 주세요."),
          );
        },
      }),
    );

  const { mutate: validateApiKey, isPending: apiKeyValueRequestIsPending } =
    useMutation(
      api.apiKeys.validate.mutationOptions({
        onSuccess: () => {
          const apiKey = apiKeyRef.current;
          setSettings({ ...settings, apiKey: apiKey });
        },
        onError: (e) => {
          setError(getLoginErrorMessage(e, "유효하지 않은 API 키입니다."));
        },
      }),
    );

  if (settings.apiKey) {
    return <Redirect href="/" />;
  }

  const isPending =
    userNamePasswordRequestIsPending || apiKeyValueRequestIsPending;
  const serverAddress = settings.address ?? DEFAULT_SERVER_ADDRESS;

  const onSignUp = async () => {
    const signupUrl = `${serverAddress}/signup?redirectUrl=${encodeURIComponent("mykeep://signin")}&skipSessionRedirect=1`;

    await WebBrowser.openAuthSessionAsync(signupUrl, "mykeep://signin");
  };

  const onSignin = () => {
    if (!settings.address) {
      setError("Server address is required");
      return;
    }

    if (
      !settings.address.startsWith("http://") &&
      !settings.address.startsWith("https://")
    ) {
      setError("Server address must start with http:// or https://");
      return;
    }

    setError(undefined);

    if (loginType === LoginType.Password) {
      const email = emailRef.current;
      const password = passwordRef.current;

      const randStr = (Math.random() + 1).toString(36).substring(5);
      login({
        email: email.trim(),
        password: password,
        keyName: `Mobile App: (${randStr})`,
      });
    } else if (loginType === LoginType.ApiKey) {
      const apiKey = apiKeyRef.current;
      validateApiKey({ apiKey: apiKey });
    }
  };

  return (
    <>
      <KeyboardAwareScrollView
        contentContainerStyle={{
          flexGrow: 1,
          justifyContent: "center",
          gap: 24,
          paddingHorizontal: 20,
          // Keep the form phone-sized on tablets.
          width: "100%",
          maxWidth: 480,
          alignSelf: "center",
          // Slight upward bias so the block doesn't sit dead centre.
          paddingTop: 24,
          paddingBottom: 88,
        }}
        bottomOffset={24}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >
        <View className="items-center pb-6">
          <TailwindResolver
            className="color-foreground"
            comp={(styles) => (
              <Logo
                height={LOGO_HEIGHT}
                width={LOGO_WIDTH}
                fill={styles?.color?.toString()}
              />
            )}
          />
          <Text className="mt-4 text-3xl font-semibold">{BRAND.name}</Text>
          <Text className="mt-2 text-base text-muted-foreground">
            {BRAND.tagline}
          </Text>
        </View>

        <View className="gap-3">
          <GroupedSection>
            {loginType === LoginType.Password ? (
              <>
                <RowSeparator />
                <FieldRow
                  label="이메일"
                  placeholder="you@example.com"
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="email"
                  textContentType="emailAddress"
                  returnKeyType="next"
                  submitBehavior="submit"
                  onSubmitEditing={() => passwordInputRef.current?.focus()}
                  defaultValue={""}
                  onChangeText={(text) => (emailRef.current = text)}
                />
                <RowSeparator />
                <FieldRow
                  ref={passwordInputRef}
                  label="비밀번호"
                  placeholder="비밀번호 입력"
                  secureTextEntry
                  autoCapitalize="none"
                  autoComplete="current-password"
                  textContentType="password"
                  returnKeyType="go"
                  onSubmitEditing={onSignin}
                  defaultValue={""}
                  onChangeText={(text) => (passwordRef.current = text)}
                />
              </>
            ) : (
              <>
                <RowSeparator />
                <FieldRow
                  label="API Key"
                  placeholder="키 붙여넣기"
                  secureTextEntry
                  autoCapitalize="none"
                  autoCorrect={false}
                  textContentType="password"
                  returnKeyType="go"
                  onSubmitEditing={onSignin}
                  defaultValue={""}
                  onChangeText={(text) => (apiKeyRef.current = text)}
                />
              </>
            )}
          </GroupedSection>

          {error && (
            <View
              className="rounded-xl bg-destructive/10 px-4 py-3"
              style={{ borderCurve: "continuous" }}
            >
              <Text className="text-center text-sm text-destructive">
                {error}
              </Text>
            </View>
          )}

          <Button
            size="lg"
            className="w-full"
            androidRootClassName="w-full"
            onPress={onSignin}
            disabled={isPending}
          >
            {isPending && <ActivityIndicator size="small" color="white" />}
            <Text>{isPending ? "로그인 중…" : "로그인"}</Text>
          </Button>
        </View>

        <View className="items-center gap-3">
          <View className="flex-row items-center gap-2">
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push("/server-address")}
              hitSlop={8}
              className="flex-row items-center gap-1 active:opacity-60"
            >
              <Text className="text-sm text-blue-600">{serverAddress}</Text>
            </Pressable>
            <Text className="text-sm text-muted-foreground">|</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push("/test-connection")}
              disabled={!settings.address}
              hitSlop={8}
              className={cn(
                "active:opacity-60",
                !settings.address && "opacity-40",
              )}
            >
              <Text className="text-sm text-muted-foreground">연결 확인</Text>
            </Pressable>
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setLoginType(
                loginType === LoginType.Password
                  ? LoginType.ApiKey
                  : LoginType.Password,
              );
              setError(undefined);
            }}
            hitSlop={8}
            className="active:opacity-60"
          >
            <Text className="text-sm text-muted-foreground">
              {loginType === LoginType.Password
                ? "API 키로 로그인"
                : "비밀번호로 로그인"}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={onSignUp}
            hitSlop={8}
            className="active:opacity-60"
          >
            <Text className="text-sm text-muted-foreground">
              처음 사용하나요?{" "}
              <Text className="text-sm font-medium text-primary">
                계정 만들기
              </Text>
            </Text>
          </Pressable>
        </View>
      </KeyboardAwareScrollView>
    </>
  );
}
