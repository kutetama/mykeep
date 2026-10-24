export type TranslationFailureReason =
  | "format"
  | "identifiers"
  | "empty"
  | "length"
  | "language"
  | "numbers"
  | "truncated";
export interface TranslationFailure {
  id: number;
  reason: TranslationFailureReason;
}
const labels: Record<TranslationFailureReason, string> = {
  format: "응답 형식",
  identifiers: "문단 번호 누락·중복",
  empty: "빈 번역",
  length: "본문 길이",
  language: "한국어 누락",
  numbers: "숫자·날짜 불일치",
  truncated: "응답 길이 한도",
};
export class TranslationValidationError extends Error {
  readonly code = "translation_validation_failed";
  readonly diagnostic: {
    failed: number;
    ids: number[];
    reasons: Partial<Record<TranslationFailureReason, number>>;
  };
  constructor(failures: TranslationFailure[]) {
    const reasons: Partial<Record<TranslationFailureReason, number>> = {};
    for (const failure of failures)
      reasons[failure.reason] = (reasons[failure.reason] ?? 0) + 1;
    const details = Object.entries(reasons)
      .map(
        ([reason, count]) =>
          `${labels[reason as TranslationFailureReason]} ${count}개`,
      )
      .join(" · ");
    super(
      `번역 결과의 ${details} 검사를 통과하지 못했습니다. 저장한 원문은 유지됩니다.\n진단 T17: 실패 ${failures.length}개 부분 · ${Object.entries(
        reasons,
      )
        .map(([reason, count]) => `${reason}=${count}`)
        .join(" · ")}`,
    );
    this.name = "TranslationValidationError";
    this.diagnostic = {
      failed: failures.length,
      ids: failures.map((f) => f.id),
      reasons,
    };
  }
}
const months = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];
const monthNames =
  "January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept|Sep|Oct|Nov|Dec";
const monthNumber = (name: string) =>
  months.findIndex((m) => m.startsWith(name.toLowerCase().slice(0, 3))) + 1;

// Bind complete dates as one value, so swapping month/day cannot pass merely
// because the same three numeric literals remain present.
export function translationNumbers(input: string) {
  const values: string[] = [];
  const date = (raw: string, year: string, month: number, day: string) => {
    const y = Number(year),
      d = Number(day),
      check = new Date(Date.UTC(y, month - 1, d));
    if (
      !month ||
      check.getUTCFullYear() !== y ||
      check.getUTCMonth() !== month - 1 ||
      check.getUTCDate() !== d
    )
      return raw;
    values.push(`date:${y}-${month}-${d}`);
    return " ";
  };
  let text = input.replace(
    new RegExp(
      `\\b(${monthNames})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b`,
      "gi",
    ),
    (raw, m, d, y) => date(raw, y, monthNumber(m), d),
  );
  text = text.replace(
    new RegExp(
      `\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(${monthNames})\\.?,?\\s+(\\d{4})\\b`,
      "gi",
    ),
    (raw, d, m, y) => date(raw, y, monthNumber(m), d),
  );
  text = text.replace(
    /(\d{4})\s*년\s*(\d{1,2})\s*월\s*(\d{1,2})\s*일/g,
    (raw, y, m, d) => date(raw, y, Number(m), d),
  );
  text = text.replace(
    /\b(\d{4})[-./](\d{1,2})[-./](\d{1,2})\b/g,
    (raw, y, m, d) => date(raw, y, Number(m), d),
  );
  text = text.replace(
    new RegExp(
      `\\b(${monthNames})\\.?\\s+(?:to|through|and|[-–—])\\s+(${monthNames})\\.?\\b`,
      "gi",
    ),
    (_raw, a, b) => {
      values.push(`month:${monthNumber(a)}`, `month:${monthNumber(b)}`);
      return " ";
    },
  );
  text = text.replace(
    new RegExp(
      `\\b(?:in|since|during|by|from|until|before|after)\\s+(${monthNames})\\.?\\b`,
      "gi",
    ),
    (_raw, m) => {
      values.push(`month:${monthNumber(m)}`);
      return " ";
    },
  );
  const singleMonth = text
    .trim()
    .match(new RegExp(`^(${monthNames})\\.?$`, "i"));
  if (singleMonth) {
    values.push(`month:${monthNumber(singleMonth[1])}`);
    text = "";
  }
  text = text.replace(/(?<!\d)(\d{1,2})\s*월/g, (raw, m) => {
    const value = Number(m);
    if (value < 1 || value > 12) return raw;
    values.push(`month:${value}`);
    return " ";
  });
  for (const match of text.matchAll(
    /[+−-]?\d+(?:[.,]\d+)*(?:\s*(?:%|％|percent\b|퍼센트))?/gi,
  )) {
    let value = match[0]
      .replace(/percent|퍼센트|％/gi, "%")
      .replace(/\s/g, "")
      .replace(/−/g, "-");
    // Hyphens in model/version identifiers and adjacent numeric ranges are not
    // negative signs. Explicit unary negative values remain negative.
    if (
      value.startsWith("-") &&
      /[A-Za-z\d]/.test(text[(match.index ?? 0) - 1] ?? "")
    )
      value = value.slice(1);
    if (/^[+-]?\d{1,3}(?:,\d{3})+(?:\.\d+)?%?$/.test(value))
      value = value.replaceAll(",", "");
    values.push(`number:${value}`);
  }
  return values.sort();
}
export function translatedFailure(
  source: string,
  value: string,
): TranslationFailureReason | undefined {
  if (!value.trim()) return "empty";
  if (
    value.length > Math.max(100, source.length * 6) ||
    (source.length > 100 && value.length < source.length * 0.15)
  )
    return "length";
  if (!/[가-힣]/.test(value)) return "language";
  if (
    JSON.stringify(translationNumbers(source)) !==
    JSON.stringify(translationNumbers(value))
  )
    return "numbers";
}
export function validateTranslated(source: string, value: string) {
  const reason = translatedFailure(source, value);
  if (reason) throw new TranslationValidationError([{ id: 0, reason }]);
}
