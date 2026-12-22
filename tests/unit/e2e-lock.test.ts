import { mkdir, readFile, rm, stat, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { acquireE2eLock } from "../e2e/helpers/lock";

const lockNames: string[] = [];

function uniqueName(label: string): string {
  const name = `test-${label}-${process.pid}-${Math.random().toString(36).slice(2)}`;
  lockNames.push(name);
  return name;
}

function lockPath(name: string): string {
  return join(tmpdir(), `milife-e2e-${name}.lock`);
}

afterEach(async () => {
  for (const name of lockNames.splice(0)) {
    await rm(lockPath(name), { recursive: true, force: true });
  }
});

describe("acquireE2eLock", () => {
  it("serializes concurrent acquirers", async () => {
    const name = uniqueName("serial");
    const order: string[] = [];

    const hold = async (label: string) => {
      const release = await acquireE2eLock(name, { timeoutMs: 5_000, staleMs: 5_000 });
      order.push(`${label}:in`);
      await new Promise((resolve) => setTimeout(resolve, 120));
      order.push(`${label}:out`);
      await release();
    };

    await Promise.all([hold("a"), hold("b")]);

    expect(order).toEqual(["a:in", "a:out", "b:in", "b:out"]);
  });

  it("reclaims a stale lock", async () => {
    const name = uniqueName("stale");
    const path = lockPath(name);
    await mkdir(path);
    await writeFile(join(path, "owner"), "dead:holder");
    const past = new Date(Date.now() - 60_000);
    await utimes(path, past, past);

    const release = await acquireE2eLock(name, { timeoutMs: 2_000, staleMs: 500 });
    const owner = await readFile(join(path, "owner"), "utf8");
    expect(owner).not.toBe("dead:holder");

    await release();
    await expect(stat(path)).rejects.toThrow();
  });

  it("does not delete a lock that was reclaimed by another owner", async () => {
    const name = uniqueName("stolen");
    const path = lockPath(name);
    const release = await acquireE2eLock(name, { timeoutMs: 2_000, staleMs: 5_000 });

    // Simulate a waiter that reclaimed the lock: the directory is recreated
    // with a different owner while the first holder is still running.
    await rm(path, { recursive: true, force: true });
    await mkdir(path);
    await writeFile(join(path, "owner"), "thief:owner");

    await release();

    const owner = await readFile(join(path, "owner"), "utf8");
    expect(owner).toBe("thief:owner");
  });
});
