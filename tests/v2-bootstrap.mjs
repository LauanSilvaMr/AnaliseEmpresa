// Fresh synthetic installation only; transport refuses every existing/external target.
import { randomBytes } from "node:crypto";
import { disposableTarget } from "./disposable-target.mjs";
import { migrate } from "../scripts/migrate.mjs";
import { migrateAnalytics } from '../scripts/migrate-analytics.mjs';
import { hashPassword } from "../server/password.mjs";
import { defaultMethod } from "../shared/disec-method.mjs";
const target = disposableTarget(process.argv[2]);
const root = await target.client();
try {
  const credentials = {
    appPassword: randomBytes(32).toString("hex"),
    authPassword: randomBytes(32).toString("hex"),
  };
  await migrate(root, { ...credentials, through: 13 });
  await root.query(
    "INSERT INTO adtis.app_user(id,name,role,active) VALUES('lsnADMIN','Superadmin sintético','ADMIN',true)",
  );
  await root.query(
    "INSERT INTO adtis.admin_credential(user_id,password_hash) VALUES('lsnADMIN',$1)",
    [await hashPassword("Synthetic-only-password-12345")],
  );
  await migrate(root, credentials);
  await migrateAnalytics(root);
  await root.query("ALTER ROLE app_worker LOGIN");
  await root.query("UPDATE identity.authorization_mode SET mode='ENFORCED_V2'");
  await root.query(
    "INSERT INTO adtis.disec_method(version,config,reason,created_by) VALUES(1,$1,'Metodologia para testes sintéticos','lsnADMIN')",
    [defaultMethod],
  );
  console.log("BOOTSTRAP_SYNTHETIC", JSON.stringify(target.inspect()));
} finally {
  await root.end();
}
