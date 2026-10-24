import { createHash, randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { renderImages } from "./localFirst/images";
import { mergeHeads, nextRecord, searchLocal } from "./localFirst/model";
import type { LocalRecord } from "./localFirst/model";
import { syncDeviceLibrary } from "./localFirst/sync";
import { extractDocument, xDocument } from "./localFirst/extract";
import {
  captureOnDevice,
  translateSavedArticle,
  translateSegments,
  validateTranslated,
} from "./localFirst/capture";

const record = (): LocalRecord => ({
  schema: 1,
  id: "test",
  revision: randomUUID(),
  ancestors: [],
  createdAt: 100,
  updatedAt: 100,
  title: "한글 제목",
  url: "https://example.com/",
  body: "전체 본문",
  summary: "요약",
  note: "내 메모",
  tags: ["기술"],
  state: "ready",
  deleted: false,
  archived: false,
  favourite: false,
});
const hash = async (s: string) => createHash("sha256").update(s).digest("hex");
function fakeDrive() {
  const files = new Map<
    string,
    { id: string; appProperties: Record<string, string>; content: string }
  >();
  const drive = {
    listFiles: vi.fn(async () => [...files.values()]),
    getText: vi.fn(async (id: string) => files.get(id)!.content),
    write: vi.fn(
      async (input: {
        content: string;
        properties: Record<string, string>;
      }) => {
        const id = randomUUID();
        files.set(id, {
          id,
          appProperties: input.properties,
          content: input.content,
        });
        return { id };
      },
    ),
  };
  return { drive, files };
}
describe("device authoritative library", () => {
  it("restores newest revisions without downloading superseded image payloads", async () => {
    const { drive } = fakeDrive();
    const a = record();
    const b = nextRecord(a, { note: "두 번째" }, randomUUID());
    const c = nextRecord(b, { note: "마지막" }, randomUUID());
    for (const r of [a, b, c]) {
      const content = JSON.stringify(r);
      await drive.write({
        content,
        properties: {
          mykeepDeviceRecord: "1",
          revision: r.revision,
          sha256: await hash(content),
        },
      });
    }
    const files = await drive.listFiles();
    drive.listFiles.mockResolvedValue(
      files.map((f, i) => ({
        ...f,
        createdTime: new Date(2026, 0, i + 1).toISOString(),
      })),
    );
    let local: LocalRecord[] = [];
    await syncDeviceLibrary({
      drive,
      folders: ["folder"],
      hash,
      getLocal: () => local,
      commit: (r) => {
        local = mergeHeads(r);
      },
    });
    expect(local).toEqual([c]);
    expect(drive.getText).toHaveBeenCalledTimes(1);
  });
  it("uses ancestry despite backwards clocks and preserves concurrent edit/delete", () => {
    const a = record(),
      b = nextRecord(a, { note: "수정" }, randomUUID(), 10);
    const deletion = nextRecord(a, { deleted: true }, randomUUID(), 999);
    expect(mergeHeads([a, b])).toEqual([b]);
    expect(mergeHeads([a, b, deletion])).toHaveLength(2);
    expect(searchLocal(mergeHeads([a, b, deletion]), "수정")).toEqual([b]);
    expect(() => mergeHeads([a, { ...a, note: "손상" }])).toThrow();
  });
  it("syncs without a manifest and converges after concurrent edits", async () => {
    const { drive } = fakeDrive();
    const a = record();
    let phone = [a],
      tablet = [a];
    const sync = (which: "phone" | "tablet") =>
      syncDeviceLibrary({
        drive,
        folders: ["folder"],
        hash,
        getLocal: () => (which === "phone" ? phone : tablet),
        commit: (incoming) => {
          if (which === "phone") phone = mergeHeads([...phone, ...incoming]);
          else tablet = mergeHeads([...tablet, ...incoming]);
        },
      });
    await sync("phone");
    phone = [nextRecord(a, { note: "휴대폰 수정" }, randomUUID())];
    tablet = [nextRecord(a, { note: "태블릿 수정" }, randomUUID())];
    await Promise.all([sync("phone"), sync("tablet")]);
    await sync("phone");
    await sync("tablet");
    expect(phone.map((r) => r.revision).sort()).toEqual(
      tablet.map((r) => r.revision).sort(),
    );
    expect(phone).toHaveLength(2);
    expect(phone.map((r) => r.note).sort()).toEqual([
      "태블릿 수정",
      "휴대폰 수정",
    ]);
    const calls = drive.write.mock.calls.length;
    await sync("phone");
    expect(drive.write).toHaveBeenCalledTimes(calls);
  });
  it("does not publish tampered or partially downloaded remote data", async () => {
    const { drive, files } = fakeDrive();
    files.set("bad", {
      id: "bad",
      appProperties: { mykeepDeviceRecord: "1", sha256: "bad" },
      content: JSON.stringify(record()),
    });
    const commit = vi.fn();
    await expect(
      syncDeviceLibrary({
        drive,
        folders: ["folder"],
        hash,
        getLocal: () => [],
        commit,
      }),
    ).rejects.toThrow();
    expect(commit).not.toHaveBeenCalled();
    expect(drive.write).not.toHaveBeenCalled();
  });
  it("retains a local edit made during download and does not resurrect old deletes", async () => {
    const { drive } = fakeDrive();
    const a = record();
    let local = [a];
    await syncDeviceLibrary({
      drive,
      folders: ["folder"],
      hash,
      getLocal: () => local,
      commit: (r) => {
        local = mergeHeads([...local, ...r]);
      },
    });
    const changedRemote = nextRecord(a, { note: "remote edit" }, randomUUID());
    const remoteContent = JSON.stringify(changedRemote);
    await drive.write({
      content: remoteContent,
      properties: {
        mykeepDeviceRecord: "1",
        revision: changedRemote.revision,
        sha256: await hash(remoteContent),
      },
    });
    const deleted = nextRecord(a, { deleted: true }, randomUUID());
    drive.getText.mockImplementation(async () => {
      local = [deleted];
      return remoteContent;
    });
    await syncDeviceLibrary({
      drive: {
        ...drive,
        write: async () => {
          throw new Error("offline");
        },
      },
      folders: ["folder"],
      hash,
      getLocal: () => local,
      commit: (r) => {
        local = mergeHeads([...local, ...r]);
      },
    }).catch(() => undefined);
    expect(local.some((r) => r.revision === deleted.revision)).toBe(true);
    expect(local.some((r) => r.revision === a.revision)).toBe(false);
  });
});
describe("phone capture", () => {
  it("preserves code, lazy images and inline links while removing active content", () => {
    const doc = extractDocument(
      '<title>제목</title><nav>메뉴</nav><article><p>이 문서는 한글 본문을 충분히 포함합니다. <code>const x = 1</code></p><pre><code>hello\n```\nworld</code></pre><img data-src="/image.png"><a href="/source">출처</a><script>evil()</script></article>',
      "https://example.com/a",
    );
    expect(doc.markdown()).toContain("````\nhello\n```\nworld\n````");
    expect(doc.markdown()).toContain("https://example.com/image.png");
    expect(doc.markdown()).not.toContain("evil");
    expect(doc.segments.map((s) => s.data).join(" ")).not.toContain("const x");
    expect(doc.markdown()).toContain("[출처](https://example.com/source)");
  });
  it("saves original prose without AI, then translates the saved copy preserving code and images", async () => {
    const calls: string[] = [];
    const transport = vi.fn(async (url: string, init?: RequestInit) => {
      calls.push(url);
      let text = "";
      if (url.includes("chat/completions")) {
        const req = JSON.parse(String(init?.body));
        const segments = JSON.parse(req.messages[1].content).segments;
        expect(String(init?.body)).not.toContain("secretCode");
        expect(String(init?.body)).not.toContain("image.png");
        text = JSON.stringify({
          choices: [
            {
              finish_reason: "stop",
              message: {
                content: JSON.stringify({
                  segments: segments.map((s: { id: number }) => ({
                    id: s.id,
                    text: "한국어로 번역한 전체 문장입니다.",
                  })),
                }),
              },
            },
          ],
        });
      } else if (url.endsWith("image.png"))
        return {
          bytes: new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
          type: "image/png",
          url,
        };
      else
        text =
          '<title>Example title</title><article><p>This is a complete source paragraph.</p><pre><code>secretCode()</code></pre><img src="/image.png"></article>';
      return { bytes: new TextEncoder().encode(text), type: "text/html", url };
    });
    const result = await captureOnDevice(
      "https://example.com/",
      () => undefined,
      transport,
    );
    expect(result.body).toContain("complete source paragraph");
    expect(calls.some((url) => url.includes("chat/completions"))).toBe(false);
    const translated = await translateSavedArticle(
      result.title,
      result.body,
      "https://example.com/",
      { endpoint: "https://ai.example/v1", model: "test" },
      () => undefined,
      transport,
    );
    expect(translated.body).toContain("한국어");
    expect(translated.body).toContain("secretCode()");
    expect(renderImages(translated.body, result.images)).toContain(
      "data:image/png;base64,",
    );
    expect(translated.body).not.toContain("data:image/");
    expect(result.body).toContain("secretCode()");
    expect(renderImages(result.body, result.images)).toContain(
      "data:image/png;base64,",
    );
    expect(result.body).toContain("https://mykeep.invalid/images/image_0");
    expect(translated.body).not.toContain("complete source paragraph");
    expect(result.body).toContain("complete source paragraph");
    expect(calls).toContain("https://example.com/image.png");
  });
  it("does not produce a partial article when an image download fails", async () => {
    const transport = vi.fn(async (url: string) => {
      if (url.includes("image.png")) throw new Error("offline");
      return {
        bytes: new TextEncoder().encode(
          '<title>한글</title><article><p>이 문서는 저장하려는 충분한 길이의 한국어 본문입니다.</p><img src="/image.png"></article>',
        ),
        type: "text/html",
        url,
      };
    });
    await expect(
      captureOnDevice("https://example.com/", () => undefined, transport),
    ).rejects.toThrow();
  });
  it("rejects changed numbers, untranslated outputs and missing segment IDs", async () => {
    expect(() =>
      validateTranslated("There are 12 items.", "항목은 21개입니다."),
    ).toThrow();
    expect(() => validateTranslated("Original", "Original")).toThrow();
    const transport = vi.fn(async () => ({
      bytes: new TextEncoder().encode(
        JSON.stringify({
          choices: [{ message: { content: '{"segments":[]}' } }],
        }),
      ),
      type: "application/json",
      url: "",
    }));
    await expect(
      translateSegments(
        ["Original"],
        { endpoint: "https://ai.example/v1", model: "test" },
        transport,
      ),
    ).rejects.toThrow();
    expect(transport).toHaveBeenCalledTimes(2);
  });
  it("handles X article code and media in order and rejects unknown blocks", () => {
    const input = {
      tweet: {
        article: {
          title: "한글 제목",
          media_entities: [
            {
              media_id: "1",
              media_info: { original_img_url: "https://pbs.twimg.com/a.png" },
            },
          ],
          content: {
            blocks: [
              {
                type: "unstyled",
                text: "이 문서는 충분한 길이의 본문으로 이루어져 있습니다.",
              },
              {
                type: "atomic",
                text: "",
                entityRanges: [{ key: "0", offset: 0, length: 0 }],
              },
              {
                type: "atomic",
                text: "",
                entityRanges: [{ key: "1", offset: 0, length: 0 }],
              },
            ],
            entityMap: {
              "0": {
                type: "MARKDOWN",
                data: { markdown: "```js\nconst a = 1;\n```" },
              },
              "1": {
                type: "MEDIA",
                data: {
                  mediaItems: [
                    { mediaId: "1", mediaCategory: "DraftTweetImage" },
                  ],
                },
              },
            },
          },
        },
      },
    };
    const html = xDocument(input);
    const result = extractDocument(html, "https://x.com/u/status/1");
    expect(result.markdown().indexOf("const a")).toBeLessThan(
      result.markdown().indexOf("본문 이미지"),
    );
    input.tweet.article.content.blocks[0].type = "unknown";
    expect(() => xDocument(input)).toThrow();
  });
});
it("restores original and optional translation together through Drive, and searches both", async () => {
  const { drive } = fakeDrive();
  const a = {
    ...record(),
    original: true as const,
    libraryGeneration: "original-v2" as const,
    title: "Source title",
    body: "Saved English prose\n\n![image](https://mykeep.invalid/images/image_0)",
    images: { image_0: "data:image/png;base64,iVBORw0KGgo=" },
    translation: {
      title: "저장한 제목",
      body: "한글 번역문\n\n![image](https://mykeep.invalid/images/image_0)",
      model: "test",
      translatedAt: 1,
    },
  };
  await syncDeviceLibrary({
    drive,
    folders: ["folder"],
    hash,
    getLocal: () => [a],
    commit: () => undefined,
  });
  let restored: LocalRecord[] = [];
  await syncDeviceLibrary({
    drive,
    folders: ["folder"],
    hash,
    getLocal: () => restored,
    commit: (r) => {
      restored = mergeHeads(r);
    },
  });
  expect(restored).toEqual([a]);
  expect(searchLocal(restored, "English")).toHaveLength(1);
  expect(searchLocal(restored, "번역문")).toHaveLength(1);
});
it("invalidates a saved translation when its source changes, but keeps it for note edits", () => {
  const a = {
    ...record(),
    original: true as const,
    translation: {
      title: "제목",
      body: "번역문",
      model: "test",
      translatedAt: 1,
    },
  };
  expect(
    nextRecord(a, { note: "메모 수정" }, randomUUID()).translation,
  ).toEqual(a.translation);
  expect(
    nextRecord(a, { body: "New source" }, randomUUID()).translation,
  ).toBeUndefined();
  expect(
    nextRecord(a, { title: "New title" }, randomUUID()).translation,
  ).toBeUndefined();
  expect(
    nextRecord(a, { url: "https://example.com/new" }, randomUUID()).translation,
  ).toBeUndefined();
});

it("continues a large library restore in bounded batches without downloading received revisions again", async () => {
  const { drive } = fakeDrive();
  const records = [
    record(),
    { ...record(), id: "another" },
    { ...record(), id: "third" },
  ];
  for (const r of records) {
    const content = JSON.stringify(r);
    await drive.write({
      content,
      properties: {
        mykeepDeviceRecord: "1",
        revision: r.revision,
        sha256: await hash(content),
      },
    });
  }
  let local: LocalRecord[] = [];
  const options = {
    drive,
    folders: ["folder"],
    hash,
    downloadBudget: JSON.stringify(records[0]).length + 10,
    getLocal: () => local,
    commit: (r: LocalRecord[]) => {
      local = mergeHeads([...local, ...r]);
    },
  };
  expect((await syncDeviceLibrary(options)).hasMore).toBe(true);
  expect(local).toHaveLength(1);
  expect((await syncDeviceLibrary(options)).hasMore).toBe(true);
  expect(local).toHaveLength(2);
  expect((await syncDeviceLibrary(options)).hasMore).toBe(false);
  expect(local).toHaveLength(3);
  drive.getText.mockClear();
  await syncDeviceLibrary(options);
  expect(drive.getText).not.toHaveBeenCalled();
});
