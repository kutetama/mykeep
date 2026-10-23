import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dehydrate, QueryClient } from "@tanstack/react-query";
import {
  clearPersistedCache,
  dehydrateOptions,
  queryPersister,
} from "./offlineCache";
vi.mock("react-native", () => ({
  AppState: { addEventListener: vi.fn(() => ({ remove: vi.fn() })) },
}));
vi.mock("expo-network", () => ({
  addNetworkStateListener: vi.fn(),
  getNetworkStateAsync: vi.fn(),
}));
vi.mock("react-native-mmkv", async () => {
  const { createFakeMMKV } = await import("./testing/fakeMmkv");
  return { createMMKV: createFakeMMKV };
});
beforeEach(() => {
  vi.useFakeTimers();
  clearPersistedCache();
});
afterEach(() => {
  clearPersistedCache();
  vi.useRealTimers();
});
describe("revocable group data stays out of the offline query cache", () => {
  it("excludes group and research data while retaining private lightweight queries", () => {
    const client = new QueryClient();
    for (const path of [
      ["groups", "article"],
      ["research", "sources"],
      ["lists", "list"],
    ])
      client.setQueryData([path], { text: "test" });
    const result = dehydrate(client, dehydrateOptions);
    expect(result.queries.map((q) => q.queryKey)).toEqual([
      [["lists", "list"]],
    ]);
    client.clear();
  });
  it("removes legacy persisted group data during cold-start restore", async () => {
    const client = new QueryClient();
    client.setQueryData([["groups", "article"]], {
      text: "previously accessible",
    });
    client.setQueryData([["lists", "list"]], []);
    await queryPersister.persistClient({
      timestamp: Date.now(),
      buster: "test",
      clientState: dehydrate(client),
    });
    await vi.advanceTimersByTimeAsync(5001);
    const restored = await queryPersister.restoreClient();
    expect(restored?.clientState.queries.map((q) => q.queryKey)).toEqual([
      [["lists", "list"]],
    ]);
    client.clear();
  });
});
