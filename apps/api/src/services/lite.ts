// Lite mode (الوضع المبسّط): direct receipt into a warehouse without PO / ASN / inspection / put-away.
// Quantities still change only through wms_post (movement GR), so balances, valuation and the audit trail
// behave exactly as in full mode.
import { many, one } from "../db/pool.ts";
import { E, ApiError } from "../lib/errors.ts";
import { docEvent, nextDocNo, post, round4, setting, type Tx } from "./common.ts";

export interface DirectReceiptInput {
  warehouseId: string; reference?: string | null; supplierName?: string | null; notes?: string | null;
  lines: { itemId: string; qty: number; unitCost: number; locationId?: string | null; lotNo?: string | null; expiryDate?: string | null; serialNos?: string[] | null }[];
}

export async function assertLite(c: Tx) {
  if ((await setting(c, "app.mode", "full")) !== "lite") {
    throw new ApiError(409, "lite_mode_only", "هذا الإجراء متاح في الوضع المبسّط فقط", "This action is available in lite mode only");
  }
}

/** Bins that can hold issuable stock: unblocked bins under a storage / picking zone. */
const STORAGE_BIN = `SELECT l.id FROM location l JOIN location r ON r.id = l.parent_id JOIN location a ON a.id = r.parent_id
                     JOIN location z ON z.id = a.parent_id AND z.zone_type IN ('storage','picking')
                     WHERE l.warehouse_id = $1 AND l.level = 'bin' AND NOT l.is_blocked AND l.deleted_at IS NULL`;

/** Default bin of a warehouse: the first storage bin in pick order. */
async function defaultBin(c: Tx, warehouseId: string) {
  return one(c, `${STORAGE_BIN} ORDER BY l.pick_sequence NULLS LAST, l.full_code LIMIT 1`, [warehouseId]);
}

export async function createDirectReceipt(c: Tx, actorId: string, b: DirectReceiptInput) {
  await assertLite(c);
  if (!b.lines.length) throw E.invalid([{ path: "lines", message: "at_least_one_line" }]);
  const wh = await one(c, "SELECT id FROM warehouse WHERE id = $1 AND deleted_at IS NULL", [b.warehouseId]);
  if (!wh) throw E.invalid([{ path: "warehouseId", message: "unknown_warehouse" }]);
  const fallbackBin = await defaultBin(c, b.warehouseId);
  const drcNo = await nextDocNo(c, "DRC");
  const doc = await one(c, `INSERT INTO direct_receipt (drc_no, warehouse_id, reference, supplier_name, notes, received_by)
                            VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
    [drcNo, b.warehouseId, b.reference ?? null, b.supplierName ?? null, b.notes ?? null, actorId]);
  let total = 0, n = 0;
  for (const [i, l] of b.lines.entries()) {
    const it = await one(c, "SELECT id, item_code, item_type, track_batch, track_serial, track_expiry FROM item WHERE id = $1 AND deleted_at IS NULL", [l.itemId]);
    if (!it) throw E.invalid([{ path: `lines.${i}.itemId`, message: "unknown_item" }]);
    if (it.item_type === "non_stock") throw E.invalid([{ path: `lines.${i}.itemId`, message: "non_stock_item" }]);
    let locationId = l.locationId ?? fallbackBin?.id;
    if (!locationId) throw new ApiError(409, "no_bin", "لا يوجد موقع تخزين في هذا المستودع", "This warehouse has no storage bin");
    const loc = await one(c, `${STORAGE_BIN} AND l.id = $2`, [b.warehouseId, locationId]);
    if (!loc) throw E.invalid([{ path: `lines.${i}.locationId`, message: "bin_not_in_warehouse" }]);
    const qty = round4(l.qty);
    const lots: { lotId: string | null; qty: number }[] = [];
    if (it.track_serial) {
      const serials = (l.serialNos ?? []).map((s) => s.trim()).filter(Boolean);
      if (serials.length !== qty || new Set(serials).size !== serials.length) throw E.invalid([{ path: `lines.${i}.serialNos`, message: "serials_do_not_match_qty" }]);
      for (const s of serials) {
        const lot = await one(c, `INSERT INTO stock_lot (item_id, serial_no, expiry_date, source_doc) VALUES ($1,$2,$3,$4) RETURNING id`, [it.id, s, l.expiryDate ?? null, drcNo]);
        lots.push({ lotId: lot.id, qty: 1 });
      }
    } else if (it.track_batch) {
      if (!l.lotNo) throw E.invalid([{ path: `lines.${i}.lotNo`, message: "lot_required" }]);
      if (it.track_expiry && !l.expiryDate) throw E.invalid([{ path: `lines.${i}.expiryDate`, message: "expiry_required" }]);
      const lot = await one(c, `INSERT INTO stock_lot (item_id, lot_no, expiry_date, source_doc) VALUES ($1,$2,$3,$4)
                                ON CONFLICT (item_id, lot_no) WHERE serial_no IS NULL DO UPDATE SET expiry_date = coalesce(stock_lot.expiry_date, EXCLUDED.expiry_date)
                                RETURNING id`, [it.id, l.lotNo, l.expiryDate ?? null, drcNo]);
      lots.push({ lotId: lot.id, qty });
    } else {
      lots.push({ lotId: null, qty });
    }
    for (const lp of lots) {
      const value = Math.round(lp.qty * l.unitCost * 100) / 100;
      const line = await one(c, `INSERT INTO direct_receipt_line (direct_receipt_id, line_no, item_id, location_id, lot_id, qty, unit_cost, value)
                                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`, [doc.id, ++n, it.id, locationId, lp.lotId, lp.qty, l.unitCost, value]);
      await post(c, { docType: "DRC", docId: doc.id, docNo: drcNo, docLineId: line.id, movement: "GR", itemId: it.id,
        locationId, lotId: lp.lotId, qty: lp.qty, unitCost: l.unitCost, notes: b.reference ?? null });
      total += value;
    }
  }
  total = Math.round(total * 100) / 100;
  await c.query("UPDATE direct_receipt SET total_value = $2 WHERE id = $1", [doc.id, total]);
  await docEvent(c, "DRC", doc.id, "posted", { to: "posted", actorId, data: { lines: n, value: total } });
  return { id: doc.id, drcNo, lines: n, totalValue: total };
}

export async function getDirectReceipt(c: Tx, id: string) {
  const d = await one(c, `SELECT d.*, w.code AS warehouse_code, w.name_ar AS warehouse_name_ar, w.name_en AS warehouse_name_en,
                                 u.name_ar AS received_by_name_ar, u.name_en AS received_by_name_en
                          FROM direct_receipt d JOIN warehouse w ON w.id = d.warehouse_id JOIN app_user u ON u.id = d.received_by WHERE d.id = $1`, [id]);
  if (!d) throw E.notFound("direct receipt");
  d.lines = await many(c, `SELECT l.*, i.item_code, i.name_ar, i.name_en, loc.full_code AS location_code, sl.lot_no, sl.serial_no, sl.expiry_date
                           FROM direct_receipt_line l JOIN item i ON i.id = l.item_id JOIN location loc ON loc.id = l.location_id
                           LEFT JOIN stock_lot sl ON sl.id = l.lot_id WHERE l.direct_receipt_id = $1 ORDER BY l.line_no`, [id]);
  return d;
}
