import { IconButton } from "../../../components/common/IconButton";
import { LoaderCircle, LocateFixed, ScanEye } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  inspectModelViews,
  inspectionViews,
  type InspectionFinding,
} from "./inspection";
import { inspectionStrings } from "./inspectionStrings";
import { modelStrings } from "./strings";
import type { PromoSubject, ReferenceView } from "./types";

interface Props {
  documentId: string;
  subject: PromoSubject;
  language: string;
  ready: boolean;
  captureView: (view: ReferenceView) => string;
  onSelect: (finding: InspectionFinding) => void;
}

export default function MultiViewInspection({
  documentId,
  subject,
  language,
  ready,
  captureView,
  onSelect,
}: Props) {
  const labels = inspectionStrings(language);
  const words = modelStrings(language);
  const views = inspectionViews(subject);
  const scope = useMemo(
    () => ({}),
    [documentId, subject.draft, subject.references, subject.features, language],
  );
  const latest = useRef<object | undefined>(scope);
  latest.current = scope;
  useEffect(() => {
    latest.current = scope;
    return () => {
      if (latest.current === scope) latest.current = undefined;
    };
  }, [scope]);
  const [report, setReport] = useState<{
    scope: object;
    pending?: boolean;
    findings?: InspectionFinding[];
    error?: string;
  }>();
  const current = report?.scope === scope ? report : undefined;
  async function inspect() {
    setReport({ scope, pending: true });
    try {
      const findings = await inspectModelViews(
        documentId,
        subject,
        views,
        captureView,
      );
      if (latest.current === scope) setReport({ scope, findings });
    } catch (error) {
      if (latest.current === scope)
        setReport({
          scope,
          error: error instanceof Error ? error.message : String(error),
        });
    }
  }
  return (
    <section
      className="model-section"
      aria-label={labels.inspect}
      aria-busy={!!current?.pending}
    >
      <div className="model-inline">
        <IconButton
          icon={current?.pending ? LoaderCircle : ScanEye}
          label={current?.pending ? words.pending : labels.inspect}
          disabled={!ready || !views.length || current?.pending}
          onClick={() => void inspect()}
        />
        {views.length > 0 && (
          <small>{views.map((v) => words[v.direction]).join(" · ")}</small>
        )}
      </div>
      {!views.length && <small>{labels.noViews}</small>}
      {current?.error && (
        <p role="alert" className="model-alert">
          {words[current.error as keyof typeof words] ?? current.error}
        </p>
      )}
      {current?.findings?.length === 0 && <p role="status">{labels.empty}</p>}
      {!!current?.findings?.length && (
        <ol className="grid gap-2">
          {current.findings.map((finding, i) => {
            const part = subject.draft.parts.find(
              (p) => p.id === finding.partId,
            )!;
            const view = views.find((v) => v.id === finding.viewId)!;
            return (
              <li key={i}>
                <label className="model-finding-item">
                  <IconButton
                    icon={LocateFixed}
                    label={[part.name, words[view.direction], finding.reason].join(" · ")}
                    onClick={() => onSelect(finding)}
                  />
                  <span className="grid w-full gap-1 text-start wrap-anywhere">
                    <strong>
                      {part.name} · {words[view.direction]}
                    </strong>
                    <small>
                      {[
                        labels[finding.priority],
                        labels[finding.category],
                        labels[finding.certainty],
                      ].join(" · ")}
                    </small>
                    {finding.reason}
                  </span>
                </label>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
