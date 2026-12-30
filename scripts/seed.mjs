/**
 * GUIA DE LEITURA — scripts/seed.mjs
 * Função: Carga de usuários e empresas fictícias para desenvolvimento.
 * Efeitos: Grava dados demonstrativos no banco configurado.
 * Manutenção: Fixtures de testes e desenvolvimento. Não executar em banco real para cadastrar usuários
 *   de produção.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import pg from "pg";
import { randomUUID } from "node:crypto";
import { connection } from "../server/config.mjs";
import { initialStartups } from "./seed-data.mjs";
import { calculate } from "../server/domain.mjs";
if(process.env.ADTIS_V2_ENABLED==='true')throw Error("O seed demonstrativo não se aplica ao modo v2. Use npm run local:isolated para fixtures descartáveis.");
const c = new pg.Client(connection(true));
await c.connect();
try {
  if((await c.query("SELECT to_regclass('identity.authorization_mode') present")).rows[0].present)throw Error("Seed legado recusado em schema v2. Use npm run local:isolated.");
  await c.query("BEGIN");
  await c.query("SET search_path=adtis,pg_catalog");
  await c.query(
    "INSERT INTO app_user(id,name,role,active) VALUES ('lsnADMIN','Administrador de demonstração','ADMIN',true),('rafael','Rafael Almeida','ANALISTA',false),('beatriz','Beatriz Santos','ANALISTA',false),('lucas','Lucas Ferreira','USUARIO',false) ON CONFLICT DO NOTHING",
  );
  for (const s of initialStartups) {
    const id = randomUUID();
    const ins = await c.query(
      "INSERT INTO startup(id,external_id,name,sector,city,payload) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(external_id) DO NOTHING RETURNING id",
      [id, s.id, s.name, s.sector, s.city, s],
    );
    if (!ins.rowCount || s.state === "PUBLICADA") continue;
    const aid = randomUUID();
    await c.query("SELECT set_config('adtis.actor_id','lsnADMIN',true)");
    await c.query(
      "INSERT INTO analysis(id,startup_id,assigned_to) VALUES($1,$2,'lsnADMIN')",
      [aid, id],
    );
    if (s.state !== "EM_TRIAGEM") {
      await c.query(
        `UPDATE analysis SET state='EM_AUDITORIA',triage=$2 WHERE id=$1`,
        [
          aid,
          {
            approved: true,
            companyStatus: "ATIVA",
            legalName: s.name,
            cnae: "Exemplo fictício",
            justification: "Triagem demonstrativa. Sem consulta externa.",
          },
        ],
      );
    }
    if (s.state === "EM_REVISAO") {
      const scores = Array.from({ length: 33 }, (_, i) => ({
        criterion: i + 1,
        value: 2,
        evidence: "Referência fictícia para teste de revisão.",
      }));
      for (const x of scores)
        await c.query(
          "INSERT INTO score(analysis_id,criterion,value,evidence) VALUES($1,$2,$3,$4)",
          [aid, x.criterion, x.value, x.evidence],
        );
      await c.query(
        "UPDATE analysis SET state='EM_REVISAO',result=$2 WHERE id=$1",
        [aid, calculate(scores)],
      );
    }
  }
  await c.query("COMMIT");
  console.log("Exemplos inseridos sem sobrescrever registros existentes.");
} catch (e) {
  await c.query("ROLLBACK");
  throw e;
} finally {
  await c.end();
}
