import { defineConfig } from 'vite';

export default defineConfig(({ command }) => ({
  // The modular entry lets Rollup cache the shader sources separately.
  resolve: {
    alias: command === 'build' ? [{ find: /^three$/, replacement: 'three/src/Three.js' }] : [],
  },
  server: {
    port: 5173,
    host: true,
  },
  build: {
    target: 'es2020',
    minify: 'esbuild',
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('/node_modules/three/')) {
            if (id.endsWith('.glsl.js') || id.endsWith('/ShaderChunk.js')) return 'three-shaders';
            return 'three-vendor';
          }
          if (id.includes('/src/data/')) return 'databases';
          if (id.endsWith('/src/sim/careerState.ts')) return 'career';
          if (id.includes('src/ui/gameMenu')) return 'game-menu';
        },
      },
    },
  },
}));
