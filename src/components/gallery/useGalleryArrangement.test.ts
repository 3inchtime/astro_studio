import { act, renderHook } from "@testing-library/react";
import { expect, it } from "vitest";
import { useGalleryArrangement } from "./useGalleryArrangement";
import type { GenerationResult } from "../../types";

const records = (ids: string[]) => ids.map(id => ({ generation: { id } }) as GenerationResult);
const ids = (rows: GenerationResult[]) => rows.map(row => row.generation.id);

it("moves visible records, retains appended rows, and expands a group in display order", () => {
  const { result, rerender } = renderHook(({ rows }) => useGalleryArrangement(rows), {
    initialProps: { rows: records(["a", "b", "c"]) },
  });
  act(() => result.current.move("c", "a"));
  expect(ids(result.current.visible)).toEqual(["c", "a", "b"]);
  act(() => result.current.group(new Set(["b", "c"])));
  expect(ids(result.current.visible)).toEqual(["c", "a"]);
  expect(ids(result.current.stacks.get("c")!)).toEqual(["c", "b"]);
  rerender({ rows: records(["a", "b", "c", "d"]) });
  expect(ids(result.current.visible)).toEqual(["c", "a", "d"]);
  act(() => result.current.expand("c"));
  expect(ids(result.current.visible)).toEqual(["c", "a", "b", "d"]);
});

it("reconciles missing members and drops single-member groups", () => {
  const { result, rerender } = renderHook(({ rows }) => useGalleryArrangement(rows), {
    initialProps: { rows: records(["a", "b", "c"]) },
  });
  act(() => result.current.group(new Set(["a", "b", "c"])));
  rerender({ rows: records(["b", "c"]) });
  expect(ids(result.current.stacks.get("b")!)).toEqual(["b", "c"]);
  rerender({ rows: records(["c"]) });
  expect(result.current.stacks.size).toBe(0);
  expect(ids(result.current.visible)).toEqual(["c"]);
});
