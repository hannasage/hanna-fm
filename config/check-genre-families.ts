/**
 * Checks a genre families file and prints what is wrong. Run it with `npm run config:check`.
 * With no argument it checks `config/genre-families.json`. With one argument it checks that file.
 * Each family color must reach 3:1 against the light and the dark page background, read from src/app/globals.css.
 * Run it from the repository root. Exit 0 when the file is valid, 1 when it is not or cannot be read. Needs Node 22.18 or later.
 */
import { readFileSync } from "node:fs";
import { validateGenreFamilies } from "../src/lib/genre-families.ts";
import { readPageBackgrounds } from "../src/lib/page-backgrounds.ts";

const DEFAULT_PATH = "config/genre-families.json";
const path = process.argv[2] ?? DEFAULT_PATH;

let text: string;
try {
  text = readFileSync(path, "utf8");
} catch {
  process.stderr.write(`could not read ${path}\n`);
  process.exit(1);
}

let value: unknown;
try {
  value = JSON.parse(text);
} catch {
  process.stderr.write(`${path} is not valid JSON\n`);
  process.exit(1);
}

// The page backgrounds come from the stylesheet, the one place they are written.
let backgrounds;
try {
  backgrounds = readPageBackgrounds(readFileSync("src/app/globals.css", "utf8"));
} catch (error) {
  process.stderr.write(`could not read the page backgrounds from src/app/globals.css: ${(error as Error).message}\n`);
  process.exit(1);
}

const problems = validateGenreFamilies(value, backgrounds);
if (problems.length > 0) {
  process.stderr.write(`${path} has ${problems.length} problem${problems.length === 1 ? "" : "s"}:\n${problems.map((line) => `  ${line}`).join("\n")}\n`);
  process.exit(1);
}
process.stdout.write(`${path} is valid\n`);
