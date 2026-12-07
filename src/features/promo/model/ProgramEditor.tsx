import { useState } from "react";
import { Check, Code2 } from "lucide-react";
import { IconButton } from "../../../components/common/IconButton";
import { InspectorSummary } from "../InspectorSummary";
import type { ModelStrings } from "./strings";

export function ProgramEditor({ program, busy, words, onApply }: {
  program: string;
  busy: boolean;
  words: ModelStrings;
  onApply: (program: string) => void;
}) {
  const [value, setValue] = useState(program);
  return (
    <details className="model-section model-details">
      <InspectorSummary icon={Code2} label={words.programSource} />
      <textarea aria-label={words.programSource} spellCheck={false} rows={12}
        className="model-program-source" disabled={busy} value={value}
        onChange={event => setValue(event.target.value)} />
      <IconButton icon={Check} label={words.applyProgram} showLabel
        disabled={busy || value === program || !value.trim()}
        onClick={() => onApply(value)} />
    </details>
  );
}
