import { useLayoutEffect, useRef } from "react";
import { CircleStop, Terminal } from "lucide-react";
import { IconButton } from "../../../components/common/IconButton";
import type { ModelStrings } from "./strings";

export function ModelOutput({ text, waiting, words, onFinishReview }: {
  text: string; waiting: boolean; words: ModelStrings; onFinishReview?: () => void;
}) {
  const pane = useRef<HTMLPreElement>(null);
  const follow = useRef(true);
  useLayoutEffect(() => {
    const el = pane.current;
    if (!text) follow.current = true;
    if (el && follow.current) el.scrollTop = el.scrollHeight;
  }, [text]);
  return <details className="model-output" open={waiting || undefined}>
    <summary><Terminal size={15} aria-hidden="true" /><h3>{words.modelOutput}</h3>
      {waiting && <span className="model-output-indicator" aria-label={words.generatingDraft} />}
    </summary>
      {onFinishReview && <IconButton icon={CircleStop} size={15} label={words.stopVisualReview} onClick={onFinishReview} />}

    <pre ref={pane} tabIndex={0} aria-label={words.modelOutput} onScroll={e => {
      const el = e.currentTarget;
      follow.current = el.scrollHeight - el.clientHeight - el.scrollTop < 16;
    }}>{text || (waiting ? words.waitingOutput : "")}</pre>
  </details>;
}
