// Lite mode (الوضع المبسّط): operating-mode endpoint, direct receipts and the one-step issue.
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { pool, one, many, withTx } from "../db/pool.ts";
import { E } from "../lib/errors.ts";
import { parse, uuid, idParam } from "../lib/http.ts";
import { requirePerm, requireAuth, txCtx, warehouseScope, assertWarehouseInScope } from "../auth/context.ts";
import { setting } from "../services/common.ts";
import * as lite from "../services/lite.ts";
import * as mr from "../services/requests.ts";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const drcBody = z.object({
  warehouseId: uuid,
  reference: z.string().trim().max(60).nullable().optional(),
  supplierName: z.string().trim().max(120).nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
  lines: z.array(z.object({
    itemId: uuid, qty: z.number().positive().max(1e9), unitCost: z.number().min(0).max(1e9),
    locationId: uuid.nullable().optional(), lotNo: z.string().trim().max(40).nullable().optional(),
    expiryDate: date.nullable().optional(), serialNos: z.array(z.string().max(60)).max(500).nullable().optional(),
  })).min(1).max(100),
});

export async function liteRoutes(app: FastifyInstance) {
  app.get("/api/config", { preHandler: requireAuth, schema: { tags: ["lite"], summary: "Operating mode (full / lite)" } }, async () => ({
    mode: await setting(pool, "app.mode", "full"),
    roles: await setting<string[] | null>(pool, "roles.enabled", null), // roles offered when assigning (null = all)
  }));

  app.get("/api/direct-receipts", { preHandler: requirePerm("receipt.execute", "warehouse.read"), schema: { tags: ["lite"] } }, async (req) => {
    const q = parse(z.object({ warehouseId: uuid.optional(), page: z.coerce.number().int().min(1).default(1) }), req.query);
    const p: unknown[] = []; const w: string[] = ["d.deleted_at IS NULL"];
    const s = warehouseScope(req.user!, "receipt.execute");
    const s2 = warehouseScope(req.user!, "warehouse.read");
    if (s !== "all" && s2 !== "all") { p.push([...s, ...s2]); w.push(`d.warehouse_id = ANY($${p.length})`); }
    if (q.warehouseId) { p.push(q.warehouseId); w.push(`d.warehouse_id = $${p.length}`); }
    p.push((q.page - 1) * 50);
    const data = await many(pool, `SELECT d.id, d.drc_no, d.reference, d.supplier_name, d.total_value, d.created_at, w.code AS warehouse_code,
                                          w.name_ar AS warehouse_name_ar, w.name_en AS warehouse_name_en, u.name_ar AS received_by_name_ar, u.name_en AS received_by_name_en,
                                          (SELECT count(*)::int FROM direct_receipt_line l WHERE l.direct_receipt_id = d.id) AS lines
                                   FROM direct_receipt d JOIN warehouse w ON w.id = d.warehouse_id JOIN app_user u ON u.id = d.received_by
                                   WHERE ${w.join(" AND ")} ORDER BY d.created_at DESC LIMIT 50 OFFSET $${p.length}`, p);
    return { data };
  });

  app.get("/api/direct-receipts/:id", { preHandler: requirePerm("receipt.execute", "warehouse.read"), schema: { tags: ["lite"] } }, async (req) => {
    const { id } = parse(idParam, req.params);
    const d = await withTx(txCtx(req), (c) => lite.getDirectReceipt(c, id));
    const s = warehouseScope(req.user!, "receipt.execute"), s2 = warehouseScope(req.user!, "warehouse.read");
    if (s !== "all" && s2 !== "all" && !s.includes(d.warehouse_id) && !s2.includes(d.warehouse_id)) throw E.notFound("direct receipt");
    return d;
  });

  app.post("/api/direct-receipts", { preHandler: requirePerm("receipt.execute"), schema: { tags: ["lite"], summary: "Direct receipt (lite mode): posts stock without PO" } }, async (req, rep) => {
    const b = parse(drcBody, req.body);
    assertWarehouseInScope(req.user!, "receipt.execute", b.warehouseId);
    const out = await withTx(txCtx(req), (c) => lite.createDirectReceipt(c, req.user!.id, b));
    rep.code(201);
    return out;
  });

  app.post("/api/requests/:id/issue-direct", { preHandler: requirePerm("issue.execute"), bodyLimit: 1024 * 1024,
    schema: { tags: ["lite"], summary: "One-step issue (lite mode): reserve + pick + deliver with signature" } }, async (req) => {
    const { id } = parse(idParam, req.params);
    const m = await one(pool, "SELECT warehouse_id FROM material_request WHERE id = $1", [id]);
    if (!m) throw E.notFound("material request");
    assertWarehouseInScope(req.user!, "issue.execute", m.warehouse_id);
    const b = parse(z.object({ receivedByUserId: uuid.nullable().optional(), receivedByName: z.string().trim().min(3).max(120),
      signaturePng: z.string().max(700_000), deviceInfo: z.string().max(300).optional() }), req.body);
    return withTx(txCtx(req), (c) => mr.issueDirect(c, req.user!.id, id, { ...b, deviceInfo: b.deviceInfo ?? String(req.headers["user-agent"] ?? "") }));
  });
}
