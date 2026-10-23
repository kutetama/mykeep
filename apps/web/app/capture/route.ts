import { NextRequest, NextResponse } from "next/server";
import { getServerAuthSession } from "@/server/auth";
import serverConfig from "@karakeep/shared/config";
import {
  extractSharedUrl,
  PENDING_CAPTURE_COOKIE,
} from "@karakeep/shared/discovery";

function redirect(path: string) {
  // A relative Location keeps the browser's origin. Next's internal request URL
  // can use the bind address (0.0.0.0), which is not a usable mobile destination.
  return new NextResponse(null, {
    status: 303,
    headers: {
      Location: path,
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}

async function receive(request: NextRequest, url: string | null) {
  const session = await getServerAuthSession();
  if (!url) {
    const response = redirect(
      session ? "/dashboard/discover?capture=invalid" : "/signin",
    );
    response.cookies.delete(PENDING_CAPTURE_COOKIE);
    return response;
  }
  if (!session) {
    if (encodeURIComponent(url).length > 3000)
      return new Response(
        "링크가 너무 깁니다. 먼저 로그인한 뒤 주소를 붙여 넣어 주세요.",
        { status: 413 },
      );
    const response = redirect("/signin");
    response.cookies.set(PENDING_CAPTURE_COOKIE, url, {
      httpOnly: true,
      sameSite: "lax",
      secure:
        serverConfig.publicUrl.startsWith("https://") ||
        new URL(request.url).protocol === "https:",
      path: "/",
      maxAge: 900,
    });
    return response;
  }
  const response = redirect(
    `/dashboard/discover?url=${encodeURIComponent(url)}`,
  );
  response.cookies.delete(PENDING_CAPTURE_COOKIE);
  return response;
}

export async function GET(request: NextRequest) {
  const value =
    request.nextUrl.searchParams.get("url") ??
    request.cookies.get(PENDING_CAPTURE_COOKIE)?.value;
  return receive(request, extractSharedUrl({ url: value }));
}

export async function POST(request: NextRequest) {
  const type = request.headers.get("content-type") ?? "";
  if (
    !type.startsWith("application/x-www-form-urlencoded") &&
    !type.startsWith("multipart/form-data")
  )
    return new Response("지원하지 않는 공유 형식입니다.", { status: 415 });
  const reader = request.body?.getReader();
  if (!reader) return receive(request, null);
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    size += chunk.value.byteLength;
    if (size > 32768) {
      await reader.cancel();
      return new Response("공유한 내용이 너무 큽니다. 링크만 보내 주세요.", {
        status: 413,
      });
    }
    chunks.push(chunk.value);
  }
  try {
    const parsed = new Request(request.url, {
      method: "POST",
      headers: { "Content-Type": type },
      body: Buffer.concat(chunks),
    });
    const form = await parsed.formData();
    const text = form.get("text");
    const url = form.get("url");
    // Shared titles and original prose never enter a bookmark, cookie or redirect.
    return receive(
      request,
      extractSharedUrl({
        url: typeof url === "string" ? url : null,
        text: typeof text === "string" ? text : null,
      }),
    );
  } catch {
    return receive(request, null);
  }
}
