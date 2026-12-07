import { execFileSync } from "node:child_process";
import { expect, it } from "vitest";

it("keeps local Superpowers plans and artifacts out of the Git index", () => {
  const indexed = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" }).split("\0");
  const localOnly = indexed.filter(path => path.split("/").slice(0, -1)
    .some(directory => directory === "superpowers" || directory === ".superpowers"));
  expect(localOnly).toEqual([]);
});
