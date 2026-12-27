import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      // Allow y-monaco's deep internal path to resolve cleanly through monaco-editor's package exports
      'monaco-editor/esm/vs/editor/editor.api.js': 'monaco-editor/editor/editor.api.js',
    },
  },
  optimizeDeps: {
    exclude: ['prettier-plugin-java', 'web-tree-sitter'],
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (id.includes('react/') || id.includes('react-dom/')) {
              return 'vendor-react';
            }
            if (id.includes('react-router')) {
              return 'vendor-router';
            }
            if (id.includes('axios')) {
              return 'vendor-axios';
            }
            if (id.includes('monaco-editor')) {
              return 'vendor-monaco';
            }
          }
        },
      },
    },
  },
});
