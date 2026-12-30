import console from 'node:console';
import {
  isMetodoCompleto,
  WORKFLOW_VERSION,
} from "../shared/disec-completo.mjs";
import { phaseProtocolNumber } from "../shared/phase-protocols.mjs";

const batch = "83ff5bc9-fb13-4fb5-b338-c553794b78ec";
const operation = "d4fa7a8a-3921-4fd0-b761-3201d8307eb5";
const agent = "startup-import";
const order = [9, 8, 7, 14, 17, 18, 6, 2, 16, 1, 10, 13, 5, 11, 3, 15, 12, 4];
const stageOf = (n) => [2, 4, 5][Math.floor(order.indexOf(n) / 6)];
export async function routeImport(c) {
  await c.query("BEGIN");
  try {
    await c.query("SET LOCAL search_path=adtis,pg_catalog");
    await c.query("SET LOCAL lock_timeout='5s'");
    await c.query("SELECT pg_advisory_xact_lock(hashtext($1))", [operation]);
    const { rows } = await c.query(
      `SELECT r.row_number AS n, a.id, a.startup_id AS sid,a.assigned_to AS owner,a.state
 FROM startup_import_receipt r JOIN startup s ON s.id=r.startup_id
 JOIN startup_phase_protocol p ON p.import_reference=r.startup_id AND p.phase='CADASTRO'
 JOIN analysis a ON a.id=p.analysis_reference AND a.startup_id=s.id
 WHERE r.batch_id=$1 AND s.archived_at IS NULL AND s.deleted_at IS NULL ORDER BY r.row_number FOR UPDATE OF a,s`,
      [batch],
    );
    if (rows.length !== 18 || rows.some((r, i) => r.n !== i + 1))
      throw Error("BATCH_CHANGED");
    const done = await c.query(
      "SELECT 1 FROM audit_event WHERE request_id=$1",
      [operation],
    );
    if (!done.rowCount) {
      // Identificador de autoria técnica sem credencial nem permissão de acesso.
      await c.query(
        "INSERT INTO app_user(id,name,role,active) VALUES($1,'Importação administrativa','USUARIO',false)",
        [agent],
      );
      const method = (
        await c.query(
          "SELECT config FROM disec_method ORDER BY version DESC LIMIT 1",
        )
      ).rows[0].config;
      const cfg = (
        await c.query("SELECT versao,dias FROM stage_sla_config WHERE id=1")
      ).rows[0];
      for (const { n, id, sid, owner, state } of rows) {
        const stage = stageOf(n);
        if (state !== "EM_TRIAGEM") throw Error("ANALYSIS_ALREADY_CHANGED");
        const { year, seq } = (
          await c.query(
            "SELECT extract(year from now() at time zone 'America/Fortaleza')::int AS year, nextval('adtis.startup_stage_protocol_seq') AS seq",
          )
        ).rows[0];
        const protocol = phaseProtocolNumber("TRIAGEM", year, seq);
        const reason =
          "Distribuição administrativa do lote importado para organizar a fila. Etapas anteriores sem conclusão ou aprovação presumida.";
        await c.query(
          `INSERT INTO startup_stage_entry(startup_id,analysis_reference,stage,protocol,reason,snapshot,created_by)
 VALUES($1,$2,'TRIAGEM',$3,$4,$5,$6)`,
          [
            sid,
            id,
            protocol,
            reason,
            { batch, stage, source: "import", analysisState: state },
            agent,
          ],
        );
        const data = {
          entradaImportada: stage,
          prazos: cfg,
          ...(isMetodoCompleto(method) ? { workflow: WORKFLOW_VERSION } : {}),
        };
        await c.query(
          "INSERT INTO analysis_flow(analysis_id,startup_id,stage,analysts,data,updated_by) VALUES($1,$2,$3,$4,$5,$6)",
          [id, sid, stage, [owner], data, agent],
        );
        await c.query(
          "INSERT INTO audit_event(actor_id,role,action,target,request_id,after_data) VALUES($1,'SYSTEM','IMPORT_STAGE_ASSIGNED',$2,$3,$4)",
          [
            agent,
            sid,
            operation,
            { batch, analysisId: id, stage, protocol, reason },
          ],
        );
      }
    }
    const result = (
      await c.query(
        `SELECT r.row_number AS n,f.stage FROM startup_import_receipt r JOIN analysis_flow f ON f.startup_id=r.startup_id
 JOIN startup_stage_entry t ON t.startup_id=f.startup_id AND t.analysis_reference=f.analysis_id AND t.stage='TRIAGEM'
 WHERE r.batch_id=$1 ORDER BY r.row_number`,
        [batch],
      )
    ).rows;
    if (
      result.length !== 18 ||
      result.some((r, i) => r.n !== i + 1 || r.stage !== stageOf(r.n))
    )
      throw Error("ROUTE_VERIFY_FAILED");
    await c.query("COMMIT");
    console.log(
      "IMPORT_ROUTE_VERIFIED",
      ...[2, 4, 5].map((s) => result.filter((x) => x.stage === s).length),
    );
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  }
}
