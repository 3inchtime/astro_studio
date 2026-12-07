import { useEffect, useRef, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { useTranslation } from "react-i18next";

interface Props {
  id: string;
  draft: string;
  savedMask?: string | null;
  placeholder: string;
  describedBy?: string;
  llm?: boolean;
  reveal?: () => Promise<string>;
  onClear?: () => void;
  onChange: (value: string) => void;
}

export function CredentialInput({ id, draft, savedMask, placeholder, describedBy, llm, reveal, onChange, onClear }: Props) {
  const { t } = useTranslation();
  const [visible, setVisible] = useState(false);
  const [savedValue, setSavedValue] = useState("");
  const [failed, setFailed] = useState(false);
  const request = useRef(0);

  function hide() {
    request.current++;
    setVisible(false);
    setSavedValue("");
    setFailed(false);
  }
  useEffect(() => {
    window.addEventListener("blur", hide);
    return () => {
      request.current++;
      window.removeEventListener("blur", hide);
    };
  }, []);

  async function toggle() {
    if (visible) return hide();
    const current = ++request.current;
    setVisible(true);
    setFailed(false);
    if (draft || !savedMask || !reveal) return;
    try {
      const key = await reveal();
      if (current !== request.current) return;
      if (key) setSavedValue(key);
      else {
        setVisible(false);
        setFailed(true);
      }
    } catch {
      if (current !== request.current) return;
      setVisible(false);
      setFailed(true);
    }
  }

  const label = t(llm
    ? (visible ? "settings.llm.hideKey" : "settings.llm.showKey")
    : (visible ? "settings.hideKey" : "settings.showKey"));
  return (
    <div onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) hide(); }}>
      <div className="relative min-w-0">
        <input id={id} type={visible ? "text" : "password"} autoComplete="off" spellCheck={false}
          aria-describedby={describedBy} value={visible && savedValue ? savedValue : draft}
          placeholder={savedMask || placeholder}
          onChange={e => {
            request.current++;
            setSavedValue("");
            setFailed(false);
            if (visible && savedMask && onClear && !e.target.value) onClear();
            else onChange(e.target.value);
          }}
          className="studio-input focus-ring h-9 w-full rounded-lg px-3 pr-10 text-sm placeholder:text-muted" />
        <button type="button" onMouseDown={e => { e.preventDefault(); e.currentTarget.focus(); }}
          onClick={() => void toggle()} title={label} aria-label={label} aria-pressed={visible}
          className="focus-ring absolute right-0.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-muted hover:bg-subtle">
          {visible ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      </div>
      {failed && <p role="alert" className="text-xs text-error">{t("credentials.unavailable")}</p>}
    </div>
  );
}
