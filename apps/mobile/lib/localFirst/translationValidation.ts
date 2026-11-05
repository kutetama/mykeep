export const translationFailureReasons = [
  "format",
  "identifiers",
  "empty",
  "length",
  "language",
  "numbers",
  "truncated",
  "refused",
] as const;
export type TranslationFailureReason =
  (typeof translationFailureReasons)[number];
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
  refused: "번역 요청 거절",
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

const unitValues: Record<string, bigint> = {
  십: 10n,
  백: 100n,
  천: 1000n,
  만: 10000n,
  억: 100000000n,
  조: 1000000000000n,
};
// Use decimal integers, not floating point: large IDs and fractional amounts
// must not become equal through rounding. Mixed Korean units are additive.
function quantityValue(raw: string) {
  let text = raw
    .replace(/\s/g, "")
    .replace(/−/g, "-")
    .replace(/trillion/gi, "조")
    .replace(/billion/gi, "십억")
    .replace(/million/gi, "백만")
    .replace(/thousand/gi, "천");
  const sign = text.startsWith("-") ? -1n : 1n;
  text = text.replace(/^[+-]/, "");
  for (const [value] of text.matchAll(/\d+(?:[.,]\d+)*/g))
    if (value.includes(",") && !/^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(value))
      return raw;
  text = text.replaceAll(",", "");
  if (!/^(?:\d+(?:\.\d+)?|[십백천만억조])+$/.test(text)) return raw;
  const parts = [...text.matchAll(/\d+(?:\.\d+)?|[십백천만억조]/g)].map(
    (p) => p[0],
  );
  const places = Math.max(0, ...parts.map((p) => p.split(".")[1]?.length ?? 0));
  const base = 10n ** BigInt(places);
  let total = 0n,
    section = 0n,
    pending: bigint | undefined;
  for (const value of parts) {
    const scale = unitValues[value];
    if (!scale) {
      const [whole, fraction = ""] = value.split(".");
      pending = BigInt(whole + fraction.padEnd(places, "0"));
    } else if (scale >= 10000n) {
      total +=
        (pending === undefined && section === 0n
          ? base
          : section + (pending ?? 0n)) * scale;
      section = 0n;
      pending = undefined;
    } else {
      section += (pending ?? base) * scale;
      pending = undefined;
    }
  }
  const amount = (total + section + (pending ?? 0n)) * sign;
  const magnitude = amount < 0n ? -amount : amount;
  const fraction = (magnitude % base)
    .toString()
    .padStart(places, "0")
    .replace(/0+$/, "");
  return `${amount < 0n ? "-" : ""}${magnitude / base}${fraction ? "." + fraction : ""}`;
}

const smallWords = [
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
  "thirteen",
  "fourteen",
  "fifteen",
  "sixteen",
  "seventeen",
  "eighteen",
  "nineteen",
];
const tensWords = [
  "twenty",
  "thirty",
  "forty",
  "fifty",
  "sixty",
  "seventy",
  "eighty",
  "ninety",
];
const ordinalWords = [
  "first",
  "second",
  "third",
  "fourth",
  "fifth",
  "sixth",
  "seventh",
  "eighth",
  "ninth",
  "tenth",
];
function wordQuantities(input: string) {
  const pattern = new RegExp(
    `\\b(?:${tensWords.join("|")})(?:[ -](?:${smallWords.slice(1, 10).join("|")}))?\\b|\\b(?:${[...smallWords, ...ordinalWords].join("|")})\\b`,
    "gi",
  );
  const values = [...input.matchAll(pattern)].map(([raw]) => {
    const [word, extra] = raw.toLowerCase().split(/[ -]/);
    const value = tensWords.includes(word)
      ? (tensWords.indexOf(word) + 2) * 10 +
        (extra ? smallWords.indexOf(extra) : 0)
      : ordinalWords.includes(word)
        ? ordinalWords.indexOf(word) + 1
        : smallWords.indexOf(word);
    return `number:${value}`;
  });
  for (const _ of input.matchAll(/\b(?:a|an|single|once)\b/gi))
    values.push("number:1");
  for (const _ of input.matchAll(/\btwice\b/gi)) values.push("number:2");
  return values;
}
const nativeWords: Record<string, number> = {
  한: 1,
  하나: 1,
  두: 2,
  둘: 2,
  세: 3,
  셋: 3,
  네: 4,
  넷: 4,
  다섯: 5,
  여섯: 6,
  일곱: 7,
  여덟: 8,
  아홉: 9,
  열: 10,
  열한: 11,
  열하나: 11,
  열두: 12,
  열둘: 12,
  열세: 13,
  열셋: 13,
  열네: 14,
  열넷: 14,
  열다섯: 15,
  열여섯: 16,
  열일곱: 17,
  열여덟: 18,
  열아홉: 19,
  스무: 20,
  스물: 20,
  첫: 1,
};
function koreanQuantity(word: string) {
  if (nativeWords[word] !== undefined) return String(nativeWords[word]);
  const digits = "영일이삼사오육칠팔구";
  if (!/^[영일이삼사오육칠팔구십백천만억조]+$/.test(word)) return word;
  let text = "",
    pending = "";
  for (const character of word) {
    if (digits.includes(character)) pending += digits.indexOf(character);
    else {
      text += pending + character;
      pending = "";
    }
  }
  return quantityValue(text + pending);
}

