import { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  TextInput,
  View,
} from "react-native";
import Constants from "expo-constants";
import { useRouter } from "expo-router";
import {
  SettingsActionRow,
  SettingsGroup,
  SettingsNavigationRow,
  SettingsScreen,
  SettingsSeparator,
  SettingsValueRow,
} from "@/components/settings/settings-list";
import { UserProfileHeader } from "@/components/settings/UserProfileHeader";
import { Text } from "@/components/ui/Text";
import { useServerVersion } from "@/lib/hooks";
import {
  getOfflineLibraryScope,
  useOfflineLibrary,
} from "@/lib/offlineLibrary";
import { getCaptureQueue } from "@/lib/captureQueue";
import { getEditQueue } from "@/lib/editQueue";
import { getReadingPositions } from "@/lib/readingPositions";
import { pendingGroupDraftCount } from "@/lib/groupDrafts";
import { useSession } from "@/lib/session";
import {
  BOOKMARK_VIEW_LABELS,
  getUploadQualityLabel,
  THEME_LABELS,
} from "@/lib/settings-display";
import useAppSettings from "@/lib/settings";
import { useMutation, useQuery } from "@tanstack/react-query";

import { useTRPC } from "@karakeep/shared-react/trpc";

export default function Settings() {
  const router = useRouter();
  const api = useTRPC();
  const { logout } = useSession();
  const { settings, isLoading } = useAppSettings();
  const offlineLibrary = useOfflineLibrary(getOfflineLibraryScope(settings));
  const { data, error } = useQuery(api.users.whoami.queryOptions());
  const {
    data: serverVersion,
    isLoading: isServerVersionLoading,
    error: serverVersionError,
  } = useServerVersion();
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [password, setPassword] = useState("");

  const { mutate: deleteAccount, isPending: isDeleting } = useMutation(
    api.users.deleteAccount.mutationOptions({
      onSuccess: () => {
        setShowPasswordModal(false);
        setPassword("");
        Alert.alert("계정을 삭제했습니다", "로그인 화면으로 돌아갑니다.", [
          { text: "확인", onPress: logout },
        ]);
      },
      onError: (mutationError) => {
        if (mutationError.data?.code === "UNAUTHORIZED") {
          Alert.alert(
            "비밀번호 확인",
            "비밀번호가 맞지 않습니다. 다시 입력해 주세요.",
          );
        } else {
          Alert.alert(
            "계정을 삭제하지 못했습니다",
            "연결을 확인한 뒤 다시 시도해 주세요.",
          );
        }
      },
    }),
  );

  const closePasswordModal = () => {
    setShowPasswordModal(false);
    setPassword("");
  };

  const handleDeleteAccount = () => {
    Alert.alert(
      "계정을 삭제할까요?",
      "이 서버의 계정과 글, 목록, 태그, 밑줄 등 계정 자료가 영구적으로 삭제됩니다. 삭제 후에는 되돌릴 수 없습니다.",
      [
        { text: "취소", style: "cancel" },
        {
          text: "계정 삭제",
          style: "destructive",
          onPress: () => {
            if (data?.localUser ?? false) {
              setShowPasswordModal(true);
            } else {
              deleteAccount({});
            }
          },
        },
      ],
    );
  };

  return (
    <SettingsScreen>
      {error && (
        <Text accessibilityRole="alert" className="text-muted-foreground">
          계정 정보를 확인하지 못했습니다. 연결을 확인해 주세요. 대기 중인
          링크와 메모는 이 기기에 남아 있습니다.
        </Text>
      )}
      <UserProfileHeader
        image={data?.image}
        name={data?.name}
        email={data?.email}
      />

      <SettingsGroup header="사용 환경">
        <SettingsNavigationRow
          label="화면 테마"
          onPress={() => router.push("/dashboard/settings/theme")}
          value={THEME_LABELS[settings.theme]}
        />
        <SettingsSeparator />
        <SettingsNavigationRow
          isLoading={isLoading}
          label="글을 여는 방식"
          onPress={() =>
            router.push("/dashboard/settings/bookmark-default-view")
          }
          value={BOOKMARK_VIEW_LABELS[settings.defaultBookmarkView]}
        />
        <SettingsSeparator />
        <SettingsNavigationRow
          label="읽기 화면"
          onPress={() => router.push("/dashboard/settings/reading")}
        />
        <SettingsSeparator />
        <SettingsNavigationRow
          isLoading={isLoading}
          label="이미지 업로드"
          onPress={() => router.push("/dashboard/settings/uploads")}
          value={getUploadQualityLabel(settings.imageQuality)}
        />
      </SettingsGroup>

      <SettingsGroup header="자료 관리">
        <SettingsNavigationRow
          label="보관·동기화"
          onPress={() => router.push("/dashboard/cloud")}
        />
        <SettingsSeparator />
        <SettingsNavigationRow
          label="기기 내려받기"
          onPress={() => router.push("/dashboard/settings/offline")}
          value={String(offlineLibrary.length)}
        />
        <SettingsSeparator />
        <SettingsNavigationRow
          label="사용 현황"
          onPress={() => router.push("/dashboard/settings/usage")}
        />
      </SettingsGroup>

      <SettingsGroup header="계정">
        <SettingsActionRow
          label="로그아웃"
          onPress={() => {
            // Read at the time of the tap, including changes made since render.
            const scope = getOfflineLibraryScope(settings);
            const pendingCaptures = getCaptureQueue(scope).filter(
              (e) => e.state !== "done",
            );
            const pendingEdits = getEditQueue(scope).filter(
              (e) => e.state !== "done",
            );
            const pendingPositions = getReadingPositions(scope).filter(
              (e) => e.state !== "synced",
            );
            const groupDrafts = pendingGroupDraftCount();
            const pending = [
              groupDrafts === null
                ? "공동 노트 초안(개수 확인 불가)"
                : groupDrafts
                  ? `공동 노트 초안 ${groupDrafts}개`
                  : "",
              pendingCaptures.length ? `링크 ${pendingCaptures.length}개` : "",
              pendingEdits.length ? `수정 ${pendingEdits.length}개` : "",
              pendingPositions.length
                ? `읽기 위치 ${pendingPositions.length}개`
                : "",
            ]
              .filter(Boolean)
              .join(" · ");
            if (pending)
              Alert.alert(
                "아직 동기화하지 않은 기록이 있습니다",
                `${pending}가 이 기기에서 지워집니다. 먼저 서버에 연결해 동기화를 마쳐 주세요.${pendingPositions.some((e) => e.state === "conflict") ? " 읽던 글을 열어 위치 충돌도 확인해 주세요." : ""}${pendingEdits.length ? " 수정 보관함의 내용은 내보내기로 보관할 수도 있습니다." : ""}`,
                [
                  { text: "돌아가기", style: "cancel" },
                  {
                    text: "대기 자료를 지우고 로그아웃",
                    style: "destructive",
                    onPress: logout,
                  },
                ],
              );
            else logout();
          }}
        />
        <SettingsSeparator />
        <SettingsActionRow
          disabled={isDeleting}
          isLoading={isDeleting}
          label="계정 삭제"
          onPress={handleDeleteAccount}
        />
      </SettingsGroup>

      <SettingsGroup header="앱 정보">
        <SettingsValueRow
          label="서버 주소"
          value={isLoading ? "불러오는 중…" : settings.address}
        />
        <SettingsSeparator />
        <SettingsValueRow
          label="앱 버전"
          value={Constants.expoConfig?.version ?? "확인할 수 없음"}
        />
        <SettingsSeparator />
        <SettingsValueRow
          label="서버 버전"
          value={
            isServerVersionLoading
              ? "불러오는 중…"
              : serverVersionError
                ? "연결 후 확인"
                : (serverVersion ?? "확인할 수 없음")
          }
        />
      </SettingsGroup>

      <Modal
        animationType="fade"
        onRequestClose={closePasswordModal}
        transparent
        visible={showPasswordModal}
      >
        <Pressable
          accessibilityViewIsModal
          className="flex-1 items-center justify-center bg-black/50 px-8"
          onPress={closePasswordModal}
        >
          <Pressable
            className="w-full max-w-sm rounded-2xl bg-card p-6"
            onPress={(event) => event.stopPropagation()}
            style={{ borderCurve: "continuous" }}
          >
            <Text className="mb-2 text-lg font-bold">비밀번호 확인</Text>
            <Text className="mb-4 text-sm text-muted-foreground">
              계정을 삭제하려면 비밀번호를 입력해 주세요.
            </Text>
            <TextInput
              autoFocus
              className="mb-4 rounded-lg border border-input bg-background px-3 py-2 text-foreground"
              onChangeText={setPassword}
              placeholder="비밀번호"
              accessibilityLabel="계정 삭제 확인 비밀번호"
              secureTextEntry
              value={password}
            />
            <View className="flex-row justify-end gap-3">
              <Pressable
                accessibilityRole="button"
                className="rounded-lg px-4 py-2"
                onPress={closePasswordModal}
              >
                <Text className="text-muted-foreground">취소</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  isDeleting ? "계정을 삭제하는 중" : "계정 삭제"
                }
                className="rounded-lg bg-destructive px-4 py-2"
                disabled={isDeleting || password.length === 0}
                onPress={() => deleteAccount({ password })}
              >
                {isDeleting ? (
                  <ActivityIndicator color="white" size="small" />
                ) : (
                  <Text className="font-medium text-destructive-foreground">
                    계정 삭제
                  </Text>
                )}
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </SettingsScreen>
  );
}
