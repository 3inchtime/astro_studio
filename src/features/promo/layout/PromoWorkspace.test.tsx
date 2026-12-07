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
import { exportDesign } from "./exportSeries";

vi.mock("./exportSeries", () => ({ exportDesign: vi.fn() }));

vi.mock("../commands", () => ({
  proposePromo: vi.fn(),
  pickPromoImage: vi.fn(),
  savePromoImage: vi.fn(),
}));
type Session = ReturnType<typeof useCanvasDocumentSession>;

function Harness({ ready = true }: { ready?: boolean }) {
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
    isDocumentReady: () => ready,
    saveStatusLabel: "Saved",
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
  fireEvent.click(screen.getByLabelText("Appearance", { selector: "summary" }));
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

async function previewDate() {
  fireEvent.click(document.querySelector("[data-object-id=date]")!, { detail: 0 });
  fireEvent.change(screen.getByRole("textbox", { name: "Text", exact: true }), {
    target: { value: "December 18" },
  });
  fireEvent.change(screen.getByRole("textbox", { name: "Describe a change" }), {
    target: { value: "set text to December 25" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Preview change" }));
  await screen.findByRole("button", { name: "Apply change" });
}

it.each([false, true])(
  "exports the chosen date and applies the preview only on request (series=%s)",
  async (series) => {
    vi.mocked(exportDesign).mockResolvedValue(true);
    render(<Harness />);
    await start();
    if (series) fireEvent.click(screen.getByRole("button", { name: "Duplicate view" }));
    await previewDate();
    expect(screen.getByText("Unapplied preview")).toBeVisible();
    const openExport = () =>
      fireEvent.click(screen.getByRole("button", { name: series ? "Export all views (ZIP)" : "Export PNG" }));
    for (const apply of [false, true]) {
      openExport();
      const dialog = screen.getByRole("dialog");
      await act(async () =>
        fireEvent.click(
          within(dialog).getByRole("button", {
            name: apply ? "Apply change and export" : "Export confirmed version",
          }),
        ),
      );
      const [snapshot, title, allViews] = vi.mocked(exportDesign).mock.lastCall!;
      expect(title).toBe("Campaign");
      expect(allViews).toBe(series);
      const date = snapshot.layers.flatMap((layer) => layer.objects).find((o) => o.id === "date");
      const expected = apply ? "December 25" : "December 18";
      expect(date).toMatchObject({ text: expected });
      expect(screen.getByRole("textbox", { name: "Text", exact: true })).toHaveValue(expected);
      expect(!!screen.queryByRole("button", { name: "Apply change" })).toBe(!apply);
    }
  },
);

it("rejects a pending export choice after the document becomes unavailable", async () => {
  const { rerender } = render(<Harness />);
  await start();
  await previewDate();
  fireEvent.click(screen.getByRole("button", { name: "Export PNG" }));
  rerender(<Harness ready={false} />);
  fireEvent.click(
    within(screen.getByRole("dialog")).getByRole("button", { name: "Apply change and export" }),
  );
  expect(await screen.findByRole("alert")).toHaveTextContent("document changed");
  expect(exportDesign).not.toHaveBeenCalled();
});

it("focuses the created layout and toggles between fitted and actual pixel size", async () => {
  render(<Harness />);
  await start();
  expect(document.querySelector(".promo-artboard")).toHaveFocus();
  expect(screen.getByText("Layout created")).toBeVisible();
  const fit = screen.getByRole("button", { name: "Fit to window" });
  const actual = screen.getByRole("button", { name: "100%" });
  expect(fit).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(actual);
  expect(document.querySelector(".promo-sheet-wrap")).toHaveStyle({ width: "1080px", height: "1440px" });
  fireEvent.click(fit);
  expect(actual).toHaveAttribute("aria-pressed", "false");
  expect(document.querySelector(".promo-sheet-wrap")).not.toHaveStyle({ width: "1080px" });
});

it("nudges the selected object and leaves input, locked and pending-preview arrow keys alone", async () => {
  render(<Harness />);
  await start();
  const title = document.querySelector<HTMLButtonElement>("[data-object-id=title]")!;
  fireEvent.click(title, { detail: 0 });
  const x = () => Number((screen.getByRole("spinbutton", { name: "X" }) as HTMLInputElement).value);
  const before = x();
  fireEvent.keyDown(title, { key: "ArrowRight" });
  expect(x()).toBe(before + 1);
  fireEvent.keyDown(screen.getByRole("textbox", { name: "Text", exact: true }), { key: "ArrowRight" });
  fireEvent.keyDown(title, { key: "ArrowRight", metaKey: true });
  fireEvent.click(screen.getByRole("button", { name: "Lock selection" }));
  fireEvent.keyDown(title, { key: "ArrowRight" });
  expect(x()).toBe(before + 1);
  fireEvent.click(screen.getByRole("button", { name: "Unlock selection" }));
  await previewDate();
  const dateX = x();
  fireEvent.keyDown(document.querySelector("[data-object-id=date]")!, { key: "ArrowLeft" });
  expect(x()).toBe(dateX);
  expect(screen.getByRole("button", { name: "Apply change" })).toBeVisible();
});

it("retains an invalid field on blur and clears its range feedback after correction", async () => {
  render(<Harness />);
  await start();
  const width = screen.getByRole("spinbutton", { name: "Width" });
  fireEvent.change(width, { target: { value: "-1" } });
  fireEvent.blur(width);
  expect(width).toHaveValue(-1);
  expect(width).toHaveAttribute("aria-invalid", "true");
  expect(width).toHaveAccessibleDescription(/1.*8192/);
  expect(screen.queryByText("Saved")).not.toBeInTheDocument();
  fireEvent.change(width, { target: { value: "640" } });
  fireEvent.blur(width);
  expect(screen.getByRole("spinbutton", { name: "Width" })).toHaveValue(640);
  expect(screen.getByText("Saved")).toBeInTheDocument();
});

it("returns pointer selection focus from a field to the chosen poster object, list item or group", async () => {
  render(<Harness />);
  await start();
  const object = document.querySelector<HTMLButtonElement>("[data-object-id=title]")!;
  const listItem = within(document.querySelector<HTMLElement>(".promo-object-list")!).getByRole("button", { name: /Title/ });
  const group = document.querySelector<HTMLButtonElement>(".promo-groups button")!;
  for (const target of [object, listItem, group]) {
    screen.getByRole("spinbutton", { name: "X" }).focus();
    // WebKit preserves the old text-field focus when a button receives a pointer click.
    fireEvent.pointerDown(target, { button: 0 });
    fireEvent.click(target, { detail: 1 });
    expect(target).toHaveFocus();
    const x = () => Number((screen.getByRole("spinbutton", { name: "X" }) as HTMLInputElement).value);
    const before = x();
    fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });
    expect(x()).toBe(before + 1);
  }
});

it("explains the local template beside its method picker", () => {
  render(<Harness />);
  const method = screen.getByRole("combobox", { name: "Layout" });
  expect(method).toHaveAccessibleDescription(i18n.t("promoLayout.templateHint"));
  fireEvent.change(method, { target: { value: "connected" } });
  expect(method).not.toHaveAccessibleDescription(i18n.t("promoLayout.templateHint"));
});

it("reopens a collapsed inspector when editing text on the artboard", async () => {
  render(<Harness />);
  await start();
  const toggle = screen.getByRole("button", { name: "Selection", exact: true });
  fireEvent.click(toggle);
  expect(screen.queryByRole("complementary", { name: "Selection" })).toBeNull();
  fireEvent.doubleClick(document.querySelector<HTMLButtonElement>("[data-object-id=title]")!);
  expect(toggle).toHaveAttribute("aria-expanded", "true");
  expect(await screen.findByRole("textbox", { name: "Text", exact: true })).toHaveValue("Bench");
});

it("offers an imported model without exposing the AI reconstruction workflow", () => {
  render(<Harness />);
  expect(screen.getByRole("button", { name: "3D models" })).toBeEnabled();
  expect(screen.queryByRole("button", { name: "Reference views or sketches" })).toBeNull();
});
