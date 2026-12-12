import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { test } from "node:test";
import ts from "typescript";

const require = createRequire(import.meta.url);
const root = join(import.meta.dirname, "..");
const compiled = new Map();

function setup(purchases, media) {
  const batchedReads = [];
  const sourceRequests = [];
  const users = {
    buyer: { purchasedContent: purchases },
    other: { purchasedContent: [] },
    seller: { name: "Perfil de prueba", media },
  };
  const snapshot = (id) => ({
    id,
    exists: Boolean(users[id]),
    data: () => users[id],
  });
  const mocks = {
    "@/lib/firebaseAdmin": {
      adminAuth: {
        verifyIdToken: async (token) => {
          if (!["buyer", "other"].includes(token)) throw new Error("Invalid token");
          return { uid: token };
        },
      },
      adminDb: {
        collection: () => ({ doc: (id) => ({ id, get: async () => snapshot(id) }) }),
        getAll: async (...args) => {
          const options = args.pop();
          assert.deepEqual(options.fieldMask, ["name", "media"]);
          batchedReads.push(args.map((ref) => ref.id));
          return args.map((ref) => snapshot(ref.id));
        },
      },
    },
    "next/server": { NextResponse: { json: (body, init) => Response.json(body, init) } },
  };
  const modules = new Map();
  function load(file) {
    if (modules.has(file)) return modules.get(file).exports;
    if (!compiled.has(file)) {
      compiled.set(file, ts.transpileModule(readFileSync(join(root, file), "utf8"), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
      }).outputText);
    }
    const loaded = { exports: {} };
    modules.set(file, loaded);
    const resolve = (id) => mocks[id] || (id.startsWith("@/") ? load(`${id.slice(2)}.ts`) : require(id));
    const execute = new Function("require", "module", "exports", "process", "fetch", compiled.get(file));
    const mockFetch = async (url, options) => {
      sourceRequests.push({ url, range: options.headers.get("Range") });
      return new Response("data", {
        status: 206,
        headers: { "Content-Type": "video/mp4", "Content-Range": "bytes 0-3/4" },
      });
    };
    execute(resolve, loaded, loaded.exports, { env: { PRIVATE_MEDIA_SECRET: "test-only-secret" } }, mockFetch);
    return loaded.exports;
  }

  return {
    library: load("app/api/unlocked-content/route.ts"),
    proxy: load("app/api/private-media/route.ts"),
    batchedReads,
    sourceRequests,
  };
}

const request = (query = {}, token = "buyer") => new Request(`https://belaclub.test/api/unlocked-content?${new URLSearchParams(query)}`, {
  headers: token ? { Authorization: `Bearer ${token}` } : {},
});

test("the unlocked library batches a page of metadata and keeps its place when purchases change", async () => {
  const photos = Array.from({ length: 14 }, (_, index) => ({
    id: `photo-${index}`, type: "photo", private: true, url: `https://cdn.test/${index}.jpg`,
  }));
  const purchases = photos.map(({ id }, index) => ({
    sellerId: "seller", mediaId: id, purchasedAt: new Date(Date.UTC(2026, 8, index + 1)).toISOString(),
  }));
  purchases.push(purchases[0]);
  const app = setup(purchases, photos);

  const firstResponse = await app.library.GET(request());
  const first = await firstResponse.json();
  assert.equal(firstResponse.status, 200);
  assert.equal(firstResponse.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(first.items.map((item) => item.mediaId), photos.slice(2).reverse().map(({ id }) => id));
  assert(first.items.every((item) => !("url" in item)));
  assert.deepEqual(app.batchedReads, [["seller"]]);
  assert.deepEqual(app.sourceRequests, []);

  purchases.splice(2, 1);
  const second = await (await app.library.GET(request({ cursor: first.nextCursor }))).json();
  assert.deepEqual(second.items.map((item) => item.mediaId), ["photo-1", "photo-0"]);
  assert.equal(second.nextCursor, null);
});

test("signed playback is limited to the buyer and continues to support legacy IDs and ranges", async () => {
  const purchases = [{ sellerId: "seller", mediaId: "legacy-0" }];
  const app = setup(purchases, [{ type: "video", private: true, url: "https://cdn.test/legacy.mp4" }]);
  const query = { sellerId: "seller", mediaId: "legacy-0" };

  assert.equal((await app.library.GET(request(query, ""))).status, 401);
  assert.equal((await app.library.GET(request(query, "other"))).status, 404);
  const otherPage = await (await app.library.GET(request({}, "other"))).json();
  assert.deepEqual(otherPage.items, []);
  assert.deepEqual(app.batchedReads, []);

  const response = await app.library.GET(request(query));
  const { url } = await response.json();
  assert.equal(response.status, 200);
  assert.match(url, /^\/api\/private-media\?/);
  assert.deepEqual(app.sourceRequests, []);
  const play = () => app.proxy.GET(new Request(`https://belaclub.test${url}`, {
    headers: { Range: "bytes=0-3" },
  }));
  assert.equal((await play()).status, 206);
  assert.deepEqual(app.sourceRequests, [{ url: "https://cdn.test/legacy.mp4", range: "bytes=0-3" }]);

  purchases.length = 0;
  assert.equal((await play()).status, 403);
});

test("deleted and failed files are listed as unavailable without issuing a playback link", async () => {
  const app = setup([
    { sellerId: "seller", mediaId: "failed" },
    { sellerId: "missing", mediaId: "removed" },
  ], [{ id: "failed", type: "video", private: true, playbackStatus: "failed", url: "https://cdn.test/failed.mp4" }]);
  const result = await (await app.library.GET(request())).json();
  assert.equal(result.items.length, 2);
  assert(result.items.every((item) => item.type === null));
  assert.equal((await app.library.GET(request({ sellerId: "seller", mediaId: "failed" }))).status, 404);
  assert.equal((await app.library.GET(request({ cursor: "invalid" }))).status, 400);
  assert.deepEqual(app.sourceRequests, []);
});
