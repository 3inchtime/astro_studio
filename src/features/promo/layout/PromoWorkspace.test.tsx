import { useRef, useState } from "react";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "../../../i18n";
import { createCanvasDocumentContent } from "../../../lib/canvas/document";
import { createHistory, pushHistory, redoHistory, undoHistory } from "../../../lib/canvas/history";
import type { CanvasDocumentContent } from "../../../types";
import PromoWorkspace from "../PromoWorkspace";
import type { useCanvasDocumentSession } from "../../canvas/useCanvasDocumentSession";
import type { useCanvasGeneration } from "../../canvas/useCanvasGeneration";
import { proposePromo } from "../commands";

vi.mock("../commands", () => ({
  proposePromo: vi.fn(),
  pickPromoImage: vi.fn(),
  savePromoImage: vi.fn(),
}));
type Session = ReturnType<typeof useCanvasDocumentSession>;

function Harness() {
  const [history, setHistory] = useState(() => createHistory(createCanvasDocumentContent()));
  const ref = useRef(history.present);
  const [selection, setSelection] = useState<string[]>([]);
  const session = {
    content: history.present,
    history,
    historyPresentRef: ref,
    selectedDocumentId: "doc",
    documents: [{ id: "doc", name: "Campaign" }],
    selectedObjectIds: selection,
    setSelectedObjectIds: setSelection,
    isDocumentReady: () => true,
    updateContent: (next: CanvasDocumentContent) => {
      ref.current = next;
      setHistory((h) => pushHistory(h, next));
      return true;
    },
    handleUndo: () =>
      setHistory((h) => {
        const next = undoHistory(h);
        ref.current = next.present;
        return next;
      }),
    handleRedo: () =>
      setHistory((h) => {
        const next = redoHistory(h);
        ref.current = next.present;
        return next;
      }),
  } as unknown as Session;
  return (
    <PromoWorkspace
      session={session}
      generation={{} as ReturnType<typeof useCanvasGeneration>}
      onClose={() => {}}
    />
  );
}

beforeEach(async () => {
  vi.resetAllMocks();
  await i18n.changeLanguage("en");
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});
async function start() {
  fireEvent.change(screen.getByRole("textbox", { name: "Creative brief" }), {
    target: { value: "“Bench” Logo in 1080 × 1440" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Create layout" }));
  await screen.findByRole("button", { name: "Export PNG" });
}
describe("H5 poster editing", () => {
  it("updates a chosen text object, previews commands, locks it, and handles undo without trapping textarea history", async () => {
    render(<Harness />);
    await start();
    const date = document.querySelector<HTMLButtonElement>("[data-object-id=date]")!;
    fireEvent.click(date, { detail: 0 });
    const field = screen.getByRole("textbox", { name: "Text", exact: true });
    fireEvent.change(field, { target: { value: "October 18" } });
    fireEvent.keyDown(field, { key: "z", ctrlKey: true });
    expect(field).toHaveValue("October 18");
    fireEvent.change(screen.getByRole("textbox", { name: "Describe a change" }), {
      target: { value: "set text to October 20" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Preview change" }));
    await screen.findByRole("button", { name: "Apply change" });
    expect(field).toHaveValue("October 18");
    fireEvent.click(screen.getByRole("button", { name: "Apply change" }));
    expect(field).toHaveValue("October 20");
    fireEvent.keyDown(date, { key: "z", metaKey: true });
    expect(field).toHaveValue("October 18");
    fireEvent.keyDown(date, { key: "z", shiftKey: true, metaKey: true });
    expect(field).toHaveValue("October 20");
    fireEvent.click(screen.getByRole("button", { name: "Lock selection" }));
    expect(field).toBeDisabled();
    expect(proposePromo).not.toHaveBeenCalled();
  });
  it("rejects a provider patch when the targeted document changes during the proposal", async () => {
    let resolve!: (value: { patch: { text: string } }) => void;
    vi.mocked(proposePromo).mockImplementation(
      () =>
        new Promise((r) => {
          resolve = r;
        }),
    );
    render(<Harness />);
    await start();
    fireEvent.click(document.querySelector("[data-object-id=title]")!, { detail: 0 });
    const edit = screen.getByRole("textbox", { name: "Text", exact: true });
    fireEvent.change(screen.getByRole("textbox", { name: "Describe a change" }), {
      target: { value: "Make the name more formal" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Preview change" }));
    fireEvent.change(edit, { target: { value: "Client approved title" } });
    await act(async () => resolve({ patch: { text: "Late AI title" } }));
    expect(screen.getByRole("alert")).toHaveTextContent("document changed");
    expect(edit).toHaveValue("Client approved title");
    expect(screen.queryByRole("button", { name: "Apply change" })).toBeNull();
  });
  it("keeps the user's brief after invalid AI output and allows a local template retry", async () => {
    vi.mocked(proposePromo).mockResolvedValue({ width: 200, height: 320, objects: [] });
    render(<Harness />);
    const brief = screen.getByRole("textbox", { name: "Creative brief" });
    fireEvent.change(brief, { target: { value: "“Chair”" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Layout" }), {
      target: { value: "connected" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create layout" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("invalid objects");
    expect(brief).toHaveValue("“Chair”");
    fireEvent.change(screen.getByRole("combobox", { name: "Layout" }), { target: { value: "local" } });
    fireEvent.click(screen.getByRole("button", { name: "Create layout" }));
    expect(await screen.findByRole("button", { name: "Title · Chair" })).toBeInTheDocument();
    expect(
      within(screen.getByRole("complementary", { name: "Selection" })).getByRole("heading", {
        name: "Layout elements",
      }),
    ).toBeInTheDocument();
  });
});

it("inserts new copy, styles it and removes just the selected duplicate", async () => {
  render(<Harness />);
  await start();
  await act(async () =>
    fireEvent.change(screen.getByRole("combobox", { name: "Add element" }), {
      target: { value: "text" },
    }),
  );
  const edit = screen.getByRole("textbox", { name: "Text", exact: true });
  fireEvent.change(edit, { target: { value: "Limited edition" } });
  fireEvent.click(screen.getByText("Appearance", { selector: "summary" }));
  fireEvent.click(screen.getByRole("button", { name: "Bold", exact: true }));
  fireEvent.change(screen.getByRole("combobox", { name: "Text alignment" }), {
    target: { value: "right" },
  });
  fireEvent.change(screen.getByRole("combobox", { name: "Edit selection" }), {
    target: { value: "duplicate" },
  });
  expect(document.querySelectorAll(".promo-sheet [aria-label$='Limited edition']")).toHaveLength(2);
  fireEvent.change(screen.getByRole("combobox", { name: "Edit selection" }), {
    target: { value: "remove" },
  });
  expect(document.querySelectorAll(".promo-sheet [aria-label$='Limited edition']")).toHaveLength(1);
  fireEvent.click(screen.getByRole("button", { name: "Undo", exact: true }));
  expect(document.querySelectorAll(".promo-sheet [aria-label$='Limited edition']")).toHaveLength(2);
});
