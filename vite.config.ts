import "dotenv/config";
import { defineConfig } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
export default defineConfig({
  plugins: [
    tanstackStart(),
    nitro({
      preset: "vercel",
      // The homepage is the same for every visitor: serve it from Vercel's cache until the next
      // deploy instead of running a function per view. Remove this if it ever shows per-user content.
      routeRules: { "/": { isr: { expiration: false, allowQuery: [] } } },
    }),
    react(),
  ],
});
