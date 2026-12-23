import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, stat, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const OWNER_FILE = "owner";

async function releaseIfOwned(path: string, owner: string): Promise<void> {
  let current: string;
  try {
    current = await readFile(join(path, OWNER_FILE), "utf8");
  } catch {
    // Lock already gone, or stolen before the owner file landed: nothing to do.
    return;
  }
  if (current !== owner) return; // A waiter reclaimed a stale lock and owns it now.
  await rm(path, { recursive: true, force: true });
}

/**
 * Cross-worker mutex for E2E specs that mutate shared owner data (e.g. seeding
 * and toggling the same plans). Every browser project runs the same spec in
 * parallel against one E2E identity, so the fixture holds this lock for the
 * duration of the test and the sibling project waits its turn.
 *
 * The holder refreshes the lock's mtime every `staleMs / 3`, so a slow runner
 * keeps its claim, and a release only removes the lock while it still owns it —
 * reclaiming a stale lock must never delete the new holder's claim.
 */
export async function acquireE2eLock(
  name: string,
  options: { timeoutMs?: number; staleMs?: number } = {},
): Promise<() => Promise<void>> {
  const timeoutMs = options.timeoutMs ?? 240_000;
  const staleMs = options.staleMs ?? 600_000;
  const path = join(tmpdir(), `milife-e2e-${name}.lock`);
  const owner = `${process.pid}:${randomUUID()}`;
  const startedAt = Date.now();

  for (;;) {
    try {
      await mkdir(path);
      try {
        await writeFile(join(path, OWNER_FILE), owner);
      } catch (error) {
        await rm(path, { recursive: true, force: true });
        throw error;
      }
      const heartbeat = setInterval(
        () => {
          const now = new Date();
          void utimes(path, now, now).catch(() => {});
        },
        Math.max(1_000, Math.floor(staleMs / 3)),
      );
      heartbeat.unref?.();
      return async () => {
        clearInterval(heartbeat);
        await releaseIfOwned(path, owner);
      };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      try {
        const info = await stat(path);
        if (Date.now() - info.mtimeMs > staleMs) {
          await rm(path, { recursive: true, force: true });
          continue;
        }
      } catch {
        continue;
      }
      if (Date.now() - startedAt > timeoutMs) {
        throw new Error(`Timed out waiting for E2E lock "${name}"`);
      }
      await new Promise((resolve) => setTimeout(resolve, 80 + Math.random() * 120));
    }
  }
}
