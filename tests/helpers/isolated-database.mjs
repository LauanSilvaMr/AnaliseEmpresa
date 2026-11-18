import assert from "node:assert/strict";
import pg from "pg";
import { connection } from "../../server/config.mjs";

// Migration tests rotate cluster-wide technical roles. A temporary database
// alone is insufficient isolation: require the exact newly created cluster.
export async function connectTestAdmin() {
  const directory = process.env.ADTIS_TEST_DIRECTORY;
  const identifier = process.env.ADTIS_TEST_CLUSTER_ID;
  assert.match(
    directory || "",
    /^\/tmp\/adtis-homolog-[a-zA-Z0-9_-]+$/,
    "Execute npm run test:isolated; banco de trabalho não é alvo de teste.",
  );
  assert.match(identifier || "", /^\d+$/);
  assert.equal(process.env.DB_HOST, "127.0.0.1");
  const client = new pg.Client(connection(true));
  try {
    await client.connect();
    const {
      rows: [target],
    } = await client.query(`SELECT
      (SELECT system_identifier::text FROM pg_control_system()) AS id,
      current_setting('data_directory') AS directory,
      current_database() AS database`);
    assert.equal(
      target.id,
      identifier,
      "Cluster diferente do ambiente sintético.",
    );
    assert.equal(target.directory, directory + "/pgdata");
    assert.equal(target.database, "postgres");
    return client;
  } catch (error) {
    await client.end();
    throw error;
  }
}
