import { MAX_THREE_PROGRAM_LENGTH } from "./threeProgramLimits";
import { newQuickJSWASMModuleFromVariant } from "quickjs-emscripten-core";
import { QuickJSFFI } from "@jitl/quickjs-singlefile-browser-release-sync/ffi";
import moduleLoader from "@jitl/quickjs-singlefile-browser-release-sync/emscripten-module";
import threeCore from "../../../../node_modules/three/build/three.core.js?raw";
import snapshot from "./threeProgramGuest.js?raw";
import type { QuickJSHandle, VmCallResult } from "quickjs-emscripten-core";

export async function evaluateThreeProgram(source: string, budgetMs = 5000): Promise<unknown> {
  if (typeof source !== "string" || source.length > MAX_THREE_PROGRAM_LENGTH) throw Error("Invalid program length");
  const engine = await newQuickJSWASMModuleFromVariant({
    type: "sync",
    importFFI: async () => QuickJSFFI,
    importModuleLoader: async () => moduleLoader,
  });
  const runtime = engine.newRuntime();
  runtime.setMemoryLimit(96 * 1024 * 1024);
  runtime.setMaxStackSize(512 * 1024);
  const deadline = Date.now() + budgetMs;
  runtime.setInterruptHandler(() => Date.now() >= deadline);
  runtime.setModuleLoader(name => {
    if (name === "three") return threeCore;
    throw Error("Module unavailable");
  });
  const vm = runtime.newContext();
  const handles: QuickJSHandle[] = [];
  function take(result: VmCallResult<QuickJSHandle>) {
    if (result.error) {
      const error = result.error;
      try {
        if (Date.now() >= deadline) throw Error("Model program time limit exceeded");
        const field = vm.getProp(error, "message");
        try {
          throw Error(vm.typeof(field) === "string" ? vm.getString(field).slice(0, 500) : "Model program failed");
        } finally { field.dispose(); }
      } finally { error.dispose(); }
    }
    handles.push(result.value);
    return result.value;
  }
  try {
    // Seed before Three initializes its constants and UUIDs, so reopening a revision
    // consumes the exact same random sequence. Models have no wall-clock input.
    take(vm.evalCode(`
      globalThis.Date = undefined;
      Math.random = (() => {
        let state = 0x9e3779b9;
        return () => {
          state ^= state << 13;
          state ^= state >>> 17;
          state ^= state << 5;
          return (state >>> 0) / 4294967296;
        };
      })();
    `, "environment.js", {type: "global"}));
    take(vm.evalCode('import * as api from "three"; globalThis.THREE = api;', "bootstrap.mjs", {type: "module"}));
    const serialize = take(vm.evalCode(snapshot, "snapshot.js", {type: "global"}));
    const factory = take(vm.evalCode("(function(THREE){\n" + source + "\n})", "model.js", {type: "global"}));
    const three = vm.getProp(vm.global, "THREE");
    handles.push(three);
    const model = take(vm.callFunction(factory, vm.undefined, three));
    const result = take(vm.callFunction(serialize, vm.undefined, model));
    if (vm.typeof(result) !== "string") throw Error("Invalid model output");
    const json = vm.getString(result);
    if (json.length > 16 * 1024 * 1024) throw Error("Geometry output too large");
    return JSON.parse(json);
  } finally {
    handles.reverse().forEach(handle => handle.dispose());
    vm.dispose();
    runtime.dispose();
  }
}
