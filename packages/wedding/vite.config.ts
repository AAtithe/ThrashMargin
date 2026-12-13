import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        // React in its own file: it rarely changes, so a phone keeps it cached across deploys.
        manualChunks: id => (/node_modules\/(react|react-dom|scheduler)\//.test(id) ? 'react' : undefined),
      },
    },
  },
  server: {
    // 5173 Thrash Margin ... 5179 The Founder's Ledger, 5180 The House of Niccolò, 5181 the wedding planner.
    port: Number(process.env.PORT) || 5181,
  },
});
