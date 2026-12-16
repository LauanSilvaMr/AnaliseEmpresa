// No TCP fallback, environment database URL, .env load or mutable target name.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { Duplex } from "node:stream";
import pg from "pg";
export function disposablePostgres(major = 18) {
  assert.ok(major === 16 || major === 18, "unsupported disposable PostgreSQL version");
  return {
    image: `postgres:${major}-bookworm`,
    dataMount: major === 16 ? "/var/lib/postgresql/data" : "/var/lib/postgresql",
  };
}

export function disposableTarget(id, major = 18) {
  const { image, dataMount } = disposablePostgres(major);
  assert.match(
    id || "",
    /^[a-f0-9]{64}$/,
    "explicit full disposable Docker ID required",
  );
  const inspect = ({allowStopped=false}={}) => {
    const i = JSON.parse(
      execFileSync("docker", ["inspect", id], { encoding: "utf8" }),
    )[0];
    assert.equal(i.Id, id);
    assert.match(i.Name, /^\/adtis-v2-disposable-/);
    assert.equal(i.Config.Labels["adtis.disposable"], "true");
    assert.equal(i.Config.Image, image);
    assert.equal(i.HostConfig.NetworkMode, "none");
    if(!allowStopped) assert.equal(i.State.Running, true);
    assert.deepEqual(i.Mounts, []);
    assert.deepEqual(i.HostConfig.PortBindings || {}, {});
    assert.deepEqual(i.NetworkSettings.Ports || {}, {});
    const tmpfs = i.HostConfig.Tmpfs || {};
    assert.deepEqual(Object.keys(tmpfs), [dataMount]);
    assert.ok(tmpfs[dataMount]);
    return {
      id,
      network: "none",
      mounts: [],
      ports: {},
      database: "adtis_v2_test",
      postgresMajor: major,
      tmpfs: true,
    };
  };
  class Stream extends Duplex {
    setNoDelay() {}
    setKeepAlive() {}
    ref() {}
    unref() {}
    connect() {
      inspect();
      this.child = spawn(
        "docker",
        [
          "exec",
          "-i",
          id,
          "bash",
          "-c",
          'exec 3<>/dev/tcp/127.0.0.1/5432; cat <&3 & reader=$!; cat >&3; kill "$reader" 2>/dev/null; wait "$reader" 2>/dev/null',
        ],
        { stdio: ["pipe", "pipe", "pipe"] },
      );
      this.child.stdout.on("data", (d) => {
        if (!this.push(d)) this.child.stdout.pause();
      });
      this.child.stdout.on("end", () => this.push(null));
      this.child.on("error", (e) => this.destroy(e));
      let stderr = "";
      this.child.stderr.on("data", (chunk) => {
        stderr = (stderr + chunk.toString()).slice(-1000);
      });
      this.child.once("close", (code, signal) => {
        if (!this.destroyed && !this.writableEnded) {
          this.destroy(new Error(
            `DOCKER_PG_TUNNEL_CLOSED: code=${code} signal=${signal} ${stderr}`
          ));
        }
      });
      this.child.stdin.on("error", (e) => {
        if (!this.destroyed) this.destroy(e);
      });
      this.child.once("spawn", () => this.emit("connect"));
    }
    _read() {
      this.child?.stdout.resume();
    }
    _write(d, e, cb) {
      this.child.stdin.write(d, e, cb);
    }
    _final(cb) {
      this.child.stdin.end(cb);
    }
    _destroy(e, cb) {
      this.child?.kill();
      setImmediate(() => cb(e));
    }
  }
  return {
    inspect,
    pool(user = "app_api") {
      inspect();
      const p = new pg.Pool({
        host: "localhost",
        database: "adtis_v2_test",
        user,
        stream: () => new Stream(),
        connectionTimeoutMillis: 10000,
        max: 4,
      });
      p.disposableProof = inspect();
      return p;
    },
    async client(user = "postgres") {
      inspect();
      const c = new pg.Client({
        host: "localhost",
        database: "adtis_v2_test",
        user,
        stream: () => new Stream(),
        connectionTimeoutMillis: 10000,
      });
      await c.connect();
      const r = await c.query(
        "SELECT current_database() AS db, current_setting('server_version_num')::int / 10000 AS major",
      );
      assert.equal(r.rows[0].db, "adtis_v2_test");
      assert.equal(r.rows[0].major, major);
      const raw = c.query.bind(c);
      c.query = (...args) => {
        inspect();
        return raw(...args);
      };
      return c;
    },
  };
}
