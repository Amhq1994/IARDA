// Site addition (SEED_CATALOG=site), applied once by boot: the central nursery warehouse «المشتل المركزي»
// with its 22 native plant species and the remaining seedling quantities from the nursery count sheet.
// Idempotent: recorded in setting site.nursery_applied.
import pg from "pg";
import { buildStructure, ean13 } from "./seed.ts";
import { post } from "../src/services/common.ts";
import { suggestBins } from "../src/services/putaway.ts";

const VERSION = "v1";

/** [Arabic name, scientific name, seedlings remaining] */
export const NURSERY_PLANTS: [string, string, number][] = [
  ["أرطى", "Calligonum comosum", 1000],
  ["مرخ", "Leptadenia pyrotechnica", 3000],
  ["عوسج", "Lycium shawii", 3000],
  ["الشفلح", "Capparis spinosa", 500],
  ["شوك الجمل", "Echinops spinosissimus", 500],
  ["عشرق", "Senna italica", 1500],
  ["رمث", "Haloxylon salicornicum", 1500],
  ["حميض", "Rumex vesicarius", 500],
  ["الراء", "Aerva javanica", 300],
  ["رغل", "Atriplex turcomanica", 2000],
  ["سدر بري", "Ziziphus nummularia", 1500],
  ["روثة", "Caroxylon villosum", 500],
  ["السباط", "Cenchrus ciliaris", 2000],
  ["ثمام", "Panicum turgidum", 1000],
  ["ضعة", "Lasiurus scindicus", 1000],
  ["ثيموم", "Cenchrus divisus", 1770],
  ["صخبر", "Cymbopogon commutatus", 2000],
  ["عاذر", "Artemisia monosperma", 1000],
  ["شبرم", "Zilla spinosa", 1000],
  ["عرفج", "Rhanterium epapposum", 200],
  ["سواس", "Periploca aphylla", 1500],
  ["القرضي", "Ochradenus baccatus", 2280],
];

export async function applySiteNursery(databaseUrl: string, log = console.log) {
  const c = new pg.Client({ connectionString: databaseUrl });
  await c.connect();
  const q = (sql: string, p: unknown[] = []) => c.query(sql, p);
  const one = async (sql: string, p: unknown[] = []) => (await q(sql, p)).rows[0];
  try {
    if ((await one("SELECT value FROM setting WHERE key = 'site.nursery_applied'"))?.value === VERSION) return;
    const sys = (await one("SELECT id FROM app_user WHERE username = 'system'"))?.id;
    const owner = (await one("SELECT id FROM app_user WHERE username = 'admin' AND deleted_at IS NULL"))?.id ?? null;
    if (!sys) { log("site nursery: system account missing — skipped"); return; }
    await q("BEGIN");
    await q("SELECT set_config('app.user_id', $1, true), set_config('app.request_id', 'site-nursery', true)", [sys]);

    // warehouse + locations
    let wh = (await one("SELECT id FROM warehouse WHERE code = 'NRS'"))?.id;
    let bins = 0;
    if (!wh) {
      wh = (await one(`INSERT INTO warehouse (code, name_ar, name_en, warehouse_type, manager_user_id, default_picking_rule)
                       VALUES ('NRS', 'المشتل المركزي', 'Central Nursery', 'nursery', $1, 'FIFO') RETURNING id`, [owner])).id;
      bins = await buildStructure(q, wh, "NRS", { storage: [3, 4, 4], picking: [1, 2, 4], other: [1, 1, 2] });
    }
    // the owner manages every warehouse (WM role with no warehouse restriction already covers NRS)

    // unit, category and group
    const uom = (await one(`INSERT INTO uom (code, name_ar, name_en, dimension) VALUES ('SDL', 'شتلة', 'Seedling', 'count')
                            ON CONFLICT (code) DO UPDATE SET name_ar = EXCLUDED.name_ar RETURNING id`)).id;
    const cat = (await one(`INSERT INTO item_category (code, name_ar, name_en, level, gl_inventory_account, gl_expense_account, valuation_method)
                            VALUES ('PLT', 'النباتات والشتلات', 'Plants & seedlings', 'category', '140111', '540111', 'WAVG')
                            ON CONFLICT (code) DO UPDATE SET name_ar = EXCLUDED.name_ar RETURNING id`)).id;
    const grp = (await one(`INSERT INTO item_category (code, name_ar, name_en, level, parent_id) VALUES ('PLNAT', 'نباتات محلية', 'Native plants', 'group', $1)
                            ON CONFLICT (code) DO UPDATE SET name_ar = EXCLUDED.name_ar RETURNING id`, [cat])).id;

    // items, stock policy and opening balances (counted seedlings)
    let seq = 0, posted = 0;
    for (const [ar, sci, qty] of NURSERY_PLANTS) {
      seq++;
      const code = `PLNAT-${String(seq).padStart(5, "0")}`;
      let item = (await one("SELECT id FROM item WHERE item_code = $1", [code]))?.id;
      if (!item) {
        item = (await one(`INSERT INTO item (item_code, name_ar, name_en, specs, group_id, item_type, base_uom_id, ved_class, standard_cost, status,
                             storage_conditions, created_by, approved_by, approved_at)
                           VALUES ($1,$2,$3,$4,$5,'stock',$6,'E',0,'active','مشتل — ري وتظليل حسب النوع',$7,$8,now()) RETURNING id`,
          [code, ar, sci, JSON.stringify({ "الاسم العلمي / Scientific name": sci }), grp, uom, sys, owner ?? sys])).id;
        await q("INSERT INTO item_identifier (item_id, id_type, value, is_primary) VALUES ($1,'barcode',$2,true)", [item, ean13(9000 + seq)]);
      }
      await q(`INSERT INTO item_warehouse_policy (item_id, warehouse_id, min_qty, max_qty, reorder_point, safety_stock, lead_time_days)
               SELECT $1,$2,50,$3,100,25,60 WHERE NOT EXISTS (SELECT 1 FROM item_warehouse_policy WHERE item_id = $1 AND warehouse_id = $2)`,
        [item, wh, Math.max(qty, 500)]);
      const has = (await one("SELECT 1 AS x FROM stock_ledger WHERE item_id = $1 AND warehouse_id = $2 LIMIT 1", [item, wh]))?.x;
      if (!has && qty > 0) {
        const bin = (await suggestBins(c as any, { itemId: item, warehouseId: wh, qty, limit: 1 }))[0];
        if (!bin) throw new Error(`no bin for ${ar}`);
        await post(c as any, { docType: "OPENING", docNo: "OB-NRS", movement: "OPENING", itemId: item, locationId: bin.locationId, qty, unitCost: 0,
          notes: "رصيد افتتاحي من حصر نباتات المشتل المركزي" });
        posted++;
      }
    }
    await q("INSERT INTO item_code_sequence (group_id, next_no) VALUES ($1,$2) ON CONFLICT (group_id) DO UPDATE SET next_no = GREATEST(item_code_sequence.next_no, $2)", [grp, seq + 1]);
    await q(`INSERT INTO setting (key, value, description_ar, description_en) VALUES ('site.nursery_applied', $1, 'إضافة المشتل المركزي', 'Central nursery added')
             ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`, [JSON.stringify(VERSION)]);
    await q("COMMIT");
    log(`site nursery: warehouse NRS (${bins} bins), ${NURSERY_PLANTS.length} plants, ${posted} opening balances`);
  } catch (e) {
    await q("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    await c.end();
  }
}
