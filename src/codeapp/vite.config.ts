import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { powerApps } from "@microsoft/power-apps-vite/plugin";

export default defineConfig(({ command, mode }) => {
  if (mode === "demo") {
    if (command !== "serve") throw new Error("Demo data is for local development only");
    return {
      plugins: [react()],
      resolve: { alias: [{ find: /^@microsoft\/power-apps\/(app|data)$/, replacement: fileURLToPath(new URL("./demo/client.ts", import.meta.url)) }] },
    };
  }
  return { plugins: [react(), powerApps()] };
});
