/**
 * Entrada do ADTIS no Railway com armazenamento persistente.
 * O volume é montado por root; antes de executar a aplicação, concedemos acesso
 * apenas ao usuário node e abandonamos os privilégios de root.
 * A chave MFA é criada uma única vez e preservada em reinicializações.
 */
import { chownSync, chmodSync, mkdirSync } from "node:fs";

const volumeRoot = "/app/.local/persistent";
const hostedOnRailway = Boolean(process.env.RAILWAY_PROJECT_ID);

if (hostedOnRailway && process.env.RAILWAY_VOLUME_MOUNT_PATH !== volumeRoot) {
  throw Error("VOLUME_REQUIRED: monte o armazenamento persistente em " + volumeRoot);
}

if (process.getuid?.() === 0) {
  mkdirSync(volumeRoot, { recursive: true, mode: 0o700 });
  chownSync(volumeRoot, 1000, 1000);
  chmodSync(volumeRoot, 0o700);
  process.setgid(1000);
  process.setuid(1000);
}

if (process.getuid?.() === 0) {
  throw Error("PRIVILEGE_DROP_FAILED: o servidor não pode iniciar como root.");
}

if (hostedOnRailway && process.env.ADTIS_MFA_KEY_PATH !== volumeRoot + "/mfa.key") {
  throw Error("MFA_PERSISTENCE_REQUIRED: configure ADTIS_MFA_KEY_PATH no volume.");
}

await import("./mfa-key.mjs");
await import("../server/start.mjs");
