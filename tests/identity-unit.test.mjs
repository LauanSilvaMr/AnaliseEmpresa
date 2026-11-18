import test from "node:test";
import assert from "node:assert/strict";
test("TOTP matches RFC vector and rejects invalid/replayed codes", async () => {
  const { totp, verifyTotp, encryptSecret, decryptSecret } =
    await import("../server/totp.mjs");
  const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
  assert.equal(totp(secret, 59000), "287082");
  assert.equal(verifyTotp(secret, "287082", { now: 59000 }), 1);
  assert.equal(verifyTotp(secret, "287082", { now: 59000, lastStep: 1 }), null);
  assert.equal(verifyTotp(secret, "garbage", { now: 59000 }), null);
  const key = "ab".repeat(32),
    cipher = encryptSecret(secret, key);
  assert.ok(!cipher.includes(secret));
  assert.equal(decryptSecret(cipher, key), secret);
  assert.throws(() => decryptSecret(cipher, "cd".repeat(32)));
});
test("delegated accounts cannot amplify rights, scope or manage superadmin", async () => {
  const { validateDelegation, hasPermission } =
    await import("../server/identity-permissions.mjs");
  const actor = {
    id: "d",
    accessRole: "ADMIN",
    permissions: ["accounts.manage", "portal.read"],
    organizationIds: ["one"],
  };
  assert.equal(hasPermission(actor, "ranking.read"), false);
  assert.throws(() =>
    validateDelegation(actor, {
      accessRole: "SUPERADMIN",
      permissions: [],
      organizationIds: [],
    }),
  );
  assert.throws(() =>
    validateDelegation(actor, {
      accessRole: "MANAGER",
      permissions: ["ranking.read"],
      organizationIds: ["one"],
    }),
  );
  assert.throws(() =>
    validateDelegation(actor, {
      accessRole: "MANAGER",
      permissions: ["portal.read"],
      organizationIds: ["two"],
    }),
  );
  assert.throws(() =>
    validateDelegation(
      actor,
      { accessRole: "MANAGER", permissions: [], organizationIds: [] },
      { accessRole: "SUPERADMIN" },
    ),
  );
  assert.doesNotThrow(() =>
    validateDelegation(actor, {
      accessRole: "MANAGER",
      permissions: ["portal.read"],
      organizationIds: ["one"],
    }),
  );
});
test("V2 cookie ignores legacy cookies and rejects duplicate V2 cookies", async () => {
  const { identityToken } = await import("../server/identity.mjs");
  const token = "a".repeat(64);
  assert.equal(
    identityToken({ headers: { cookie: `adtis_session=${token}` } }),
    null,
  );
  assert.equal(
    identityToken({ headers: { cookie: `adtis_v2_session=${token}` } }),
    token,
  );
  assert.equal(
    identityToken({
      headers: {
        cookie: `adtis_v2_session=${token}; adtis_v2_session=${token}`,
      },
    }),
    null,
  );
});
test("reset validates password before querying confidential store", async () => {
  const { createIdentityService } = await import("../server/identity.mjs");
  const service = createIdentityService({
    authQuery: async () => {
      throw Error("database must not be queried");
    },
  });
  await assert.rejects(
    () =>
      service.dispatch({
        path: "/api/v2/auth/reset",
        method: "POST",
        body: { token: "a".repeat(64), password: "short" },
      }),
    (e) => e.status === 422 && e.code === "INVALID_PASSWORD",
  );
});
test("expired V2 cookie cannot become a legacy/demo identity", async () => {
  const { createIdentityService } = await import("../server/identity.mjs");
  const service = createIdentityService({
    authQuery: async () => ({ rows: [{ value: null }] }),
  });
  assert.equal(await service.identity({ headers: {} }), null);
  await assert.rejects(
    () =>
      service.identity({
        headers: {
          cookie: `adtis_v2_session=${"a".repeat(64)}; adtis_session=${"b".repeat(64)}`,
        },
      }),
    (e) => e.status === 401,
  );
});
test("delegated manager needs an explicit organization scope", async () => {
  const { validateDelegation } =
    await import("../server/identity-permissions.mjs");
  assert.throws(
    () =>
      validateDelegation(
        {
          id: "delegated",
          accessRole: "ADMIN",
          permissions: ["accounts.manage"],
          organizationIds: ["one"],
        },
        { accessRole: "MANAGER", permissions: [], organizationIds: [] },
      ),
    (e) => e.status === 403,
  );
});
