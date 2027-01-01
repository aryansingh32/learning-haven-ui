import { useCallback, useEffect, useState } from 'react';

type Draft = { text: string; dirty: boolean };

/**
 * Editable copy of one chapter's saved note.
 *
 * `ready` stays false until the saved note has arrived, so a slow or failed load
 * can't be saved over with an empty box. Unsaved typing is kept per chapter and
 * is not replaced by a refetch.
 */
export function useNoteDraft(id: string | undefined, saved: string | undefined) {
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});

  useEffect(() => {
    if (!id || saved === undefined) return;
    setDrafts((prev) => (prev[id]?.dirty ? prev : { ...prev, [id]: { text: saved, dirty: false } }));
  }, [id, saved]);

  const setText = useCallback(
    (text: string) => {
      if (id) setDrafts((prev) => ({ ...prev, [id]: { text, dirty: true } }));
    },
    [id]
  );

  const markSaved = useCallback((savedId: string, text: string) => {
    setDrafts((prev) =>
      prev[savedId]?.text === text ? { ...prev, [savedId]: { text, dirty: false } } : prev
    );
  }, []);

  const draft = id ? drafts[id] : undefined;
  return { text: draft?.text ?? '', ready: Boolean(draft), setText, markSaved };
}
