import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    // 5173 Race of Scorpions ... 5179 The Founder's Ledger, 5180 The House of Niccolò.
    port: Number(process.env.PORT) || 5180,
  },
});
