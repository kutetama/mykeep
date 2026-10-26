import type { ReactNode } from "react";
import { useFonts } from "expo-font";
import { ReaderFontContext } from "@/lib/readerFontContext";
import { BUNDLED_FONT_FAMILIES } from "@/lib/readerFonts";
import pretendardRegular from "@/assets/fonts/Pretendard-Regular.otf";
import pretendardSemiBold from "@/assets/fonts/Pretendard-SemiBold.otf";
import maruBuriRegular from "@/assets/fonts/MaruBuri-Regular.otf";
import maruBuriBold from "@/assets/fonts/MaruBuri-Bold.otf";

const bundledFonts = {
  [BUNDLED_FONT_FAMILIES.pretendard]: pretendardRegular,
  [BUNDLED_FONT_FAMILIES.pretendardBold]: pretendardSemiBold,
  [BUNDLED_FONT_FAMILIES.maruBuri]: maruBuriRegular,
  [BUNDLED_FONT_FAMILIES.maruBuriBold]: maruBuriBold,
};

export default function ReaderFontProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [loaded, error] = useFonts(bundledFonts);
  // Text is always visible. A damaged font asset cannot prevent login or reading.
  return (
    <ReaderFontContext.Provider value={{ loaded, error: !!error }}>
      {children}
    </ReaderFontContext.Provider>
  );
}
