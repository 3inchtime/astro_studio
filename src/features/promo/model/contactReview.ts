import type { ContactCheck } from "./vehicleContacts";

/** A positive value is the amount outside the permitted range, in oriented model units. */
export function excess(check: ContactCheck) {
  const distance =
    check.kind === "ground-clearance"
      ? -check.deviation
      : Math.abs(check.deviation);
  return Math.max(0, distance - check.tolerance);
}

export function failedContacts(checks: ContactCheck[]) {
  return checks
    .filter((check) => excess(check) > 0)
    .sort(
      (a, b) =>
        excess(b) / b.tolerance - excess(a) / a.tolerance ||
        a.id.localeCompare(b.id),
    );
}

/** Give different interfaces a panel before spending remaining panels on symmetric parts. */
export function contactPanels(failures: ContactCheck[]) {
  const classes = new Set<string>();
  const representatives = failures.filter((check) => {
    const group =
      check.kind === "attachment"
        ? check.kind + "-" + (check.targetPartId ?? "")
        : check.kind;
    if (classes.has(group)) return false;
    classes.add(group);
    return true;
  });
  return [...new Set([...representatives, ...failures])].slice(0, 4);
}

export function contactReport(
  checks: ContactCheck[],
  panels: ContactCheck[],
  unit: string,
) {
  const failures = failedContacts(checks);
  // Bound serialized context independently of how many meshes the guard actually evaluates.
  const selected = [
    ...new Set([
      ...failures.slice(0, 20),
      ...panels
        .map((p) => checks.find((c) => c.id === p.id))
        .filter((p): p is ContactCheck => !!p),
    ]),
  ];
  return {
    unit,
    checked: checks.length,
    outOfTolerance: failures.length,
    panels: panels.map((check) => check.id),
    checks: selected,
    convention:
      "Signed heights are relative to the fixed initial tire support plane. Tires target zero; other geometry may lie above it. Attachment distances are nonnegative mesh gaps. A suggestedPosition is an absolute position in the part parent's coordinates.",
  };
}

export function contactChange(before: ContactCheck[], after: ContactCheck[]) {
  const previous = new Map(before.map((c) => [c.id, c]));
  const next = new Map(after.map((c) => [c.id, c]));
  const regressions: ContactCheck[] = [];
  let improved = false;
  for (const check of after) {
    const old = previous.get(check.id);
    const prior = old ? excess(old) : 0;
    const current = excess(check);
    // A new failure always counts. Within an existing failure ignore numerical jitter.
    const noise = check.tolerance * 0.02;
    if (current > 0 && (prior === 0 || current > prior + noise))
      regressions.push(check);
    if (prior > 0 && (current === 0 || current < prior - noise))
      improved = true;
  }
  for (const check of before) {
    if (next.has(check.id)) continue;
    // Clearance results are sparse; an omitted protrusion is now above the plane.
    if (check.kind === "ground-clearance") {
      if (excess(check) > 0) improved = true;
    } else regressions.push(check);
  }
  return { improved: improved && regressions.length === 0, regressions };
}
