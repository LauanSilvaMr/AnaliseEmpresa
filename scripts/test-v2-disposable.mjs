// Creates and destroys only its own newly named, volume-free PostgreSQL instance.
// Never loads config.mjs, .env, a database URL or a caller's existing container ID.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { writeFile, readFile } from "node:fs/promises";
import { disposablePostgres, disposableTarget } from "../tests/disposable-target.mjs";
process.chdir(resolve(import.meta.dirname, ".."));
const postgresMajor = process.argv.includes("--postgres16") ? 16 : 18;
if (postgresMajor === 16) {
  const otherOptions = process.argv.slice(2).filter(arg => arg !== "--postgres16");
  assert.deepEqual(otherOptions, ["--installer-only"], "use --postgres16 with --installer-only");
}
const postgres = disposablePostgres(postgresMajor);
process.env.ADTIS_TEST_ARTIFACT_DIR = resolve(
  "docs/testes-isolados/run-" +
    new Date().toISOString().replaceAll(":", "-") +
    "-" +
    randomUUID().slice(0, 8),
);
const { artifactPath } = await import("../tests/artifacts.mjs");
console.log("EVIDENCE_DIRECTORY", process.env.ADTIS_TEST_ARTIFACT_DIR);
const docker = (...args) =>
  execFileSync("docker", args, {
    encoding: "utf8",
    stdio: ["pipe", "pipe", "pipe"],
  }).trim();
const image = JSON.parse(docker("image", "inspect", postgres.image))[0];
const name = "adtis-v2-disposable-" + randomUUID();
const id = docker(
  "run",
  "-d",
  "--name",
  name,
  "--label",
  "adtis.disposable=true",
  "--network",
  "none",
  "--tmpfs",
  `${postgres.dataMount}:rw,size=512m`,
  "--memory",
  "768m",
  "-e",
  "POSTGRES_HOST_AUTH_METHOD=trust",
  "-e",
  "POSTGRES_DB=adtis_v2_test",
  postgres.image,
  ...(process.argv.includes("--go-durability-only") ? ["bash","-c","docker-entrypoint.sh postgres & while :; do wait -n || true; sleep 1; done"] : []),
);
let proof,
  disposed = false;
