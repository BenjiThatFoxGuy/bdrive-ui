// Puts the official prebuilt PDF.js viewer into public/, so the UI serves it itself.
// To upgrade: change PDFJS_VERSION and SHA256 (listed on the GitHub release asset).
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { unzipSync } from "fflate";
import { PDFJS_VERSION } from "../src/utils/pdfjs";

const SHA256 = "55138aa33b5f1f6f68809895338b947f395f344eb6381d424b2420d6daa6a844";
const URL = `https://github.com/mozilla/pdf.js/releases/download/v${PDFJS_VERSION}/pdfjs-${PDFJS_VERSION}-legacy-dist.zip`;

const root = join(import.meta.dir, "..", "public", "pdfjs");
const target = join(root, PDFJS_VERSION);

if (!existsSync(target)) {
  const response = await fetch(URL);
  if (!response.ok) {
    throw new Error(`PDF.js download failed: ${response.status} ${URL}`);
  }
  const zip = new Uint8Array(await response.arrayBuffer());
  const digest = createHash("sha256").update(zip).digest("hex");
  if (digest !== SHA256) {
    throw new Error(`PDF.js checksum mismatch: got ${digest}`);
  }

  // Unpack beside the target and rename, so an interrupted run is not mistaken for a finished one.
  const partial = `${target}.partial`;
  await rm(root, { recursive: true, force: true });
  for (const [name, data] of Object.entries(unzipSync(zip))) {
    // Source maps and the sample document only add weight to the server binary.
    if (name.endsWith("/") || name.endsWith(".map") || name.endsWith(".pdf")) {
      continue;
    }
    const path = join(partial, name);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, data);
  }
  await rename(partial, target);
  console.log(`PDF.js ${PDFJS_VERSION} unpacked into public/pdfjs`);
}
