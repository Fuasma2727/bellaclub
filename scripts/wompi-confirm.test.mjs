import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";

const source = readFileSync(new URL("../app/api/wompi/confirm/route.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

const payment = {
  id: "123-1700000000-456",
  reference: "BC-order",
  status: "APPROVED",
  amount_in_cents: 10000000,
  currency: "COP",
};

function setup({ key, wompiResponse = Response.json({ data: payment }) }) {
  const exports = {};
  const requests = [];
  const credits = [];

  vm.runInNewContext(compiled, {
    exports,
    URL,
    AbortSignal,
    process: { env: { WOMPI_PRIVATE_KEY: key, WOMPI_PUBLIC_KEY: "pub_prod_unused" } },
    fetch: async (url, options) => {
      requests.push({ url, authorization: options.headers.Authorization });
      return wompiResponse;
    },
    require: (name) => ({
      "next/server": { NextResponse: Response },
      "@/lib/wompiRecharge": {
        creditApprovedRecharge: async (transaction) => {
          credits.push(transaction);
          return { credited: true };
        },
      },
    })[name],
  });

  return {
    confirm: (id = payment.id) => exports.GET(new Request(`https://belaclub.co/api/wompi/confirm?${new URLSearchParams({ id })}`)),
    requests,
    credits,
  };
}

test("confirms payments with the server-side private key in the matching Wompi environment", async () => {
  for (const [key, host] of [["prv_prod_example", "production"], ["prv_test_example", "sandbox"]]) {
    const { confirm, requests, credits } = setup({ key });
    const response = await confirm();

    assert.equal(response.status, 200);
    assert.equal((await response.json()).credited, true);
    assert.deepEqual(requests, [{
      url: `https://${host}.wompi.co/v1/transactions/${payment.id}`,
      authorization: `Bearer ${key}`,
    }]);
    assert.deepEqual(credits, [payment]);
  }
});

test("requires the private key and a transaction ID before querying Wompi", async () => {
  const withoutKey = setup({});
  assert.equal((await withoutKey.confirm()).status, 500);
  assert.deepEqual(withoutKey.requests, []);

  const configured = setup({ key: "prv_prod_example" });
  assert.equal((await configured.confirm(" ")).status, 400);
  assert.deepEqual(configured.requests, []);
});

test("leaves the balance untouched when Wompi fails or returns a different transaction", async () => {
  const responses = [
    [new Response(null, { status: 404 }), 404],
    [Response.json({ data: { ...payment, id: "another-id" } }), 502],
  ];

  for (const [wompiResponse, expectedStatus] of responses) {
    const { confirm, credits } = setup({ key: "prv_prod_example", wompiResponse });
    assert.equal((await confirm()).status, expectedStatus);
    assert.deepEqual(credits, []);
  }
});
