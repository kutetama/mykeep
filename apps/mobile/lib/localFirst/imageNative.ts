import { Image } from "react-native";
import { File, Paths } from "expo-file-system";
import { randomUUID } from "expo-crypto";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { IMAGE_PRESETS, imageSize } from "./images";
import type { ImageMode } from "./images";

export async function optimizeImage(data: string, mode: ImageMode) {
  // GIF animation stays intact; small raster images need no extra conversion.
  if (
    mode === "original" ||
    data.startsWith("data:image/gif;") ||
    imageSize(data) < 64 * 1024
  )
    return data;
  const input = new File(Paths.cache, `mykeep-image-${randomUUID()}`);
  let output: File | undefined;
  let context: ReturnType<typeof ImageManipulator.manipulate> | undefined;
  let rendered:
    | Awaited<
        ReturnType<
          ReturnType<typeof ImageManipulator.manipulate>["renderAsync"]
        >
      >
    | undefined;
  try {
    input.create();
    input.write(data.slice(data.indexOf(",") + 1), { encoding: "base64" });
    const { width, height } = await Image.getSize(input.uri);
    if (
      !Number.isFinite(width) ||
      !Number.isFinite(height) ||
      width <= 0 ||
      height <= 0 ||
      width * height > 48_000_000
    )
      throw new Error(
        "이미지 해상도가 너무 큽니다. 원본 유지 모드로 다시 시도해 주세요.",
      );
    const preset = IMAGE_PRESETS[mode];
    const ratio = Math.min(1, preset.width / width, preset.height / height);
    context = ImageManipulator.manipulate(input.uri);
    if (ratio < 1)
      context.resize({
        width: Math.max(1, Math.round(width * ratio)),
        height: Math.max(1, Math.round(height * ratio)),
      });
    rendered = await context.renderAsync();
    const result = await rendered.saveAsync({
      format: SaveFormat.WEBP,
      compress: preset.quality,
      base64: true,
    });
    output = new File(result.uri);
    if (!result.base64)
      throw new Error("이미지를 압축하지 못했습니다. 다시 시도해 주세요.");
    const compressed = `data:image/webp;base64,${result.base64}`;
    return imageSize(compressed) < imageSize(data) ? compressed : data;
  } finally {
    rendered?.release();
    context?.release();
    if (output?.exists) output.delete();
    if (input.exists) input.delete();
  }
}
