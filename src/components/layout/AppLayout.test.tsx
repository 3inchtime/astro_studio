import "../../i18n";
import { useEffect } from "react";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AppLayout, { useLayoutContext } from "./AppLayout";
import { ROUTES, ROUTE_PATHS } from "../../app/routes/contracts";

const checkForUpdate = vi.fn();
const isUpdateSupported = vi.fn();

const setNativeTheme = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));

vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => ({ setTheme: setNativeTheme }),
}));

vi.mock("react-i18next", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-i18next")>();
  return {
    ...actual,
    useTranslation: () => ({
      t: (key: string, options?: { name?: string }) =>
        key === "theme.switchTo" ? `Switch to ${options?.name}` :
        ({
          "nav.generate": "Generate",
          "nav.extract": "Image Prompt Extract",
          "nav.canvas": "Canvas",
          "nav.projects": "Projects",
          "nav.gallery": "Gallery",
          "nav.favorites": "Favorites",
          "nav.settings": "Settings",
          "update.title": "App Update",
          "update.available": "New version available",
          "update.close": "Close",
          "update.later": "Remind Later",
          "update.download": "Download Update",
        })[key] ?? key,
    }),
  };
});

vi.mock("../../lib/api", () => ({
  checkForUpdate: () => checkForUpdate(),
  isUpdateSupported: () => isUpdateSupported(),
  createConversation: vi.fn(),
  getProjects: async () => [{ id: "a", name: "Poster" }, { id: "b", name: "Album" }],
  installUpdate: vi.fn(),
  relaunchApp: vi.fn(),
}));

vi.mock("../sidebar/ConversationList", () => ({
  default: ({
    activeProjectId,
    activeConversationId,
    onClearActiveConversation,
  }: {
    activeProjectId: string | null;
    activeConversationId: string | null;
    onClearActiveConversation: () => void;
  }) => (
    <div data-testid="conversation-sidebar">
      <span data-testid="conversation-active-project">{activeProjectId ?? "none"}</span>
      <span data-testid="conversation-active-conversation">{activeConversationId ?? "none"}</span>
      <button type="button" onClick={onClearActiveConversation}>
        clear active conversation
      </button>
    </div>
  ),
}));

vi.mock("../projects/ProjectsSidebar", () => ({
  default: () => <div data-testid="projects-sidebar" />,
}));

function ProjectChatFixture() {
  const { setActiveProjectId, setActiveConversationId } = useLayoutContext();

  useEffect(() => {
    setActiveProjectId("project-1");
    setActiveConversationId("project-conversation-1");
  }, [setActiveConversationId, setActiveProjectId]);

  return <Link to={ROUTES.generate}>global conversations</Link>;
}

function CheckUpdateFixture() {
  const { checkForUpdates, updateSupported } = useLayoutContext();

  return (
    <button
      type="button"
      disabled={!updateSupported}
      onClick={() => void checkForUpdates({ silent: false })}
    >
      check updates
    </button>
  );
}

