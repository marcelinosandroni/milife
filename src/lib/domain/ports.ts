import type { XpEvent } from "./kernel";

/**
 * Outbound port for the XP ledger. Domain transitions emit `XpEvent`s and
 * never touch a database; an adapter plugged in by the composition root
 * persists them.
 */
export interface XpEventSink {
  record(events: readonly XpEvent[]): Promise<void>;
}
