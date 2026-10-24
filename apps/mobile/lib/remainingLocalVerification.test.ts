import { randomUUID } from "node:crypto";
import { beforeEach, expect, it, vi } from "vitest";
import type { LocalRecord } from "./localFirst/model";

// Exercise the real capture/parser/store boundaries with native storage and
// network adapters replaced. These checks do not simulate Android gestures.
const mock = vi.hoisted(() => ({
  values: new Map<string, string>(),
  capture: vi.fn(),
  translate: vi.fn(),
}));
vi.mock("react-native", () => ({
  AppRegistry: { registerHeadlessTask: vi.fn() },
  AppState: { currentState: "active" },
  Platform: { OS: "android", Version: 32 },
  PermissionsAndroid: {},
}));
vi.mock("expo", () => ({
  requireOptionalNativeModule: () => ({
    start: () => true,
    running: () => true,
    update: () => undefined,
    finish: () => undefined,
  }),
}));
vi.mock("react-native-mmkv", () => ({
  createMMKV: ({ id }: { id: string }) => ({
    getString: (key: string) => mock.values.get(`${id}/${key}`),
    set: (key: string, value: string) => mock.values.set(`${id}/${key}`, value),
    remove: (key: string) => mock.values.delete(`${id}/${key}`),
  }),
}));
vi.mock("expo-crypto", () => ({ randomUUID: () => randomUUID() }));
vi.mock("./localFirst/imageNative", () => ({
  optimizeImage: async (data: string) => data,
}));
vi.mock("./settings", () => ({
  useSettings: {
    getState: () => ({
      settings: { settings: { captureImageMode: "balanced" } },
    }),
  },
}));
vi.mock("@react-native-google-signin/google-signin", () => ({
  GoogleSignin: {},
  isSuccessResponse: () => false,
}));
vi.mock("./secureStorage", () => ({
  getItemAsync: async () => null,
  setItemAsync: async () => undefined,
}));
vi.mock("./localFirst/capture", async () => ({
  ...(await vi.importActual("./localFirst/capture")),
  captureOnDevice: (...args: unknown[]) => mock.capture(...args),
  translateSavedArticle: (...args: unknown[]) => mock.translate(...args),
}));

import {
  activateLocalAccount,
  createLocal,
  editLocal,
  localRecords,
  localSetting,
  setLocalSetting,
} from "./localFirst/store";
import { processLocalQueue, translateLocalRecord } from "./localFirst/native";
import { imageSource } from "./localFirst/images";
import { createBodyMarkdown } from "./localFirst/links";
import { searchLocal } from "./localFirst/model";
const actualCapture = await vi.importActual<
  typeof import("./localFirst/capture")
>("./localFirst/capture");

beforeEach(() => {
  mock.values.clear();
  mock.capture.mockReset();
  mock.translate.mockReset();
  activateLocalAccount("verification-a");
});

it("keeps redirected HTML code, links, and deduplicated images usable after account-scoped persistence without another download", async () => {
  const image = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const source = "https://source.example/short";
  const resolved = "https://source.example/articles/full/";
  const transport = vi.fn(async (url: string) =>
    url.endsWith("image.png")
      ? { bytes: image, type: "application/octet-stream", url }
      : {
          bytes: new TextEncoder().encode(
            '<title>Offline reference</title><article><p>This original paragraph contains durable reading material.</p><pre><code>const value = &quot;&lt;tag&gt;&quot;;\n// ```</code></pre><p><a href="../next?q=2#part">Read next</a></p><img src="../image.png"><img data-src="../image.png"></article>',
          ),
          type: "text/html",
          url: resolved,
        },
  );
  mock.capture.mockImplementation((url, progress) =>
    actualCapture.captureOnDevice(url, progress, transport),
  );
  createLocal(source, "개인 메모");
  await processLocalQueue();
  const saved = localRecords()[0];
  expect(saved).toMatchObject({ state: "ready", original: true, url: source });
  expect(Object.keys(saved.images!)).toEqual(["image_0"]);
  expect(transport.mock.calls.map(([url]) => url)).toEqual([
    source,
    "https://source.example/articles/image.png",
  ]);
  setLocalSetting(`reading:${saved.id}`, "600");
  activateLocalAccount("verification-b");
  expect(searchLocal(localRecords(), "reference")).toEqual([]);
  expect(localSetting(`reading:${saved.id}`)).toBeUndefined();
  activateLocalAccount("verification-a");
  const restored = localRecords()[0];
  expect(restored).toEqual(saved);
  expect(localSetting(`reading:${saved.id}`)).toBe("600");
  transport.mockImplementation(async () => {
    throw new Error("offline");
  });
  const html = createBodyMarkdown().render(restored.body);
  expect(html).toContain("const value = &quot;&lt;tag&gt;&quot;;");
  expect(html).toContain("// ```");
  expect(html).toContain(
    'href="https://source.example/articles/next?q=2#part"',
  );
  expect(
    html.match(/https:\/\/mykeep\.invalid\/images\/image_0/g),
  ).toHaveLength(2);
  expect(
    imageSource("https://mykeep.invalid/images/image_0", restored.images),
  ).toBe(`data:image/png;base64,${Buffer.from(image).toString("base64")}`);
  expect(searchLocal(localRecords(), "ｏｆｆｌｉｎｅ value 개인")).toEqual([
    saved,
  ]);
  expect(transport).toHaveBeenCalledTimes(2);
});

