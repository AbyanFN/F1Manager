import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
  version: string;
};

export default defineConfig(({ command, mode }) => {
  const appFlavor: 'dev' | 'beta' =
    mode === 'beta' || process.env.APP_FLAVOR === 'beta' ? 'beta' : 'dev';
  const isDevBuild = appFlavor === 'dev';

  return {
    define: {
      __APP_FLAVOR__: JSON.stringify(appFlavor),
      __IS_DEV_BUILD__: JSON.stringify(isDevBuild),
      __APP_VERSION__: JSON.stringify(pkg.version),
    },
    plugins: [
      {
        name: 'f1-flavor-html',
        transformIndexHtml(html) {
          let out = html.replace(
            /<title>.*?<\/title>/,
            `<title>${isDevBuild ? 'F1 Manager Dev' : 'F1 Manager Beta'}</title>`,
          );
          if (!isDevBuild) {
            out = out.replace(/<!--\s*@dev-only:start\s*-->[\s\S]*?<!--\s*@dev-only:end\s*-->/g, '');
          } else {
            out = out.replace(/<!--\s*@dev-only:(?:start|end)\s*-->/g, '');
          }
          return out;
        },
        transform(code, id) {
          if (isDevBuild || !id.endsWith('.css')) return null;
          return code.replace(/[^{};]*\.(?:hud-menu-dev|dev-qa-[a-z-]+)[^{]*\{[^{}]*\}/g, '');
        },
      },
    ],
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
  };
});
