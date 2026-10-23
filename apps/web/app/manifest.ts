import type { MetadataRoute } from "next";
import { PERSONAL_BRAND } from "@karakeep/shared/brand";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: PERSONAL_BRAND.name,
    short_name: PERSONAL_BRAND.name,
    id: "/",
    lang: "ko",
    description: "찾은 자료를 한국어로 읽고 메모와 함께 쌓는 개인 보관함",
    background_color: "#ffffff",
    theme_color: "#ffffff",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    share_target: {
      action: "/capture",
      method: "POST",
      enctype: "application/x-www-form-urlencoded",
      params: { title: "title", text: "text", url: "url" },
    },
    icons: [
      {
        src: "/icons/logo-16.png",
        sizes: "16x16",
        type: "image/png",
      },
      {
        src: "/icons/logo-48.png",
        sizes: "48x48",
        type: "image/png",
      },
      {
        src: "/icons/logo-128.png",
        sizes: "128x128",
        type: "image/png",
      },
      {
        src: "/icons/logo-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/logo-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
    ],
  };
}
