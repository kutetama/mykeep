import { createHash, randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import { captureOnDevice } from "./localFirst/capture";
import {
  imageRemovalPatch,
  removeMarkdownImages,
} from "./localFirst/imageRemoval";
import { mergeHeads, nextRecord } from "./localFirst/model";
import type { LocalRecord } from "./localFirst/model";
import { syncDeviceLibrary } from "./localFirst/sync";

const image = "data:image/png;base64,iVBORw0KGgo=";
const imageMarkdown = "![본문 이미지](https://mykeep.invalid/images/image_0)";
const hash = async (text: string) =>
  createHash("sha256").update(text).digest("hex");
const clip = (): LocalRecord => ({
  schema: 1,
  id: "clip",
  revision: randomUUID(),
  ancestors: [],
  createdAt: 1,
  updatedAt: 1,
  title: "Source title",
  url: "https://example.test/article",
  libraryGeneration: "original-v2",
  captureMode: "article",
  original: true,
  body: `Original prose\n\n${imageMarkdown}\n\n\`\`\`js\nconst x = 42;\n\`\`\``,
  images: { image_0: image },
  summary: "Summary",
  note: "Personal note",
  tags: ["tag"],
  state: "ready",
  deleted: false,
  favourite: true,
  archived: true,
  translation: {
    title: "번역 제목",
    body: `번역문\n\n${imageMarkdown}`,
    model: "test",
    translatedAt: 2,
    stats: { requests: 1, repairs: 0, elapsedMs: 100 },
  },
});
const clean = (record: LocalRecord) => {
  const patch = imageRemovalPatch(record);
  return patch ? nextRecord(record, patch, randomUUID()) : record;
};

it.each([
  ["Before ![image](https://example.test/a.png) after", "Before  after"],
  ['![nested [label]](<https://example.test/a(1).png> "title")', ""],
  [`Before ![inline](${image}) after`, "Before  after"],
  [`![inline][photo]\n\n[photo]: ${image}`, "\n\n"],
  [
    `\`\`\`md\n[photo]: ${image}\n\`\`\``,
    `\`\`\`md\n[photo]: ${image}\n\`\`\``,
  ],
  [
    "![ref][photo]\n\n[photo]: https://example.test/a.png",
    "\n\n[photo]: https://example.test/a.png",
  ],
  [
    "\\![literal](https://example.test/a.png)",
    "\\![literal](https://example.test/a.png)",
  ],
  [
    "`![code](https://example.test/a.png)`",
    "`![code](https://example.test/a.png)`",
  ],
  [
    "```md\n![code](https://example.test/a.png)\n```",
    "```md\n![code](https://example.test/a.png)\n```",
  ],
  [
    "    ![code](https://example.test/a.png)",
    "    ![code](https://example.test/a.png)",
  ],
  [
    "> ```md\n> ![code](https://example.test/a.png)\n> ```",
    "> ```md\n> ![code](https://example.test/a.png)\n> ```",
  ],
  [
    "Unmatched `\n\n![photo](https://example.test/a.png)\n\nAnother `",
    "Unmatched `\n\n\n\nAnother `",
  ],
  [
    "| Image | Example |\n| --- | --- |\n| ![photo](https://example.test/a.png) | `![code](x.png)` |",
    "| Image | Example |\n| --- | --- |\n|  | `![code](x.png)` |",
  ],
])(
  "removes actual Markdown images while preserving source/code: %s",
  (source, expected) => {
    expect(removeMarkdownImages(source)).toBe(expected);
  },
);

it("removes original/translated images without changing prose, code or personal and translation metadata", () => {
  const original = clip();
  const result = clean(original);
  expect(result.images).toBeUndefined();
  expect(result.body).toBe("Original prose\n\n\n\n```js\nconst x = 42;\n```");
  expect(result.translation).toEqual({
    ...original.translation,
    body: "번역문\n\n",
  });
  expect(result).toMatchObject({
    id: original.id,
    url: original.url,
    title: original.title,
    note: original.note,
    summary: original.summary,
    tags: original.tags,
    favourite: true,
    archived: true,
    captureMode: "article",
    createdAt: original.createdAt,
  });
  expect(result.revision).not.toBe(original.revision);
  expect(result.ancestors).toContain(original.revision);
  expect(imageRemovalPatch(result)).toBeUndefined();
});

it("captures text and code despite many, missing, inline and unsupported source images", async () => {
  const transport = vi.fn(async (url: string) => ({
    bytes: new TextEncoder().encode(
      `<title>Reference</title><article><p>Keep this whole paragraph with its <a href='/next'>source link</a>.</p><pre><code>const html = '&lt;img src=&quot;keep.png&quot;&gt;';</code></pre>${'<img src="/blocked.svg"><img><img data-src="/large.png">'.repeat(40)}<img src="${image}"><a href='/photo'><img src='/photo.png'></a></article>`,
    ),
    type: "text/html",
    url,
  }));
  const result = await captureOnDevice(
    "https://example.test/article",
    () => undefined,
    transport,
  );
  expect(result.body).toContain("Keep this whole paragraph");
  expect(result.body).toContain("[source link](https://example.test/next)");
  expect(result.body).toContain("const html = '<img src=\"keep.png\">';");
  expect(result.body).not.toContain("blocked.svg");
  expect(result.body).not.toContain("data:image/");
  expect(result.body).not.toContain("[](");
  expect(result.images).toEqual({});
  expect(transport).toHaveBeenCalledOnce();
});

it("skips missing X photo metadata while preserving article code blocks", async () => {
  const transport = vi.fn(async (url: string) => ({
    bytes: new TextEncoder().encode(
      JSON.stringify({
        tweet: {
          article: {
            title: "X article with missing images",
            content: {
              blocks: [
                {
                  type: "unstyled",
                  text: "This original paragraph is long enough to capture.",
                },
                {
                  type: "atomic",
                  text: " ",
                  entityRanges: [{ key: "0", offset: 0, length: 1 }],
                },
                {
                  type: "code-block",
                  text: "const answer = 42;\nconsole.log(answer);",
                },
              ],
              entityMap: {
                "0": {
                  type: "MEDIA",
                  data: {
                    mediaItems: [
                      { mediaId: "missing", mediaCategory: "DraftTweetImage" },
                    ],
                  },
                },
              },
            },
          },
        },
      }),
    ),
    type: "application/json",
    url,
  }));
  const result = await captureOnDevice(
    "https://x.com/example/status/100",
    () => undefined,
    transport,
  );
  expect(result.body).toContain("const answer = 42;\nconsole.log(answer);");
  expect(result.images).toEqual({});
  expect(transport).toHaveBeenCalledOnce();
});

function driveFixture(original: LocalRecord) {
  const contents = new Map([["old", JSON.stringify(original)]]);
  const calls: string[] = [];
  const drive = {
    listFiles: async () => [
      {
        id: "old",
        appProperties: {
          mykeepDeviceRecord: "1",
          revision: original.revision,
          sha256: await hash(contents.get("old")!),
        },
      },
      { id: "unrelated" },
    ],
    getText: vi.fn(async (id: string) => {
      calls.push(`read:${id}`);
      return contents.get(id)!;
    }),
    write: vi.fn(async ({ content }: { content: string }) => {
      calls.push("write:new");
      contents.set("new", content);
      return { id: "new" };
    }),
    remove: vi.fn(async (id: string) => {
      calls.push(`remove:${id}`);
      contents.delete(id);
    }),
  };
  let local: LocalRecord[] = [];
  const sync = () =>
    syncDeviceLibrary({
      drive,
      folders: ["folder"],
      hash,
      purgeImages: true,
      getLocal: () => local,
      commit: (incoming) => {
        local = mergeHeads([...local, ...incoming]).map(clean);
      },
    });
  return { drive, contents, calls, sync, getLocal: () => local };
}

it("cleans a downloaded legacy record and deletes only its image-bearing ancestor after verified upload", async () => {
  const fixture = driveFixture(clip());
  const result = await fixture.sync();
  expect(result.removedImageRevisions).toBe(1);
  expect(fixture.contents.has("old")).toBe(false);
  expect(fixture.contents.get("new")).not.toContain("data:image/");
  expect(fixture.getLocal()[0].translation?.body).toBe("번역문\n\n");
  expect(fixture.drive.remove).toHaveBeenCalledExactlyOnceWith("old");
  expect(fixture.calls.indexOf("read:new")).toBeLessThan(
    fixture.calls.indexOf("remove:old"),
  );
});

it.each(["upload", "verification"] as const)(
  "keeps the old Drive file when clean-copy %s fails",
  async (failure) => {
    const fixture = driveFixture(clip());
    if (failure === "upload")
      fixture.drive.write.mockRejectedValue(new Error("Upload failed"));
    else
      fixture.drive.getText.mockImplementation(async (id) =>
        id === "new" ? "damaged" : fixture.contents.get(id)!,
      );
    await expect(fixture.sync()).rejects.toThrow();
    expect(fixture.contents.has("old")).toBe(true);
    expect(fixture.drive.remove).not.toHaveBeenCalled();
    expect(fixture.getLocal()[0].images).toBeUndefined();
  },
);

it("retains text-only Drive history", async () => {
  const fixture = driveFixture(clean(clip()));
  await fixture.sync();
  expect(fixture.contents.has("old")).toBe(true);
  expect(fixture.drive.remove).not.toHaveBeenCalled();
});

it("remembers verified image-free history so bounded cleanup continues instead of rereading it each sync", async () => {
  const oldImage = clip();
  const oldPlain = clean(clip());
  let local = [
    {
      ...nextRecord(oldPlain, { note: "Latest note" }, randomUUID()),
      ancestors: [oldPlain.revision, oldImage.revision],
    },
  ];
  const contents = new Map([
    ["plain", JSON.stringify(oldPlain)],
    ["image", JSON.stringify(oldImage)],
  ]);
  const checked = new Map<string, string>();
  const budget =
    Math.max(...[...contents.values()].map((value) => value.length)) + 1;
  const drive = {
    listFiles: async () =>
      Promise.all(
        [...contents].map(async ([id, raw]) => ({
          id,
          appProperties: {
            mykeepDeviceRecord: "1",
            revision: JSON.parse(raw).revision as string,
            sha256: await hash(raw),
          },
        })),
      ),
    getText: vi.fn(async (id: string) => contents.get(id)!),
    write: async ({ content }: { content: string }) => {
      contents.set("head", content);
      return { id: "head" };
    },
    remove: vi.fn(async (id: string) => {
      contents.delete(id);
    }),
  };
  const sync = () =>
    syncDeviceLibrary({
      drive,
      folders: ["folder"],
      hash,
      purgeImages: true,
      downloadBudget: budget,
      getLocal: () => local,
      commit: (incoming) => {
        local = mergeHeads(incoming);
      },
      knownImageFree: (id, digest) => checked.get(id) === digest,
      rememberImageFree: (id, digest) => {
        checked.set(id, digest);
      },
    });
  expect((await sync()).hasMore).toBe(true);
  expect(drive.remove).not.toHaveBeenCalled();
  expect((await sync()).removedImageRevisions).toBe(1);
  expect(contents.has("image")).toBe(false);
  expect(contents.has("plain")).toBe(true);
  expect(
    drive.getText.mock.calls.filter(([id]) => id === "plain"),
  ).toHaveLength(1);
});
