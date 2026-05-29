/**
 * Ensures de/es/it/fr translation.json files have the same deep key paths as en.
 * Run: node scripts/check-translation-keys.mjs
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const localesDir = join(__dirname, "../src/locales");

function collectKeys(obj, prefix = "") {
  if (obj === null || typeof obj !== "object" || Array.isArray(obj)) {
    return new Set(prefix ? [prefix] : []);
  }
  const keys = new Set();
  for (const k of Object.keys(obj)) {
    const path = prefix ? `${prefix}.${k}` : k;
    keys.add(path);
    const child = obj[k];
    if (child !== null && typeof child === "object" && !Array.isArray(child)) {
      for (const c of collectKeys(child, path)) keys.add(c);
    }
  }
  return keys;
}

function load(locale) {
  const raw = readFileSync(join(localesDir, locale, "translation.json"), "utf8");
  return JSON.parse(raw);
}

const en = load("en");
const enKeys = collectKeys(en);
const locales = ["de", "es", "it", "fr"];
let failed = false;

for (const loc of locales) {
  const data = load(loc);
  const locKeys = collectKeys(data);
  const missing = [...enKeys].filter((k) => !locKeys.has(k)).sort();
  const extra = [...locKeys].filter((k) => !enKeys.has(k)).sort();
  if (missing.length || extra.length) {
    failed = true;
    console.error(`\n[${loc}] Key mismatch vs en:`);
    if (missing.length) {
      console.error(`  Missing (${missing.length}):`);
      missing.forEach((k) => console.error(`    - ${k}`));
    }
    if (extra.length) {
      console.error(`  Extra (${extra.length}):`);
      extra.forEach((k) => console.error(`    + ${k}`));
    }
  }
}

if (failed) {
  console.error("\ncheck-translation-keys: FAILED\n");
  process.exit(1);
}

console.log("check-translation-keys: OK (en, de, es, it, fr deep keys match)\n");
