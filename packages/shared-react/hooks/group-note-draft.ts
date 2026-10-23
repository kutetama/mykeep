import { useRef, useState } from "react";
import type { GroupDraftPersistence } from "./group-draft-store";

export interface GroupNoteInput {
  topic: string;
  content: string;
  version: number;
  sourceIds: string[];
}
export interface GroupNoteDraft extends GroupNoteInput {
  dirty: boolean;
}
const emptyDraft = (): GroupNoteDraft => ({
  topic: "",
  content: "",
  version: 0,
  sourceIds: [],
  dirty: false,
});

// An acknowledgement covers the submitted snapshot, never text typed later.
export function acknowledgeGroupNote(
  current: GroupNoteDraft,
  submitted: GroupNoteInput,
  version: number,
): GroupNoteDraft {
  if (
    current.topic.trim() !== submitted.topic.trim() ||
    current.version !== submitted.version
  )
    return current;
  const sameSources =
    current.sourceIds.length === submitted.sourceIds.length &&
    current.sourceIds.every((id) => submitted.sourceIds.includes(id));
  return {
    ...current,
    version,
    dirty: current.content !== submitted.content || !sameSources,
  };
}

// Persistence is supplied only after the workspace verifies current membership.
export function useGroupNoteDraft(persistence?: GroupDraftPersistence) {
  const [initial] = useState(() => {
    try {
      return { draft: persistence?.load() ?? emptyDraft(), error: false };
    } catch {
      return { draft: emptyDraft(), error: true };
    }
  });
  const [storageError, setStorageError] = useState(initial.error);
  const [draft, setDraft] = useState(initial.draft);
  const current = useRef(draft);
  const apply = (next: GroupNoteDraft) => {
    current.current = next;
    setDraft(next);
    try {
      persistence?.save(next);
      setStorageError(false);
    } catch {
      setStorageError(true);
    }
  };
  return {
    draft,
    storageError,
    change: (patch: Partial<Omit<GroupNoteInput, "version">>) =>
      apply({ ...current.current, ...patch, dirty: true }),
    replace: (value?: GroupNoteInput) =>
      apply(value ? { ...value, dirty: false } : emptyDraft()),
    acknowledge: (submitted: GroupNoteInput, version: number) =>
      apply(acknowledgeGroupNote(current.current, submitted, version)),
  };
}

export function isGroupAccessDenied(
  error: {
    data?: { code?: string } | null;
  } | null,
) {
  return ["UNAUTHORIZED", "FORBIDDEN", "NOT_FOUND"].includes(
    error?.data?.code ?? "",
  );
}
