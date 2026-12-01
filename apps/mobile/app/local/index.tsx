import { useDeferredValue, useMemo, useState } from "react";
import { FlatList, Keyboard, Pressable, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import {
  ChevronDown,
  Layers,
  Plus,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react-native";
import { Text } from "@/components/ui/Text";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import {
  localAccount,
  localGeneration,
  localSetting,
  setLocalSetting,
  editLocal,
  useLocalRecords,
  useLocalSetting,
} from "@/lib/localFirst/store";
import { searchLocal } from "@/lib/localFirst/model";
import type { LocalRecord } from "@/lib/localFirst/model";
import { useLocalJobStatus } from "@/lib/localFirst/native";
import useAppSettings from "@/lib/settings";
import {
  IconButton,
  LocalFilter,
  LocalHeader,
  LocalIcon,
  LocalScreen,
} from "@/components/local/LocalUI";
import { LabelGroupSheet, LocalSheet } from "@/components/local/Labels";
import { LibraryRow } from "@/components/local/LibraryRow";
import {
  ALL_LABELS,
  labelFilterName,
  matchesLabel,
} from "@/lib/localFirst/labels";
import {
  LIBRARY_SPACES,
  librarySelection,
  libraryPositionFilter,
  matchesLibrarySpace,
} from "@/lib/localFirst/libraryView";
import type { LibrarySpace } from "@/lib/localFirst/libraryView";
import { useLibraryPosition } from "@/lib/localFirst/libraryPosition";
import {
  readRecentReading,
  RECENT_READING,
} from "@/lib/localFirst/libraryTools";
import { translatedRecordTitle } from "@/lib/localFirst/xTitle";

export default function DeviceLibrary() {
  "use no memo";
  const records = useLocalRecords();
  const { label } = useLocalSearchParams<{ label?: string }>();
  return (
    <AccountLibrary
      key={`${localAccount()}:${localGeneration()}:${label ?? ""}`}
      records={records}
      routeLabel={label}
    />
  );
}
function AccountLibrary({
  records,
  routeLabel,
}: {
  records: LocalRecord[];
  routeLabel?: string;
}) {
  const { settings, setSettings } = useAppSettings();
  const [initial] = useState(() =>
    librarySelection(
      localSetting("libraryFilter"),
      localSetting("libraryReadState"),
      localSetting("libraryFavouritesOnly"),
    ),
  );
  const [filter, updateFilter] = useState<LibrarySpace>(
    routeLabel ? "everything" : initial.space,
  );
  const [favouritesOnly, updateFavourites] = useState(
    routeLabel ? false : initial.favouritesOnly,
  );
  const [readState, updateReadState] = useState(() =>
    routeLabel ? "all" : initial.readState,
  );
  const [label, updateLabel] = useState(
    () => routeLabel ?? localSetting("libraryLabel") ?? ALL_LABELS,
  );
  const [query, setQuery] = useState("");
  const deferred = useDeferredValue(query);
  const [sheet, setSheet] = useState<"groups" | "read" | null>(null);
  const [error, setError] = useState("");
  const account = localAccount(),
    generation = localGeneration();
  const viewFilter = libraryPositionFilter(filter, readState, favouritesOnly);
  const view = `${viewFilter}:${settings.bookmarkSortOrder}:${settings.bookmarkLayout}${label !== ALL_LABELS ? `:${label}` : ""}${deferred ? `:${deferred}` : ""}`;
  const position = useLibraryPosition(view);
  const current = () =>
    account === localAccount() && generation === localGeneration();
  function remember(key: string, value: string) {
    if (!current()) return;
    try {
      setLocalSetting(key, value);
    } catch {
      setError(
        "보기 설정을 보관하지 못했습니다. 현재 화면에서는 계속 사용할 수 있습니다.",
      );
    }
  }
  function setFilter(value: LibrarySpace) {
    if (!current()) return;
    position.pause();
    Keyboard.dismiss();
    updateFilter(value);
    remember("libraryFilter", value);
    if (value === "everything") {
      updateReadState("all");
      remember("libraryReadState", "all");
      updateFavourites(false);
      remember("libraryFavouritesOnly", "false");
    }
  }
  function setLabel(value: string) {
    if (!current()) return;
    position.pause();
    Keyboard.dismiss();
    updateLabel(value);
    setQuery("");
    setSheet(null);
    remember("libraryLabel", value);
  }
  const progress = useLocalJobStatus();
  const driveError = useLocalSetting("driveSyncError");
  const recent = readRecentReading(useLocalSetting(RECENT_READING));
  const continueReading = recent
    ? records.find(
        (record) =>
          record.id === recent.id &&
          !record.deleted &&
          !record.archived &&
          record.state === "ready" &&
          !!record.body.trim(),
      )
    : undefined;
  const captureFailures = records.filter(
    (record) => !record.deleted && !!record.url && record.state === "error",
  ).length;
  const articles = useMemo(
    () =>
      searchLocal(records, deferred)
        .filter(
          (record) =>
            matchesLibrarySpace(record, filter) &&
            (!favouritesOnly || record.favourite) &&
            (readState === "all" ||
              (readState === "read" ? record.archived : !record.archived)) &&
            matchesLabel(record, label),
        )
        .sort((a, b) =>
          settings.bookmarkSortOrder === "asc"
            ? a.createdAt - b.createdAt
            : b.createdAt - a.createdAt,
        ),
    [
      records,
      deferred,
      filter,
      favouritesOnly,
      readState,
      label,
      settings.bookmarkSortOrder,
    ],
  );
  const spaceCounts = { reading: 0, link: 0 };
  const counts = new Map<string, number>();
  records.forEach((record) => {
    if (!record.deleted) {
      counts.set(record.id, (counts.get(record.id) ?? 0) + 1);
      if (matchesLabel(record, label))
        spaceCounts[matchesLibrarySpace(record, "link") ? "link" : "reading"]++;
    }
  });
  const selectedLabel = labelFilterName(label, records);
  const allRead =
    !deferred.trim() &&
    readState === "unread" &&
    !articles.length &&
    records.some(
      (r) =>
        !r.deleted &&
        r.archived &&
        matchesLibrarySpace(r, filter) &&
        matchesLabel(r, label) &&
        (!favouritesOnly || r.favourite),
    );
  return (
    <LocalScreen tab="library">
      <LocalHeader brand>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="라벨별 그룹 보기"
          onPress={() => {
            Keyboard.dismiss();
            setSheet("groups");
          }}
          className="min-h-12 flex-row items-center gap-2 px-2"
        >
          <LocalIcon icon={Layers} size={18} />
          <Text className="text-sm text-muted-foreground">라벨별</Text>
        </Pressable>
      </LocalHeader>
      <View className="gap-3 px-5 pb-2">
        <View className="flex-row items-center justify-between gap-4">
          <Text
            accessibilityRole="header"
            className="flex-1 text-[30px] font-semibold leading-10"
          >
            보관함
          </Text>
          <Button onPress={() => router.push("/local/capture")}>
            <LocalIcon icon={Plus} onPrimary />
            <Text>담기</Text>
          </Button>
        </View>
        <View className="flex-row items-center gap-2 rounded-xl bg-muted px-3">
          <LocalIcon icon={Search} size={20} />
          <Input
            className="flex-1"
            inputClasses="border-0 bg-muted px-0"
            accessibilityLabel="저장한 글 검색"
            placeholder="저장한 글 검색"
            value={query}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            onChangeText={(value) => {
              position.pause();
              setQuery(value);
            }}
            onSubmitEditing={Keyboard.dismiss}
          />
          {!!query && (
            <IconButton
              icon={X}
              label="검색어 지우기"
              onPress={() => setQuery("")}
            />
          )}
        </View>
        <View className="flex-row gap-2">
          {LIBRARY_SPACES.map(([value, name]) => (
            <Pressable
              key={value}
              accessibilityRole="button"
              accessibilityLabel={name}
              accessibilityHint={`${spaceCounts[value]}개 보관 중`}
              accessibilityState={{ selected: filter === value }}
              onPress={() => setFilter(value)}
              className={`min-h-14 min-w-0 flex-1 flex-row flex-wrap items-center justify-center gap-x-2 rounded-xl px-3 py-2 ${filter === value ? "bg-secondary" : "bg-muted/50"}`}
            >
              <Text
                className={`shrink text-base font-semibold ${filter === value ? "text-primary" : "text-muted-foreground"}`}
              >
                {name}
              </Text>
              <Text className="text-sm text-muted-foreground">
                {spaceCounts[value]}
              </Text>
            </Pressable>
          ))}
        </View>
        <View className="flex-row flex-wrap items-center justify-between gap-2">
          <LocalFilter
            label="전체 보기"
            selected={filter === "everything"}
            onPress={() => setFilter("everything")}
          />
          <LocalFilter
            label="즐겨찾기"
            selected={favouritesOnly}
            onPress={() => {
              position.pause();
              Keyboard.dismiss();
              updateFavourites(!favouritesOnly);
              remember("libraryFavouritesOnly", String(!favouritesOnly));
              // Migrate the old favourite-only key to an independent filter.
              remember("libraryFilter", filter);
            }}
          />
          <IconButton
            icon={SlidersHorizontal}
            label="읽음 상태 필터"
            active={readState !== "all"}
            onPress={() => {
              Keyboard.dismiss();
              setSheet("read");
            }}
          />
        </View>
      </View>
      <FlatList
        key={view}
        ref={position.list}
        data={articles}
        keyExtractor={(record) => record.revision}
        contentContainerStyle={{
          paddingHorizontal: 22,
          paddingBottom: 24,
          flexGrow: 1,
        }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentOffset={position.contentOffset}
        onLayout={position.onLayout}
        onContentSizeChange={position.onContentSizeChange}
        onScrollBeginDrag={position.onScrollBeginDrag}
        onScroll={position.onScroll}
        onScrollEndDrag={position.onScrollEndDrag}
        onMomentumScrollEnd={position.onMomentumScrollEnd}
        scrollEventThrottle={32}
        ListHeaderComponent={
          <View className="pb-1">
            {!deferred.trim() && label === ALL_LABELS && !favouritesOnly && (
              <>
                {continueReading &&
                  recent &&
                  filter !== "link" &&
                  readState !== "read" && (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`이어서 읽기 · ${translatedRecordTitle(continueReading)}`}
                      onPress={() =>
                        router.push({
                          pathname: "/local/[id]",
                          params: {
                            id: continueReading.id,
                            revision: continueReading.revision,
                            resume:
                              recent.version === "original" ||
                              continueReading.translation
                                ? recent.version
                                : "original",
                          },
                        })
                      }
                      className="min-h-14 justify-center gap-1 border-b border-border py-2"
                    >
                      <Text className="text-xs text-muted-foreground">
                        이어서 읽기
                      </Text>
                      <Text className="font-medium" numberOfLines={2}>
                        {recent.version === "original"
                          ? continueReading.title
                          : translatedRecordTitle(continueReading)}
                      </Text>
                    </Pressable>
                  )}
                {captureFailures > 0 && (
                  <Pressable
                    accessibilityRole="button"
                    className="min-h-12 justify-center border-b border-border"
                    onPress={() =>
                      router.push({
                        pathname: "/local/search",
                        params: { attention: "capture" },
                      })
                    }
                  >
                    <Text className="text-sm text-destructive">
                      본문 수집 실패 {captureFailures}건 보기
                    </Text>
                  </Pressable>
                )}
              </>
            )}
            <View className="min-h-12 flex-row items-center justify-between gap-2 border-b border-border">
              <View className="min-w-0 flex-1 flex-row items-center gap-1">
                {label !== ALL_LABELS ? (
                  <>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`선택한 라벨 ${selectedLabel}`}
                      onPress={() => setSheet("groups")}
                      className="min-h-12 min-w-0 shrink flex-row items-center gap-1"
                    >
                      <Text
                        className="max-w-40 shrink text-sm font-semibold text-primary"
                        numberOfLines={1}
                      >
                        {selectedLabel}
                      </Text>
                      <LocalIcon icon={ChevronDown} size={14} />
                    </Pressable>
                    <IconButton
                      icon={X}
                      label="라벨 필터 해제"
                      onPress={() => setLabel(ALL_LABELS)}
                    />
                  </>
                ) : null}
                <Text
                  className="shrink text-xs text-muted-foreground"
                  numberOfLines={1}
                >
                  {deferred
                    ? `검색 결과 ${articles.length}개`
                    : label !== ALL_LABELS
                      ? `${articles.length}개`
                      : readState === "unread"
                        ? `안 읽은 글 ${articles.length}개`
                        : readState === "read"
                          ? `읽은 글 ${articles.length}개`
                          : `최근 저장 · ${articles.length}개`}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="저장 순서 변경"
                onPress={() =>
                  void setSettings({
                    ...settings,
                    bookmarkSortOrder:
                      settings.bookmarkSortOrder === "asc" ? "desc" : "asc",
                  }).catch(() => setError("정렬 설정을 저장하지 못했습니다."))
                }
                className="min-h-12 flex-row items-center gap-1"
              >
                <Text className="text-xs text-muted-foreground">
                  {settings.bookmarkSortOrder === "asc" ? "오래된순" : "최신순"}
                </Text>
                <LocalIcon icon={ChevronDown} size={14} />
              </Pressable>
            </View>
            {!!progress && (
              <Text
                accessibilityLiveRegion="polite"
                className="py-2 text-sm text-muted-foreground"
              >
                {progress}
              </Text>
            )}
            {!!error && (
              <Text
                accessibilityLiveRegion="polite"
                className="py-2 text-sm text-destructive"
              >
                {error}
              </Text>
            )}
            {!!driveError && (
              <Pressable
                accessibilityRole="button"
                onPress={() =>
                  router.push({
                    pathname: "/local/settings",
                    params: { section: "drive" },
                  })
                }
                className="min-h-12 justify-center"
              >
                <Text className="text-sm text-destructive">
                  Drive 동기화를 확인해 주세요. 설정 열기
                </Text>
              </Pressable>
            )}
          </View>
        }
        ListEmptyComponent={
          <View className="flex-1 justify-center gap-3 py-16">
            <Text className="text-center text-xl font-semibold">
              {!records.some((record) => !record.deleted)
                ? "다시 읽고 싶은 글을 담아 보세요"
                : allRead
                  ? "보관함의 글을 모두 읽었습니다"
                  : query ||
                      label !== ALL_LABELS ||
                      favouritesOnly ||
                      readState !== "all"
                    ? "조건에 맞는 자료가 없습니다"
                    : filter === "link"
                      ? "링크 모음에 자료가 없습니다"
                      : filter === "reading"
                        ? "글·메모에 자료가 없습니다"
                        : "조건에 맞는 글이 없습니다"}
            </Text>
            <Text className="text-center text-muted-foreground">
              {query || label !== ALL_LABELS
                ? "다른 검색어나 라벨을 선택해 보세요."
                : favouritesOnly || readState !== "all"
                  ? "즐겨찾기나 읽음 상태를 바꾸거나 전체 자료를 살펴보세요."
                  : filter === "link"
                    ? "주소만 저장한 항목과 본문 수집 대기·실패 항목이 여기에 모입니다."
                    : filter === "reading"
                      ? "본문을 저장한 글과 직접 작성한 메모가 여기에 모입니다."
                      : "웹이나 X에서 공유하거나 링크와 메모를 담아 보세요."}
            </Text>
            {allRead && (
              <Button
                variant="secondary"
                onPress={() => {
                  position.pause();
                  updateReadState("read");
                  remember("libraryReadState", "read");
                }}
              >
                <Text>읽은 글 보기</Text>
              </Button>
            )}
            {(query ||
              label !== ALL_LABELS ||
              readState !== "all" ||
              favouritesOnly ||
              filter !== "everything") && (
              <Button
                variant="secondary"
                onPress={() => {
                  setLabel(ALL_LABELS);
                  setFilter("everything");
                }}
              >
                <Text>전체 자료 보기</Text>
              </Button>
            )}
          </View>
        }
        renderItem={({ item }) => (
          <LibraryRow
            item={item}
            compact={settings.bookmarkLayout !== "card"}
            conflicts={(counts.get(item.id) ?? 0) > 1}
            onFavourite={() => {
              try {
                editLocal(item, { favourite: !item.favourite });
              } catch (e) {
                setError(
                  e instanceof Error
                    ? e.message
                    : "즐겨찾기를 변경하지 못했습니다.",
                );
              }
            }}
          />
        )}
      />
      {sheet === "groups" && (
        <LabelGroupSheet
          records={records}
          selected={label}
          onSelect={setLabel}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet === "read" && (
        <LocalSheet title="읽음 상태" onClose={() => setSheet(null)}>
          {(
            [
              ["all", "모든 글"],
              ["unread", "안 읽은 글"],
              ["read", "읽은 글"],
            ] as const
          ).map(([value, name]) => (
            <LocalFilter
              key={value}
              label={name}
              selected={readState === value}
              onPress={() => {
                position.pause();
                updateReadState(value);
                remember("libraryReadState", value);
                setSheet(null);
              }}
            />
          ))}
        </LocalSheet>
      )}
    </LocalScreen>
  );
}
