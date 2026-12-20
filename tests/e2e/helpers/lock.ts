import { mkdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * Cross-worker mutex for E2E specs that mutate shared owner data (e.g. seeding
 * and toggling the same plans). Every browser project runs the same spec in
 * parallel against one E2E identity, so the fixture holds this lock for the
 * duration of the test and the sibling project waits its turn.
 */
export async function acquireE2eLock(
  name: string,
  options: { timeoutMs?: number; staleMs?: number } = {},
): Promise<() => Promise<void>> {
  const timeoutMs = options.timeoutMs ?? 150_000;
  const staleMs = options.staleMs ?? 150_000;
  const path = join(tmpdir(), `milife-e2e-${name}.lock`);
  const startedAt = Date.now();

  for (;;) {
    try {
      await mkdir(path);
      return async () => {
        await rm(path, { recursive: true, force: true });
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
