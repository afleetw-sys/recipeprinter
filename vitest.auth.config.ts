import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// The real Firebase Auth SDK against the Auth emulator, no mocks. Run with
// `npm run test:auth`, which starts the emulator around it. Kept out of the normal
// `vitest run` (which only looks in lib/ and scripts/) because it needs the
// emulator, exactly as the rules tests do.
export default defineConfig({
  test: {
    environment: "node",
    include: ["auth-tests/**/*.test.ts"],
    testTimeout: 15_000,
    hookTimeout: 30_000,
    // The browser build of Firebase Auth, the one a page runs, bundled through
    // Vite rather than loaded by Node. Node's own build differs where it matters
    // here: it fixes its `fetch` when it loads, where the browser build looks
    // `fetch` up on every request.
    server: { deps: { inline: [/firebase/] } },
  },
  resolve: {
    alias: [
      {
        find: /^firebase\/auth$/,
        replacement: fileURLToPath(
          new URL("./node_modules/firebase/node_modules/@firebase/auth/dist/esm/index.js", import.meta.url),
        ),
      },
      { find: "@", replacement: fileURLToPath(new URL(".", import.meta.url)) },
    ],
  },
});
