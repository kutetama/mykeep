# Bundled Korean fonts

Downloaded unchanged from the publishers on 2026-10-26. These four static OTF files are included with the app, loaded locally through Expo Font 57.0.4, and never fetched from a CDN at runtime. Regular and emphasis faces are registered separately because the installed SDK's runtime font API accepts a name-to-file map rather than a multi-weight family definition.

| File | Role | Bytes | SHA-256 |
| --- | --- | ---: | --- |
| Pretendard-Regular.otf | UI and optional reader body | 1,574,352 | `3ffbacde6ab8411f1d2db54bb9b1f0b3ee2a738932033722cf0388c06aed1c93` |
| Pretendard-SemiBold.otf | UI labels/headings and reader emphasis | 1,583,704 | `c89bc43027dc7cde5726e96223376f8eec09302b2fc1f8147fd5b57cfc376118` |
| MaruBuri-Regular.otf | Optional reader body | 642,936 | `79451e27328ba230b6b39ab41ac039390fce3de41be2a3f745d5eb8b24f35b90` |
| MaruBuri-Bold.otf | Reader emphasis | 688,436 | `8226dcc1e975ba48d8b34cc97417e26712a5a5c3d25a8b18844d72c046d6f85b` |

Total font payload: 4,489,428 bytes (4.28 MiB) before APK compression. All four cmap tables cover 11,172 modern Hangul syllables and the 95 printable ASCII characters. Unsupported glyphs use the platform's fallback. Exact rendering, font loading speed, and APK size remain native checks for the next user-requested build.

## Pretendard

- [Official project and license](https://github.com/orioncactus/pretendard)
- Pinned release: [v1.3.9](https://github.com/orioncactus/pretendard/releases/tag/v1.3.9), internal font version 1.309.
- [Regular original](https://raw.githubusercontent.com/orioncactus/pretendard/v1.3.9/packages/pretendard/dist/public/static/Pretendard-Regular.otf)
- [SemiBold original](https://raw.githubusercontent.com/orioncactus/pretendard/v1.3.9/packages/pretendard/dist/public/static/Pretendard-SemiBold.otf)
- [Original OFL](https://raw.githubusercontent.com/orioncactus/pretendard/v1.3.9/LICENSE), saved unchanged as `Pretendard-OFL.txt`.

## Maru Buri

- [Official Naver font page](https://hangeul.naver.com/font)
- [Official download](https://hangeul.naver.com/hangeul_static/webfont/zips/maruburi.zip), nested `MaruBuriOTF.zip`. Regular/Bold are internal version 1.000; bytes are unchanged.
- [Official license](https://help.naver.com/service/11029/contents/18088?lang=ko&osType=PC). Its full copyright and bilingual license text are saved as `MaruBuri-OFL.txt`.

Both fonts use SIL Open Font License 1.1. The app's reading settings expose full copyright/license notices offline via `lib/fontLicenses.ts`. Asset aliases do not alter the fonts or their names. Existing system, serif, and monospace preferences retain their behavior. Font loading never blocks app startup: system fonts remain visible on delay or failure, and the reading settings explain a loading failure.
