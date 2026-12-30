// Serialized polling; DB lock/unique constraints also coordinate independent processes.
export function startDeadlineWorker({
  query,
  intervalMs = 60000,
  pruneTelemetry,
  onError = () => {},
}) {
  if (
    typeof query !== "function" ||
    !Number.isInteger(intervalMs) ||
    intervalMs < 50
  )
    throw Error("INVALID_DEADLINE_WORKER");
  let stopped = false,
    timer,
    active = Promise.resolve();
  const run = () => {
    if (stopped) return;
    active = Promise.resolve()
      .then(() => query("SELECT workflow.process_deadlines() processed"))
      .catch(() => {
        try {
          onError("DEADLINE_PROCESSING_FAILED");
        } catch {}
      })
      .then(() => pruneTelemetry?.())
      .catch(() => {
        try {
          onError("CHILD_RETENTION_PROCESSING_FAILED");
        } catch {}
      })
      .finally(() => {
        if (!stopped) timer = setTimeout(run, intervalMs);
      });
  };
  run();
  return {
    async stop() {
      stopped = true;
      clearTimeout(timer);
      await active;
    },
  };
}