const commands = [];
try {
  assert.equal(JSON.parse(docker("inspect", id))[0].Image, image.Id);
  const target = disposableTarget(id, postgresMajor);
  proof = target.inspect();
  console.log("DISPOSABLE_TARGET", JSON.stringify(proof));
  let ready = false;
  for (let i = 0; i < 30; i++) {
    try {
      docker("exec", id, "pg_isready", "-h", "127.0.0.1", "-U", "postgres", "-d", "adtis_v2_test");
      ready = true;
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
  assert.ok(ready, "fresh disposable server did not become ready");
  const focus = process.argv.includes("--focused");
  const suite = process.argv.includes("--methodology-policy-only")
    ? [["scripts/build.mjs"],["tests/v2-bootstrap.mjs",id],["tests/v2-methodology-policy.mjs",id]]
    : process.argv.includes("--registration-details-only")
    ? [["scripts/build.mjs"],["tests/v2-bootstrap.mjs",id],["tests/registration-details-browser.mjs",id]]
    : process.argv.includes("--database-catalog-only")
    ? [["tests/v2-bootstrap.mjs",id],["tests/database-catalog-isolated.mjs",id]]
    : process.argv.includes("--legacy-journey-only")
    ? [["scripts/build.mjs"],["tests/v2-bootstrap.mjs",id],["tests/v2-complete-journey.mjs",id]]
    : process.argv.includes("--legacy-ui-only")
    ? [["scripts/build.mjs"],["tests/v2-bootstrap.mjs",id],["tests/v2-approved-ui-integration.mjs",id],["tests/v2-approved-ui-browser.mjs",id],["tests/v2-backup-recovery.mjs",id],["tests/v2-core-browser.mjs",id]]
    : process.argv.includes("--dashboard-modularization-only")
    ? [["scripts/build.mjs"], ["tests/v2-bootstrap.mjs", id], ["tests/dashboard-modularization-isolated.mjs", id], ["tests/v2-child-integration.mjs", id], ["tests/v2-capture-identity.mjs", id]]
    : process.argv.includes("--analysis-independent-review-only")
    ? [["tests/v2-bootstrap.mjs", id], ["tests/analysis-independent-approval-isolated.mjs", id]]
    : process.argv.includes("--analista-perfil-only")
    ? [["scripts/build.mjs"],["tests/v2-bootstrap.mjs",id],["tests/v2-analista-perfil.mjs",id]]
    : process.argv.includes("--central-n1-n2-only")
    ? [["scripts/build.mjs"], ["tests/v2-bootstrap.mjs", id], ["tests/v2-central-n1-n2-browser.mjs", id]]
    : process.argv.includes("--child-publication-proof-only")
    ? [["tests/v2-bootstrap.mjs", id], ["tests/v2-child-publication-proof.mjs", id]]
    : process.argv.includes("--diagnostico-trilhas-only")
    ? [["scripts/build.mjs"], ["tests/v2-bootstrap.mjs", id], ["tests/diagnostico-trilha-isolated.mjs", id]]
    : process.argv.includes("--analysis-flow-only")
    ? [["tests/v2-bootstrap.mjs", id], ["tests/analysis-flow-isolated.mjs", id]]
    : process.argv.includes("--analysis-assignment-only")
    ? [["tests/v2-bootstrap.mjs", id], ["tests/analysis-assignment-isolated.mjs", id]]
    : process.argv.includes("--analysis-panorama-only")
    ? [["scripts/build.mjs"], ["tests/v2-bootstrap.mjs", id], ["tests/v2-analysis-panorama-browser.mjs", id]]
    : process.argv.includes("--worker-cli-only")
    ? [["tests/v2-bootstrap.mjs", id], ["tests/worker-cli-isolated.mjs", id]]
    : process.argv.includes("--sidebar-capture")
    ? [["tests/v2-bootstrap.mjs", id], ["tests/v2-sidebar-capture.mjs", id]]
    : process.argv.includes("--central-dados-only")
    ? [["scripts/build.mjs"], ["tests/v2-bootstrap.mjs", id], ["tests/v2-central-dados-browser.mjs", id]]
    : process.argv.includes("--triagem-gate-only")
    ? [["tests/v2-bootstrap.mjs", id], ["tests/v2-triagem-gate.mjs", id]]
    : process.argv.includes("--dash-geral-only")
    ? [["scripts/build.mjs"], ["tests/v2-bootstrap.mjs", id], ["tests/v2-dash-geral.mjs", id]]
    : process.argv.includes("--login-only")
    ? [["scripts/build.mjs"], ["tests/v2-bootstrap.mjs", id], ["tests/v2-login-only.mjs", id]]
    : process.argv.includes("--authorized-registration-only")
    ? [["scripts/build.mjs"], ["tests/v2-bootstrap.mjs", id], ["tests/registration-resend-authorized.mjs", id, "--authorized-registration-only"]]
    : process.argv.includes("--authorize-one-delivered-resend-dev")
    ? [["scripts/build.mjs"], ["tests/v2-bootstrap.mjs", id], ["tests/v4-resend-authorized.mjs", id, "--authorize-one-delivered-resend-dev"]]
    : process.argv.includes("--durable-benchmark")
    ? [["tests/v2-bootstrap.mjs", id], ["tests/v4-durable-benchmark.mjs", id]]
    : process.argv.includes("--go-durability-only")
    ? [["tests/v2-bootstrap.mjs", id], ["tests/v4-go-durability-isolated.mjs", id]]
    : process.argv.includes("--readiness-only")
    ? [["tests/v2-bootstrap.mjs", id], ["tests/v4-readiness-isolated.mjs", id]]
    : process.argv.includes("--domain-realtime-only")
    ? [["scripts/build.mjs"], ["tests/v2-bootstrap.mjs", id], ["tests/domain-realtime-sync.test.mjs", "--disposable", id]]
    : process.argv.includes("--child-access-browser")
    ? [["scripts/build.mjs"], ["tests/v2-bootstrap.mjs", id], ["tests/v4-child-access-browser.mjs", id]]
    : process.argv.includes("--native-admin-browser")
    ? [["scripts/build.mjs"], ["tests/v2-bootstrap.mjs", id], ["tests/v4-native-admin-browser.mjs", id]]
    : process.argv.includes("--admin-shell-only")
    ? [["scripts/build.mjs"],["tests/v2-bootstrap.mjs",id],["tests/v2-admin-shell.mjs",id]]
    : process.argv.includes("--core-regression-only")
    ? [["scripts/build.mjs"],["tests/v2-integration.mjs",id],["tests/v2-http.mjs",id,"--browser"],["tests/v2-security-regression.mjs",id],["tests/v2-journeys.mjs",id]]
    : process.argv.includes("--identity-completion-only")
    ? [["scripts/build.mjs"],["tests/v2-bootstrap.mjs",id],["tests/v2-communications.mjs",id],["tests/v2-identity-continuity.mjs",id],["tests/v2-mailbox-requests.mjs",id]]
    : process.argv.includes("--identity-continuity-only")
    ? [["scripts/build.mjs"], ["tests/v2-bootstrap.mjs", id], ["tests/v2-identity-continuity.mjs", id]]
    : process.argv.includes("--mailbox-requests-only")
    ? [["scripts/build.mjs"], ["tests/v2-bootstrap.mjs", id], ["tests/v2-mailbox-requests.mjs", id]]
    : process.argv.includes("--communications-only")
    ? [["scripts/build.mjs"], ["tests/v2-bootstrap.mjs", id], ["tests/v2-communications.mjs", id]]
    : process.argv.includes("--registration-complement-only")
    ? [["scripts/build.mjs"], ["tests/v2-bootstrap.mjs", id], ["tests/v2-registration-complement.mjs", id]]
    : process.argv.includes("--registration-tracking-only")
    ? [["scripts/build.mjs"], ["tests/v2-bootstrap.mjs", id], ["tests/v2-registration-tracking.mjs", id]]
    : process.argv.includes("--registration-metrics-only")
    ? [["scripts/build.mjs"], ["tests/v2-bootstrap.mjs", id], ["tests/v2-registration-metrics.mjs", id]]
    : process.argv.includes("--capture-identity-only")
    ? [["scripts/build.mjs"], ["tests/v2-bootstrap.mjs", id], ["tests/v2-capture-identity.mjs", id]]
    : process.argv.includes("--resend-history-only")
    ? [["scripts/build.mjs"], ["tests/v2-bootstrap.mjs", id], ["tests/v2-resend-history.mjs", id]]
    : process.argv.includes("--sidebar-only")
    ? [["scripts/build.mjs"], ["tests/v2-bootstrap.mjs", id], ["tests/v2-sidebar-browser.mjs", id]]
    : process.argv.includes("--mfa-policy-only")
    ? [["tests/v2-bootstrap.mjs", id], ["tests/v2-mfa-policy.mjs", id]]
    : process.argv.includes("--mfa-only")
    ? [["scripts/build.mjs"], ["tests/v2-bootstrap.mjs", id], ["tests/v2-login-sem-mfa.mjs", id], ["tests/v2-mfa-policy.mjs", id], ["tests/v2-mfa.mjs", id], ["tests/v2-mfa-browser.mjs", id]]
    : process.argv.includes("--delivery-policy-only")
    ? [["scripts/build.mjs"], ["tests/v2-bootstrap.mjs", id], ["tests/v2-delivery-diagnostics.mjs", id]]
    : process.argv.includes("--registration-safety-only")
    ? [["tests/v2-bootstrap.mjs", id], ["tests/v2-registration-safety.mjs", id]]
    : process.argv.includes("--add-startup-shot-only")
    ? [["scripts/build.mjs"], ["tests/v2-bootstrap.mjs", id], ["tests/v2-add-startup-shot.mjs", id]]
    : process.argv.includes("--inline-registration-only")
    ? [["scripts/build.mjs"], ["tests/v2-bootstrap.mjs", id], ["tests/v2-inline-registration.mjs", id]]
    : process.argv.includes("--identity-only")
    ? [["scripts/build.mjs"], ["tests/v2-bootstrap.mjs", id], ["tests/v2-institutional-identity.mjs", id]]
    : process.argv.includes("--homologar-evidencia-teste")
    ? [["tests/v2-bootstrap.mjs", id], ["tests/v2-homologar-evidencia.mjs", id]]
    : process.argv.includes("--homologar-evidencia-publica")
    ? [["tests/v2-bootstrap.mjs", id], ["scripts/homologar-evidencia-publica.mjs", id, ...process.argv.filter((a) => a.startsWith("--cnpjs="))]]
    : process.argv.includes("--concordancia-only")
    ? [["scripts/build.mjs"], ["tests/v2-bootstrap.mjs", id], ["tests/v2-concordancia.mjs", id]]
    : process.argv.includes("--acompanhamento-only")
    ? [["scripts/build.mjs"], ["tests/v2-bootstrap.mjs", id], ["tests/v2-acompanhamento.mjs", id]]
    : process.argv.includes("--metodologia-completa-browser")
    ? [["scripts/build.mjs"], ["tests/v2-bootstrap.mjs", id], ["tests/v2-metodologia-completa-browser.mjs", id]]
    : process.argv.includes("--metodologia-completa-only")
    ? [["scripts/build.mjs"], ["tests/v2-bootstrap.mjs", id], ["tests/v2-metodologia-completa.mjs", id]]
    : process.argv.includes("--kit-pesquisa-only")
    ? [["scripts/build.mjs"], ["tests/v2-bootstrap.mjs", id], ["tests/v2-kit-pesquisa.mjs", id]]
    : process.argv.includes("--n2-roteiro-only")
    ? [["scripts/build.mjs"], ["tests/v2-bootstrap.mjs", id], ["tests/v2-n2-roteiro.mjs", id]]
    : process.argv.includes("--meta4-only")
    ? [["scripts/build.mjs"], ["tests/v2-bootstrap.mjs", id], ["tests/v2-meta4-browser.mjs", id]]
    : process.argv.includes("--devolutiva-only")
    ? [["scripts/build.mjs"], ["tests/v2-bootstrap.mjs", id], ["tests/v2-devolutiva-browser.mjs", id]]
    : process.argv.includes("--melhorias-105-only")
    ? [["scripts/build.mjs"], ["tests/v2-bootstrap.mjs", id], ["tests/v2-melhorias-105-browser.mjs", id]]
    : process.argv.includes("--n1-sugestao-only")
    ? [["scripts/build.mjs"], ["tests/v2-bootstrap.mjs", id], ["tests/v2-n1-sugestao-browser.mjs", id]]
    : process.argv.includes("--ranking-etapas-only")
    ? [["scripts/build.mjs"], ["tests/v2-bootstrap.mjs", id], ["tests/v2-ranking-etapas-browser.mjs", id]]
    : process.argv.includes("--superadmin-areas-only")
    ? [["scripts/build.mjs"], ["tests/v2-bootstrap.mjs", id], ["tests/v2-superadmin-areas-browser.mjs", id]]
    : process.argv.includes("--remover-painel-only")
    ? [["scripts/build.mjs"], ["tests/v2-bootstrap.mjs", id], ["tests/v2-remover-painel-browser.mjs", id]]
    : process.argv.includes("--remover-empresa-only")
    ? [["scripts/build.mjs"], ["tests/v2-bootstrap.mjs", id], ["tests/v2-remover-empresa-browser.mjs", id]]
    : process.argv.includes("--diagnostico-sync-only")
    ? [["scripts/build.mjs"], ["tests/v2-bootstrap.mjs", id], ["tests/v2-diagnostico-sync-browser.mjs", id]]
    : process.argv.includes("--child-browser")
    ? [["scripts/build.mjs"], ["tests/v2-bootstrap.mjs", id], ["tests/v2-child-form-browser.mjs", id]]
    : process.argv.includes("--child-only")
    ? [["scripts/build.mjs"], ["tests/v2-bootstrap.mjs", id], ["tests/v2-child-integration.mjs", id]]
    : process.argv.includes("--v4-invitations-only")
    ? [["scripts/build.mjs"], ["tests/v2-bootstrap.mjs", id], ["tests/v4-invitation-profiles-isolated.mjs", id]]
    : process.argv.includes("--intelligence-benchmark") ? [["scripts/build.mjs"],["tests/v2-bootstrap.mjs",id],["tests/v2-intelligence-benchmark.mjs",id]] : process.argv.includes("--journey-only") ? [["scripts/build.mjs"],["tests/v2-bootstrap.mjs",id],["tests/superadmin-invitation-isolated.mjs",id],["tests/analysis-flow-isolated.mjs",id],["tests/v2-child-publication-proof.mjs",id]] : process.argv.includes("--core-ui-only") ? [["scripts/build.mjs"],["tests/v2-bootstrap.mjs",id],["tests/v2-core-browser.mjs",id]] : process.argv.includes("--ui-only") ? [["scripts/build.mjs"],["tests/v2-bootstrap.mjs",id],["tests/v2-admin-shell.mjs",id],["tests/dashboard-modularization-isolated.mjs",id],["tests/v2-analysis-panorama-browser.mjs",id],["tests/people-mfa-browser.mjs",id],["tests/registration-details-browser.mjs",id]] : process.argv.includes("--email-only") ? [["scripts/build.mjs"],["tests/v2-bootstrap.mjs",id],["tests/v2-email-registration.mjs",id]] : process.argv.includes("--company-only") ? [["scripts/build.mjs"],["tests/v2-bootstrap.mjs",id],["tests/v2-company-relationships.mjs",id]] : process.argv.includes("--http-only") ? [["scripts/build.mjs"],["tests/v2-integration.mjs",id],["tests/v2-http.mjs",id,"--browser"]] : process.argv.includes("--accounts-only") ? [["scripts/build.mjs"],["tests/v2-bootstrap.mjs",id],["tests/v2-registration-sessions.mjs",id],["tests/v2-inline-registration.mjs",id],["tests/v2-registration-safety.mjs",id]] : process.argv.includes("--access-only") ? [["scripts/build.mjs"],["tests/v2-bootstrap.mjs",id],["tests/v2-access-experience.mjs",id]] : process.argv.includes("--browser-only") ? [["scripts/build.mjs"],["tests/v2-bootstrap.mjs",id],["tests/v2-pending-acceptance.mjs",id,"--browser-only"]] : process.argv.includes("--compatibility-only") ? [["tests/v2-legacy-compatibility.mjs",id]] : process.argv.includes("--functional-only") ? [["scripts/build.mjs"],["tests/v2-bootstrap.mjs",id],["tests/v2-functional-audit.mjs",id]] : process.argv.includes("--pending-only") ? [["scripts/build.mjs"],["tests/v2-bootstrap.mjs",id],["tests/v2-pending-acceptance.mjs",id]] : process.argv.includes("--installer-only") ? [["tests/v2-installer-parity.mjs",id,String(postgresMajor)]] : focus
    ? [
        ["scripts/build.mjs"],
        ["tests/v2-bootstrap.mjs", id],
        ["tests/v2-complete-journey.mjs", id],
        ["tests/v2-functional-audit.mjs", id],
        ["tests/v2-access-experience.mjs", id],
        ["tests/v2-pending-acceptance.mjs", id],
        ["tests/v2-installer-parity.mjs", id],
      ]
    : [
        ["--test", "tests/v2-domain.test.mjs"],
        ["scripts/build.mjs"],
        ["tests/v2-integration.mjs", id],
        ["tests/v2-http.mjs", id, "--browser"],
        ["tests/v2-security-regression.mjs", id],
        ["tests/v2-journeys.mjs", id],
        ["tests/v2-complete-journey.mjs", id],
        ["tests/v2-functional-audit.mjs", id],
        ["tests/v2-access-experience.mjs", id],
        ["tests/v2-pending-acceptance.mjs", id],
        ["tests/v2-installer-parity.mjs", id],
      ];
  for (const args of suite) {
    console.log("RUN", args[0]);
    try {
      execFileSync(process.execPath, args, { stdio: "inherit" });
      commands.push({ entry: args[0], result: "PASS" });
    } catch (error) {
      commands.push({ entry: args[0], result: "FAIL", exitCode: error.status ?? null });
      throw error;
    }
  }
} finally {
  // Refuse cleanup if somebody replaced the name/identity or added any mount/port.
  const target = disposableTarget(id, postgresMajor);
  target.inspect({allowStopped:true});
  assert.equal(JSON.parse(docker("inspect", name))[0].Id, id);
  docker("rm", "-f", id);
  disposed = true;
  await writeFile(
    artifactPath("EXECUCAO.json"),
    JSON.stringify({ proof, commands, disposed }, null, 2) + "\n",
  );
}
