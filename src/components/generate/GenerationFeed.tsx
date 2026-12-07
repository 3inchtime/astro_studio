import { ArrowUpRight, PencilLine } from "lucide-react";
import { AnimatePresence } from "framer-motion";

import type { CSSProperties } from "react";
import { getImageModelCatalogEntry } from "../../lib/modelCatalog";
import { toAssetUrl } from "../../lib/api";
import type { EditSourceImage, ImageModel, ImageOutputFormat, ImageSize } from "../../types";
import "./proofing.css";
import { useTranslation } from "react-i18next";
import type { Message, MessageImage, PromptAgentMessage } from "../../types";
import MessageBubble from "./MessageBubble";

interface GenerationFeedProps {
  messages: Message[];
  output: { model: ImageModel; size: ImageSize; aspectRatio?: string; format: ImageOutputFormat; count: number };
  onFocusPrompt: () => void;
  source?: EditSourceImage;
  chatViewportHeight: number;
  isPromptFavorited: (message: Message) => boolean;
  onImageClick: (images: MessageImage[], index: number) => void;
  onDelete: (generationId: string) => void;
  onEditImage: (image: MessageImage) => void;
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
  output,
  source,
  onFocusPrompt,
  chatViewportHeight,
  isPromptFavorited,
  onImageClick,
  onDelete,
  onEditImage,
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
    return <EmptyState output={output} source={source} onFocusPrompt={onFocusPrompt} />;
  }

  return (
    <div
      data-testid="generation-feed"
      className="proof-feed relative min-h-full w-full bg-canvas px-5 py-5"
    >
      <div className="relative mx-auto flex min-h-full w-full max-w-[1200px] flex-col gap-3">
        <AnimatePresence initial={false}>
          {groupTurns(messages).map(turn => (
            <article key={turn[0].id} className={turn.length === 2 ? "proof-turn proof-turn-pair" : "proof-turn"}>
              {turn.map(msg => (
                <MessageBubble
                  key={msg.id}
                  message={msg}
                  onImageClick={onImageClick}
                  onDelete={onDelete}
                  onEditImage={onEditImage}
                  onEditPrompt={onEditPrompt}
                  onFavoritePrompt={(message) => onFavoritePrompt(message.content)}
                  isPromptFavorited={isPromptFavorited(msg)}
                  onFavoriteClick={onFavoriteClick}
                  onRetry={onRetry}
                  onReuseRecipe={onReuseRecipe}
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

function EmptyState({ output, source, onFocusPrompt }: Pick<GenerationFeedProps, "output" | "source" | "onFocusPrompt">) {
  const { t } = useTranslation();
  const model = getImageModelCatalogEntry(output.model);
  const shape = model.parameterCapabilities.aspectRatios
    ? output.aspectRatio ?? "1:1"
    : output.size;
  const [width, height] = shape.split(/[:x]/).map(Number);
  const ratio = width > 0 && height > 0 ? width / height : 1.5;
  const shapeLabel = shape === "auto" ? t("generate.auto") : shape.replace("x", " × ");

  return (
    <div className="proof-start">
      <div className="proof-start-layout">
        <div className="proof-start-copy">
          <h2>{t(source ? "generationDesign.editTitle" : "generate.emptyTitle")}</h2>
          <button type="button" className="focus-ring proof-start-prompt" onClick={onFocusPrompt}>
            <PencilLine size={15} aria-hidden />
            {t("studio.writePrompt", { defaultValue: "Write a prompt" })}
            <ArrowUpRight size={14} aria-hidden />
          </button>
        </div>
        <figure className="proof-format">
          <div className="proof-format-window">
            <div className="proof-format-plate" style={{ "--plate-ratio": ratio } as CSSProperties}>
              {source
                ? <img src={toAssetUrl(source.path)} alt={source.label} />
                : <div className="proof-chrome-object" aria-hidden><i /><i /><i /></div>}
            </div>
          </div>
          <figcaption>
            <span>{t(model.i18nKey)}</span>
            <span>{shapeLabel}<span className="proof-format-spec">{output.format.toUpperCase()} × {output.count}</span></span>
          </figcaption>
        </figure>
      </div>
    </div>
  );
}
