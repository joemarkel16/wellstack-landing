import react from "@vitejs/plugin-react";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { defineConfig, type Plugin } from "vite";

/**
 * Subresource Integrity: stamp every built <script> and stylesheet with a
 * sha384 hash so the browser refuses a modified copy (e.g. from a CDN or cache).
 * Note SRI cannot protect against a compromised origin that also rewrites
 * index.html — see docs/THREAT_MODEL.md, T2.
 */
function subresourceIntegrity(): Plugin {
  let outDir = "dist";
  return {
    name: "wellstack-sri",
    apply: "build",
    enforce: "post",
    configResolved(c) {
      outDir = c.build.outDir;
    },
    // Hash the files as written: chunk code can still change after transformIndexHtml runs
    // (e.g. preload lists for lazily loaded modules), which would make the hash wrong.
    writeBundle() {
      const index = join(outDir, "index.html");
      const html = readFileSync(index, "utf8");
      const sri = (url: string) => `sha384-${createHash("sha384").update(readFileSync(join(outDir, url))).digest("base64")}`;
      writeFileSync(
        index,
        html.replace(/<(script|link)\b([^>]*?)\s(src|href)="([^"]+\.(?:js|css))"([^>]*)>/g, (tag, el, pre, attr, url, post) =>
          url.startsWith("/assets/") && !/\sintegrity=/.test(tag) ? `<${el}${pre} ${attr}="${url}" integrity="${sri(url)}"${post}>` : tag,
        ),
      );
    },
  };
}

export default defineConfig({
  plugins: [react(), subresourceIntegrity()],
  server: {
    port: 5173,
    proxy: { "/api": "http://localhost:8787" },
  },
  build: { sourcemap: false },
});
