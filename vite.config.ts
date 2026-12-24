import { defineConfig } from "vite";
export default defineConfig({
  build: { target: "es2022", outDir: "dist", emptyOutDir: true },
  // The playtest's usage-events run opens the local build as deckprint.playtest.brightloopapps.com (tests/playtest.ts).
  preview: { allowedHosts: ["deckprint.playtest.brightloopapps.com"] },
});
