import { useDeferredValue, useMemo, useState } from "react";
import { FlatList, View } from "react-native";
import { X } from "lucide-react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { Button } from "@/components/ui/Button";
import {
  IconButton,
  LocalFilter,
  LocalHeader,
  LocalScreen,
} from "@/components/local/LocalUI";
import { LibraryRow } from "@/components/local/LibraryRow";
import {
  localGeneration,
  setLocalSetting,
  useLocalRecords,
  useLocalSetting,
} from "@/lib/localFirst/store";
import { searchLocal } from "@/lib/localFirst/model";
import { CONTENT_FILTERS, matchesContent } from "@/lib/localFirst/presentation";
import { LocalSheet } from "@/components/local/Labels";
import { labelFilterName, labelGroups } from "@/lib/localFirst/labels";
import {
  emptyCriteria,
  matchesSavedView,
  readSavedViews,
  SAVED_VIEWS,
} from "@/lib/localFirst/libraryTools";

export default function LocalSearch() {
  "use no memo";
  const { attention } = useLocalSearchParams<{ attention?: string }>();
  return (
    <AccountSearch
      key={`${localGeneration()}:${attention ?? ""}`}
      failuresOnly={attention === "capture"}
    />
  );
}

function AccountSearch({ failuresOnly }: { failuresOnly: boolean }) {
  const records = useLocalRecords();
  const [criteria, setCriteria] = useState(emptyCriteria);
  const {
    query,
    kind: filter,
    translatedOnly,
    excerptsOnly,
    unreadOnly,
    source,
    label,
  } = criteria;
  const setFilter = (kind: typeof filter) =>
    setCriteria((current) => ({ ...current, kind }));
  const deferredCriteria = useDeferredValue(criteria);
  const deferred = deferredCriteria.query;
  const rawViews = useLocalSetting(SAVED_VIEWS);
  const views = useMemo(() => readSavedViews(rawViews), [rawViews]);
  const [viewsOpen, setViewsOpen] = useState(false);
  const [name, setName] = useState("");
  const [viewError, setViewError] = useState("");
  function saveView() {
    const title = name.trim();
    if (!title) {
      setViewError("보기 이름을 입력해 주세요.");
      return;
    }
    if (views.some((view) => view.name === title) || views.length >= 20) {
      setViewError(
        views.some((view) => view.name === title)
          ? "이미 같은 이름의 보기가 있습니다."
          : "보기는 20개까지 저장할 수 있습니다.",
      );
      return;
    }
    try {
      setLocalSetting(
        SAVED_VIEWS,
        JSON.stringify([...views, { ...criteria, name: title }]),
      );
      setName("");
      setViewError("");
      setViewsOpen(false);
    } catch {
      setViewError("보기를 저장하지 못했습니다.");
    }
  }
  const results = useMemo(
    () =>
      searchLocal(records, deferred)
        .filter((r) =>
          failuresOnly
            ? !!r.url && r.state === "error"
            : matchesContent(r, deferredCriteria.kind) &&
              matchesSavedView(r, deferredCriteria),
        )
        .sort((a, b) => b.createdAt - a.createdAt),
    [records, deferred, deferredCriteria, failuresOnly],
  );
  const hasRecords = records.some((record) => !record.deleted);
  const revisionCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const record of records)
      if (!record.deleted)
        counts.set(record.id, (counts.get(record.id) ?? 0) + 1);
    return counts;
  }, [records]);
  const filterLabel = CONTENT_FILTERS.find(([value]) => value === filter)![1];
  return (
    <LocalScreen tab="search">
      <LocalHeader title={failuresOnly ? "본문 수집 실패" : "검색"} />
      <View className="gap-3 px-5 pb-3">
        {!failuresOnly && (
          <>
            <View className="flex-row items-center gap-1">
              <Input
                className="flex-1"
                accessibilityLabel="저장한 자료 검색"
                placeholder="제목, 본문, 메모, 태그, 출처"
                value={query}
                maxLength={200}
                onChangeText={(query) =>
                  setCriteria((current) => ({ ...current, query }))
                }
                returnKeyType="search"
                autoCapitalize="none"
                autoCorrect={false}
              />
              {!!query && (
                <IconButton
                  icon={X}
                  label="검색어 지우기"
                  onPress={() =>
                    setCriteria((current) => ({ ...current, query: "" }))
                  }
                />
              )}
            </View>
            <View className="flex-row flex-wrap items-center gap-x-4">
              <LocalFilter
                label="번역 있음"
                selected={translatedOnly}
                onPress={() =>
                  setCriteria({ ...criteria, translatedOnly: !translatedOnly })
                }
              />
              <LocalFilter
                label="발췌 있음"
                selected={excerptsOnly}
                onPress={() =>
                  setCriteria({ ...criteria, excerptsOnly: !excerptsOnly })
                }
              />
              <LocalFilter
                label="안 읽음"
                selected={unreadOnly}
                onPress={() =>
                  setCriteria({ ...criteria, unreadOnly: !unreadOnly })
                }
              />
              <LocalFilter
                label="X"
                selected={source === "x"}
                onPress={() =>
                  setCriteria({
                    ...criteria,
                    source: source === "x" ? "all" : "x",
                  })
                }
              />
              <Button
                size="sm"
                variant="secondary"
                onPress={() => {
                  setViewError("");
                  setViewsOpen(true);
                }}
              >
                <Text>저장한 보기</Text>
              </Button>
            </View>
            {label !== "all" && (
              <Text className="text-xs text-muted-foreground">
                라벨 · {labelFilterName(label, records)}
              </Text>
            )}
          </>
        )}
        {!failuresOnly && (
          <View className="flex-row flex-wrap gap-x-4">
            {CONTENT_FILTERS.map(([value, label]) => (
              <LocalFilter
                key={value}
                label={label}
                selected={filter === value}
                onPress={() => setFilter(value)}
              />
            ))}
          </View>
        )}
        <Text
          className="text-xs text-muted-foreground"
          accessibilityLiveRegion="polite"
        >
          {failuresOnly
            ? `본문 수집 실패 ${results.length}건 · 글을 열어 다시 시도하세요`
            : deferred !== query
              ? "검색 중…"
              : deferred.trim()
                ? `검색 결과 ${results.length}개 · ${unreadOnly ? "안 읽은 글" : "읽은 글 포함"}`
                : `${filter === "all" ? "저장한 자료" : filterLabel} ${results.length}개 · 최신순 · ${unreadOnly ? "안 읽은 글" : "읽은 글 포함"}`}
        </Text>
      </View>
      <FlatList
        data={results}
        keyExtractor={(r) => r.revision}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingBottom: 24,
          flexGrow: 1,
        }}
        ListEmptyComponent={
          <View className="gap-3 py-16">
            <Text className="text-center text-xl font-semibold">
              {failuresOnly
                ? "본문 수집에 실패한 글이 없습니다"
                : !hasRecords
                  ? "아직 저장한 자료가 없습니다"
                  : deferred.trim()
                    ? "찾는 자료가 없습니다"
                    : `${filterLabel} 자료가 없습니다`}
            </Text>
            <Text className="text-center text-muted-foreground">
              {failuresOnly
                ? "수집에 실패한 링크는 폰에 남아 있습니다."
                : !hasRecords
                  ? "링크나 메모를 담으면 이곳에서 다시 찾을 수 있습니다."
                  : deferred.trim()
                    ? "원문·번역문·메모·태그에서 찾습니다. 다른 검색어를 입력해 보세요."
                    : "다른 종류를 선택하거나 전체 자료를 살펴보세요."}
            </Text>
            {failuresOnly ? (
              <Button
                variant="secondary"
                onPress={() => router.replace("/local/search")}
              >
                <Text>전체 검색</Text>
              </Button>
            ) : !hasRecords ? (
              <Button onPress={() => router.push("/local/capture")}>
                <Text>첫 자료 담기</Text>
              </Button>
            ) : filter !== "all" ||
              unreadOnly ||
              translatedOnly ||
              excerptsOnly ||
              source !== "all" ||
              label !== "all" ? (
              <Button
                variant="secondary"
                onPress={() => setCriteria({ ...emptyCriteria, query })}
              >
                <Text>전체에서 찾기</Text>
              </Button>
            ) : query.trim() ? (
              <Button
                variant="secondary"
                onPress={() =>
                  setCriteria((current) => ({ ...current, query: "" }))
                }
              >
                <Text>검색어 지우기</Text>
              </Button>
            ) : null}
          </View>
        }
        renderItem={({ item }) => (
          <LibraryRow
            item={item}
            query={deferred}
            conflicts={(revisionCounts.get(item.id) ?? 0) > 1}
          />
        )}
      />
      {viewsOpen && (
        <LocalSheet title="저장한 보기" onClose={() => setViewsOpen(false)}>
          {views.map((view) => (
            <View
              className="flex-row flex-wrap items-center gap-2"
              key={view.name}
            >
              <Button
                variant="secondary"
                className="flex-1"
                onPress={() => {
                  const { name: _, ...next } = view;
                  setCriteria(next);
                  setViewsOpen(false);
                }}
              >
                <Text>{view.name}</Text>
              </Button>
              <IconButton
                icon={X}
                label={`${view.name} 보기 삭제`}
                onPress={() => {
                  try {
                    setLocalSetting(
                      SAVED_VIEWS,
                      JSON.stringify(
                        views.filter((item) => item.name !== view.name),
                      ),
                    );
                    setViewError("");
                  } catch {
                    setViewError("보기를 삭제하지 못했습니다.");
                  }
                }}
              />
            </View>
          ))}
          <Text className="font-medium">현재 조건에 라벨 더하기</Text>
          <View className="flex-row flex-wrap gap-x-3">
            {labelGroups(records)
              .filter((group) => group.count > 0 || group.key === "all")
              .map((group) => (
                <LocalFilter
                  key={group.key}
                  label={group.name}
                  selected={label === group.key}
                  onPress={() => setCriteria({ ...criteria, label: group.key })}
                />
              ))}
          </View>
          <Input
            label="보기 이름"
            accessibilityLabel="보기 이름"
            value={name}
            maxLength={40}
            onChangeText={setName}
          />
          {!!viewError && (
            <Text accessibilityRole="alert" className="text-destructive">
              {viewError}
            </Text>
          )}
          <Button onPress={saveView}>
            <Text>현재 조건 저장</Text>
          </Button>
          <Button variant="plain" onPress={() => setViewsOpen(false)}>
            <Text>조건 적용</Text>
          </Button>
        </LocalSheet>
      )}
    </LocalScreen>
  );
}
