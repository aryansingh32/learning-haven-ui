import { FolioDrawer } from './SpellbookDrawer';

type ChapterNotesPanelProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  chapterId: string;
  chapterTitle: string;
  courseId?: string;
};

/**
 * Thin adapter delegating chapter notes into the unified Forge Folio drawer
 * opened directly on the Chapter Notes tab.
 */
export function ChapterNotesPanel({
  open,
  onOpenChange,
  chapterId,
  chapterTitle,
  courseId,
}: ChapterNotesPanelProps) {
  return (
    <FolioDrawer
      open={open}
      onClose={() => onOpenChange(false)}
      initialTab="notes"
      chapterId={chapterId}
      chapterTitle={chapterTitle}
      courseId={courseId}
    />
  );
}
