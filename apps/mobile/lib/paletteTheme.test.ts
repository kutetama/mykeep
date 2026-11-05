// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getPalette, PALETTE_IDS } from "@/theme/palettes";

const mock = vi.hoisted(() => ({
  mode: "light" as "light" | "dark",
  setMode: vi.fn(),
  save: vi.fn(),
}));
vi.mock("react-native", () => ({ Platform: { OS: "android" } }));
vi.mock("expo-navigation-bar", () => ({
  NavigationBar: { setStyle: vi.fn() },
}));
vi.mock("nativewind", () => ({
  useColorScheme: () => ({
    colorScheme: mock.mode,
    setColorScheme: mock.setMode,
  }),
}));
vi.mock("./secureStorage", () => ({
  getItemAsync: async () => null,
  setItemAsync: mock.save,
}));
import { useColorScheme } from "./useColorScheme";
import { useSettings } from "./settings";

const defaults = useSettings.getState().settings.settings;
beforeEach(() => {
  mock.mode = "light";
  mock.save.mockReset().mockResolvedValue(undefined);
  useSettings.setState({
    settings: { isLoading: false, settings: { ...defaults } },
  });
});
afterEach(cleanup);

it("updates native reader colors as the palette or OS brightness changes without remounting", async () => {
  const { result, rerender } = renderHook(useColorScheme);
  for (const colorPalette of PALETTE_IDS) {
    await act(() =>
      useSettings.getState().setSettings({ ...defaults, colorPalette }),
    );
    for (const mode of ["light", "dark"] as const) {
      mock.mode = mode;
      rerender();
      expect(result.current.colors).toBe(getPalette(colorPalette)[mode]);
      expect(result.current.darkColors).toBe(getPalette(colorPalette).dark);
      expect(result.current.isDarkColorScheme).toBe(mode === "dark");
    }
  }
});

it("keeps the current palette when writing device settings fails", async () => {
  const { result } = renderHook(useColorScheme);
  mock.save.mockRejectedValueOnce(new Error("storage unavailable"));
  await act(async () => {
    await expect(
      useSettings.getState().setSettings({ ...defaults, colorPalette: "plum" }),
    ).rejects.toThrow("storage unavailable");
  });
  await waitFor(() =>
    expect(result.current.colors).toBe(getPalette("teal").light),
  );
});
