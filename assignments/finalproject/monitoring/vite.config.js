import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { folderMode } from "./server/folderMode.js";

export default defineConfig({
  plugins: [folderMode(fileURLToPath(new URL("./.covert-garden/", import.meta.url)))],
  server: {
    host: "127.0.0.1",
    port: 5174,
    cors: false,
    fs: { deny: [".env", ".env.*", "*.{crt,pem}", "**/.git/**", "**/.covert-garden/**"] },
    watch: { ignored: "**/.covert-garden/**" }
  },
  preview: { host: "127.0.0.1", port: 4173, cors: false },
  base: "./",
  build: {
    rollupOptions: {
      input: {
        monitoring: fileURLToPath(new URL("./index.html", import.meta.url)),
        garden: fileURLToPath(new URL("./garden/index.html", import.meta.url)),
        gallery: fileURLToPath(new URL("./gallery/index.html", import.meta.url))
      }
    }
  }
});
