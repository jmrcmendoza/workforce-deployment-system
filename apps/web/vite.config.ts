import { defineConfig } from "vite";
import tailwind from "@tailwindcss/vite";

export default defineConfig({
  plugins: [tailwind()],
  esbuild: { jsx: "automatic" },
  server: { proxy: { "/api": "http://127.0.0.1:3001" } },
});
