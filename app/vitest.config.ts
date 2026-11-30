import { defineConfig, mergeConfig } from 'vitest/config'
import viteConfig from './vite.config.ts'

// Builds on the app's own Vite config, so tests compile components exactly
// like the app does (ui5-* custom elements, <docs> blocks, __APP_VERSION__).
export default mergeConfig(viteConfig, defineConfig({
  test: {
    environment: 'jsdom',
    include: ['test/**/*.test.ts'],
    restoreMocks: true,
    unstubGlobals: true
  }
}))
