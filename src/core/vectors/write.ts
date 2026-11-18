/**
 * Golden-vector writer/checker for the Android port.
 *
 * The web suite exports JSON input/expected cases to `spec/vectors/<fn>.json`;
 * the Kotlin port's tests replay them. Two modes:
 *  - `VECTORS=write` (`npm run vectors`) writes the file.
 *  - default (`npm test`) CHECKS: rebuilds the cases in memory and fails when
 *    they differ from the committed file, so a formula change without
 *    regenerated vectors turns the web suite red.
 *
 * Test-only helper (uses node:fs); never import from app code.
 */
import { createHash } from "node:crypto";
import { execSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

export interface VectorCase {
  name: string;
  input: unknown;
  expected: unknown;
}
export interface VectorTolerance {
  abs: number;
  rel: number;
}
export interface VectorFile {
  fn: string;
  specVersion: number;
  tolerance?: VectorTolerance;
  generatedBy: { core: string; seedHashes: Record<string, string> };
  cases: VectorCase[];
}

const ROOT = resolve(__dirname, "../../..");
export const VECTORS_DIR = resolve(ROOT, "spec/vectors");
export const SEED_OUT_DIR = resolve(ROOT, "spec/seed");
const DATA_DIR = resolve(ROOT, "public/data");

export const isWriteMode = () => process.env.VECTORS === "write";

export const sha256 = (bytes: Buffer | string) =>
  createHash("sha256").update(bytes).digest("hex");

function gitSha(): string {
  try {
    return execSync("git rev-parse HEAD", { cwd: ROOT, stdio: ["ignore", "pipe", "ignore"] })
      .toString()
      .trim();
  } catch {
    return "unknown";
  }
}

/** sha256 of each named file under `public/data/` (or `spec/seed/` as fallback). */
function hashSeeds(files: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of [...files].sort()) {
    const p = [resolve(DATA_DIR, f), resolve(SEED_OUT_DIR, f)].find(existsSync);
    if (!p) throw new Error(`seed file not found: ${f}`);
    out[f] = sha256(readFileSync(p));
  }
  return out;
}

/** File names referenced by `{"$seed": "<file>"}` objects anywhere in `value`. */
export function collectSeedRefs(value: unknown, out: Set<string>): void {
  if (Array.isArray(value)) {
    for (const v of value) collectSeedRefs(v, out);
  } else if (value && typeof value === "object") {
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj);
    if (keys.length === 1 && keys[0] === "$seed" && typeof obj.$seed === "string") {
      out.add(obj.$seed);
    } else {
      for (const k of keys) collectSeedRefs(obj[k], out);
    }
  }
}

/**
 * Write (VECTORS=write) or check (default) `spec/vectors/<fn>.json`.
 * Seeds referenced via `{"$seed": file}` in any case input are hashed automatically;
 * `seedFiles` only needs to list seeds used without a reference.
 */
export function writeVectors(
  fn: string,
  specVersion: number,
  cases: VectorCase[],
  tolerance?: VectorTolerance,
  seedFiles: string[] = [],
): void {
  const refs = new Set(seedFiles);
  for (const c of cases) collectSeedRefs(c.input, refs);
  const file: VectorFile = {
    fn,
    specVersion,
    ...(tolerance ? { tolerance } : {}),
    generatedBy: { core: gitSha(), seedHashes: hashSeeds([...refs]) },
    cases,
  };
  const path = resolve(VECTORS_DIR, `${fn}.json`);
  if (isWriteMode()) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, JSON.stringify(file) + "\n");
    return;
  }
  if (!existsSync(path)) {
    throw new Error(`${path} is missing — run \`npm run vectors\` and commit spec/vectors/.`);
  }
  const committed = JSON.parse(readFileSync(path, "utf-8")) as VectorFile;
  // generatedBy.core is ignored (it changes every commit); seedHashes + cases are compared.
  const strip = (f: VectorFile) =>
    JSON.stringify({
      fn: f.fn,
      specVersion: f.specVersion,
      tolerance: f.tolerance ?? null,
      seedHashes: f.generatedBy.seedHashes,
      cases: f.cases,
    });
  if (strip(committed) !== strip(JSON.parse(JSON.stringify(file)))) {
    throw new Error(
      `spec/vectors/${fn}.json is stale — core logic or seed data changed. ` +
        `Run \`npm run vectors\` and commit the result.`,
    );
  }
}

/** Write (VECTORS=write) or check a seed-style JSON under `spec/seed/`. */
export function writeSeedFile(name: string, data: unknown): void {
  const path = resolve(SEED_OUT_DIR, name);
  const text = JSON.stringify(data, null, 2) + "\n";
  if (isWriteMode()) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
    return;
  }
  if (!existsSync(path) || readFileSync(path, "utf-8") !== text) {
    throw new Error(`spec/seed/${name} is stale — run \`npm run vectors\` and commit it.`);
  }
}
