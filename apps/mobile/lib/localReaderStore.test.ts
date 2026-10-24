// @vitest-environment jsdom
import { randomUUID } from "node:crypto";
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { nextRecord } from "./localFirst/model";
const mock = vi.hoisted(() => ({
  values: new Map<string, string>(),
  read: vi.fn(),
}));
vi.mock("expo-crypto", () => ({ randomUUID: () => randomUUID() }));
vi.mock("react-native-mmkv", () => ({
  createMMKV: ({ id }: { id: string }) => ({
    getString: (key: string) => {
      mock.read(key);
      return mock.values.get(`${id}/${key}`);
    },
    set: (key: string, value: string) => {
      mock.values.set(`${id}/${key}`, value);
    },
    remove: (key: string) => mock.values.delete(`${id}/${key}`),
  }),
}));
import {
  activateLocalAccount,
  createLocal,
  editLocal,
  deleteLocal,
  setLocalSetting,
  commitLocal,
  useLocalRecord,
} from "./localFirst/store";
beforeEach(() => {
  mock.values.clear();
  activateLocalAccount("a");
  mock.read.mockClear();
});
afterEach(cleanup);
it("keeps the selected revision stable and avoids reading any record data for unrelated setting changes", () => {
  const a = createLocal(null, "선택한 글", "clip");
  createLocal(null, "다른 글", "clip:other");
  const renderSpy = vi.fn();
  const { result, rerender } = renderHook(() => {
    renderSpy();
    return useLocalRecord("clip");
  });
  expect(result.current?.id).toBe(a.id);
  const selected = result.current;
  mock.read.mockClear();
  act(() => {
    for (let i = 0; i < 120; i++) setLocalSetting("driveLastSync", String(i));
  });
  expect(result.current).toBe(selected);
  expect(renderSpy).toHaveBeenCalledOnce();
  expect(
    mock.read.mock.calls.filter(([key]) => key.startsWith("record:")),
  ).toHaveLength(0);
  rerender();
  expect(result.current).toBe(selected);
  expect(
    mock.read.mock.calls.filter(([key]) => key.startsWith("record:")),
  ).toHaveLength(0);
  act(() => {
    createLocal(null, "별도 글", "new");
  });
  expect(result.current).toBe(selected);
});
it("updates changed revisions, requested conflict branches, fallback and deletion", () => {
  const original = createLocal(null, "초기", "clip");
  const view = renderHook(
    ({ revision }: { revision?: string }) => useLocalRecord("clip", revision),
    { initialProps: { revision: undefined as string | undefined } },
  );
  const a = nextRecord(original, { note: "수정 A" }, randomUUID());
  const b = nextRecord(original, { note: "수정 B" }, randomUUID());
  act(() => commitLocal([a, b]));
  view.rerender({ revision: b.revision });
  expect(view.result.current?.note).toBe("수정 B");
  view.rerender({ revision: "missing" });
  expect([a.revision, b.revision]).toContain(view.result.current?.revision);
  act(() => deleteLocal("clip"));
  expect(view.result.current).toBeUndefined();
});
it("does not retain a record or cached image attachment across Google account generations", () => {
  const a = createLocal(null, "A private", "clip");
  editLocal(a, { images: { image_0: "data:image/png;base64,iVBORw0KGgo=" } });
  const { result } = renderHook(() => useLocalRecord("clip"));
  expect(result.current?.images?.image_0).toBeTruthy();
  act(() => activateLocalAccount(null));
  expect(result.current).toBeUndefined();
  act(() => {
    activateLocalAccount("b");
    createLocal(null, "B private", "clip");
  });
  expect(result.current?.note).toBe("B private");
  expect(result.current?.images).toBeUndefined();
  act(() => activateLocalAccount("a"));
  expect(result.current?.note).toBe("A private");
  expect(result.current?.images?.image_0).toBeTruthy();
});
