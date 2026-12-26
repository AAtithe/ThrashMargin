import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    // 5173 to 5182 are the other games' dev servers.
    port: Number(process.env.PORT) || 5183,
  },
});
