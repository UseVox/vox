import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { powerApps } from "@microsoft/power-apps-vite/plugin";

export default defineConfig(({ mode }) => {
  if (mode === "demo") {
    return {
      publicDir: "demo/public",
      build: { outDir: "dist-demo" },
      plugins: [react(), {
        name: "vox-static-demo",
        transformIndexHtml(html) {
          return html.replace("<title>Vox</title>", '<title>Vox · Interactive demo</title><link rel="icon" href="/favicon.svg">');
        },
        generateBundle() {
          for (const id of this.getModuleIds()) {
            if (id.includes("/node_modules/@microsoft/power-apps/")) this.error("The static demo must not bundle Power Apps");
          }
        },
      }],
      resolve: { alias: [{ find: /^@microsoft\/power-apps\/(app|data)$/, replacement: fileURLToPath(new URL("./demo/client.ts", import.meta.url)) }] },
    };
  }
  return { plugins: [react(), powerApps()] };
});
