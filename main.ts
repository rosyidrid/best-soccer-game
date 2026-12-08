// NINETY — a small soccer epic: the entry's hand-in program.
//
// game/ is the game itself: plain static files a desktop browser loads offline (game/index.html and
// the ES modules it imports, no library and no network request). screenshots/ holds the pictures the
// judge reads. This program copies both, beside itself, into the output directory and writes
// dossier.json — the run's totals, the game's sources and the screenshots — with the vendored
// make.fun library. Everything is the standard library; nothing is fetched.
//
//   node serve.ts                                      # play it at http://localhost:8080
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts # write out/dossier.json + out/game
//
// The grader's container stands at /output; MAKEFUN_OUTPUT_DIR names a local stand-in for it.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { closeSync, lstatSync, openSync, readdirSync, readSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier,
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  DossierError,
  GAME_PATH_MAX_BYTES,
  INDEX_HTML_MAX_BYTES,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const OUT = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// text_max_bytes is the only cap that changes what the dossier holds; the rest copy the scorer's
// gate so a local run refuses exactly what the grader would: at most 4 screenshots and each at
// most 256 KiB; at most 993 files and directories under game/ and 48 MiB of them; every path under
// game/ at most 1,000 bytes. game/ shares /output's own 1,000-entry cap with screenshots/ and
// dossier.json.
const CAPS: DossierCaps = {
  text_max_bytes: 160 * 1024,
  screenshots: { max: 4, max_bytes: 256 * 1024 },
  game_max_files: 993,
  game_max_bytes: 48 * 1024 * 1024,
  game_path_max_bytes: 1000,
};

mkdirSync(OUT, { recursive: true });
cpSync(join(ROOT, 'game'), join(OUT, 'game'), { recursive: true });
mkdirSync(join(OUT, 'screenshots'), { recursive: true });
const shotsDir = join(ROOT, 'screenshots');
if (existsSync(shotsDir)) cpSync(shotsDir, join(OUT, 'screenshots'), { recursive: true });

try {
  writeFileSync(join(OUT, 'dossier.json'), buildDossier(OUT, CAPS));
} catch (error) {
  if (!(error instanceof DossierError)) throw error;
  // buildDossier halts at its first refusal; instead name every refusal it would meet, each with the
  // cap it is over, so a local run shows the whole list before the grader sees one line of it.
  console.error(refusalReport(OUT, CAPS, error));
  process.exitCode = 1;
}

// ------------------------------------------------------- refusal report (the same shape every kit's main.ts prints)

/** Each refusal buildDossier would make of `dir`, one line per problem, game/ before screenshots/. */
function refusalReport(dir: string, caps: DossierCaps, error: Error): string {
  let found: string[] = [];
  try {
    found = [...gameRefusals(dir, caps), ...screenshotRefusals(dir, caps)];
  } catch {
    // A file that vanished mid-walk; buildDossier's own words below still name what it refused.
  }
  if (found.length === 0) return `main.ts: no dossier.json written: ${error.message}`;
  return [
    `main.ts: no dossier.json written: buildDossier refuses this entry (${found.length === 1 ? '1 reason' : `${found.length} reasons`}):`,
    ...found.map((line) => `  ${line}`),
    `(buildDossier stopped at the first it met: ${error.message})`,
  ].join('\n');
}

const bytes = (value: number): string => value.toLocaleString('en-US');

function isDirectory(path: string): boolean {
  try {
    return lstatSync(path).isDirectory();
  } catch {
    return false;
  }
}

