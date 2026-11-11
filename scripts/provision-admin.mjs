// Explicit operator action only. Does not run at startup, migrate or seed.
import pg from "pg";
import { pathToFileURL } from "node:url";
import { hashPassword } from "../server/password.mjs";
export async function provisionAdmin(client, password) {
  const passwordHash = await hashPassword(password);
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL ROLE app_migrator");
    await client.query(
      `INSERT INTO adtis.app_user(id,name,role,active) VALUES('lsnADMIN','lsnADMIN','ADMIN',true) ON CONFLICT(id) DO NOTHING`,
    );
    const user = await client.query(
      "SELECT role,active FROM adtis.app_user WHERE id='lsnADMIN' FOR UPDATE",
    );
    if (user.rows[0]?.role !== "ADMIN" || !user.rows[0]?.active)
      throw Error("Conta existente incompatível; nenhuma alteração aplicada.");
    await client.query(
      "INSERT INTO adtis.admin_credential(user_id,password_hash) VALUES('lsnADMIN',$1) ON CONFLICT(user_id) DO UPDATE SET password_hash=EXCLUDED.password_hash,updated_at=now()",
      [passwordHash],
    );
    await client.query(
      "UPDATE adtis.admin_session SET revoked_at=now() WHERE user_id='lsnADMIN' AND revoked_at IS NULL",
    );
    await client.query("COMMIT");
    console.log(
      "Credencial administrativa atualizada; sessões anteriores revogadas.",
    );
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  if (!process.argv.includes("--apply"))
    throw Error("Use --apply somente no banco de testes autorizado.");
  const { connection } = await import("../server/config.mjs");
  const password = process.env.ADMIN_PASSWORD;
  delete process.env.ADMIN_PASSWORD;
  const client = new pg.Client(connection(true));
  await client.connect();
  try {
    await provisionAdmin(client, password);
  } finally {
    await client.end();
  }
}
