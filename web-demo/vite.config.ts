import { resolve } from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const rootDir = import.meta.dirname;
const repoRoot = resolve(rootDir, "..");
const buildId = String(Date.now());

export default defineConfig({
  base: "./",
  tsconfig: resolve(rootDir, "tsconfig.json"),
  plugins: [react()],
  server: {
    fs: {
      allow: [repoRoot],
    },
  },
  define: {
    "process.env": JSON.stringify({ NODE_ENV: "production" }),
    __DEV__: "false",
    __DEMO_BUILD_ID__: JSON.stringify(buildId),
    global: "globalThis",
  },
  resolve: {
    dedupe: ["react", "react-dom", "react-native-web"],
    extensions: [
      ".web.tsx",
      ".web.ts",
      ".web.jsx",
      ".web.js",
      ".tsx",
      ".ts",
      ".jsx",
      ".js",
      ".mjs",
      ".json",
    ],
    alias: [
      {
        find: /^react\/jsx-runtime$/,
        replacement: resolve(rootDir, "node_modules/react/jsx-runtime.js"),
      },
      {
        find: /^react\/jsx-dev-runtime$/,
        replacement: resolve(rootDir, "node_modules/react/jsx-dev-runtime.js"),
      },
      { find: /^react$/, replacement: resolve(rootDir, "node_modules/react/index.js") },
      {
        find: /^react-dom\/client$/,
        replacement: resolve(rootDir, "node_modules/react-dom/client.js"),
      },
      { find: /^react-dom$/, replacement: resolve(rootDir, "node_modules/react-dom/index.js") },
      {
        find: /^react-native$/,
        replacement: resolve(rootDir, "node_modules/react-native-web/dist/index.js"),
      },
      { find: /^expo-router\/js-tabs$/, replacement: resolve(rootDir, "src/shims/expo-router.tsx") },
      { find: /^expo-router$/, replacement: resolve(rootDir, "src/shims/expo-router.tsx") },
      { find: /^react-native-svg$/, replacement: resolve(rootDir, "src/shims/react-native-svg.tsx") },
      {
        find: /^react-native-safe-area-context$/,
        replacement: resolve(rootDir, "src/shims/react-native-safe-area-context.tsx"),
      },
      {
        find: /^expo-linear-gradient$/,
        replacement: resolve(rootDir, "src/shims/expo-linear-gradient.tsx"),
      },
      { find: /^expo-image$/, replacement: resolve(rootDir, "src/shims/expo-image.tsx") },
      { find: /^expo-video$/, replacement: resolve(rootDir, "src/shims/expo-video.tsx") },
      {
        find: /^react-native-reanimated$/,
        replacement: resolve(rootDir, "src/shims/react-native-reanimated.tsx"),
      },
      { find: /^@shopify\/flash-list$/, replacement: resolve(rootDir, "src/shims/flash-list.tsx") },
      {
        find: /^react-native-vision-camera$/,
        replacement: resolve(rootDir, "src/shims/vision-camera.tsx"),
      },
      { find: /^expo-status-bar$/, replacement: resolve(rootDir, "src/shims/expo-status-bar.tsx") },
      { find: /^expo-linking$/, replacement: resolve(rootDir, "src/shims/expo-linking.ts") },
      { find: /^expo-haptics$/, replacement: resolve(rootDir, "src/shims/expo-haptics.ts") },
      { find: /^expo-secure-store$/, replacement: resolve(rootDir, "src/shims/expo-secure-store.ts") },
      { find: /^expo-sqlite$/, replacement: resolve(rootDir, "src/shims/expo-sqlite.ts") },
      { find: /^expo-brightness$/, replacement: resolve(rootDir, "src/shims/expo-brightness.ts") },
      { find: /^expo-clipboard$/, replacement: resolve(rootDir, "src/shims/expo-clipboard.ts") },
      { find: /^expo-file-system$/, replacement: resolve(rootDir, "src/shims/expo-file-system.ts") },
      { find: /^expo-image-picker$/, replacement: resolve(rootDir, "src/shims/expo-image-picker.ts") },
      {
        find: /^expo-image-manipulator$/,
        replacement: resolve(rootDir, "src/shims/expo-image-manipulator.ts"),
      },
      { find: /^expo-sharing$/, replacement: resolve(rootDir, "src/shims/expo-sharing.ts") },
      { find: /^next\/link$/, replacement: resolve(rootDir, "src/shims/next-link.tsx") },
      {
        find: /^@stagebuddy\/shared\/theme\/tokens$/,
        replacement: resolve(repoRoot, "packages/shared/src/theme/tokens.ts"),
      },
      {
        find: /^@stagebuddy\/shared\/tiers$/,
        replacement: resolve(repoRoot, "packages/shared/src/tiers/tiers.ts"),
      },
      {
        find: /^@stagebuddy\/shared\/i18n$/,
        replacement: resolve(repoRoot, "packages/shared/src/i18n/index.ts"),
      },
      {
        find: /^@stagebuddy\/shared\/contracts$/,
        replacement: resolve(repoRoot, "packages/shared/src/contracts/index.ts"),
      },
      {
        find: /^@stagebuddy\/shared\/map$/,
        replacement: resolve(repoRoot, "packages/shared/src/map/index.ts"),
      },
      {
        find: /^@stagebuddy\/shared\/stage$/,
        replacement: resolve(repoRoot, "packages/shared/src/stage/index.ts"),
      },
      {
        find: /^@stagebuddy\/shared\/ranks$/,
        replacement: resolve(repoRoot, "packages/shared/src/ranks/index.ts"),
      },
      {
        find: /^@stagebuddy\/shared\/food$/,
        replacement: resolve(repoRoot, "packages/shared/src/food/index.ts"),
      },
      {
        find: /^@stagebuddy\/shared\/partners$/,
        replacement: resolve(repoRoot, "packages/shared/src/partners/index.ts"),
      },
      {
        find: /^@stagebuddy\/shared$/,
        replacement: resolve(repoRoot, "packages/shared/src/index.ts"),
      },
    ],
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    sourcemap: false,
    rolldownOptions: {
      input: {
        main: resolve(rootDir, "index.html"),
        mobile: resolve(rootDir, "mobile.html"),
        studio: resolve(rootDir, "studio.html"),
      },
    },
  },
});
