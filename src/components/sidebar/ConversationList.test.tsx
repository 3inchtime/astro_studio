import { MemoryRouter } from "react-router-dom";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ConversationList from "./ConversationList";
import { ROUTES } from "../../app/routes/contracts";

const getConversations = vi.fn();
const getProjects = vi.fn();
const deleteConversation = vi.fn();
const navigate = vi.fn();

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("react-router-dom", async () => {
  const actual =
    await vi.importActual<typeof import("react-router-dom")>(
      "react-router-dom",
    );
  return {
    ...actual,
    useNavigate: () => navigate,
  };
});

vi.mock("../../lib/api", () => ({
  getConversations: (...args: unknown[]) => getConversations(...args),
  getProjects: (...args: unknown[]) => getProjects(...args),
  archiveConversation: vi.fn(),
  createProject: vi.fn(),
  deleteConversation: (...args: unknown[]) => deleteConversation(...args),
  deleteProject: vi.fn(),
  moveConversationToProject: vi.fn(),
  pinConversation: vi.fn(),
  pinProject: vi.fn(),
  renameConversation: vi.fn(),
  renameProject: vi.fn(),
  toAssetUrl: (path: string) => path,
  unarchiveConversation: vi.fn(),
  unarchiveProject: vi.fn(),
  unpinConversation: vi.fn(),
  unpinProject: vi.fn(),
}));

