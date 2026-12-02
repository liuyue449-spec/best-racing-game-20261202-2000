// Sunset Ridge Grand Prix — entry program (Node 22, standard library only).
// It hands the game in: copies game/ and screenshots/ from beside this file
// to /output (or MAKEFUN_OUTPUT_DIR outside the grader) and writes
// /output/dossier.json with the vendored make.fun library, exactly as the
// kit's starter does. The grader runs it twice and the two runs must write
// the same bytes; everything here is a plain deterministic copy, so they do.
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's caps for a game entry: dossier text, screenshots, and the
// game tree. buildDossier enforces them; the checks below only report all
// of them at once when buildDossier refuses at the first one it meets.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(refusalReport(out, err));
  process.exitCode = 1;
}

// ---- refusal report: every rule the entry breaks, one line each ----

const fmt = (v: number): string => v.toLocaleString('en-US');

function isDir(path: string): boolean {
  try { return lstatSync(path).isDirectory(); } catch { return false; }
}

function readDir(path: string, found: string[], shown: string) {
  try { return readdirSync(path, { withFileTypes: true }); } catch {
    found.push(`dossier: ${shown} cannot be read`);
    return [];
  }
}

// game/: plain files and directories only, within the file/byte/path caps.
function checkGameTree(dir: string, found: string[]): void {
  const gameDir = join(dir, 'game');
  if (!isDir(gameDir)) {
    found.push('dossier: game/ is missing or not a directory');
    return;
  }
  let entries = 0;
  let bytes = 0;
  let indexBytes: number | null = null;
  const stack: string[] = [''];
  while (stack.length > 0) {
    const rel = stack.pop()!;
    for (const e of readDir(rel === '' ? gameDir : join(gameDir, rel), found, `game/${rel}`)) {
      const path = rel === '' ? e.name : `${rel}/${e.name}`;
      if (Buffer.byteLength(path) > caps.game_path_max_bytes!) {
        found.push(`dossier cap: game/${path} is a path of ${fmt(Buffer.byteLength(path))} bytes (max ${fmt(caps.game_path_max_bytes!)})`);
      }
      entries++;
      const st = lstatSync(join(gameDir, path));
      if (st.isDirectory()) stack.push(path);
      else if (st.isFile()) {
        bytes += st.size;
        if (path === 'index.html') indexBytes = st.size;
      } else {
        found.push(`dossier: game/${path} is a symbolic link or special file`);
      }
    }
  }
  if (entries > caps.game_max_files!) found.push(`dossier cap: game/ has ${fmt(entries)} files and directories (max ${fmt(caps.game_max_files!)})`);
  if (bytes > caps.game_max_bytes!) found.push(`dossier cap: game/ files come to ${fmt(bytes)} bytes (max ${fmt(caps.game_max_bytes!)})`);
  if (indexBytes === null) found.push('dossier: game/index.html is missing');
  else if (indexBytes > 1048576) found.push(`dossier cap: game/index.html is ${fmt(indexBytes)} bytes (max 1,048,576)`);
}

// screenshots/: 1 to 4 PNG or JPEG files with plain names.
function checkScreenshots(dir: string, found: string[]): void {
  const shotsDir = join(dir, 'screenshots');
  if (!isDir(shotsDir)) {
    found.push('dossier: screenshots/ is missing or not a directory');
    return;
  }
  const shots = readDir(shotsDir, found, 'screenshots/')
    .filter((e) => e.isFile() && !e.name.startsWith('.'))
    .map((e) => e.name)
    .sort();
  if (shots.length === 0) found.push('dossier: screenshots/ holds no image');
  if (shots.length > caps.screenshots!.max) {
    found.push(`dossier cap: screenshots/ has ${fmt(shots.length)} files (max ${fmt(caps.screenshots!.max)})`);
  }
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  for (const name of shots) {
    if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) {
      found.push(`dossier: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters, not starting with . or -`);
    }
    const path = join(shotsDir, name);
    const size = lstatSync(path).size;
    if (size > caps.screenshots!.max_bytes) {
      found.push(`dossier cap: screenshots/${name} is ${fmt(size)} bytes (max ${fmt(caps.screenshots!.max_bytes)})`);
    }
    const head = readFileSync(path).subarray(0, 8);
    if (!head.equals(png) && !(head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff)) {
      found.push(`dossier: screenshots/${name} is neither a PNG nor a JPEG`);
    }
  }
}

function refusalReport(dir: string, err: Error): string {
  const found: string[] = [];
  checkGameTree(dir, found);
  checkScreenshots(dir, found);
  if (found.length === 0) return `main.ts: no dossier.json written: ${err.message}`;
  return [
    `main.ts: no dossier.json written: buildDossier refuses this entry (${found.length} ${found.length === 1 ? 'reason' : 'reasons'}):`,
    ...found.map((line) => `  ${line}`),
    `(buildDossier stopped at the first it met: ${err.message})`,
  ].join('\n');
}
