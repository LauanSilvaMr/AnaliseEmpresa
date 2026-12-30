import { randomUUID } from "node:crypto";
import { cleanProfile, preTriage } from "../server/startup-onboarding.mjs";
import { validateLegalIdentity } from "../server/legal-identity.mjs";
import { normalizeSector } from "../shared/sectors.mjs";
import { phaseProtocolNumber } from "../shared/phase-protocols.mjs";

const key = (s) =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
export function normalizeRow(row) {
  const name = row.name.trim(),
    city = row.city.trim(),
    sector = normalizeSector(row.sector);
  if (!key(name) || name.length > 80 || !city || city.length > 80 || !sector)
    throw Error("INVALID_IMPORT_ROW");
  const doc = row.document
    ? validateLegalIdentity("CNPJ", row.document).document
    : null;
  const profile = cleanProfile({
    ...row.profile,
    intakeOrigin: "Importação em Lote",
  });
  if (!profile.summary) throw Error("MISSING_SUMMARY");
  return {
    name,
    city,
    sector,
    doc,
    profile: {
      ...profile,
      registry: null,
      preTriage: preTriage(doc ? "CNPJ" : null, profile, null),
    },
  };
}

// Importação administrativa. O cliente é o da migração, nunca uma sessão em nome de outra pessoa.
export async function importStartups(c, batch, rows, owner) {
  if (!Array.isArray(rows) || !rows.length || rows.length > 100)
    throw Error("INVALID_BATCH");
  const items = rows.map(normalizeRow);
  await c.query("BEGIN");
  try {
    await c.query("SET LOCAL search_path=adtis,pg_catalog");
    await c.query("SET LOCAL lock_timeout='5s'");
    await c.query(
      "LOCK TABLE startup, startup_legal_identity IN SHARE ROW EXCLUSIVE MODE",
    );
    const receipt = await c.query(
      "SELECT count(*)::int n FROM startup_import_receipt WHERE batch_id=$1",
      [batch],
    );
    if (receipt.rows[0].n === 0) {
      const version = (
        await c.query(
          "SELECT version FROM criteria_catalog ORDER BY revision DESC LIMIT 1",
        )
      ).rows[0]?.version;
      if (
        !version ||
        !(
          await c.query(
            "SELECT 1 FROM app_user WHERE id=$1 AND active AND role='ADMIN'",
            [owner],
          )
        ).rowCount
      )
        throw Error("IMPORT_CONFIGURATION");
      const names = new Set(
        (await c.query("SELECT name FROM startup")).rows.map((s) =>
          key(s.name),
        ),
      );
      for (const [index, item] of items.entries()) {
        const { name, city, sector, doc, profile } = item;
        if (
          names.has(key(name)) ||
          (doc &&
            (
              await c.query(
                "SELECT 1 FROM startup_legal_identity WHERE document_type='CNPJ' AND document_value=$1",
                [doc],
              )
            ).rowCount)
        )
          throw Error("IMPORT_CONFLICT_ROW_" + (index + 1));
        names.add(key(name));
        const id = randomUUID(),
          aid = randomUUID();
        const payload = {
          initials: name
            .split(/\s+/)
            .map((w) => w[0])
            .join("")
            .slice(0, 2)
            .toUpperCase(),
          color: "blue",
          state: "EM_TRIAGEM",
          index: null,
          dimensions: [],
          flags: 0,
          date: new Date().toISOString().slice(0, 10),
        };
        await c.query(
          "INSERT INTO startup(id,name,sector,city,payload) VALUES($1,$2,$3,$4,$5)",
          [id, name, sector, city, payload],
        );
        await c.query(
          "INSERT INTO startup_import_receipt(startup_id,batch_id,row_number) VALUES($1,$2,$3)",
          [id, batch, index + 1],
        );
        await c.query(
          "INSERT INTO analysis(id,startup_id,assigned_to,criteria_version) VALUES($1,$2,$3,$4)",
          [aid, id, owner, version],
        );
        await c.query(
          "INSERT INTO startup_legal_identity(startup_id,document_type,document_value,profile,created_by,import_reference) VALUES($1,$2,$3,$4,NULL,$1)",
          [id, doc ? "CNPJ" : null, doc, profile],
        );
        const { year, seq } = (
          await c.query(
            "SELECT extract(year from now() at time zone 'America/Fortaleza')::int AS year, nextval('adtis.startup_phase_protocol_seq') AS seq",
          )
        ).rows[0];
        const protocol = phaseProtocolNumber("CADASTRO", year, seq);
        await c.query(
          "INSERT INTO startup_phase_protocol(startup_id,analysis_reference,phase,protocol,summary,metadata,created_by,import_reference) VALUES($1,$2,'CADASTRO',$3,'Empresa cadastrada via importação em lote',$4,NULL,$1)",
          [id, aid, protocol, { batch, intakeOrigin: profile.intakeOrigin }],
        );
        await c.query(
          "INSERT INTO audit_event(actor_id,role,action,target,request_id,after_data) VALUES('startup-import','SYSTEM','STARTUP_CREATED',$1,$2,$3)",
          [
            id,
            batch,
            {
              batch,
              analysisId: aid,
              protocol,
              documentType: doc ? "CNPJ" : null,
              source: profile.intakeOrigin,
            },
          ],
        );
      }
    }
    const check = await c.query(
      `SELECT r.row_number,s.name,l.document_value,l.profile,p.protocol FROM startup_import_receipt r JOIN startup s ON s.id=r.startup_id JOIN startup_legal_identity l ON l.import_reference=s.id JOIN startup_phase_protocol p ON p.import_reference=s.id JOIN analysis a ON a.id=p.analysis_reference AND a.startup_id=s.id WHERE r.batch_id=$1 ORDER BY r.row_number`,
      [batch],
    );
    if (
      check.rowCount !== items.length ||
      check.rows.some(
        (r, i) =>
          r.row_number !== i + 1 ||
          r.name !== items[i].name ||
          r.document_value !== items[i].doc ||
          ["contactName", "email", "phone", "summary", "intakeNotes"].some(
            (k) => r.profile[k] !== items[i].profile[k],
          ),
      )
    )
      throw Error("IMPORT_VERIFY_FAILED");
    await c.query("COMMIT");
    return check.rowCount;
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  }
}
