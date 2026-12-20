import { mkdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cleanupOwnerData, seedInboxItems } from "./db";
import { E2E_INBOX_EMAIL, ensureE2eUser } from "./session";

const INBOX_LOCK = join(tmpdir(), "milife-e2e-inbox-fixture.lock");
const LOCK_TIMEOUT_MS = 60_000;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/**
 * Stitch screen 02 demo queue: seven pending items with the same text and
 * clock spread as the design (18 min, 2h, yesterday 21:40, then dates).
 */
const SEED_TEXTS: readonly { rawText: string; agoMs: number }[] = [
  {
    rawText: "Testar DuckDB em memória para análise dos gastos mensais sem subir banco",
    agoMs: 18 * MINUTE,
  },
  { rawText: "Agendar exame de check-up anual e revisar vitamina D", agoMs: 2 * HOUR },
  {
    rawText: "Artigo: times pequenos mantendo SLA de 99,99% sem SRE dedicado",
    agoMs: 13 * HOUR + 20 * MINUTE,
  },
  {
    rawText: "Trocar filtro de água da cozinha e comprar lâmpada 4000K",
    agoMs: 45 * HOUR,
  },
  {
    rawText: "Convidar Lucas e Marina para jantar na sexta antes do recesso",
    agoMs: 72 * HOUR,
  },
  { rawText: "Pesquisar seguro viagem para a viagem de janeiro", agoMs: 96 * HOUR },
  {
    rawText: "Rascunhar retrospectiva do trimestre para a revisão semanal",
    agoMs: 120 * HOUR,
  },
];

async function acquireInboxLock(): Promise<() => Promise<void>> {
  const startedAt = Date.now();
  for (;;) {
    try {
      await mkdir(INBOX_LOCK);
      return async () => {
        await rm(INBOX_LOCK, { recursive: true, force: true });
      };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      try {
        const info = await stat(INBOX_LOCK);
        if (Date.now() - info.mtimeMs > LOCK_TIMEOUT_MS) {
          await rm(INBOX_LOCK, { recursive: true, force: true });
          continue;
        }
      } catch {
        continue;
      }
      if (Date.now() - startedAt > LOCK_TIMEOUT_MS) {
        throw new Error("Timed out waiting for the E2E inbox fixture lock");
      }
      await new Promise((resolve) => setTimeout(resolve, 60 + Math.random() * 120));
    }
  }
}

/**
 * Serializes inbox specs (two browser projects share one E2E inbox identity),
 * wipes the owner's leftovers, seeds seven pending items relative to now, and
 * guarantees cleanup even when assertions fail.
 */
export async function withInboxSeed(
  run: (userId: string) => Promise<void>,
): Promise<void> {
  const release = await acquireInboxLock();
  const userId = await ensureE2eUser(E2E_INBOX_EMAIL);
  try {
    await cleanupOwnerData(userId);
    const now = Date.now();
    await seedInboxItems(
      userId,
      SEED_TEXTS.map((seed) => ({
        rawText: seed.rawText,
        createdAt: new Date(now - seed.agoMs),
      })),
    );
    await run(userId);
  } finally {
    try {
      await cleanupOwnerData(userId);
    } finally {
      await release();
    }
  }
}

export { SEED_TEXTS };
