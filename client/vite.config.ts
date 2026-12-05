import react from "@vitejs/plugin-react";
import { createHash } from "node:crypto";
import { defineConfig, type Plugin } from "vite";

/**
 * Subresource Integrity: stamp every built <script> and stylesheet with a
 * sha384 hash so the browser refuses a modified copy (e.g. from a CDN or cache).
 * Note SRI cannot protect against a compromised origin that also rewrites
 * index.html — see docs/THREAT_MODEL.md, T2.
 */
function subresourceIntegrity(): Plugin {
  return {
    name: "wellstack-sri",
    apply: "build",
    enforce: "post",
    transformIndexHtml: {
      order: "post",
      handler(html, ctx) {
        const bundle = ctx.bundle;
        if (!bundle) return html;
        const sri = (file: string) => {
          const item = bundle[file.replace(/^\//, "")];
          if (!item) throw new Error(`SRI: ${file} not in bundle`);
          const source = item.type === "chunk" ? item.code : item.source;
          return `sha384-${createHash("sha384").update(source).digest("base64")}`;
        };
        return html.replace(/<(script|link)\b([^>]*?)\s(src|href)="([^"]+\.(?:js|css))"([^>]*)>/g, (tag, el, pre, attr, url, post) =>
          url.startsWith("/assets/") ? `<${el}${pre} ${attr}="${url}" integrity="${sri(url)}"${post}>` : tag,
        );
      },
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
