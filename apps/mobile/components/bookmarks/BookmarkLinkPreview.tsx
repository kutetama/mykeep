import { useCallback, useMemo, useState } from "react";
import {
  Alert,
  Linking,
  Pressable,
  TouchableOpacity,
  View,
} from "react-native";
import ImageView from "react-native-image-viewing";
import WebView from "react-native-webview";
import {
  ShouldStartLoadRequest,
  WebViewSourceUri,
} from "react-native-webview/lib/WebViewTypes";
import * as Clipboard from "expo-clipboard";
import * as WebBrowser from "expo-web-browser";
import { useIsFocused } from "expo-router";
import QueryPageState from "@/components/QueryPageState";
import { Text } from "@/components/ui/Text";
import { useAssetUrl } from "@/lib/hooks";
import {
  getOfflineLibraryScope,
  useOfflineArticleContent,
} from "@/lib/offlineLibrary";
import { useReaderSettings, WEBVIEW_FONT_FAMILIES } from "@/lib/readerSettings";
import { READABLE_CONTENT_MAX_WIDTH } from "@/lib/responsive";
import useAppSettings from "@/lib/settings";
import { useColorScheme } from "@/lib/useColorScheme";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BookOpen, X } from "lucide-react-native";

import { useRecrawlBookmark } from "@karakeep/shared-react/hooks/bookmarks";
import {
  useCreateHighlight,
  useDeleteHighlight,
  useUpdateHighlight,
} from "@karakeep/shared-react/hooks/highlights";
import { useMobileReadingProgress } from "@/lib/useMobileReadingProgress";
import {
  resolveReadingConflict,
  retryReadingPosition,
} from "@/lib/readingPositions";
import { useTRPC } from "@karakeep/shared-react/trpc";
import { BookmarkTypes, ZBookmark } from "@karakeep/shared/types/bookmarks";
import {
  getTranslationDescription,
  getTranslationLabel,
} from "@karakeep/shared/types/translation";
import { getBookmarkRefreshInterval } from "@karakeep/shared/utils/bookmarkUtils";
import { useReadingRecorder, forgetReading } from "@/lib/readingHistory";

import BookmarkAssetImage from "./BookmarkAssetImage";
import BookmarkHtmlHighlighterDom from "./BookmarkHtmlHighlighterDom";
import { PDFViewer } from "./PDFViewer";

function openUrlExternally(url: string) {
  if (url.startsWith("http://") || url.startsWith("https://")) {
    void WebBrowser.openBrowserAsync(url);
  } else if (
    url.startsWith("mailto:") ||
    url.startsWith("tel:") ||
    url.startsWith("sms:")
  ) {
    void Linking.openURL(url);
  }
  // Ignore javascript: and other schemes
}

export function BookmarkLinkBrowserPreview({
  bookmark,
}: {
  bookmark: ZBookmark;
}) {
  if (bookmark.content.type !== BookmarkTypes.LINK) {
    throw new Error("Wrong content type rendered");
  }

  const bookmarkUrl = bookmark.content.url;

  const onShouldStartLoadWithRequest = useCallback(
    (request: ShouldStartLoadRequest) => {
      const bookmarkOrigin = new URL(bookmarkUrl).origin;
      if (request.url.startsWith(bookmarkOrigin)) {
        return true;
      }
      openUrlExternally(request.url);
      return false;
    },
    [bookmarkUrl],
  );

  return (
    <WebView
      startInLoadingState={true}
      mediaPlaybackRequiresUserAction={true}
      source={{ uri: bookmarkUrl }}
      setSupportMultipleWindows={false}
      onShouldStartLoadWithRequest={onShouldStartLoadWithRequest}
    />
  );
}

export function BookmarkLinkPdfPreview({ bookmark }: { bookmark: ZBookmark }) {
  if (bookmark.content.type !== BookmarkTypes.LINK) {
    throw new Error("Wrong content type rendered");
  }

  const asset = bookmark.assets.find((r) => r.assetType == "pdf");

  const assetSource = useAssetUrl(asset?.id ?? "");

  if (!asset) {
    return (
      <View className="flex-1 bg-background">
        <Text>Asset has no PDF</Text>
      </View>
    );
  }

  return (
    <View className="flex flex-1">
      <PDFViewer source={assetSource.uri ?? ""} headers={assetSource.headers} />
    </View>
  );
}

