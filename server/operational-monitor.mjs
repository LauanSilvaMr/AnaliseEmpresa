import { createHmac, randomBytes } from "node:crypto";
import { cpuUsage, memoryUsage, uptime } from "node:process";

const minuteMs = 60_000;
const retentionMinutes = 60;
const activityMinutes = 5;
const latencyBounds = [5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000, Infinity];
const statusKeys = ["success", "denied", "errors", "aborted"];

function statusCounter() {
  return { success: 0, denied: 0, errors: 0, aborted: 0 };
}

function emptyLatency() {
  return latencyBounds.map(() => 0);
}

function upperBound(histogram, count, percentile) {
  if (!count) return null;
  const target = Math.ceil(count * percentile);
  let observed = 0;
  for (let i = 0; i < histogram.length; i++) {
    observed += histogram[i];
    if (observed >= target) return Number.isFinite(latencyBounds[i]) ? latencyBounds[i] : null;
  }
  return null;
}

export function createOperationalMonitor({ clock = Date.now } = {}) {
  const ring = new Array(retentionMinutes);
  const accountKey = randomBytes(32);
  function currentBucket() {
    const minute = Math.floor(clock() / minuteMs);
    const index = minute % retentionMinutes;
    if (ring[index]?.minute !== minute) {
      ring[index] = { minute, counts: statusCounter(), histogram: emptyLatency(), accounts: new Set(), capped: false, authFailures: 0, throttled: 0 };
    }
    return ring[index];
  }
  function record({ status, ms, actor }) {
    const bucket = currentBucket();
    const category = !status ? "aborted" : status >= 500 ? "errors" : status >= 400 ? "denied" : "success";
    bucket.counts[category]++;
    if (status === 401) bucket.authFailures++;
    if (status === 429) bucket.throttled++;
    if (Number.isFinite(ms) && ms >= 0) {
      bucket.histogram[latencyBounds.findIndex(limit => ms <= limit)]++;
    }
    if (typeof actor === "string") {
      const anonymized = createHmac("sha256", accountKey).update(actor).digest("base64url");
      if (bucket.accounts.has(anonymized) || bucket.accounts.size < 1000) bucket.accounts.add(anonymized);
      else bucket.capped = true;
    }
  }
  function snapshot() {
    const minute = Math.floor(clock() / minuteMs);
    const histogram = emptyLatency();
    const status = statusCounter();
    const recent = new Set();
    let authFailures = 0, throttled = 0, activityCapped = false;
    const classes = [];
    for (const bucket of ring) {
      if (!bucket || bucket.minute > minute || bucket.minute <= minute - retentionMinutes) continue;
      for (const key of statusKeys) status[key] += bucket.counts[key];
      for (let i = 0; i < histogram.length; i++) histogram[i] += bucket.histogram[i];
      if (bucket.minute > minute - activityMinutes) {
        for (const account of bucket.accounts) recent.add(account);
        activityCapped ||= bucket.capped;
      }
      authFailures += bucket.authFailures;
      throttled += bucket.throttled;
      classes.push({ minute: bucket.minute * minuteMs, ...bucket.counts });
    }
    const observed = histogram.reduce((sum, value) => sum + value, 0);
    const mem = memoryUsage();
    return {
      windowMinutes: retentionMinutes,
      activityMinutes,
      requests: Object.values(status).reduce((sum, value) => sum + value, 0),
      status,
      activeAccounts: recent.size,
      activityCapped,
      authFailures,
      throttled,
      latency: {
        overTenSeconds: histogram.at(-1),
        p50UpperBoundMs: upperBound(histogram, observed, .5),
        p95UpperBoundMs: upperBound(histogram, observed, .95),
        p99UpperBoundMs: upperBound(histogram, observed, .99),
      },
      history: classes.sort((a, b) => a.minute - b.minute),
      process: { uptimeSeconds: Math.round(uptime()), rssBytes: mem.rss, heapUsedBytes: mem.heapUsed, cpuMicros: cpuUsage() },
    };
  }
  return { record, snapshot };
}
