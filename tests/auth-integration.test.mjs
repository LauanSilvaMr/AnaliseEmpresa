/** Authentication with real HTTP, SCRAM/TLS and synthetic credentials only. */
import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID, createHash } from "node:crypto";
import pg from "pg";
import { connection, authConnection } from "../server/config.mjs";
import { migrate } from "../scripts/migrate.mjs";
import { provisionAdmin } from "../scripts/provision-admin.mjs";
import { connectTestAdmin } from "./helpers/isolated-database.mjs";

await test("autenticação HTTP/PostgreSQL: credencial, rotação, expiração, revogação e isolamento técnico", async () => {
  const root = await connectTestAdmin();
  const database = "adtis_auth_test_" + randomUUID().replaceAll("-", "");
  let db, authDb, server, pool;
  const savedMode = process.env.AUTH_MODE;
  try {
    await root.query(`CREATE DATABASE "${database}"`);
    process.env.DB_NAME = database;
    db = new pg.Client(connection(true));
    await db.connect();
    await migrate(db, {
      appPassword: process.env.DB_APP_PASSWORD,
      authPassword: process.env.DB_AUTH_PASSWORD,
    });
    const password = randomBytes(32).toString("hex");
    await provisionAdmin(db, password);
    authDb = new pg.Client(authConnection());
    await authDb.connect();
    assert.equal(authDb.connection.stream.authorized, true);
    await assert.rejects(
      authDb.query("SELECT * FROM adtis.admin_credential"),
      (e) => e.code === "42501",
    );
    await assert.rejects(
      authDb.query("SELECT * FROM adtis.startup"),
      (e) => e.code === "42501",
    );
    process.env.AUTH_MODE = "admin";
    const { createApp } = await import("../server/app.mjs");
    ({ pool } = await import("../server/repository.mjs"));
    const options = { authQuery: authDb.query.bind(authDb) };
    server = createApp(options);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    let base = `http://127.0.0.1:${server.address().port}`;
    process.env.APP_ORIGIN = base;
    const request = async (
      path,
      method = "GET",
      body,
      cookie = "",
      origin = base,
    ) => {
      const response = await fetch(base + "/api" + path, {
        method,
        headers: {
          Origin: origin,
          Cookie: cookie,
          "Content-Type": "application/json",
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      return {
        status: response.status,
        data: await response.json(),
        cookie: response.headers.get("set-cookie")?.split(";")[0],
      };
    };
    const credentials = { username: "lsnADMIN", password };
    assert.equal((await request("/session")).status, 401);
    assert.equal(
      (await request("/demo/session", "POST", { profile: "ADMIN" })).status,
      404,
    );
    assert.equal(
      (
        await request(
          "/auth/login",
          "POST",
          credentials,
          "",
          "https://invalid.example",
        )
      ).status,
      403,
    );
    assert.equal(
      (
        await request("/auth/login", "POST", {
          ...credentials,
          password: "wrong",
        })
      ).status,
      401,
    );
    const first = await request("/auth/login", "POST", credentials);
    assert.equal(first.status, 200);
    assert.equal(first.data.actor.id, "lsnADMIN");
    assert.equal(first.data.actor.password_hash, undefined);
    const rawToken = first.cookie.split("=")[1];
    const digest = createHash("sha256").update(rawToken).digest("hex");
    assert.equal(
      (
        await db.query(
          "SELECT token_hash FROM adtis.admin_session WHERE token_hash=$1",
          [digest],
        )
      ).rowCount,
      1,
    );
    assert.equal(
      (
        await db.query(
          "SELECT token_hash FROM adtis.admin_session WHERE token_hash=$1",
          [rawToken],
        )
      ).rowCount,
      0,
    );
    assert.equal(
      (await request("/startups", "GET", null, first.cookie)).status,
      200,
    );
    // Persistence across HTTP server recreation, using the same database.
    await new Promise((resolve) => server.close(resolve));
    server = createApp(options);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    base = `http://127.0.0.1:${server.address().port}`;
    process.env.APP_ORIGIN = base;
    assert.equal(
      (await request("/session", "GET", null, first.cookie)).data.actor.id,
      "lsnADMIN",
    );
    const rotated = await request(
      "/auth/login",
      "POST",
      credentials,
      first.cookie,
    );
    assert.equal(rotated.status, 200);
    assert.equal(
      (await request("/session", "GET", null, first.cookie)).status,
      401,
    );
    assert.equal(
      (await request("/session", "GET", null, rotated.cookie)).status,
      200,
    );
    await request("/auth/logout", "POST", {}, rotated.cookie);
    assert.equal(
      (await request("/session", "GET", null, rotated.cookie)).status,
      401,
    );
    const expired = await request("/auth/login", "POST", credentials);
    await db.query(
      "UPDATE adtis.admin_session SET expires_at=now()-interval '1 second'",
    );
    assert.equal(
      (await request("/session", "GET", null, expired.cookie)).status,
      401,
    );
    const active = await request("/auth/login", "POST", credentials);
    await db.query(
      "UPDATE adtis.app_user SET active=false WHERE id='lsnADMIN'",
    );
    assert.equal(
      (await request("/session", "GET", null, active.cookie)).status,
      401,
    );
    assert.equal(
      (await request("/auth/login", "POST", credentials)).status,
      401,
    );
    await db.query("UPDATE adtis.app_user SET active=true WHERE id='lsnADMIN'");
    await provisionAdmin(db, randomBytes(32).toString("hex"));
    assert.equal(
      (await request("/auth/login", "POST", credentials)).status,
      401,
    );
    await assert.rejects(
      pool.query("SELECT * FROM adtis.admin_credential"),
      (e) => e.code === "42501",
    );
  } finally {
    if (savedMode === undefined) delete process.env.AUTH_MODE;
    else process.env.AUTH_MODE = savedMode;
    if (server) await new Promise((resolve) => server.close(resolve));
    if (pool) await pool.end();
    if (authDb) await authDb.end();
    if (db) await db.end();
    await root.query(`DROP DATABASE IF EXISTS "${database}" WITH (FORCE)`);
    await root.end();
  }
});
