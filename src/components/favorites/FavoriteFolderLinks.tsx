import { Folder as FolderIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { getImageFolders, getPromptFavoriteFolders } from "../../lib/api";
import type { Folder, GeneratedImage } from "../../types";

export default function FavoriteFolderLinks({ item, folders, onChoose }: {
  item: string | GeneratedImage[];
  folders: Folder[];
  onChoose: (folderId: string) => void;
}) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const [ids, setIds] = useState<string[]>([]);
  useEffect(() => {
    let current = true;
    setExpanded(false);
    setIds([]);
    if (!folders.length) return;
    const memberships = typeof item === "string" ? [getPromptFavoriteFolders(item)] : item.map(image => getImageFolders(image.id));
    Promise.all(memberships)
      .then(groups => { if (current) setIds([...new Set(groups.flat())]); })
      .catch(() => {});
    return () => { current = false; };
  }, [item, folders]);
  const matches = folders.filter(folder => ids.includes(folder.id))
    .sort((a, b) => Number(a.id === "default") - Number(b.id === "default") || a.name.localeCompare(b.name));
  if (!matches.length) return null;
  return <div className="favorite-folder-links">
    <FolderIcon size={13} aria-hidden />
    {(expanded ? matches : matches.slice(0, 1)).map(folder => <button type="button" className="focus-ring" key={folder.id}
      title={folder.name} onClick={() => onChoose(folder.id)}>{folder.name}</button>)}
    {matches.length > 1 && <button type="button" className="focus-ring" aria-expanded={expanded}
      onClick={() => setExpanded(value => !value)}>{expanded ? t("studio.collapsePrompt") : `+${matches.length - 1}`}</button>}
  </div>;
}