describe("AppLayout", () => {
  it("expands the desktop conversation sidebar by default", () => {
    localStorage.clear();
    const { container } = render(<MemoryRouter initialEntries={[ROUTES.generate]}><AppLayout /></MemoryRouter>);
    expect(container.querySelector("#workspace-sidebar")).toHaveAttribute("data-collapsed", "false");
  });

  beforeEach(() => {
    setNativeTheme.mockClear();
    checkForUpdate.mockReset();
    checkForUpdate.mockResolvedValue(null);
    isUpdateSupported.mockReset();
    isUpdateSupported.mockImplementation(() => new Promise(() => {}));
    vi.useRealTimers();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("switches between day and night directly from the rail", () => {
    localStorage.clear();

    const { container } = render(
      <MemoryRouter initialEntries={[ROUTES.generate]}>
        <Routes>
          <Route element={<AppLayout />}>
            <Route path={ROUTES.generate} element={<div>generate</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(container.querySelector(".studio-app-shell")).toBeInTheDocument();
    expect(container.querySelector(".studio-nav-rail")).toBeInTheDocument();

    const toggle = screen.getByRole("button", { name: "Switch to Night mode" });
    fireEvent.click(toggle);
    expect(toggle).toHaveAccessibleName("Switch to Day mode");
    expect(document.documentElement).toHaveAttribute("data-scheme", "dark");
    expect(document.documentElement).toHaveClass("dark");
    expect(localStorage.getItem("astro-theme")).toBe("pure-black");

    fireEvent.click(toggle);
    expect(toggle).toHaveAccessibleName("Switch to Night mode");
    expect(document.documentElement).toHaveAttribute("data-scheme", "light");
    expect(document.documentElement).not.toHaveClass("dark");
    expect(localStorage.getItem("astro-theme")).toBe("pure-light");
    expect(setNativeTheme).not.toHaveBeenCalled();
  });

  it("applies the persisted appearance to the native window on startup, changes and reload", () => {
    vi.stubGlobal("__TAURI_INTERNALS__", { invoke: vi.fn() });
    localStorage.setItem("astro-theme", "pure-black");
    const app = (
      <MemoryRouter initialEntries={[ROUTES.generate]}>
        <Routes>
          <Route element={<AppLayout />}>
            <Route path={ROUTES.generate} element={<div>generate</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    const { unmount } = render(app);
    expect(setNativeTheme).toHaveBeenCalledExactlyOnceWith("dark");
    fireEvent.click(screen.getByRole("button", { name: "Switch to Day mode" }));
    expect(setNativeTheme).toHaveBeenNthCalledWith(2, "light");

    unmount();
    render(app);
    expect(setNativeTheme).toHaveBeenNthCalledWith(3, "light");
    expect(screen.getByRole("button", { name: "Switch to Night mode" })).toBeInTheDocument();
  });

  it("labels the workspace destinations and marks the current destination", () => {
    render(
      <MemoryRouter initialEntries={[ROUTES.generate]}>
        <Routes>
          <Route element={<AppLayout />}>
            <Route path={ROUTES.generate} element={<div>generate</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByTitle("Generate")).toHaveAttribute("aria-current", "page");
    const rail = screen.getByRole("banner");
    for (const control of rail.querySelectorAll("a,button")) {
      expect(control.textContent?.trim()).toBe("");
      expect(control).toHaveAccessibleName();
      expect(control.getAttribute("title")).toBeTruthy();
      expect(control.querySelector("svg,img")).not.toBeNull();
    }
    expect(screen.getByRole("link", { name: "Settings" })).toHaveAttribute("title", "Settings");
  });

  it("opens the command palette from the keyboard and navigates to a filtered destination", () => {
    render(
      <MemoryRouter initialEntries={[ROUTES.generate]}>
        <Routes>
          <Route element={<AppLayout />}>
            <Route path={ROUTES.generate} element={<div>generate</div>} />
            <Route path={ROUTES.gallery} element={<h1>Gallery workspace</h1>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );
    const trigger = screen.getByRole("button", { name: "interface.commands" });
    trigger.focus();
    fireEvent.keyDown(trigger, { key: "k", metaKey: true });
    const input = screen.getByRole("combobox");
    expect(input).toHaveFocus();
    fireEvent.change(input, { target: { value: "gall" } });
    expect(screen.getByRole("option", { selected: true })).toHaveTextContent("Gallery");
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.getByRole("heading", { name: "Gallery workspace" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it("uses the white preset as the default theme when nothing is stored", async () => {
    localStorage.clear();

    render(
      <MemoryRouter initialEntries={[ROUTES.generate]}>
        <Routes>
          <Route element={<AppLayout />}>
            <Route path={ROUTES.generate} element={<div>generate</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(document.documentElement).toHaveAttribute("data-theme", "pure-light");
      expect(localStorage.getItem("astro-theme")).toBe("pure-light");
    });
  });

  it("renders the project sidebar on project routes and the conversation sidebar elsewhere", () => {
    const { rerender } = render(
      <MemoryRouter key="projects" initialEntries={[ROUTES.projects]}>
        <Routes>
          <Route element={<AppLayout />}>
            <Route path={ROUTES.projects} element={<div>projects</div>} />
            <Route path={ROUTES.generate} element={<div>generate</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByTestId("projects-sidebar")).toBeInTheDocument();
    expect(screen.queryByTestId("conversation-sidebar")).not.toBeInTheDocument();

    rerender(
      <MemoryRouter key="generate" initialEntries={[ROUTES.generate]}>
        <Routes>
          <Route element={<AppLayout />}>
            <Route path={ROUTES.projects} element={<div>projects</div>} />
            <Route path={ROUTES.generate} element={<div>generate</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByTestId("conversation-sidebar")).toBeInTheDocument();
  });

  it("collapses the conversation sidebar on settings routes", () => {
    render(
      <MemoryRouter initialEntries={[ROUTES.settings]}>
        <Routes>
          <Route element={<AppLayout />}>
            <Route path={ROUTES.settings} element={<div>settings</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.queryByTestId("conversation-sidebar")).not.toBeInTheDocument();
    expect(screen.getByText("settings")).toBeInTheDocument();
  });

  it("collapses the conversation sidebar on gallery and favorites routes", () => {
    const { rerender } = render(
      <MemoryRouter key="gallery" initialEntries={[ROUTES.gallery]}>
        <Routes>
          <Route element={<AppLayout />}>
            <Route path={ROUTES.gallery} element={<div>gallery</div>} />
            <Route path={ROUTES.favorites} element={<div>favorites</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.queryByTestId("conversation-sidebar")).not.toBeInTheDocument();
    expect(screen.getByText("gallery")).toBeInTheDocument();

    rerender(
      <MemoryRouter key="favorites" initialEntries={[ROUTES.favorites]}>
        <Routes>
          <Route element={<AppLayout />}>
            <Route path={ROUTES.gallery} element={<div>gallery</div>} />
            <Route path={ROUTES.favorites} element={<div>favorites</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.queryByTestId("conversation-sidebar")).not.toBeInTheDocument();
    expect(screen.getByText("favorites")).toBeInTheDocument();
  });

  it("shows the extract nav item and collapses the conversation sidebar on extract routes", () => {
    render(
      <MemoryRouter initialEntries={[ROUTES.extract]}>
        <Routes>
          <Route element={<AppLayout />}>
            <Route path={ROUTES.extract} element={<div>extract</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.queryByTestId("conversation-sidebar")).not.toBeInTheDocument();
    expect(screen.getByText("extract")).toBeInTheDocument();
    expect(screen.getByTitle("Image Prompt Extract")).toBeInTheDocument();
  });

  it("shows the canvas nav item and collapses the conversation sidebar on canvas routes", () => {
    render(
      <MemoryRouter initialEntries={[ROUTES.canvas]}>
        <Routes>
          <Route element={<AppLayout />}>
            <Route path={ROUTES.canvas} element={<div>canvas</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.queryByTestId("conversation-sidebar")).not.toBeInTheDocument();
    expect(screen.getByText("canvas")).toBeInTheDocument();
    expect(screen.getByTitle("Canvas")).toBeInTheDocument();
  });

  it("activates a passed conversation when entering generate from route state", async () => {
    render(
      <MemoryRouter
        initialEntries={[
          {
            pathname: ROUTES.generate,
            state: { activateConversationId: "extract-conversation-1" },
          } as never,
        ]}
      >
        <Routes>
          <Route element={<AppLayout />}>
            <Route path={ROUTES.generate} element={<div>generate</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("conversation-active-conversation")).toHaveTextContent(
        "extract-conversation-1",
      );
    });
  });

  it("hydrates project and conversation state from chat routes", async () => {
    render(
      <MemoryRouter
        initialEntries={[
          ROUTE_PATHS.projectChatConversation
            .replace(":projectId", "project-1")
            .replace(":conversationId", "project-conversation-1"),
        ]}
      >
        <Routes>
          <Route element={<AppLayout />}>
            <Route
              path={ROUTE_PATHS.projectChatConversation}
              element={<div>project-chat</div>}
            />
            <Route path={ROUTES.generate} element={<div>generate</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("conversation-active-project")).toHaveTextContent(
        "project-1",
      );
      expect(
        screen.getByTestId("conversation-active-conversation"),
      ).toHaveTextContent("project-conversation-1");
    });
  });

  it("returns to the right project conversation after changing tools and switching projects", async () => {
    render(<MemoryRouter initialEntries={[ROUTES.projectChat("a", "first")]}>
      <Routes><Route element={<AppLayout />}>
        <Route path={ROUTE_PATHS.projectChatConversation} element={<p>chat</p>} />
        <Route path={ROUTE_PATHS.projectHome} element={<p>home</p>} />
        <Route path={ROUTES.canvas} element={<p>canvas</p>} />
        <Route path={ROUTES.generate} element={<p>global</p>} />
      </Route></Routes>
    </MemoryRouter>);
    fireEvent.click(screen.getByRole("link", { name: "Canvas" }));
    const generate = screen.getByRole("link", { name: "Generate" });
    expect(generate).toHaveAttribute("href", ROUTES.projectChat("a", "first"));
    fireEvent.click(await screen.findByRole("button", { name: "Projects · Poster" }));
    fireEvent.click(screen.getByRole("button", { name: "Album" }));
    expect(generate).toHaveAttribute("href", ROUTES.projectChat("b"));
    fireEvent.click(screen.getByRole("button", { name: "Projects · Album" }));
    fireEvent.click(screen.getByRole("button", { name: "Poster" }));
    fireEvent.click(generate);
    expect(screen.getByTestId("conversation-active-conversation")).toHaveTextContent("first");
    fireEvent.click(screen.getByRole("button", { name: "Projects · Poster" }));
    fireEvent.click(screen.getByRole("button", { name: "workspace.unassigned" }));
    expect(screen.getByText("global")).toBeInTheDocument();
    expect(generate).toHaveAttribute("href", ROUTES.generate);
  });

  it("clears a project conversation selection when returning to global conversations", async () => {
    render(
      <MemoryRouter
        initialEntries={[ROUTES.projectChat("project-1", "project-conversation-1")]}
      >
        <Routes>
          <Route element={<AppLayout />}>
            <Route
              path={ROUTE_PATHS.projectChatConversation}
              element={<ProjectChatFixture />}
            />
            <Route path={ROUTES.generate} element={<div>generate</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("conversation-active-project")).toHaveTextContent("project-1");
      expect(screen.getByTestId("conversation-active-conversation")).toHaveTextContent("project-conversation-1");
    });

    fireEvent.click(screen.getByRole("link", { name: "global conversations" }));

    await waitFor(() => {
      expect(screen.getByTestId("conversation-active-project")).toHaveTextContent("none");
      expect(screen.getByTestId("conversation-active-conversation")).toHaveTextContent("none");
    });
    expect(screen.getByText("generate")).toBeInTheDocument();
  });

  it("keeps project chat context when clearing the active project conversation", async () => {
    render(
      <MemoryRouter
        initialEntries={[ROUTES.projectChat("project-1", "project-conversation-1")]}
      >
        <Routes>
          <Route element={<AppLayout />}>
            <Route
              path={ROUTE_PATHS.projectChatConversation}
              element={<ProjectChatFixture />}
            />
            <Route path={ROUTE_PATHS.projectChat} element={<div>project chat empty</div>} />
            <Route path={ROUTE_PATHS.projectHome} element={<div>project home</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("conversation-active-conversation")).toHaveTextContent("project-conversation-1");
    });

    fireEvent.click(screen.getByRole("button", { name: "clear active conversation" }));

    await waitFor(() => {
      expect(screen.getByTestId("conversation-active-conversation")).toHaveTextContent("none");
    });
    expect(screen.getByText("project chat empty")).toBeInTheDocument();
    expect(screen.queryByText("project home")).not.toBeInTheDocument();
  });

  it("opens the update dialog when a child route manually checks and finds an update", async () => {
    isUpdateSupported.mockResolvedValue(true);
    checkForUpdate.mockResolvedValue({
      version: "0.0.24",
      current_version: "0.0.23",
      body: "Release notes",
      date: null,
    });

    render(
      <MemoryRouter initialEntries={[ROUTES.settings]}>
        <Routes>
          <Route element={<AppLayout />}>
            <Route path={ROUTES.settings} element={<CheckUpdateFixture />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    const checkButton = screen.getByRole("button", { name: "check updates" });
    await waitFor(() => expect(checkButton).not.toBeDisabled());

    fireEvent.click(checkButton);

    expect(await screen.findByRole("dialog", { name: "App Update" })).toBeInTheDocument();
    expect(screen.getByText("Release notes")).toBeInTheDocument();
  });

  it("does not check for updates when updater support is disabled for the platform", async () => {
    vi.useFakeTimers();
    isUpdateSupported.mockResolvedValue(false);

    render(
      <MemoryRouter initialEntries={[ROUTES.settings]}>
        <Routes>
          <Route element={<AppLayout />}>
            <Route path={ROUTES.settings} element={<CheckUpdateFixture />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    const checkButton = screen.getByRole("button", { name: "check updates" });

    await act(async () => {
      await Promise.resolve();
    });

    expect(isUpdateSupported).toHaveBeenCalled();
    expect(checkButton).toBeDisabled();

    fireEvent.click(checkButton);
    await act(async () => {
      vi.advanceTimersByTime(5000);
    });

    expect(checkForUpdate).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog", { name: "App Update" })).not.toBeInTheDocument();
    vi.useRealTimers();
  });
});
