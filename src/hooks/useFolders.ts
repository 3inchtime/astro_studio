import { useEffect, useReducer, useState } from "react";
import type { Folder } from "../types";

export function useFolders(read: () => Promise<Folder[]>) {
  const [folders, setFolders] = useState<Folder[]>([]);
  const [error, setError] = useState(false);
  const [attempt, reload] = useReducer(n => n + 1, 0);

  useEffect(() => {
    let current = true;
    setError(false);
    read().then(
      data => { if (current) setFolders(data); },
      () => { if (current) setError(true); },
    );
    return () => { current = false; };
  }, [read, attempt]);

  return { folders, error, reload };
}