it("discards a capture across A to B to A, and permits a fresh retry without overwriting either account", async () => {
  let finish!: (result: { title: string; body: string }) => void;
  mock.capture.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const original = createLocal("https://example.test/aba", "A note");
  const pending = processLocalQueue();
  activateLocalAccount("verification-b");
  const b = createLocal(original.url, "B note", original.id);
  activateLocalAccount("verification-a");
  finish({ title: "Late A response", body: "Outdated capture" });
  await pending;
  expect(localRecords()).toEqual([original]);
  activateLocalAccount("verification-b");
  expect(localRecords()).toEqual([b]);
  activateLocalAccount("verification-a");
  mock.capture.mockResolvedValue({
    title: "Fresh response",
    body: "Fresh body",
  });
  await processLocalQueue();
  expect(localRecords()[0]).toMatchObject({
    state: "ready",
    body: "Fresh body",
  });
});

it("keeps an existing offline source, image and translation if a recapture fails while a new note is being written", async () => {
  const saved = editLocal(createLocal("https://example.test/retry", "Before"), {
    state: "ready",
    title: "Saved reference",
    body: "Original prose\n\n![image](https://mykeep.invalid/images/image_0)",
    images: { image_0: "data:image/png;base64,iVBORw0KGgo=" },
    translation: {
      title: "제목",
      body: "기존 번역",
      model: "test",
      translatedAt: 1,
    },
  });
  editLocal(saved, { state: "pending" });
  mock.capture.mockImplementation(async () => {
    editLocal(localRecords()[0], { note: "Written during retry" });
    throw new Error("이미지를 가져오지 못했습니다.");
  });
  const pending = processLocalQueue();
  expect(processLocalQueue()).toBe(pending);
  await pending;
  expect(localRecords()[0]).toMatchObject({
    body: saved.body,
    images: saved.images,
    translation: saved.translation,
    note: "Written during retry",
    state: "error",
    error: "이미지를 가져오지 못했습니다.",
  });
  expect(searchLocal(localRecords(), "Original retry")).toHaveLength(1);
  expect(mock.capture).toHaveBeenCalledOnce();
});

it.each(["body", "images"] as const)(
  "refuses a late translation after saved source %s changes without losing the new source",
  async (field) => {
    setLocalSetting("aiProvider", "custom");
    const saved = editLocal(createLocal("https://example.test/translation"), {
      state: "ready",
      body: "Original saved prose",
      images: { image_0: "data:image/png;base64,iVBORw0KGgo=" },
    });
    let changed!: LocalRecord;
    mock.translate.mockImplementation(async () => {
      changed = editLocal(
        localRecords()[0],
        field === "body"
          ? { body: "New source" }
          : { images: { image_0: "data:image/png;base64,AAAA" } },
      );
      return {
        title: "오래된 제목",
        body: "오래된 번역",
        model: "test",
        translatedAt: 1,
      };
    });
    await expect(translateLocalRecord(saved)).rejects.toThrow(
      "변경되었거나 삭제",
    );
    expect(localRecords()).toEqual([changed]);
    expect(localRecords()[0].translation).toBeUndefined();
  },
);
