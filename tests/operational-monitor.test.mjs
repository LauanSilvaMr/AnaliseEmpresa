import test from "node:test";
import assert from "node:assert/strict";
import { createOperationalMonitor } from "../server/operational-monitor.mjs";

test("aggregates latency, status and active accounts within a bounded process window", () => {
  let now = 1_800_000_000_000;
  const monitor = createOperationalMonitor({ clock: () => now });
  monitor.record({ status: 200, ms: 12, actor: "fixture-account" });
  monitor.record({ status: 429, ms: 9, actor: "fixture-account" });
  monitor.record({ status: 503, ms: 712, actor: "fixture-other" });
  monitor.record({ status: 0, ms: 1 });
  let result = monitor.snapshot();
  assert.equal(result.requests, 4);
  assert.deepEqual(result.status, { success: 1, denied: 1, errors: 1, aborted: 1 });
  assert.equal(result.activeAccounts, 2);
  assert.equal(result.latency.p95UpperBoundMs, 1000);
  assert.ok(!JSON.stringify(result).includes("fixture-account"));
  now += 5 * 60_000;
  result = monitor.snapshot();
  assert.equal(result.activeAccounts, 0);
  assert.equal(result.requests, 4);
  now += 60 * 60_000;
  result = monitor.snapshot();
  assert.equal(result.requests, 0);
  assert.equal(result.latency.p95UpperBoundMs, null);
});
