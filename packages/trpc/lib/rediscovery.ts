// Explainable lexical suggestions, not a claim of semantic/embedding search.
const stop = new Set([
  "그리고",
  "하지만",
  "대한",
  "통해",
  "위한",
  "관련",
  "하는",
  "있는",
  "합니다",
  "됩니다",
  "입니다",
  "것입니다",
  "자료",
  "내용",
  "설명",
  "the",
  "and",
  "for",
  "with",
  "from",
  "this",
  "that",
  "are",
]);
function terms(text: string) {
  return new Set(
    (
      text
        .normalize("NFKC")
        .toLowerCase()
        .match(/[\p{L}\p{N}]+/gu) ?? []
    )
      .map((term) =>
        term.replace(/(?:에서|으로|와|과|을|를|은|는|이|가|의|에|도)$/, ""),
      )
      .filter(
        (term) => term.length > 1 && !stop.has(term) && !/^\d+$/.test(term),
      ),
  );
}
export function relatedTerms(
  source: { title: string; summary: string },
  candidate: { title: string; summary: string },
) {
  const sourceTerms = terms(`${source.title} ${source.summary.slice(0, 4000)}`);
  const candidateTerms = terms(
    `${candidate.title} ${candidate.summary.slice(0, 4000)}`,
  );
  const titleTerms = terms(`${source.title} ${candidate.title}`);
  const common = [...sourceTerms].filter((term) => candidateTerms.has(term));
  return {
    score: common.reduce(
      (sum, term) => sum + (titleTerms.has(term) ? 3 : 1),
      0,
    ),
    terms: common.slice(0, 5),
  };
}
