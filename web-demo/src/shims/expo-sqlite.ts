export function openDatabaseSync(_name: string): never {
  // Triggers the clean InMemoryRedeemedNonceStore fallback inside apps/mobile/src/features/vendor/expoAdapters.ts
  throw new Error("expo-sqlite native SQLite is unavailable in browser preview; using in-memory store.");
}
