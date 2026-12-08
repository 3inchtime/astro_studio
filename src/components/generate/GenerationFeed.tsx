import { AnimatePresence } from "framer-motion";

import { X } from "lucide-react";
import { useEffect, useState } from "react";
import { toAssetUrl } from "../../lib/api";
import type { EditSourceImage } from "../../types";
import "./proofing.css";
import { useTranslation } from "react-i18next";
import type { Message, MessageImage, PromptAgentMessage } from "../../types";
import MessageBubble from "./MessageBubble";

interface GenerationFeedProps {
  messages: Message[];
  sources: EditSourceImage[];
  onRemoveSource: (id: string) => void;
  showSourceStrip: boolean;
  chatViewportHeight: number;
  isPromptFavorited: (message: Message) => boolean;
  onImageClick: (images: MessageImage[], index: number) => void;
  onDelete: (generationId: string) => void;
  onEditImage: (image: MessageImage) => void;
  onReferenceRelinked?: () => void;
  onEditPrompt: (message: Message) => void;
  onFavoritePrompt: (prompt: string) => void;
  onFavoriteClick: (imageId: string) => void;
  onRetry: (message: Message) => void;
  onReuseRecipe?: (generationId: string, mode: "edit" | "generate") => void;
  agentMessages?: PromptAgentMessage[];
  isPromptAgentRunning?: boolean;
  onAcceptAgentDraft?: (message: PromptAgentMessage) => void;
  onContinueAgentDraft?: (message: PromptAgentMessage) => void;
  onEditAgentDraft?: (message: PromptAgentMessage) => void;
}

// Pending and persisted records both emit a prompt followed by its result.
function groupTurns(messages: Message[]) {
  const turns: Message[][] = [];
  for (const message of messages) {
    const turn = turns[turns.length - 1];
    if (message.role === "assistant" && turn?.length === 1 && turn[0].role === "user" &&
        (turn[0].createdAt === message.createdAt || turn[0].id === `user-${message.generationId}`)) {
      turn.push(message);
    } else {
      turns.push([message]);
    }
  }
  return turns;
}

export default function GenerationFeed({
  messages,
  sources,
  onRemoveSource,
  showSourceStrip,
  chatViewportHeight,
  isPromptFavorited,
  onImageClick,
  onDelete,
  onEditImage,
  onReferenceRelinked,
  onEditPrompt,
  onFavoritePrompt,
  onFavoriteClick,
  onRetry,
  onReuseRecipe,
  agentMessages = [],
  isPromptAgentRunning = false,
  onAcceptAgentDraft,
  onContinueAgentDraft,
  onEditAgentDraft,
}: GenerationFeedProps) {
  const { t } = useTranslation();
  const [compact, setCompact] = useState(() => window.matchMedia("(max-width: 959px)").matches);
  useEffect(() => {
    const media = window.matchMedia("(max-width: 959px)");
    const update = () => setCompact(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  const visibleAgentMessages = isPromptAgentRunning
    ? [
        ...agentMessages,
        {
          id: "prompt-agent-pending",
          session_id: "pending",
          role: "assistant" as const,
          content: t("generate.agent.thinking"),
          draft_prompt: null,
          selected_skill_ids: [],
          suggested_params: {},
          ready_to_generate: false,
          created_at: new Date().toISOString(),
        },
      ]
    : agentMessages;

  if (messages.length === 0 && visibleAgentMessages.length === 0) {
    return sources.length ? <SourcePreview sources={sources} onRemoveSource={onRemoveSource} showSourceStrip={showSourceStrip} /> : null;
  }

  return (
    <div
      data-testid="generation-feed"
      className="proof-feed relative min-h-full w-full bg-canvas px-5 py-5"
    >
      <div className="relative mx-auto flex min-h-full w-full generation-column flex-col gap-3">
        <AnimatePresence initial={false}>
          {groupTurns(messages).map((turn, index) => (
            <article key={turn[0].id} className={turn.length === 2 ? "proof-turn proof-turn-pair" : "proof-turn"}>
              <p className="proof-turn-label">{t("generationDesign.turn", {count:index + 1})}</p>
              {turn.map(msg => (
                <MessageBubble
                  key={msg.id}
                  message={msg}
                  onImageClick={onImageClick}
                  onDelete={onDelete}
                  onEditImage={onEditImage}
                  onReferenceRelinked={onReferenceRelinked}
                  onEditPrompt={onEditPrompt}
                  onFavoritePrompt={(message) => onFavoritePrompt(message.content)}
                  isPromptFavorited={isPromptFavorited(msg)}
                  onFavoriteClick={onFavoriteClick}
                  onRetry={onRetry}
                  onReuseRecipe={onReuseRecipe}
                  compact={compact}
                  chatViewportHeight={chatViewportHeight}
                />
              ))}
            </article>
          ))}
          {visibleAgentMessages.map((message) => (
            <MessageBubble
              key={message.id}
              agentMessage={message}
              onAcceptAgentDraft={onAcceptAgentDraft}
              onContinueAgentDraft={onContinueAgentDraft}
              onEditAgentDraft={onEditAgentDraft}
            />
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}

function SourcePreview({ sources, onRemoveSource, showSourceStrip }: Pick<GenerationFeedProps, "sources" | "onRemoveSource" | "showSourceStrip">) {
  const { t } = useTranslation();
  const [selectedId, setSelectedId] = useState<string>();
  const active = sources.find(source => source.id === selectedId) ?? sources[0];
  return (
    <figure className="source-preview">
      <div className="source-preview-image">
        <img src={toAssetUrl(active.path)} alt={active.label} />
      </div>
      <figcaption>
        <span>{t("generate.editingSources", { count: sources.length })}</span>
        <span className="truncate" title={active.label}>{active.label}</span>
        {showSourceStrip && <button type="button" className="source-remove focus-ring"
          aria-label={t("generate.removeSource")} title={t("generate.removeSource")}
          onClick={() => onRemoveSource(active.id)}><X size={15} /></button>}
      </figcaption>
      {sources.length > 1 && <div className="source-filmstrip">
        {sources.map(source => <button type="button" key={source.id} title={source.label}
          aria-pressed={source.id === active.id} onClick={() => setSelectedId(source.id)}>
          <img src={toAssetUrl(source.path)} alt={source.label} />
        </button>)}
      </div>}
    </figure>
  );
}
