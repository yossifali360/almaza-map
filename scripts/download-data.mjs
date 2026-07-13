/**
 * Optional check that local seed files exist under `public/data`.
 *
 * Runtime map data comes from the Laravel API (not an external map vendor).
 * Keep local JSON/GeoJSON under `public/data` and seed via:
 *   npm run seed:map
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const DATA = path.join(ROOT, "public", "data");

function main() {
  const required = [
    "places.json",
    "floors.json",
    "amenities.json",
    "features.geojson",
  ];
  const missing = required.filter((name) => !fs.existsSync(path.join(DATA, name)));
  if (missing.length) {
    console.error(
      "Missing local seed files in public/data:\n  - " + missing.join("\n  - "),
    );
    console.error(
      "Add your mall JSON/GeoJSON locally, then run: npm run seed:map",
    );
    process.exit(1);
  }
  console.log("Local seed files present in public/data:");
  for (const name of required) {
    const p = path.join(DATA, name);
    const size = fs.statSync(p).size;
    console.log(`  ${name} (${size} bytes)`);
  }
  console.log("Ready. Run: npm run seed:map");
}

main();
