// Always creates a fresh guarded cluster; no host mounts or ambient database credentials.
process.argv.push("--installer-only");
await import("./test-v2-disposable.mjs");
