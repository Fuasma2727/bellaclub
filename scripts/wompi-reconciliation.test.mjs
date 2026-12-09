import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";

const payment = {
  id: "100-1700000000-123",
  reference: "BC-1700000000000-provider",
  status: "APPROVED",
  amount_in_cents: 10000000,
  currency: "COP",
};
const rechargePath = `recharges/${payment.reference}`;
const userPath = "users/provider";

function setup() {
  const data = new Map([
    [rechargePath, {
      provider: "wompi",
      userId: "provider",
      status: "PENDING",
      providerSubscriptionPlanId: "monthly",
      amountInCents: payment.amount_in_cents,
    }],
    [userPath, {
      role: "prestador",
      verificationStatus: "approved",
      subscriptionStatus: "past_due",
      blocked: true,
      blockedReason: "subscription_unpaid",
      photoUrl: "https://example.com/photo.jpg",
      balance: 0,
    }],
  ]);
  const requests = [];
  let generated = 0;
  let failSubscription = false;
  let invalidations = 0;
  const fieldValue = {
    increment: (by) => ({ by }),
    serverTimestamp: () => new Date(),
    delete: () => undefined,
  };
  const snapshot = (ref) => ({
    id: ref.id,
    exists: data.has(ref.path),
    data: () => data.get(ref.path),
    get: (field) => data.get(ref.path)?.[field],
  });
  const db = {
    collection: (name) => ({
      doc: (id = String(++generated)) => ({ id, path: `${name}/${id}` }),
    }),
    getAll: async (...refs) => refs.map(snapshot),
    runTransaction: async (work) => {
      const writes = [];
      const result = await work({
        get: async (ref) => snapshot(ref),
        set: (ref, fields) => writes.push(() => data.set(ref.path, fields)),
        update: (ref, fields) => writes.push(() => {
          const record = { ...data.get(ref.path) };
          for (const [field, value] of Object.entries(fields)) {
            if (value === undefined) delete record[field];
            else if (value?.by !== undefined) record[field] = (record[field] || 0) + value.by;
            else record[field] = value;
          }
          data.set(ref.path, record);
        }),
      });
      if (failSubscription && result === "paid") throw new Error("Transient subscription write failure");
      for (const write of writes) write();
      return result;
    },
  };
  const fetch = async (url, options) => {
    const params = new URL(url).searchParams;
    requests.push({ params, authorization: options.headers.Authorization });
    return Response.json({
      data: [
        payment,
        { ...payment, id: "pending-id", reference: "BC-1700000000001-pending", status: "PENDING" },
        { ...payment, id: "unknown-id", reference: "BC-1700000000002-unknown" },
      ],
      meta: { page: 1 },
    });
  };
  const mocks = {
    "firebase-admin": { firestore: { FieldValue: fieldValue } },
    "@/lib/firebaseAdmin": { adminDb: db, adminFieldValue: fieldValue },
    "@/lib/publicProviders": { invalidatePublicProviderCache: () => invalidations += 1 },
  };
  const loaded = new Map();
  const load = (name) => {
    if (name in mocks) return mocks[name];
    if (!loaded.has(name)) {
      const exports = {};
      const { outputText } = ts.transpileModule(
        readFileSync(new URL(`../${name.slice(2)}.ts`, import.meta.url), "utf8"),
        { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }
      );
      vm.runInNewContext(outputText, {
        exports, require: load, fetch, AbortSignal, URLSearchParams,
        process: { env: { WOMPI_PRIVATE_KEY: "prv_prod_example" } },
        console: { error() {} },
      });
      loaded.set(name, exports);
    }
    return loaded.get(name);
  };

  return {
    reconcile: () => load("@/lib/wompiReconciliation").reconcileWompiPayments(Date.parse("2026-12-08T18:00:00Z")),
    failSubscription: (value) => { failSubscription = value; },
    get invalidations() { return invalidations; },
    data,
    requests,
  };
}

test("reconciles an approved checkout through Wompi without a redirect or an event", async () => {
  const app = setup();
  const result = await app.reconcile();
  assert.equal(result.applied, 1);
  assert.equal(result.unmatched, 1);
  assert.equal(result.approved, 2);
  assert.equal(app.requests[0].authorization, "Bearer prv_prod_example");
  assert.equal(app.requests[0].params.get("from_date"), "2026-12-01");
  assert.equal(app.data.get(userPath).profileVisible, true);
  assert.equal(app.data.get(userPath).subscriptionStatus, "active");
  assert.equal(app.data.get(userPath).balance, 0);
  assert.equal(app.invalidations, 1);

  assert.equal((await app.reconcile()).alreadyApplied, 1);
  const entries = [...app.data.entries()].filter(([key]) => key.startsWith("ledger/"));
  assert.equal(entries.filter(([, entry]) => entry.type === "recharge").length, 1);
  assert.equal(entries.filter(([, entry]) => entry.type === "provider_subscription").length, 1);
});

test("retries the subscription after crediting the recharge without adding credit twice", async () => {
  const app = setup();
  app.failSubscription(true);
  assert.equal((await app.reconcile()).failed, 1);
  assert.equal(app.data.get(rechargePath).subscriptionPending, true);
  assert.equal(app.data.get(userPath).balance, 100000);
  assert.equal(app.data.get(userPath).blocked, true);

  app.failSubscription(false);
  assert.equal((await app.reconcile()).applied, 1);
  assert.equal(app.data.get(rechargePath).subscriptionPending, undefined);
  assert.equal(app.data.get(userPath).balance, 0);
  assert.equal(app.data.get(userPath).profileVisible, true);
});
