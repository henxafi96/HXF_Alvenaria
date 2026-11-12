import {defineConfig} from 'vitest/config';
export default defineConfig({test: {include: ['packages/*/test/**/*.test.ts', 'prototipo/test/**/*.test.ts', 'supabase/test/**/*.test.ts'], testTimeout: 60000}});
