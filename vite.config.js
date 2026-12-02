import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { happinessDataPlugin } from './server/dataPlugin.js';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    happinessDataPlugin()
  ],
  server: {
    watch: {
      ignored: ['**/data/happiness-data.json', '**/data/happiness-data.json.tmp']
    }
  }
});
