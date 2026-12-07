import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { IconButton } from "../../../components/common/IconButton";
import {
  MAX_LOFT_SECTIONS,
  MAX_LOFT_VERTICES,
  validateLoft,
  type Loft,
  type LoftSection,
} from "./loft";
import { Numeric } from "./Numeric";
import type { ModelStrings } from "./strings";
import type { Vec2 } from "./types";

const midpoint = (a: Vec2, b: Vec2): Vec2 => [
  (a[0] + b[0]) / 2,
  (a[1] + b[1]) / 2,
];

export function LoftInspector({
  loft,
  words: t,
  onChange,
  onError,
}: {
  loft: Loft;
  words: ModelStrings;
  onChange: (next: Loft) => void;
  onError: (error: string) => void;
}) {
  const { sections } = loft;
  const [sectionId, selectSection] = useState(sections[0].id);
  const [vertexIndex, selectVertex] = useState(0);
  const active = sections.find((s) => s.id === sectionId) ?? sections[0];
  const index = sections.indexOf(active),
    vertex = Math.min(vertexIndex, active.profile.length - 1);
  function commit(next: Loft) {
    try {
      validateLoft(next);
      onChange(next);
      return true;
    } catch {
      onError("invalidPart");
      return false;
    }
  }
  function editSection(patch: Partial<LoftSection>) {
    return commit({
      ...loft,
      sections: sections.map((s) => (s === active ? { ...s, ...patch } : s)),
    });
  }
  function addSection() {
    const right = Math.min(index + 1, sections.length - 1);
    const a = sections[right - 1],
      b = sections[right];
    const inserted = {
      id: crypto.randomUUID(),
      z: (a.z + b.z) / 2,
      profile: a.profile.map((p, i) => midpoint(p, b.profile[i])),
    };
    if (
      commit({
        ...loft,
        sections: [
          ...sections.slice(0, right),
          inserted,
          ...sections.slice(right),
        ],
      })
    )
      selectSection(inserted.id);
  }
  function editVertexCount(insert: boolean) {
    const next = sections.map((s) => {
      const profile = s.profile.slice();
      if (insert)
        profile.splice(
          vertex + 1,
          0,
          midpoint(profile[vertex], profile[(vertex + 1) % profile.length]),
        );
      else profile.splice(vertex, 1);
      return { ...s, profile };
    });
    if (commit({ ...loft, sections: next }) && insert) selectVertex(vertex + 1);
  }
  return (
    <fieldset className="model-section">
      <legend>{t.loft}</legend>
      <label className="model-field">
        <span>{t.loftSection}</span>
        <select
          value={active.id}
          onChange={(e) => selectSection(e.target.value)}
        >
          {sections.map((s, i) => (
            <option key={s.id} value={s.id}>
              {i + 1} · Z {Number(s.z.toFixed(5))}
            </option>
          ))}
        </select>
      </label>
      <div className="model-inline">
        <IconButton
          icon={Plus}
          label={t.addSection}
          disabled={sections.length >= MAX_LOFT_SECTIONS}
          onClick={addSection}
        />
        <IconButton
          icon={Trash2}
          label={t.removeSection}
          disabled={sections.length <= 2}
          onClick={() =>
            commit({
              ...loft,
              sections: sections.filter((s) => s.id !== active.id),
            })
          }
        />
      </div>
      <Numeric
        label={t.loftSectionZ}
        value={active.z}
        min={
          sections[index - 1]?.z !== undefined
            ? sections[index - 1].z + 1e-6
            : -0.5
        }
        max={
          sections[index + 1]?.z !== undefined
            ? sections[index + 1].z - 1e-6
            : 0.5
        }
        onValue={(z) => editSection({ z })}
      />
      <label className="model-field">
        <span>{t.loftVertex}</span>
        <select
          value={vertex}
          onChange={(e) => selectVertex(Number(e.target.value))}
        >
          {active.profile.map((_, i) => (
            <option key={i} value={i}>
              {i + 1}
            </option>
          ))}
        </select>
      </label>
      <div className="model-inline">
        <IconButton
          icon={Plus}
          label={t.addVertex}
          disabled={active.profile.length >= MAX_LOFT_VERTICES}
          onClick={() => editVertexCount(true)}
        />
        <IconButton
          icon={Trash2}
          label={t.removeVertex}
          disabled={active.profile.length <= 3}
          onClick={() => editVertexCount(false)}
        />
      </div>
      <div className="model-finish-fields">
        {(["X", "Y"] as const).map((label, axis) => (
          <Numeric
            key={label}
            label={label}
            min={-0.5}
            max={0.5}
            value={active.profile[vertex][axis]}
            onValue={(n) =>
              editSection({
                profile: active.profile.map((p, i) =>
                  i === vertex ? (axis === 0 ? [n, p[1]] : [p[0], n]) : p,
                ),
              })
            }
          />
        ))}
      </div>
      {(["mirrorX", "crease"] as const).map((key) => (
        <label className="model-inline" key={key}>
          <input
            type="checkbox"
            checked={loft[key] === true}
            onChange={(e) => commit({ ...loft, [key]: e.target.checked })}
          />
          {t[key]}
        </label>
      ))}
    </fieldset>
  );
}
