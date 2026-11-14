// Compatibility validation owns a fresh guarded cluster; existing container IDs are never consumed.
process.argv.push("--compatibility-only");
await import("./test-v2-disposable.mjs");
