import { useState } from "react";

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

// Owned by a mounted group workspace. No group content is written to a disk
// cache; the workspace discards this state when access is denied or it closes.
export function useGroupNoteDraft() {
  const [draft, setDraft] = useState(emptyDraft);
  return {
    draft,
    change: (patch: Partial<Omit<GroupNoteInput, "version">>) =>
      setDraft((current) => ({ ...current, ...patch, dirty: true })),
    replace: (value?: GroupNoteInput) =>
      setDraft(value ? { ...value, dirty: false } : emptyDraft()),
    acknowledge: (submitted: GroupNoteInput, version: number) =>
      setDraft((current) => acknowledgeGroupNote(current, submitted, version)),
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
