import { beforeEach, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({
  size: vi.fn(),
  resize: vi.fn(),
  save: vi.fn(),
  release: vi.fn(),
  contextRelease: vi.fn(),
  deleted: [] as string[],
  created: [] as string[],
  written: vi.fn(),
}));
vi.mock("react-native", () => ({ Image: { getSize: mock.size } }));
vi.mock("expo-crypto", () => ({ randomUUID: () => "test" }));
vi.mock("expo-file-system", () => ({
  Paths: { cache: "file:///cache" },
  File: class {
    uri: string;
    exists = true;
    constructor(...args: string[]) {
      this.uri = args.join("/");
    }
    create() {
      mock.created.push(this.uri);
    }
    write(...args: unknown[]) {
      mock.written(...args);
    }
    delete() {
      mock.deleted.push(this.uri);
      this.exists = false;
    }
  },
}));
vi.mock("expo-image-manipulator", () => ({
  SaveFormat: { WEBP: "webp" },
  ImageManipulator: {
    manipulate: () => ({
      resize: mock.resize,
      release: mock.contextRelease,
      renderAsync: async () => ({
        saveAsync: mock.save,
        release: mock.release,
      }),
    }),
  },
}));
import { optimizeImage } from "./localFirst/imageNative";
import { imageSize, IMAGE_BUDGET, renderImages } from "./localFirst/images";
import { captureOnDevice } from "./localFirst/capture";
import { localRecordSchema } from "./localFirst/model";
const data = (bytes: number, type = "png") =>
  `data:image/${type};base64,${Buffer.alloc(bytes).toString("base64")}`;
beforeEach(() => {
  mock.size.mockReset().mockResolvedValue({ width: 4000, height: 2000 });
  mock.resize.mockReset();
  mock.save
    .mockReset()
    .mockResolvedValue({
      uri: "file:///cache/output.webp",
      base64: Buffer.alloc(20000).toString("base64"),
    });
  mock.release.mockReset();
  mock.contextRelease.mockReset();
  mock.deleted.length = 0;
  mock.created.length = 0;
  mock.written.mockReset();
});
it("compresses large images as WebP, respects aspect ratio, and cleans temporary files/native refs", async () => {
  const original = data(100000);
  const result = await optimizeImage(original, "balanced");
  expect(result.startsWith("data:image/webp;")).toBe(true);
  expect(imageSize(result)).toBe(20000);
  expect(mock.resize).toHaveBeenCalledWith({ width: 2048, height: 1024 });
  expect(mock.save).toHaveBeenCalledWith({
    format: "webp",
    compress: 0.88,
    base64: true,
  });
  expect(mock.deleted).toHaveLength(2);
  expect(mock.release).toHaveBeenCalledOnce();
  expect(mock.contextRelease).toHaveBeenCalledOnce();
});
it("preserves GIF animation, small images, original mode and results that would grow", async () => {
  for (const [value, mode] of [
    [data(100000, "gif"), "balanced"],
    [data(4000), "clear"],
    [data(100000), "original"],
  ] as const)
    expect(await optimizeImage(value, mode)).toBe(value);
  expect(mock.size).not.toHaveBeenCalled();
  mock.save.mockResolvedValue({
    uri: "file:///cache/output.webp",
    base64: Buffer.alloc(200000).toString("base64"),
  });
  const original = data(100000);
  expect(await optimizeImage(original, "balanced")).toBe(original);
});
it("keeps long screenshots readable and releases the source on decoder errors", async () => {
  mock.size.mockResolvedValue({ width: 1000, height: 10000 });
  await optimizeImage(data(100000), "clear");
  expect(mock.resize).not.toHaveBeenCalled();
  mock.deleted.length = 0;
  mock.size.mockRejectedValue(new Error("decode failed"));
  await expect(optimizeImage(data(100000), "balanced")).rejects.toThrow();
  expect(mock.deleted).toHaveLength(1);
});
it("stores images larger than the former 1.3MB cap once, with short references for both reader modes", async () => {
  const source = new Uint8Array(2 * 1024 * 1024);
  source.set([137, 80, 78, 71]);
  const transport = vi.fn(async (url: string) =>
    url.endsWith("image.png")
      ? { bytes: source, type: "image/png", url }
      : {
          bytes: new TextEncoder().encode(
            '<title>Original title</title><article><p>This is a complete original article with two copies of one image.</p><img src="/image.png"><img src="/image.png"></article>',
          ),
          type: "text/html",
          url,
        },
  );
  const result = await captureOnDevice(
    "https://example.com",
    () => undefined,
    transport,
  );
  expect(Object.keys(result.images)).toHaveLength(1);
  expect(imageSize(result.images.image_0)).toBe(source.length);
  expect(result.body.length).toBeLessThan(1000);
  expect(renderImages(result.body, result.images)).toContain(
    "data:image/png;base64,",
  );
  expect(transport).toHaveBeenCalledTimes(2);
});
it("runs compression before the article budget check and rejects over-budget content without dropping images", async () => {
  const transport = vi.fn(async (url: string) => ({
    bytes: new TextEncoder().encode(
      `<title>Title</title><article><p>Original article long enough for saving.</p><img src="${data(100000)}"></article>`,
    ),
    type: "text/html",
    url,
  }));
  const compress = vi.fn(async () => data(10000, "webp"));
  const result = await captureOnDevice(
    "https://example.com",
    () => undefined,
    transport,
    compress,
  );
  expect(imageSize(result.images.image_0)).toBe(10000);
  expect(compress).toHaveBeenCalledOnce();
  const tooLarge = { image_0: data(IMAGE_BUDGET), image_1: data(4) };
  expect(localRecordSchema.shape.images.safeParse(tooLarge).success).toBe(
    false,
  );
});
