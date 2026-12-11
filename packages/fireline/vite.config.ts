import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    // 5173 Race of Scorpions, 5174 Niccolo, 5175 The Tea Race, 5176 Steady Eddie, 5177 Niccolò Rising.
    port: Number(process.env.PORT) || 5178,
  },
});
