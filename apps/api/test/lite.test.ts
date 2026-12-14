import { test, describe, after } from "node:test";
import assert from "node:assert/strict";
import { app, pool, login, lookups } from "./helpers.ts";
import { newItem, SIGNATURE, id } from "./flows.ts";

after(async () => {
  await pool.query("UPDATE setting SET value = '\"full\"' WHERE key = 'app.mode'");
  await app.close(); await pool.end();
});

const L = await lookups();
const setMode = (m: "full" | "lite") => pool.query("UPDATE setting SET value = $1 WHERE key = 'app.mode'", [JSON.stringify(m)]);

describe("lite mode (الوضع المبسّط)", () => {
  test("config endpoint reports the mode; lite actions are refused in full mode", async () => {
    const sk = await login("sk.cleaning");
    await setMode("full");
    assert.equal((await sk.get("/api/config")).body.mode, "full");
    const it = await newItem();
    const r = await sk.post("/api/direct-receipts", { warehouseId: L.wh("CLN"), lines: [{ itemId: it.id, qty: 1, unitCost: 5 }] });
    assert.equal(r.status, 409);
    assert.equal(r.body.error.code, "lite_mode_only");
    await setMode("lite");
    assert.equal((await sk.get("/api/config")).body.mode, "lite");
  });

  test("direct receipt posts stock without a PO; scope and permissions apply", async () => {
    await setMode("lite");
    const sk = await login("sk.cleaning");
    const it = await newItem();
    const r = await sk.post("/api/direct-receipts", { warehouseId: L.wh("CLN"), reference: "INV-77", supplierName: "مورد محلي",
      lines: [{ itemId: it.id, qty: 12, unitCost: 7.5 }] });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.match(r.body.drcNo, /^DRC-\d{4}-\d{6}$/);
    assert.equal(r.body.totalValue, 90);
    const bal = (await pool.query("SELECT sum(qty_on_hand)::float AS q FROM stock_balance WHERE item_id = $1", [it.id])).rows[0].q;
    assert.equal(bal, 12);
    const led = (await pool.query("SELECT doc_type, movement_type FROM stock_ledger WHERE item_id = $1", [it.id])).rows;
    assert.deepEqual(led, [{ doc_type: "DRC", movement_type: "GR" }]);
    const det = (await sk.get(`/api/direct-receipts/${r.body.id}`)).body;
    assert.equal(det.lines.length, 1);
    assert.ok((await sk.get("/api/direct-receipts")).body.data.some((d: any) => d.id === r.body.id));
    // out of scope warehouse (sk.cleaning is scoped to cleaning) and a requester without receipt rights
    assert.equal((await sk.post("/api/direct-receipts", { warehouseId: L.wh("SPR"), lines: [{ itemId: it.id, qty: 1, unitCost: 1 }] })).status, 403);
    const req = await login("req.env");
    assert.equal((await req.post("/api/direct-receipts", { warehouseId: L.wh("CLN"), lines: [{ itemId: it.id, qty: 1, unitCost: 1 }] })).status, 403);
  });

  test("batch items need a lot number", async () => {
    await setMode("lite");
    const sk = await login("sk.cleaning");
    const it = await newItem({ trackBatch: true });
    const bad = await sk.post("/api/direct-receipts", { warehouseId: L.wh("CLN"), lines: [{ itemId: it.id, qty: 3, unitCost: 2 }] });
    assert.equal(bad.status, 422);
    const ok = await sk.post("/api/direct-receipts", { warehouseId: L.wh("CLN"), lines: [{ itemId: it.id, qty: 3, unitCost: 2, lotNo: "B-1" }] });
    assert.equal(ok.status, 201, JSON.stringify(ok.body));
  });

  test("one-step issue: approved request is reserved, picked and delivered with a signature", async () => {
    await setMode("lite");
    const sk = await login("sk.cleaning");
    const req = await login("req.env");
    const dm = await login("dm.env");
    const it = await newItem();
    assert.equal((await sk.post("/api/direct-receipts", { warehouseId: L.wh("CLN"), lines: [{ itemId: it.id, qty: 10, unitCost: 4 }] })).status, 201);
    const m = (await req.post("/api/requests", { requestType: "issue", warehouseId: L.wh("CLN"), purpose: "اختبار مبسّط", lines: [{ itemId: it.id, qty: 4 }] })).body;
    const sub = await req.post(`/api/requests/${m.id}/submit`);
    assert.equal(sub.status, 200, JSON.stringify(sub.body));
    // not approved yet → refused
    assert.equal((await sk.post(`/api/requests/${m.id}/issue-direct`, { receivedByUserId: await id("req.env"), receivedByName: "مقدم الطلب", signaturePng: SIGNATURE })).status, 409);
    assert.equal((await dm.post(`/api/requests/${m.id}/decision`, { action: "approve" })).body.status, "approved");
    // the receiver must be the requester or from their department (the issuer cannot sign); the whole step rolls back
    assert.equal((await sk.post(`/api/requests/${m.id}/issue-direct`, { receivedByUserId: await id("sk.cleaning"), receivedByName: "أمين المستودع", signaturePng: SIGNATURE })).status, 422);
    const d = await sk.post(`/api/requests/${m.id}/issue-direct`, { receivedByUserId: await id("req.env"), receivedByName: "مقدم الطلب", signaturePng: SIGNATURE });
    assert.equal(d.status, 200, JSON.stringify(d.body));
    assert.equal(d.body.full, true);
    assert.equal(d.body.value, 16);
    assert.equal((await req.get(`/api/requests/${m.id}`)).body.status, "closed");
    const bal = (await pool.query("SELECT sum(qty_on_hand)::float AS q, sum(qty_reserved)::float AS r FROM stock_balance WHERE item_id = $1", [it.id])).rows[0];
    assert.deepEqual(bal, { q: 6, r: 0 });
  });
});

describe("lite mode setting", () => {
  test("admin switches the mode; only full / lite are accepted", async () => {
    const admin = await login("admin");
    const cur = (await admin.get("/api/settings")).body.data.find((s: any) => s.key === "app.mode");
    assert.equal((await admin.put("/api/settings/app.mode", { value: "tiny", version: cur.version })).status, 422);
    const r = await admin.put("/api/settings/app.mode", { value: "full", version: cur.version });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal((await admin.get("/api/config")).body.mode, "full");
  });
});
