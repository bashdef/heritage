import { defineConfig } from "vite";
export default defineConfig({
  base: "./",
  server: {
    host: "127.0.0.1",
    fs: {
      deny: [
        "**/*.pdf",
        "**/.private/**",
        "**/.git/**",
        "**/.env*",
        "**/*.{pem,crt}",
      ],
    },
  },
});
