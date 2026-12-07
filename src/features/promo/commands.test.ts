import { beforeEach, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import i18n from "../../i18n";
import { setDesignLlmSelection } from "../llm/commands";
import { proposePromo, savePromoImage } from "./commands";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("../../lib/desktop", () => ({ hasTauriRuntime: () => true }));
beforeEach(async () => {
  await i18n.changeLanguage("en");
});
const privateUrl = "https://example.invalid/test?key=sensitive";
it.each([
  [
    {
      kind: "Network",
      detail: { endpoint: privateUrl, reason: "Provider request timed out." },
    },
    /timed out.*try again/i,
  ],
  [
    {
      kind: "Network",
      detail: {
        endpoint: privateUrl,
        reason: "Could not connect to the provider.",
      },
    },
    /check.*network/i,
  ],
  [
    {
      kind: "Api",
      detail: { status: 401, endpoint: privateUrl, body_preview: "sensitive" },
    },
    /API key/i,
  ],
  [
    {
      kind: "Api",
      detail: { status: 429, endpoint: privateUrl, body_preview: "sensitive" },
    },
    /quota/i,
  ],
  [
    {
      kind: "Api",
      detail: { status: 502, endpoint: privateUrl, body_preview: "sensitive" },
    },
    /try again/i,
  ],
  [
    { kind: "Api", detail: { status: 200, body_preview: "sensitive" } },
    /response/i,
  ],
  [
    {
      kind: "Validation",
      detail: { message: "The provider returned invalid poster JSON" },
    },
    /response/i,
  ],
  [
    { kind: "Validation", detail: { message: "designLlmVision" } },
    /image input/i,
  ],
  [{ detail: { message: privateUrl } }, /check/i],
  [new Error(privateUrl), /check/i],
])(
  "turns a rejected proposal into a safe, actionable error",
  async (error, expected) => {
    vi.mocked(invoke).mockRejectedValueOnce(error);
    const failure = await proposePromo("model", "inspect", {}, [
      "view.png",
    ]).catch((e: unknown) => e);
    expect(failure).toBeInstanceOf(Error);
    expect((failure as Error).message).toMatch(expected as RegExp);
    expect((failure as Error).message).not.toMatch(
      /sensitive|example\.invalid|\[object Object\]/,
    );
  },
);

it("reports an image preparation failure before any provider call", async () => {
  vi.stubGlobal(
    "Image",
    class {
      decode() {
        return Promise.resolve();
      }
    },
  );
  try {
    vi.mocked(invoke).mockRejectedValueOnce({
      kind: "FileSystem",
      detail: { message: privateUrl },
    });
    await expect(
      savePromoImage("document", "data:image/png;base64,AA"),
    ).rejects.toThrow(/could not save image/i);
  } finally {
    vi.unstubAllGlobals();
  }
});


it("waits for the selected layout service to save before requesting a patch", async () => {
  let finish!: () => void;
  vi.mocked(invoke).mockClear()
    .mockReturnValueOnce(new Promise<void>(resolve => { finish = resolve; }))
    .mockResolvedValueOnce({ patch: {} });
  const saving = setDesignLlmSelection("layout", "fixture-writer");
  const generating = proposePromo("patch", "test", {});
  await Promise.resolve();
  expect(invoke).toHaveBeenCalledTimes(1);
  finish();
  await Promise.all([saving, generating]);
  expect(invoke).toHaveBeenLastCalledWith("propose_promo", expect.objectContaining({ kind: "patch" }));
});

it("sends transient model renders after managed reference paths without registering canvas assets", async () => {
  vi.mocked(invoke).mockClear().mockResolvedValueOnce({});
  await proposePromo("model", "inspect", {}, ["/source.png"], undefined, ["data:image/png;base64,raster"]);
  expect(invoke).toHaveBeenCalledExactlyOnceWith("propose_promo", {
    kind: "model", instruction: "inspect", context: {}, imagePaths: ["/source.png"],
    renderPngs: ["data:image/png;base64,raster"],
  });
});
