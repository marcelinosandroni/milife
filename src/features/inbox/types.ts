import type { TriageTarget } from "./schema";

/** Serializable row rendered by the inbox queue. */
export interface InboxQueueItem {
  id: string;
  rawText: string;
  /** Pre-formatted in São Paulo time on the server so SSR and hydration agree. */
  createdAtLabel: string;
  /** Newest rows (<1h) get the primary-container eyebrow like Stitch screen 02. */
  recent: boolean;
  areaSlug: string | null;
  areaName: string | null;
}

/** Area option used to label capture drafts that carry `#area`. */
export interface InboxQueueArea {
  id: string;
  slug: string;
  name: string;
}

export interface InboxQueue {
  items: InboxQueueItem[];
  areas: InboxQueueArea[];
}

export type { TriageTarget };
