import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  Linking,
  View,
} from "react-native";
import { Stack, router, useIsFocused } from "expo-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useTRPC } from "@karakeep/shared-react/trpc";
import { driveErrorDescription } from "@karakeep/shared/cloud/drive";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import useAppSettings from "@/lib/settings";
import { getOfflineLibraryScope } from "@/lib/offlineLibrary";
import { clearCloudLibrary, useCloudLibrary } from "@/lib/cloudLibrary";
import {
  authorizeDrive,
  driveErrorMessage,
  forgetDriveIdentity,
  loadDriveIdentity,
  saveDriveIdentity,
  syncDriveLibrary,
} from "@/lib/googleDrive";
import type { DriveIdentity } from "@/lib/googleDrive";

export default function CloudLibraryScreen() {
  const focused = useIsFocused();
  const api = useTRPC();
  const { settings } = useAppSettings();
  const scope = getOfflineLibraryScope(settings);
  const local = useCloudLibrary(scope);
  const [identity, setIdentity] = useState<DriveIdentity | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [manageAccount, setManageAccount] = useState(false);
  const status = useQuery(
    api.cloud.status.queryOptions(undefined, {
      subscribed: focused,
      enabled: focused,
      retry: false,
      refetchInterval: 10000,
    }),
  );
  const connect = useMutation(api.cloud.connect.mutationOptions());
  const requestSync = useMutation(api.cloud.sync.mutationOptions());
  const disconnect = useMutation(api.cloud.disconnect.mutationOptions());
  const download = useCallback(async (value: DriveIdentity) => {
    setBusy(true);
    setNotice("Google Drive에서 자료를 확인하고 있습니다.");
    try {
      await syncDriveLibrary(value, (done, total) =>
        setNotice(`${done}/${total}개 확인 중`),
      );
      setNotice(
        "기기 동기화를 마쳤습니다. 서버 없이도 읽고 검색할 수 있습니다.",
      );
      return true;
    } catch (error) {
      setNotice(driveErrorMessage(error));
      return false;
    } finally {
      setBusy(false);
    }
  }, []);
  useEffect(() => {
    let active = true;
    void loadDriveIdentity(scope).then((value) => {
      if (!active) return;
      setIdentity(value);
      if (value) void download(value);
    });
    return () => {
      active = false;
    };
  }, [scope, status.data?.lastSyncedAt, download]);
  async function syncNow() {
    if (!identity) return;
    setBusy(true);
    let uploadRequested = false;
    try {
      if (status.data?.connected) {
        try {
          await requestSync.mutateAsync();
          uploadRequested = true;
          await status.refetch();
        } catch {
          /* Drive remains usable when the server cannot be reached. */
        }
      }
      const downloaded = await download(identity);
      if (downloaded && uploadRequested)
        setNotice(
          "기기에 받은 자료를 확인했습니다. 서버의 새 자료는 업로드가 끝나면 자동으로 가져옵니다.",
        );
    } finally {
      setBusy(false);
    }
  }
  async function link() {
    if (!status.data?.clientId) return;
    if (!settings.address?.startsWith("https://")) {
      setNotice("Google 연결에는 HTTPS 서버 주소가 필요합니다.");
      return;
    }
    setBusy(true);
    setNotice("");
    try {
      const authorization = await authorizeDrive(status.data.clientId);
      if (!authorization) return;
      const result = await connect.mutateAsync({
        serverAuthCode: authorization.serverAuthCode,
      });
      if (
        !result.folderId ||
        !result.libraryId ||
        !result.googleUserId ||
        !result.email ||
        result.googleUserId !== authorization.googleUserId
      )
        throw new Error("Google account mismatch");
      clearCloudLibrary();
      const value = {
        scope,
        clientId: status.data.clientId,
        googleUserId: result.googleUserId,
        email: result.email,
        libraryId: result.libraryId,
        folderId: result.folderId,
      };
      await saveDriveIdentity(value);
      setIdentity(value);
      setNotice(
        "연결했습니다. 서버에서 전체 번역본을 Drive에 올리고 있습니다.",
      );
      await status.refetch();
    } catch (error) {
      setNotice(
        error instanceof Error && error.message.includes("Google Drive")
          ? error.message
          : driveErrorMessage(error),
      );
    } finally {
      setBusy(false);
    }
  }
  function unlink() {
    Alert.alert(
      "Drive 연결 해제",
      "이 기기의 클라우드 사본과 서버의 연결 정보를 지웁니다. Google Drive에 보관한 파일은 유지합니다.",
      [
        { text: "취소", style: "cancel" },
        {
          text: "연결 해제",
          style: "destructive",
          onPress: () =>
            void (async () => {
              setBusy(true);
              try {
                await disconnect.mutateAsync();
                await forgetDriveIdentity();
                clearCloudLibrary();
                setIdentity(null);
                setNotice("연결을 해제했습니다.");
                await status.refetch();
              } catch {
                setNotice(
                  "서버 연결 해제를 완료하지 못했습니다. 서버에 접속한 뒤 다시 시도해 주세요.",
                );
              } finally {
                setBusy(false);
              }
            })(),
        },
      ],
    );
  }
  return (
    <View className="flex-1 bg-background">
      <Stack.Screen
        options={{
          title: "보관·동기화",
          headerLargeTitle: false,
          headerTransparent: false,
        }}
      />
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }}>
        <View className="mb-3 gap-4">
          <Text className="text-2xl font-semibold">내 자료 보관 상태</Text>
          <Text className="text-sm text-muted-foreground">
            번역 전문·메모·태그를 Google Drive에 보관합니다. 가져온 자료는
            노트북이 꺼져 있어도 이 기기에서 읽고 검색할 수 있습니다.
          </Text>
          {identity ? (
            <>
              <Text>
                Drive {status.data?.exportedCount ?? "확인 중"}개 · 이 기기{" "}
                {local.articles.length}개
              </Text>
              <Text className="text-xs text-muted-foreground">
                {local.manifest
                  ? `Drive 자료 갱신 ${new Date(local.manifest.updatedAt).toLocaleString("ko-KR")}`
                  : "첫 동기화를 기다리고 있습니다."}
              </Text>
              <Text className="text-xs text-muted-foreground">
                {local.checkedAt
                  ? `기기 확인 ${new Date(local.checkedAt).toLocaleString("ko-KR")}`
                  : "이 기기의 첫 다운로드를 기다리고 있습니다."}
              </Text>
              <Text className="text-sm">
                받은 글은 홈의 내 서재에서 바로 읽고 검색할 수 있습니다.
              </Text>
              <Text className="text-sm">
                기기에 지식 노트 {local.knowledge?.notebooks.length ?? 0}개 ·
                밑줄 {local.knowledge?.highlights.length ?? 0}개
              </Text>
              <View className="flex-row flex-wrap gap-2">
                <Button disabled={busy} onPress={() => void syncNow()}>
                  <Text>{busy ? "동기화 중…" : "지금 동기화"}</Text>
                </Button>
                <Button
                  variant="secondary"
                  onPress={() => router.replace("/dashboard")}
                >
                  <Text>내 서재 열기</Text>
                </Button>
                <Button
                  variant="plain"
                  onPress={() => router.push("/dashboard/cloud/notes")}
                >
                  <Text>기기의 지식 노트</Text>
                </Button>
                <Button
                  variant="plain"
                  onPress={() =>
                    void Linking.openURL(
                      `https://drive.google.com/drive/folders/${identity.folderId}`,
                    )
                  }
                >
                  <Text>Drive 폴더</Text>
                </Button>
                <Button
                  variant="plain"
                  onPress={() => setManageAccount(!manageAccount)}
                >
                  <Text>연결 계정 관리</Text>
                </Button>
              </View>
              {manageAccount && (
                <View className="gap-3 rounded-xl border border-border p-4">
                  <Text>{identity.email}</Text>
                  <Button
                    disabled={busy || !status.data?.clientId}
                    variant="secondary"
                    onPress={() => void link()}
                  >
                    <Text>Google 다시 연결</Text>
                  </Button>
                  <Button variant="plain" disabled={busy} onPress={unlink}>
                    <Text>연결 해제</Text>
                  </Button>
                </View>
              )}
            </>
          ) : (
            <>
              {status.isPending ? (
                <Text>연결 준비 상태를 확인하고 있습니다.</Text>
              ) : status.error ? (
                <Button onPress={() => void status.refetch()}>
                  <Text>연결 상태 다시 확인</Text>
                </Button>
              ) : status.data?.configured ? (
                <Button disabled={busy} onPress={() => void link()}>
                  <Text>{busy ? "연결 중…" : "Google Drive 연결"}</Text>
                </Button>
              ) : (
                <>
                  <Text className="text-sm">
                    Google 앱 등록이 필요합니다. 서버 설정에서 준비 상태와 등록
                    정보를 확인하세요.
                  </Text>
                  <Button
                    variant="secondary"
                    onPress={() =>
                      void Linking.openURL(`${settings.address}/settings/cloud`)
                    }
                  >
                    <Text>연결 설정 안내</Text>
                  </Button>
                </>
              )}
            </>
          )}
          {status.data?.pending && (
            <Text className="text-sm">
              서버에서 전체 번역본을 Drive에 올리는 중입니다.
            </Text>
          )}
          {status.data?.lastError && (
            <Text className="text-sm text-destructive">
              {driveErrorDescription(status.data.lastError)}
            </Text>
          )}
          {status.error && (
            <Text className="text-xs text-muted-foreground">
              현재 서버에 접속할 수 없습니다. 기기 사본과 Google Drive 연결은
              별도로 사용할 수 있습니다.
            </Text>
          )}
          {!!notice && (
            <Text accessibilityLiveRegion="polite" className="text-sm">
              {notice}
            </Text>
          )}
          {busy && <ActivityIndicator />}
        </View>
      </ScrollView>
    </View>
  );
}
