import { useCallback, useMemo, useState } from "react";
import type { GenerationResult } from "../../types";

/** Ordering and stacks belong to the current search, while paging keeps its server order. */
export function useGalleryArrangement(rows: GenerationResult[]) {
  const [order, setOrder] = useState<string[]>([]);
  const [groups, setGroups] = useState<string[][]>([]);
  const ordered = useMemo(() => {
    const pending = new Map(rows.map(row => [row.generation.id, row]));
    const sorted: GenerationResult[] = [];
    for (const id of order) {
      const row = pending.get(id);
      if (row) {
        sorted.push(row);
        pending.delete(id);
      }
    }
    return [...sorted, ...pending.values()];
  }, [order, rows]);
  const { visible, stacks } = useMemo(() => {
    const byId = new Map(ordered.map(row => [row.generation.id, row]));
    const stacks = new Map<string, GenerationResult[]>();
    const hidden = new Set<string>();
    for (const group of groups) {
      const members = group.map(id => byId.get(id)).filter((row): row is GenerationResult => row !== undefined);
      if (members.length < 2) continue;
      stacks.set(members[0].generation.id, members);
      for (const member of members.slice(1)) hidden.add(member.generation.id);
    }
    return { stacks, visible: ordered.filter(row => !hidden.has(row.generation.id)) };
  }, [groups, ordered]);

  function move(id: string, target: string) {
    const next = ordered.map(row => row.generation.id);
    const from = next.indexOf(id);
    const to = next.indexOf(target);
    if (from < 0 || to < 0 || from === to || stacks.has(id)) return;
    next.splice(from, 1);
    next.splice(to, 0, id);
    setOrder(next);
  }
  function group(selection: Set<string>) {
    const members = visible.map(row => row.generation.id).filter(id => selection.has(id) && !stacks.has(id));
    if (members.length < 2) return;
    setGroups(previous => [...previous, members]);
    return members[0];
  }
  function expand(id: string) {
    setGroups(previous => previous.filter(members => !members.includes(id)));
  }

  const reset = useCallback(() => {
    setOrder([]);
    setGroups([]);
  }, []);
  return { visible, stacks, move, group, reset, expand };
}