// Bind complete dates as one value, so swapping month/day cannot pass merely
// because the same three numeric literals remain present.
export function translationNumbers(input: string, wordValues?: string[]) {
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
  // A Korean word is numeric only beside an explicit counter or at a clear
  // sentence boundary. Do not count the syllable '이' inside ordinary prose.
  text = text.replace(
    new RegExp(
      `(?<![가-힣A-Za-z\\d])(${Object.keys(nativeWords)
        .sort((a, b) => b.length - a.length)
        .join(
          "|",
        )}|[영일이삼사오육칠팔구십백천만억조]+)(?=\\s*(?:(?:명|개|건|회|번|차|배|가지|번째)(?:[은는이가을를의에와과도만로]|입니다|이었다|\\s|[.!?,]|$)|입니다|이었다|[.!?]|$))`,
      "g",
    ),
    (raw, word) => {
      if (word === "이" || word === "일") return raw;
      const value = koreanQuantity(word);
      if (value === word) return raw;
      wordValues?.push(`number:${value}`);
      return " ";
    },
  );
  for (const match of text.matchAll(
    /[+−-]?\d+(?:[.,]\d+)*(?:(?:\s*[십백천만억조]\s*\d*(?:\.\d+)?)+|\s*(?:thousand|million|billion|trillion)\b)?(?:\s*(?:%|％|percent\b|퍼센트))?/gi,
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
    const percent = value.endsWith("%");
    values.push(
      `number:${quantityValue(percent ? value.slice(0, -1) : value)}${percent ? "%" : ""}`,
    );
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
  if (!/[가-힣]/.test(value) && !preservedLabel(source, value))
    return "language";
  const wordValues: string[] = [];
  const actual = translationNumbers(value, wordValues);
  for (const expected of translationNumbers(source)) {
    const index = actual.indexOf(expected);
    if (index >= 0) actual.splice(index, 1);
    else {
      const wordIndex = wordValues.indexOf(expected);
      if (wordIndex < 0) return "numbers";
      wordValues.splice(wordIndex, 1);
    }
  }
  // English word quantities may stay words or become equivalent digits in
  // Korean. They are optional allowances, never permission for arbitrary digits.
  const allowed = wordQuantities(source);
  for (const extra of actual) {
    const index = allowed.indexOf(extra);
    if (index < 0) return "numbers";
    allowed.splice(index, 1);
  }
}
// Exact technical/social labels and lists of full names can correctly remain
// in their original spelling. Do not require invented Korean readings, and do
// not extend this exception to unchanged ordinary sentences or headings.
function preservedLabel(source: string, value: string) {
  const original = source.trim(),
    translated = value.trim();
  const identifier =
    /^(?:[A-Za-z0-9_-]+\.[A-Za-z][A-Za-z0-9_.-]*|[A-Za-z0-9_]*[a-z][A-Z][A-Za-z0-9_]*)$/;
  const acronym =
    /^(?:AI|API|CLI|CPU|CSS|GPU|HTML|HTTP|HTTPS|JSON|LLM|PR|RAM|SDK|SQL|UI|URL|UTF-?8|UX|XML)$/;
  if (
    original.length <= 100 &&
    (identifier.test(original) || acronym.test(original))
  )
    return original === translated;
  const name = "[A-Z][a-z]+(?:[ '-][A-Z][a-z]+){1,4}";
  if (
    !new RegExp(`^${name}(?:(?:,\\s*(?:and\\s+)?|\\s+and\\s+)${name})+$`).test(
      original,
    )
  )
    return false;
  const names = (text: string) =>
    text
      .replace(/\band\b|,/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  return names(original) === names(translated);
}
export function validateTranslated(source: string, value: string) {
  const reason = translatedFailure(source, value);
  if (reason) throw new TranslationValidationError([{ id: 0, reason }]);
}