/** What a game/ tree is missing or past its caps: the walk buildDossier makes, refusals and all. */
function gameRefusals(dir: string, caps: DossierCaps): string[] {
  const found: string[] = [];
  const tree = join(dir, 'game');
  const maxEntries = caps.game_max_files ?? Infinity;
  const maxBytes = caps.game_max_bytes ?? Infinity;
  const maxPathBytes = caps.game_path_max_bytes ?? GAME_PATH_MAX_BYTES;
  if (!isDirectory(tree)) {
    found.push('dossier: game/ is missing or not a directory (it is a directory of static files, its index.html at its root)');
    return found;
  }

  const files: { path: string; bytes: number }[] = [];
  const directories: string[] = [];
  const longPaths: string[] = [];
  const perTop = new Map<string, number>();
  let entries = 0;
  const stack = [''];
  while (stack.length > 0) {
    const rel = stack.pop()!;
    let listing: string[];
    try {
      listing = readdirSync(rel === '' ? tree : join(tree, rel), { withFileTypes: true }).map((entry) => entry.name);
    } catch {
      found.push(`dossier: game/${rel} cannot be read`);
      continue;
    }
    for (const name of listing) {
      const path = rel === '' ? name : `${rel}/${name}`;
      const pathBytes = Buffer.byteLength(path);
      if (pathBytes > maxPathBytes) longPaths.push(`dossier cap: game/${path} is a path of ${bytes(pathBytes)} bytes (max ${bytes(maxPathBytes)})`);
      entries += 1;
      const top = path.split('/')[0]!;
      const stat = lstatSync(join(tree, path));
      if (stat.isDirectory()) {
        directories.push(path);
        stack.push(path);
      } else if (stat.isFile()) {
        files.push({ path, bytes: stat.size });
      } else {
        found.push(`dossier: game/${path} is a symbolic link or special file (game/ holds plain files and directories only)`);
      }
      if (rel !== '') perTop.set(top, (perTop.get(top) ?? 0) + 1);
    }
  }

  found.push(...longPaths.slice(0, 5));
  if (longPaths.length > 5) found.push(`dossier cap: ... and ${bytes(longPaths.length - 5)} more paths under game/ over ${bytes(maxPathBytes)} bytes`);
  if (entries > maxEntries) {
    const most = [...perTop].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([top, count]) => `game/${top}/ (${bytes(count)})`);
    found.push(`dossier cap: game/ has ${bytes(entries)} files and directories (max ${bytes(maxEntries)})${most.length > 0 ? `; the most in ${most.join(', ')}` : ''}`);
  }
  const total = files.reduce((sum, file) => sum + file.bytes, 0);
  if (total > maxBytes) {
    const largest = [...files].sort((a, b) => b.bytes - a.bytes).slice(0, 3).map((file) => `game/${file.path} (${bytes(file.bytes)} bytes)`);
    found.push(`dossier cap: game/'s files come to ${bytes(total)} bytes (max ${bytes(maxBytes)}); the largest: ${largest.join(', ')}`);
  }

  const index = files.find((file) => file.path === 'index.html');
  if (directories.includes('index.html')) found.push('dossier: game/index.html is a directory, not the page');
  else if (index === undefined) found.push("dossier: game/index.html is missing (the page a browser opens, at game/'s root)");
  else if (index.bytes > INDEX_HTML_MAX_BYTES) found.push(`dossier cap: game/index.html is ${bytes(index.bytes)} bytes (max ${bytes(INDEX_HTML_MAX_BYTES)})`);

  return found;
}

/** What screenshots/ is missing, or a screenshot past the count, size, name or format rule. */
function screenshotRefusals(dir: string, caps: DossierCaps): string[] {
  const found: string[] = [];
  const shots = join(dir, 'screenshots');
  const maxShots = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const maxBytes = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
  if (!isDirectory(shots)) {
    found.push('dossier: screenshots/ is missing or not a directory (it holds your PNG or JPEG screenshots, the first by name the cover)');
    return found;
  }

  const names = readdirSync(shots, { withFileTypes: true })
    .filter((entry) => entry.isFile() && !entry.name.startsWith('.'))
    .map((entry) => entry.name)
    .sort();
  if (names.length === 0) found.push('dossier: screenshots/ holds no image (the first by name is the cover)');
  if (names.length > maxShots) found.push(`dossier cap: screenshots/ has ${bytes(names.length)} files (max ${bytes(maxShots)}): ${names.join(', ')}`);

  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  for (const name of names) {
    const path = join(shots, name);
    if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) {
      found.push(`dossier: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters, not starting with . or -`);
    }
    const size = lstatSync(path).size;
    if (size > maxBytes) found.push(`dossier cap: screenshots/${name} is ${bytes(size)} bytes (max ${bytes(maxBytes)})`);
    const head = Buffer.alloc(8);
    const handle = openSync(path, 'r');
    try {
      readSync(handle, head, 0, 8, 0);
    } finally {
      closeSync(handle);
    }
    const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
    if (!head.equals(png) && !isJpeg) {
      found.push(`dossier: screenshots/${name} is neither a PNG nor a JPEG (screenshots/ holds only the images: keep a file such as shots.json beside it)`);
    }
  }
  return found;
}
