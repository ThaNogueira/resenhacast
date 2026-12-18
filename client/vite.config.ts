import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Em dev, o Vite roda em :5173 e faz proxy do signaling para o server em :3000.
// Em produção, o build vai para ../server/public e o server serve tudo sozinho.
export default defineConfig({
  plugins: [react()],
  build: {
    outDir: "../server/public",
    emptyOutDir: true,
    rollupOptions: {
      output: {
        manualChunks: {
          "vendor-react": ["react", "react-dom"],
          "vendor-livekit": ["livekit-client"],
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      "/api": "http://localhost:3000",
      "/ws": { target: "ws://localhost:3000", ws: true },
      "/config": "http://localhost:3000",
      "/health": "http://localhost:3000",
    },
  },
});
