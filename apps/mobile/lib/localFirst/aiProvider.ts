export const TRANSLATION_PROVIDERS = {
  none: "사용 안 함",
  custom: "직접 설정한 API · Qwen 등",
  chatgpt: "ChatGPT 구독",
} as const;
export function translationProvider(
  value?: string,
): keyof typeof TRANSLATION_PROVIDERS {
  return value === "custom" || value === "chatgpt" ? value : "none";
}
