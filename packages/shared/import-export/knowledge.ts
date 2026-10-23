import type { KnowledgeNote, KnowledgeSource } from "../types/knowledge";
import { normalizeCaptureUrl } from "../discovery";

function inline(value: string) {
  return value.replace(/[\r\n]+/g, " ").replace(/[\\`*_[\]<>]/g, "\\$&");
}

export function knowledgeToMarkdown(input: {
  name: string;
  listId: string;
  note: KnowledgeNote;
  sources: KnowledgeSource[];
  missingSourceIds: string[];
}) {
  const { name, listId, note, sources, missingSourceIds } = input;
  const metadata = {
    type: "knowledge-note",
    list_id: listId,
    title: name,
    modified: note.modifiedAt?.toISOString() ?? null,
    version: note.version,
    sources: sources
      .map((source) => (source.url ? normalizeCaptureUrl(source.url) : null))
      .filter(Boolean),
  };
  const frontmatter = Object.entries(metadata)
    .map(([key, value]) => `${key}: ${JSON.stringify(value)}`)
    .join("\n");
  const parts = [
    `---\n${frontmatter}\n---`,
    `# ${inline(name)}`,
    `## 정리할 질문\n\n${note.question || "아직 작성하지 않았습니다."}`,
    `## 핵심 내용\n\n${note.insights || "아직 작성하지 않았습니다."}`,
    `## 내 결론\n\n${note.conclusion || "아직 작성하지 않았습니다."}`,
    `## 남은 질문\n\n${note.openQuestions || "아직 작성하지 않았습니다."}`,
  ];
  if (missingSourceIds.length)
    parts.push(
      `> 삭제되거나 목록에서 빠진 출처 ${missingSourceIds.length}개는 내보내기에 포함하지 않았습니다.`,
    );
  parts.push("## 참고 자료");
  if (!sources.length) parts.push("선택한 출처가 없습니다.");
  for (const [index, source] of sources.entries()) {
    const lines = [
      `### ${index + 1}. ${inline(source.title)}`,
      `자료 ID: ${source.id}`,
    ];
    const url = source.url ? normalizeCaptureUrl(source.url) : null;
    if (url) lines.push(`출처: <${url.replace(/[<>\r\n]/g, "")}>`);
    if (source.status && !["translated", "skipped"].includes(source.status))
      lines.push("한국어 본문이 아직 준비되지 않은 자료입니다.");
    if (source.summary) lines.push(`요약:\n\n${source.summary}`);
    if (source.note) lines.push(`내 메모:\n\n${source.note}`);
    for (const highlight of source.highlights) {
      if (highlight.text)
        lines.push(
          highlight.text
            .split("\n")
            .map((line) => `> ${line}`)
            .join("\n"),
        );
      if (highlight.note) lines.push(highlight.note);
    }
    parts.push(lines.join("\n\n"));
  }
  return {
    filename: `knowledge-${listId}.md`,
    content: parts.join("\n\n") + "\n",
  };
}
