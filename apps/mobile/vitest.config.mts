/// <reference types="vitest" />

import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

// Storage/transport and React behavior tests use mocked native adapters. They
// do not verify Android rendering or OS lifecycle behavior.
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./", import.meta.url)) } },
  oxc: { jsx: { runtime: "automatic" } },
  test: {
    include: ["lib/**/*.test.ts"],
  },
});
