import { lstat } from "node:fs/promises";
import { dirname, join } from "node:path";

// Other verification files under .well-known belong to their respective site owners.
export const readingFiles = [
  "read/index.html",
  "read/read.js",
  "read/styles.css",
  ".well-known/assetlinks.json",
  ".well-known/apple-app-site-association",
];

// The public-tree walker checks whole roots. These nested files need their parent
// checked too, before a copy can follow a link outside the checkout.
export async function checkReadingPaths(root) {
  const directories = new Set(readingFiles.map(dirname));
  for (const path of [...directories, ...readingFiles]) {
    const info = await lstat(join(root, path)).catch((error) => {
      if (error.code !== "ENOENT") throw error;
    });
    if (info && !(directories.has(path) ? info.isDirectory() : info.isFile())) {
      throw new Error("Unsafe reading-link path: " + path);
    }
  }
}