export function BookmarkLinkReaderPreview({
  bookmark,
}: {
  bookmark: ZBookmark;
}) {
  const [session, setSession] = useState(0);
  return (
    <BookmarkLinkReaderSession
      key={`${bookmark.id}:${session}`}
      bookmark={bookmark}
      onPositionChosen={() => setSession((value) => value + 1)}
    />
  );
}

function BookmarkLinkReaderSession({
  bookmark,
  onPositionChosen,
}: {
  bookmark: ZBookmark;
  onPositionChosen: () => void;
}) {
  const focused = useIsFocused();
  const { isDarkColorScheme: isDark } = useColorScheme();
  const { settings: readerSettings } = useReaderSettings();
  const { settings } = useAppSettings();
  const recordReading = useReadingRecorder(getOfflineLibraryScope(settings));
  const api = useTRPC();
  const retryTranslation = useRecrawlBookmark();
  const queryClient = useQueryClient();
  const [isExporting, setIsExporting] = useState(false);
  const offlineHtmlContent = useOfflineArticleContent(
    getOfflineLibraryScope(settings),
    bookmark.id,
  );

  const {
    data: bookmarkWithContent,
    error,
    refetch,
  } = useQuery(
    api.bookmarks.getBookmark.queryOptions(
      {
        bookmarkId: bookmark.id,
        includeContent: true,
      },
      {
        subscribed: focused,
        enabled: focused,
        refetchInterval: (query) =>
          query.state.data
            ? getBookmarkRefreshInterval(query.state.data)
            : false,
      },
    ),
  );
  // The offline body is stored on its own, so fold it back into the bookmark
  // this component was already handed rather than reading the saved metadata.
  const displayedBookmarkWithContent = useMemo(() => {
    if (bookmarkWithContent) {
      return bookmarkWithContent;
    }
    if (
      offlineHtmlContent === undefined ||
      bookmark.content.type !== BookmarkTypes.LINK
    ) {
      return undefined;
    }
    return {
      ...bookmark,
      content: { ...bookmark.content, htmlContent: offlineHtmlContent },
    };
  }, [bookmark, bookmarkWithContent, offlineHtmlContent]);

  const { data: highlights } = useQuery(
    api.highlights.getForBookmark.queryOptions({
      bookmarkId: bookmark.id,
    }),
  );

  const { mutate: createHighlight } = useCreateHighlight();
  const { mutate: updateHighlight } = useUpdateHighlight();
  const { mutate: deleteHighlight } = useDeleteHighlight();

  const {
    showBanner,
    bannerPercent,
    onContinue,
    onDismiss,
    restorePosition,
    readingProgressOffset,
    readingProgressAnchor,
    onSavePosition,
    onScrollPositionChange,
    syncEntry,
  } = useMobileReadingProgress(getOfflineLibraryScope(settings), bookmark.id);

  const [viewingImage, setViewingImage] = useState<string | null>(null);

  const handleLinkPress = useCallback((url: string) => {
    openUrlExternally(url);
  }, []);

  const handleImagePress = useCallback((src: string) => {
    setViewingImage(src);
  }, []);

  if (!displayedBookmarkWithContent) {
    return <QueryPageState error={error} onRetry={refetch} />;
  }

  if (displayedBookmarkWithContent.content.type !== BookmarkTypes.LINK) {
    throw new Error("Wrong content type rendered");
  }

  const contentStyle: React.CSSProperties = {
    fontFamily: WEBVIEW_FONT_FAMILIES[readerSettings.fontFamily],
    fontSize: `${readerSettings.fontSize}px`,
    lineHeight: String(readerSettings.lineHeight),
    color: isDark ? "#e5e7eb" : "#374151",
    padding: "16px",
    background: isDark ? "#000000" : "#ffffff",
    // Keep lines at a readable length on tablets.
    maxWidth: `${READABLE_CONTENT_MAX_WIDTH}px`,
    margin: "0 auto",
  };

  return (
    <View className="flex-1 bg-background">
      <ImageView
        visible={!!viewingImage}
        imageIndex={0}
        onRequestClose={() => setViewingImage(null)}
        doubleTapToZoomEnabled={true}
        images={viewingImage ? [{ uri: viewingImage }] : []}
      />
      {displayedBookmarkWithContent.content.translationStatus && (
        <View
          accessibilityRole="summary"
          className="gap-2 border-b border-border px-4 py-3"
        >
          <Text className="text-sm font-medium">
            {getTranslationLabel(
              displayedBookmarkWithContent.content.translationStatus,
              displayedBookmarkWithContent.content.translationError,
            )}
          </Text>
          {["waiting", "failed"].includes(
            displayedBookmarkWithContent.content.translationStatus,
          ) && (
            <>
              <Text className="text-xs text-muted-foreground">
                {getTranslationDescription(
                  displayedBookmarkWithContent.content.translationError,
                )}
              </Text>
              <Pressable
                accessibilityRole="button"
                disabled={retryTranslation.isPending}
                onPress={() =>
                  retryTranslation.mutate({ bookmarkId: bookmark.id })
                }
                className="min-h-11 justify-center self-start rounded-md border border-border px-4 py-2"
              >
                <Text className="text-sm">
                  {retryTranslation.isPending ? "요청 중…" : "다시 시도"}
                </Text>
              </Pressable>
            </>
          )}
          {["translated", "skipped"].includes(
            displayedBookmarkWithContent.content.translationStatus,
          ) && (
            <Pressable
              accessibilityRole="button"
              disabled={isExporting}
              className="min-h-11 justify-center self-start rounded-md border border-border px-4 py-2"
              onPress={async () => {
                setIsExporting(true);
                try {
                  const result = await queryClient.fetchQuery(
                    api.bookmarks.exportMarkdown.queryOptions({
                      bookmarkId: bookmark.id,
                    }),
                  );
                  await Clipboard.setStringAsync(result.content);
                  Alert.alert(
                    "Markdown을 복사했습니다",
                    "옵시디언에 붙여넣으면 번역 본문과 요약·메모를 함께 사용할 수 있습니다.",
                  );
                } catch {
                  Alert.alert(
                    "내보내기 실패",
                    "연결을 확인한 뒤 다시 시도해 주세요.",
                  );
                } finally {
                  setIsExporting(false);
                }
              }}
            >
              <Text className="text-sm">
                {isExporting ? "준비 중…" : "Markdown 복사"}
              </Text>
            </Pressable>
          )}
        </View>
      )}
      {syncEntry && (
        <View className="gap-2 border-b border-border px-4 py-2">
          <Text
            accessibilityLiveRegion={
              syncEntry.state === "conflict" || syncEntry.state === "blocked"
                ? "polite"
                : "none"
            }
            className="text-xs text-muted-foreground"
          >
            {syncEntry.state === "conflict"
              ? `다른 기기의 읽기 위치(${syncEntry.remote?.percent ?? 0}%)와 다릅니다. 이 기기의 위치(${syncEntry.position?.percent ?? 0}%)도 보관 중입니다.`
              : syncEntry.state === "blocked"
                ? "읽기 위치는 이 기기에 저장됐습니다. 계정이나 자료 접근을 확인한 뒤 다시 연결해 주세요."
                : syncEntry.state === "pending"
                  ? "읽기 위치 저장됨 · 연결되면 동기화"
                  : "읽기 위치 동기화됨"}
          </Text>
          {syncEntry.state === "conflict" && (
            <View className="flex-row flex-wrap gap-2">
              <Pressable
                accessibilityRole="button"
                className="min-h-11 justify-center rounded-md border border-border px-3"
                onPress={() => {
                  resolveReadingConflict(
                    getOfflineLibraryScope(settings),
                    bookmark.id,
                    "local",
                  );
                  onPositionChosen();
                }}
              >
                <Text>이 기기 위치 사용</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                className="min-h-11 justify-center rounded-md border border-border px-3"
                onPress={() => {
                  resolveReadingConflict(
                    getOfflineLibraryScope(settings),
                    bookmark.id,
                    "remote",
                  );
                  onPositionChosen();
                }}
              >
                <Text>다른 기기 위치 사용</Text>
              </Pressable>
            </View>
          )}
          {syncEntry.state === "blocked" && (
            <Pressable
              accessibilityRole="button"
              className="min-h-11 justify-center self-start rounded-md border border-border px-3"
              onPress={() =>
                retryReadingPosition(
                  getOfflineLibraryScope(settings),
                  bookmark.id,
                )
              }
            >
              <Text>동기화 재시도</Text>
            </Pressable>
          )}
        </View>
      )}
      {showBanner && (
        <View className="flex-row items-center gap-2 border-b border-border bg-background px-4 py-2">
          <BookOpen size={16} className="text-muted-foreground" />
          <Text className="flex-1 text-sm text-muted-foreground">
            {bannerPercent && bannerPercent > 0
              ? `읽던 곳으로 이어 읽기 (${bannerPercent}%)`
              : "읽던 곳으로 이어 읽기"}
          </Text>
          <TouchableOpacity
            onPress={onContinue}
            className="rounded-md bg-primary px-3 py-1"
          >
            <Text className="text-xs font-medium text-primary-foreground">
              이어 읽기
            </Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={onDismiss} className="p-1">
            <X size={14} className="text-muted-foreground" />
          </TouchableOpacity>
        </View>
      )}
      <BookmarkHtmlHighlighterDom
        htmlContent={displayedBookmarkWithContent.content.htmlContent ?? ""}
        contentStyle={contentStyle}
        isDark={isDark}
        highlights={highlights?.highlights ?? []}
        readingProgressOffset={readingProgressOffset}
        readingProgressAnchor={readingProgressAnchor}
        restoreReadingPosition={restorePosition}
        onSavePosition={(position) => {
          onSavePosition(position);
          if (showBanner) return;
          const scope = getOfflineLibraryScope(settings);
          if (position.percent >= 100) forgetReading(scope, bookmark.id);
          else if (position.offset > 0 && position.percent >= 10)
            recordReading({
              id: bookmark.id,
              title:
                bookmark.title ||
                (bookmark.content.type === "link"
                  ? bookmark.content.title
                  : null) ||
                "읽던 글",
              source: "server",
            });
        }}
        onScrollPositionChange={onScrollPositionChange}
        onLinkPress={handleLinkPress}
        onImagePress={handleImagePress}
        onHighlight={(h) =>
          createHighlight({
            startOffset: h.startOffset,
            endOffset: h.endOffset,
            color: h.color,
            bookmarkId: bookmark.id,
            text: h.text,
            note: h.note ?? null,
          })
        }
        onUpdateHighlight={(h) =>
          updateHighlight({
            highlightId: h.id,
            color: h.color,
            note: h.note,
          })
        }
        onDeleteHighlight={(h) =>
          deleteHighlight({
            highlightId: h.id,
          })
        }
        dom={{ scrollEnabled: true }}
      />
    </View>
  );
}

