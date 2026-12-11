import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    // 5173 is Race of Scorpions' client, 5174 is Niccolo.
    port: Number(process.env.PORT) || 5175,
  },
});
