import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Linking,
  Pressable,
  TextInput,
  View,
} from "react-native";
import { Stack, router } from "expo-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useTRPC } from "@karakeep/shared-react/trpc";
import { searchCloudArticles } from "@karakeep/shared/cloud/types";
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
  const api = useTRPC();
  const { settings } = useAppSettings();
  const scope = getOfflineLibraryScope(settings);
  const local = useCloudLibrary(scope);
  const [identity, setIdentity] = useState<DriveIdentity | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");
  const status = useQuery(
    api.cloud.status.queryOptions(undefined, {
      retry: false,
      refetchInterval: (q) => (q.state.data?.pending ? 5000 : false),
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
    } catch (error) {
      setNotice(driveErrorMessage(error));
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
  const articles = searchCloudArticles(local.articles, query).sort((a, b) =>
    b.capturedAt.localeCompare(a.capturedAt),
  );
  return (
    <View className="flex-1 bg-background">
      <Stack.Screen
        options={{
          title: "클라우드 서재",
          headerLargeTitle: false,
          headerTransparent: false,
        }}
      />
      <FlatList
        data={articles}
        keyExtractor={(a) => a.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 20, paddingBottom: 40, gap: 12 }}
        ListHeaderComponent={
          <View className="mb-3 gap-4">
            <Text className="text-2xl font-semibold">
              내 Drive에 보관하는 서재
            </Text>
            <Text className="text-sm text-muted-foreground">
              번역 전문·메모·태그를 Google Drive에 보관합니다. 가져온 자료는
              노트북이 꺼져 있어도 이 기기에서 읽고 검색할 수 있습니다.
            </Text>
            {identity ? (
              <>
                <Text>
                  {identity.email} · 기기 {local.articles.length}개
                </Text>
                <Text className="text-xs text-muted-foreground">
                  {local.manifest
                    ? `Drive 자료 기준 ${new Date(local.manifest.updatedAt).toLocaleString()}`
                    : "첫 동기화를 기다리고 있습니다."}
                </Text>
                <View className="flex-row flex-wrap gap-2">
                  <Button
                    disabled={busy}
                    onPress={() => void download(identity)}
                  >
                    <Text>{busy ? "동기화 중…" : "Drive에서 가져오기"}</Text>
                  </Button>
                  <Button
                    disabled={busy || requestSync.isPending}
                    variant="secondary"
                    onPress={() =>
                      void requestSync
                        .mutateAsync()
                        .then(() => {
                          setNotice("서버에 최신 자료 업로드를 요청했습니다.");
                          return status.refetch();
                        })
                        .catch(() =>
                          setNotice(
                            "서버에 접속할 수 없습니다. 이미 가져온 자료는 계속 읽을 수 있습니다.",
                          ),
                        )
                    }
                  >
                    <Text>서버 자료 올리기</Text>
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
                  <Button variant="plain" disabled={busy} onPress={unlink}>
                    <Text>연결 해제</Text>
                  </Button>
                </View>
              </>
            ) : (
              <>
                {status.data?.configured ? (
                  <Button disabled={busy} onPress={() => void link()}>
                    <Text>{busy ? "연결 중…" : "Google Drive 연결"}</Text>
                  </Button>
                ) : (
                  <>
                    <Text className="text-sm">
                      Google 앱 등록이 필요합니다. 서버 설정에서 준비 상태와
                      등록 정보를 확인하세요.
                    </Text>
                    <Button
                      variant="secondary"
                      onPress={() =>
                        void Linking.openURL(
                          `${settings.address}/settings/cloud`,
                        )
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
                서버 업로드를 마치지 못했습니다. Google 권한과 연결 설정을
                확인해 주세요.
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
            <TextInput
              accessibilityLabel="클라우드 서재 전체 검색"
              placeholder="제목·본문·메모·태그 검색"
              placeholderTextColor="#7a8885"
              value={query}
              onChangeText={setQuery}
              className="min-h-12 rounded-xl border border-border px-4 text-foreground"
            />
          </View>
        }
        ListEmptyComponent={
          <Text className="py-6 text-muted-foreground">
            {query
              ? "검색 결과가 없습니다."
              : "Google Drive 연결 후 자료를 가져오면 여기에 표시됩니다."}
          </Text>
        }
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            onPress={() =>
              router.push({
                pathname: "/dashboard/cloud/[id]",
                params: { id: item.id },
              })
            }
            className="gap-2 rounded-2xl border border-border bg-card p-4"
          >
            <Text className="text-base font-semibold">{item.title}</Text>
            <Text numberOfLines={2} className="text-sm text-muted-foreground">
              {item.note || item.summary || item.bodyMarkdown}
            </Text>
            {!!item.tags.length && (
              <Text className="text-xs text-muted-foreground">
                {item.tags.map((t) => `#${t}`).join(" ")}
              </Text>
            )}
          </Pressable>
        )}
      />
    </View>
  );
}
