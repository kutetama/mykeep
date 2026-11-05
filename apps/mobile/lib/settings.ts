import { useEffect } from "react";
import * as SecureStore from "./secureStorage";
import { z } from "zod";
import { BRAND } from "./brand";
import { create } from "zustand";

import { READER_FONT_IDS } from "./readerFonts";
import { PALETTE_IDS } from "@/theme/palettes";

const SETTING_NAME = "settings";

const zToolbarActionId = z.enum([
  "lists",
  "tags",
  "info",
  "favourite",
  "archive",
  "browser",
  "share",
  "delete",
]);

export type ToolbarActionId = z.infer<typeof zToolbarActionId>;

export const DEFAULT_TOOLBAR_ACTIONS: ToolbarActionId[] = [
  "lists",
  "tags",
  "info",
  "favourite",
  "share",
  "browser",
];

export const DEFAULT_OVERFLOW_ACTIONS: ToolbarActionId[] = [
  "archive",
  "delete",
];

const zSettingsSchema = z.object({
  apiKey: z.string().optional(),
  apiKeyId: z.string().optional(),
  address: z.string().optional().default(BRAND.defaultServer),
  imageQuality: z.number().optional().default(0.2),
  captureImageMode: z
    .enum(["balanced", "clear", "original"])
    .default("balanced"),
  theme: z.enum(["light", "dark", "system"]).optional().default("system"),
  colorPalette: z.enum(PALETTE_IDS).catch("teal"),
  defaultBookmarkView: z
    .enum(["reader", "browser", "externalBrowser"])
    .optional()
    .default("reader"),
  bookmarkLayout: z.enum(["card", "list"]).optional().default("list"),
  bookmarkSortOrder: z.enum(["asc", "desc"]).optional().default("desc"),
  showNotes: z.boolean().optional().default(false),
  keepScreenOnWhileReading: z.boolean().optional().default(false),
  customHeaders: z.record(z.string(), z.string()).optional().default({}),
  // Reader settings (local device overrides)
  readerFontSize: z.number().int().min(12).max(24).optional(),
  readerLineHeight: z.number().min(1.2).max(2.5).optional(),
  readerFontFamily: z.enum(READER_FONT_IDS).optional(),
  // Toolbar customization
  toolbarActions: z
    .array(zToolbarActionId)
    .optional()
    .default(DEFAULT_TOOLBAR_ACTIONS),
  overflowActions: z
    .array(zToolbarActionId)
    .optional()
    .default(DEFAULT_OVERFLOW_ACTIONS),
});

export type Settings = z.infer<typeof zSettingsSchema>;

interface AppSettingsState {
  settings: { isLoading: boolean; settings: Settings };
  setSettings: (settings: Settings) => Promise<void>;
  load: () => Promise<void>;
}

const useSettings = create<AppSettingsState>((set, get) => ({
  settings: {
    isLoading: true,
    settings: {
      address: BRAND.defaultServer,
      imageQuality: 0.2,
      captureImageMode: "balanced",
      theme: "system",
      colorPalette: "teal",
      defaultBookmarkView: "reader",
      bookmarkLayout: "list",
      bookmarkSortOrder: "desc",
      showNotes: false,
      keepScreenOnWhileReading: false,
      customHeaders: {},
      toolbarActions: DEFAULT_TOOLBAR_ACTIONS,
      overflowActions: DEFAULT_OVERFLOW_ACTIONS,
    },
  },
  setSettings: async (settings) => {
    await SecureStore.setItemAsync(SETTING_NAME, JSON.stringify(settings));
    set((_state) => ({ settings: { isLoading: false, settings } }));
  },
  load: async () => {
    if (!get().settings.isLoading) {
      return;
    }
    const strVal = await SecureStore.getItemAsync(SETTING_NAME);
    if (!strVal) {
      set((state) => ({
        settings: { isLoading: false, settings: state.settings.settings },
      }));
      return;
    }
    let raw;
    try {
      raw = JSON.parse(strVal);
    } catch {
      raw = null;
    }
    const parsed = zSettingsSchema.safeParse(raw);
    if (!parsed.success) {
      // Wipe the state if invalid
      set((state) => ({
        settings: { isLoading: false, settings: state.settings.settings },
      }));
      return;
    }

    // Ensure any new action IDs (added in future updates) appear in overflow
    const knownIds = new Set([
      ...parsed.data.toolbarActions,
      ...parsed.data.overflowActions,
    ]);
    const missing = zToolbarActionId.options.filter((id) => !knownIds.has(id));
    if (missing.length > 0) {
      parsed.data.overflowActions = [
        ...parsed.data.overflowActions,
        ...missing,
      ];
    }

    set((_state) => ({
      settings: { isLoading: false, settings: parsed.data },
    }));
  },
}));

export default function useAppSettings() {
  const { settings, setSettings, load } = useSettings();

  useEffect(() => {
    if (settings.isLoading) {
      load();
    }
  }, [load, settings.isLoading]);

  return { ...settings, setSettings, load };
}

export { useSettings };
