import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The base comes from the build command, so one source builds for
// the site root (Freebuff Sites) and for /rubixel/ (GitHub Pages).
export default defineConfig({
  base: process.env.VITE_BASE || "/",
  plugins: [react()],
  server: { host: "0.0.0.0", port: 3000 },
});
