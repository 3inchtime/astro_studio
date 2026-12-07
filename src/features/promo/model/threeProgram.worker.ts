import { evaluateThreeProgram } from "./threeProgramVm";

self.onmessage = async (event: MessageEvent<string>) => {
  try {
    self.postMessage({ meshes: await evaluateThreeProgram(event.data) });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : "Model program failed" });
  }
};