describe("ConversationList", () => {
  it("scopes unassigned conversations and ignores a late response from the previous project", async () => {
    const items = await getConversations();
    let finishPrevious!: (items: unknown[]) => void;
    getConversations.mockReset().mockImplementation((_query, project) => project === "project-1"
      ? new Promise(resolve => { finishPrevious = resolve; })
      : Promise.resolve([{ ...items[0], id: "unassigned", project_id: "default", title: "Unassigned chat" }]));
    const callbacks = { activeConversationId: "selected", refreshKey: 0, onSelectProject: vi.fn(), onProjectCreated: vi.fn(), onSelectConversation: vi.fn(), onInitialConversation: vi.fn(), onClearActiveConversation: vi.fn(), onNewConversation: vi.fn() };
    const view = render(<MemoryRouter><ConversationList {...callbacks} activeProjectId="project-1" /></MemoryRouter>);
    await waitFor(() => expect(getConversations).toHaveBeenCalledWith(undefined, "project-1", false));
    view.rerender(<MemoryRouter><ConversationList {...callbacks} activeProjectId={null} /></MemoryRouter>);
    await screen.findByText("Unassigned chat");
    expect(getConversations).toHaveBeenCalledWith(undefined, "default", false);
    await act(async () => { finishPrevious(items); });
    expect(screen.queryByText("Homepage hero direction")).not.toBeInTheDocument();
    expect(screen.getByText("Unassigned chat")).toBeInTheDocument();
  });

  it("hides the previous project's conversations while the next project loads", async () => {
    const callbacks = { activeConversationId: null, refreshKey: 0, onSelectProject: vi.fn(), onProjectCreated: vi.fn(), onSelectConversation: vi.fn(), onInitialConversation: vi.fn(), onClearActiveConversation: vi.fn(), onNewConversation: vi.fn() };
    const view = render(<MemoryRouter><ConversationList {...callbacks} activeProjectId="project-1" /></MemoryRouter>);
    await screen.findByText("Homepage hero direction");
    getConversations.mockImplementation(() => new Promise(() => {}));
    view.rerender(<MemoryRouter><ConversationList {...callbacks} activeProjectId="project-2" /></MemoryRouter>);
    expect(screen.queryByText("Homepage hero direction")).not.toBeInTheDocument();
  });

  beforeEach(() => {
    getProjects.mockReset();
    getConversations.mockReset();
    deleteConversation.mockReset();
    navigate.mockReset();
    deleteConversation.mockResolvedValue(undefined);

    getProjects.mockResolvedValue([
      {
        id: "project-1",
        name: "Brand Storyboards",
        created_at: "",
        updated_at: "",
        archived_at: null,
        pinned_at: null,
        deleted_at: null,
        conversation_count: 12,
        image_count: 86,
      },
    ]);
    getConversations.mockResolvedValue([
      {
        id: "conversation-1",
        project_id: "project-1",
        title: "Homepage hero direction",
        created_at: "",
        updated_at: "",
        archived_at: null,
        pinned_at: null,
        deleted_at: null,
        generation_count: 8,
        latest_generation_at: "",
        latest_thumbnail: null,
      },
    ]);
  });

  it("shows a back-to-projects button in the project-scoped sidebar header", async () => {
    render(
      <MemoryRouter>
        <ConversationList
          activeProjectId="project-1"
          activeConversationId={null}
          refreshKey={0}
          onSelectProject={vi.fn()}
          onProjectCreated={vi.fn()}
          onSelectConversation={vi.fn()}
          onInitialConversation={vi.fn()}
          onClearActiveConversation={vi.fn()}
          onNewConversation={vi.fn()}
        />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(getConversations).toHaveBeenCalledWith(
        undefined,
        "project-1",
        false,
      );
    });

    expect(await screen.findByText("Brand Storyboards")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "nav.projects" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "projects.backToList" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "sidebar.newProject" }),
    ).not.toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "projects.backToList" }),
    );

    expect(navigate).toHaveBeenCalledWith(ROUTES.projects);
  });

  it("renders larger conversation thumbnails in the sidebar list", async () => {
    getConversations.mockResolvedValue([
      {
        id: "conversation-1",
        project_id: "project-1",
        title: "Homepage hero direction",
        created_at: "",
        updated_at: "",
        archived_at: null,
        pinned_at: null,
        deleted_at: null,
        generation_count: 8,
        latest_generation_at: "",
        latest_thumbnail: "/tmp/sidebar-thumb.png",
      },
    ]);

    const { container } = render(
      <MemoryRouter>
        <ConversationList
          activeProjectId="project-1"
          activeConversationId={null}
          refreshKey={0}
          onSelectProject={vi.fn()}
          onProjectCreated={vi.fn()}
          onSelectConversation={vi.fn()}
          onInitialConversation={vi.fn()}
          onClearActiveConversation={vi.fn()}
          onNewConversation={vi.fn()}
        />
      </MemoryRouter>,
    );

    await screen.findByText("Homepage hero direction");

    const thumbnailImage = container.querySelector(
      'img[src="/tmp/sidebar-thumb.png"]',
    );

    expect(thumbnailImage).not.toBeNull();
    expect(thumbnailImage?.parentElement).toHaveClass("h-[43px]", "w-[43px]");
  });

  it("distinguishes the selected conversation and exposes the selection to assistive technology", async () => {
    const { container } = render(
      <MemoryRouter>
        <ConversationList
          activeProjectId="project-1"
          activeConversationId="conversation-1"
          refreshKey={0}
          onSelectProject={vi.fn()}
          onProjectCreated={vi.fn()}
          onSelectConversation={vi.fn()}
          onInitialConversation={vi.fn()}
          onClearActiveConversation={vi.fn()}
          onNewConversation={vi.fn()}
        />
      </MemoryRouter>,
    );

    await screen.findByText("Homepage hero direction");

    const activeRow = container.querySelector(
      "[data-active-conversation='true']",
    );

    expect(activeRow).toHaveClass("bg-accent/8", "border-accent/25");
    expect(activeRow?.querySelector("button[aria-current=page]")).toHaveAccessibleName();
  });

  it("dismisses conversation actions by the trigger, an outside click, or Escape", async () => {
    render(<MemoryRouter><ConversationList
      activeProjectId="project-1" activeConversationId="conversation-1" refreshKey={0}
      onSelectProject={vi.fn()} onProjectCreated={vi.fn()} onSelectConversation={vi.fn()}
      onInitialConversation={vi.fn()} onClearActiveConversation={vi.fn()} onNewConversation={vi.fn()}
    /></MemoryRouter>);
    const trigger = await screen.findByRole("button", { name: "sidebar.conversationActions" });
    const action = () => screen.getByRole("button", { name: "sidebar.rename" });

    fireEvent.click(trigger);
    expect(action()).toBeVisible();
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(trigger);
    fireEvent.pointerDown(action());
    expect(action()).toBeVisible();
    fireEvent.pointerDown(screen.getByRole("searchbox"));
    expect(trigger).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(trigger);
    action().focus();
    fireEvent.keyDown(action(), { key: "Escape" });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(trigger).toHaveFocus();
  });

  it("renames a conversation using the shared in-app dialog", async () => {
    const prompt = vi.spyOn(window, "prompt").mockReturnValue(null);
    render(<MemoryRouter><ConversationList activeProjectId="project-1" activeConversationId={null} refreshKey={0} onSelectProject={vi.fn()} onProjectCreated={vi.fn()} onSelectConversation={vi.fn()} onInitialConversation={vi.fn()} onClearActiveConversation={vi.fn()} onNewConversation={vi.fn()} /></MemoryRouter>);
    await screen.findByText("Homepage hero direction");
    fireEvent.click(screen.getByRole("button", { name: "sidebar.conversationActions" }));
    fireEvent.click(screen.getByRole("button", { name: "sidebar.rename" }));
    expect(prompt).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toHaveTextContent("sidebar.renameConversation");
    expect(screen.getByLabelText("projectDialog.nameLabel")).toHaveValue("Homepage hero direction");
    prompt.mockRestore();
  });

  it("opens an in-app confirmation dialog before deleting a conversation", async () => {
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(false);

    render(
      <MemoryRouter>
        <ConversationList
          activeProjectId="project-1"
          activeConversationId={null}
          refreshKey={0}
          onSelectProject={vi.fn()}
          onProjectCreated={vi.fn()}
          onSelectConversation={vi.fn()}
          onInitialConversation={vi.fn()}
          onClearActiveConversation={vi.fn()}
          onNewConversation={vi.fn()}
        />
      </MemoryRouter>,
    );

    await screen.findByText("Homepage hero direction");
    fireEvent.click(
      screen.getByRole("button", { name: "sidebar.conversationActions" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "sidebar.delete" }));

    expect(confirmSpy).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toHaveTextContent(
      "sidebar.deleteConversationConfirm",
    );

    confirmSpy.mockRestore();
  });

  it("clears the active conversation without navigating to the project page after deleting it", async () => {
    const onSelectProject = vi.fn();
    const onClearActiveConversation = vi.fn();

    render(
      <MemoryRouter>
        <ConversationList
          activeProjectId="project-1"
          activeConversationId="conversation-1"
          refreshKey={0}
          onSelectProject={onSelectProject}
          onProjectCreated={vi.fn()}
          onSelectConversation={vi.fn()}
          onInitialConversation={vi.fn()}
          onClearActiveConversation={onClearActiveConversation}
          onNewConversation={vi.fn()}
        />
      </MemoryRouter>,
    );

    await screen.findByText("Homepage hero direction");
    fireEvent.click(
      screen.getByRole("button", { name: "sidebar.conversationActions" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "sidebar.delete" }));
    fireEvent.click(
      screen.getByRole("button", { name: "projects.deleteConfirmAction" }),
    );

    await waitFor(() => {
      expect(deleteConversation).toHaveBeenCalledWith("conversation-1");
    });

    expect(onClearActiveConversation).toHaveBeenCalledTimes(1);
    expect(onSelectProject).not.toHaveBeenCalled();
  });
});
