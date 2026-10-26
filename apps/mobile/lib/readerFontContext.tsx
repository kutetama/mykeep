import { createContext, useContext } from "react";

export const ReaderFontContext = createContext({ loaded: false, error: false });

export function useReaderFontStatus() {
  return useContext(ReaderFontContext);
}
