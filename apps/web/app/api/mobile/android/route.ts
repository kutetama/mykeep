import { readFile, stat } from "node:fs/promises";
import { resolve } from "node:path";
import { getServerAuthSession } from "@/server/auth";
import serverConfig from "@karakeep/shared/config";

export const dynamic = "force-dynamic";
export async function GET() {
  if (!(await getServerAuthSession()))
    return new Response("로그인이 필요합니다.", { status: 401 });
  // The build script publishes a single fixed file beside the local data folder.
  const apkPath = resolve(
    serverConfig.dataDir,
    "../releases/mykeep-android.apk",
  );
  try {
    const info = await stat(apkPath);
    if (!info.isFile() || info.size > 200 * 1024 * 1024)
      throw new Error("APK unavailable");
    return new Response(await readFile(apkPath), {
      headers: {
        "Content-Type": "application/vnd.android.package-archive",
        "Content-Disposition": 'attachment; filename="mykeep-android.apk"',
        "Content-Length": String(info.size),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new Response(
      "Android 앱을 준비 중입니다. 잠시 후 다시 시도해 주세요.",
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
