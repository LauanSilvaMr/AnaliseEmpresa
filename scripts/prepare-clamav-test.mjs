// Downloads/extracts Debian packages only under this worktree. Does not install host services or signatures.
import { mkdir, readdir } from "node:fs/promises";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";
const destination = resolve(".local/clamav-engine");
await mkdir(destination, { recursive: true });
execFileSync("apt-get", ["download", "clamav", "libclamav12"], {
  cwd: destination,
  stdio: "inherit",
});
for (const name of await readdir(destination))
  if (/^(clamav|libclamav12)_[^/]+\.deb$/.test(name))
    execFileSync(
      "dpkg-deb",
      ["-x", resolve(destination, name), resolve(destination, "root")],
      { stdio: "inherit" },
    );
execFileSync(resolve(destination, "root/usr/bin/clamscan"), ["--version"], {
  env: {
    ...process.env,
    LD_LIBRARY_PATH: resolve(destination, "root/usr/lib/x86_64-linux-gnu"),
  },
  stdio: "inherit",
});
console.log(
  "Motor preparado. Testes usam base sintética própria; nenhuma assinatura oficial foi atualizada.",
);
