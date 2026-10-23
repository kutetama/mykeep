import type { Settings } from "@/lib/settings";

const THEME_LABELS: Record<Settings["theme"], string> = {
  dark: "어둡게",
  light: "밝게",
  system: "기기 설정에 맞춤",
};

const BOOKMARK_VIEW_LABELS: Record<Settings["defaultBookmarkView"], string> = {
  browser: "앱 안에서 원문 사이트",
  externalBrowser: "외부 브라우저",
  reader: "저장한 본문",
};

const UPLOAD_QUALITY_OPTIONS = [
  {
    description: "파일 크기를 줄여 빠르게 올립니다",
    label: "데이터 절약",
    value: 0.2,
  },
  {
    description: "화질과 파일 크기를 균형 있게 유지합니다",
    label: "표준",
    value: 0.6,
  },
  {
    description: "이미지의 세부 표현을 최대한 유지합니다",
    label: "원본 화질",
    value: 1,
  },
] as const;

function getUploadQualityLabel(value: number) {
  return UPLOAD_QUALITY_OPTIONS.reduce((closest, option) =>
    Math.abs(option.value - value) < Math.abs(closest.value - value)
      ? option
      : closest,
  ).label;
}

export {
  BOOKMARK_VIEW_LABELS,
  getUploadQualityLabel,
  THEME_LABELS,
  UPLOAD_QUALITY_OPTIONS,
};
