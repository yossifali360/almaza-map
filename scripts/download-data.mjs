import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const DATA = path.join(ROOT, "public", "data");
const PLACE =
  "https://proximiio.ams3.cdn.digitaloceanspaces.com/51baa989-7941-4647-b5c4-54f12c03ea98";

async function download(url, dest) {
  console.log("GET", url);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, buf);
  return buf;
}

async function downloadJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.json();
}

async function main() {
  fs.mkdirSync(path.join(DATA, "amenities"), { recursive: true });
  fs.mkdirSync(path.join(DATA, "images"), { recursive: true });

  for (const name of [
    "places.json",
    "floors.json",
    "amenities.json",
    "kiosks.json",
    "style.json",
  ]) {
    await download(`${PLACE}/${name}`, path.join(DATA, name));
  }

  const features = [];
  for (let i = 1; i <= 20; i++) {
    const url = `${PLACE}/features-${i}.json`;
    try {
      const fc = await downloadJson(url);
      if (fc?.features?.length) {
        features.push(...fc.features);
        console.log(`features-${i}: ${fc.features.length}`);
      } else break;
    } catch {
      console.log(`features-${i}: stop`);
      break;
    }
  }

  const geojson = { type: "FeatureCollection", features };
  fs.writeFileSync(
    path.join(DATA, "features.geojson"),
    JSON.stringify(geojson)
  );
  console.log("merged features:", features.length);

  const amenities = JSON.parse(
    fs.readFileSync(path.join(DATA, "amenities.json"), "utf8")
  );
  for (const a of amenities) {
    const id = a.id;
    if (!id) continue;
    const url = `${PLACE}/amenities/${id}.png`;
    const dest = path.join(DATA, "amenities", `${id.replace(/:/g, "_")}.png`);
    try {
      await download(url, dest);
    } catch (e) {
      console.warn("amenity skip", id, e.message);
    }
  }

  // Patch style: ensure openmaptiles + empty geojson sources ready for runtime
  const style = JSON.parse(
    fs.readFileSync(path.join(DATA, "style.json"), "utf8")
  );
  if (Array.isArray(style)) {
    // styles.json form — save first
    fs.writeFileSync(
      path.join(DATA, "style.json"),
      JSON.stringify(style[0], null, 2)
    );
  }

  console.log("done");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