export function BookmarkLinkArchivePreview({
  bookmark,
}: {
  bookmark: ZBookmark;
}) {
  const asset =
    bookmark.assets.find((r) => r.assetType == "precrawledArchive") ??
    bookmark.assets.find((r) => r.assetType == "fullPageArchive");

  const assetSource = useAssetUrl(asset?.id ?? "");

  const originUri = assetSource.uri;
  const onShouldStartLoadWithRequest = useCallback(
    (request: ShouldStartLoadRequest) => {
      // Allow loading the archive asset itself
      if (
        originUri &&
        (request.url === originUri || request.url.startsWith(originUri))
      ) {
        return true;
      }
      openUrlExternally(request.url);
      return false;
    },
    [originUri],
  );

  if (!asset) {
    return (
      <View className="flex-1 bg-background">
        <Text>Asset has no offline archive</Text>
      </View>
    );
  }

  const webViewUri: WebViewSourceUri = {
    uri: assetSource.uri!,
    headers: assetSource.headers,
  };

  return (
    <WebView
      startInLoadingState={true}
      mediaPlaybackRequiresUserAction={true}
      source={webViewUri}
      decelerationRate={0.998}
      setSupportMultipleWindows={false}
      onShouldStartLoadWithRequest={onShouldStartLoadWithRequest}
    />
  );
}

export function BookmarkLinkScreenshotPreview({
  bookmark,
}: {
  bookmark: ZBookmark;
}) {
  const asset = bookmark.assets.find((r) => r.assetType == "screenshot");

  const assetSource = useAssetUrl(asset?.id ?? "");
  const [imageZoom, setImageZoom] = useState(false);

  if (!asset) {
    return (
      <View className="flex-1 bg-background">
        <Text>Asset has no screenshot</Text>
      </View>
    );
  }

  return (
    <View className="flex flex-1 gap-2">
      <ImageView
        visible={imageZoom}
        imageIndex={0}
        onRequestClose={() => setImageZoom(false)}
        doubleTapToZoomEnabled={true}
        images={[assetSource]}
      />
      <Pressable onPress={() => setImageZoom(true)}>
        <BookmarkAssetImage
          assetId={asset.id}
          className="h-full w-full"
          contentFit="contain"
        />
      </Pressable>
    </View>
  );
}
