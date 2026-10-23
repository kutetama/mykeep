import { useState } from "react";
import { Platform, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";
import UpdatingBookmarkList from "@/components/bookmarks/UpdatingBookmarkList";
import InlineSearch from "@/components/search/InlineSearch";
import { ProfileAvatarButton } from "@/components/settings/ProfileAvatarButton";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { BRAND } from "@/lib/brand";
import ConnectionHint from "@/components/ConnectionHint";
import HomeReadingActions from "@/components/HomeReadingActions";
import { useCloudLibrary } from "@/lib/cloudLibrary";
import { getOfflineLibraryScope } from "@/lib/offlineLibrary";
import useAppSettings from "@/lib/settings";
export default function Home() {
  const insets = useSafeAreaInsets();
  const [search, setSearch] = useState(false);
  const [more, setMore] = useState(false);
  const { settings } = useAppSettings();
  const scope = getOfflineLibraryScope(settings);
  const cloud = useCloudLibrary(scope);
  if (search) return <InlineSearch onClose={() => setSearch(false)} />;
  return (
    <View className="flex-1 bg-background">
      <UpdatingBookmarkList
        unified
        query={{ archived: false }}
        header={
          <View
            className="gap-4 px-1 pb-4"
            style={{
              paddingTop: Platform.OS === "android" ? insets.top + 12 : 12,
            }}
          >
            <View className="flex-row items-center justify-between">
              <Text className="text-3xl font-semibold">{BRAND.name}</Text>
              <ProfileAvatarButton />
            </View>
            <Text className="text-base text-muted-foreground">
              {BRAND.tagline}
            </Text>
            <ConnectionHint />
            <View className="flex-row flex-wrap gap-3">
              <Button
                size="lg"
                onPress={() => router.push("/dashboard/bookmarks/new")}
              >
                <Text>＋ 글 담기</Text>
              </Button>
              <Button
                size="lg"
                variant="secondary"
                onPress={() => router.push("/dashboard/discover")}
              >
                <Text>웹 · X 발견</Text>
              </Button>
              <Button size="lg" variant="plain" onPress={() => setSearch(true)}>
                <Text>서재 검색</Text>
              </Button>
            </View>
            <HomeReadingActions scope={scope} />
            <Button
              variant="plain"
              accessibilityState={{ expanded: more }}
              onPress={() => setMore(!more)}
            >
              <Text>
                {more ? "서재 도구 접기" : "서재 도구 · 그룹·노트·동기화"}
              </Text>
            </Button>
            {more && (
              <View className="flex-row flex-wrap gap-2">
                <Button
                  variant="plain"
                  onPress={() => router.push("/dashboard/cloud/notes")}
                >
                  <Text>내 지식 노트</Text>
                </Button>
                <Button
                  variant="plain"
                  onPress={() => router.push("/dashboard/groups")}
                >
                  <Text>그룹 서재</Text>
                </Button>
                <Button
                  variant="plain"
                  onPress={() => router.push("/dashboard/research")}
                >
                  <Text>내 자료에 질문</Text>
                </Button>
                <Button
                  variant="plain"
                  onPress={() => router.push("/dashboard/rediscover")}
                >
                  <Text>다시 발견</Text>
                </Button>
                <Button
                  variant="plain"
                  onPress={() => router.push("/dashboard/edits")}
                >
                  <Text>수정 보관함</Text>
                </Button>
                <Button
                  variant="plain"
                  onPress={() => router.push("/dashboard/cloud")}
                >
                  <Text>
                    보관·동기화
                    {cloud.articles.length
                      ? ` · 기기 ${cloud.articles.length}개`
                      : ""}
                  </Text>
                </Button>
                <Button
                  variant="plain"
                  onPress={() => router.push("/dashboard/outbox")}
                >
                  <Text>저장 진행 상황</Text>
                </Button>
              </View>
            )}
            <Text accessibilityRole="header" className="text-xl font-semibold">
              내가 담은 글
            </Text>
          </View>
        }
      />
    </View>
  );
}
