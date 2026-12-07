import { MAX_THREE_PROGRAM_LENGTH } from "./threeProgramLimits";
import type { Group } from "three";
import { abortError } from "./modelAbort";
import { readProgramMeshes } from "./threeProgramMeshes";

export async function compileThreeProgram(code: string, signal?: AbortSignal): Promise<Group> {
  if (signal?.aborted) throw abortError();
  if (typeof code !== "string" || !code.trim() || code.length > MAX_THREE_PROGRAM_LENGTH) throw Error("Invalid program length");
  const worker = new Worker(new URL("./threeProgram.worker.ts", import.meta.url), { type: "module" });
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onAbort: (() => void) | undefined;
  try {
    const meshes = await new Promise<unknown>((resolve, reject) => {
      onAbort = () => reject(abortError());
      timer = setTimeout(() => reject(Error("Model worker time limit exceeded")), 15000);
      signal?.addEventListener("abort", onAbort, { once: true });
      worker.onerror = event => reject(Error(event.message || "Model worker failed"));
      worker.onmessage = event => {
        if (typeof event.data?.error === "string") reject(Error(event.data.error));
        else resolve(event.data?.meshes);
      };
      worker.postMessage(code);
    });
    if (signal?.aborted) throw abortError();
    return readProgramMeshes(meshes);
  } finally {
    clearTimeout(timer);
    if (onAbort) signal?.removeEventListener("abort", onAbort);
    worker.terminate();
  }
}
