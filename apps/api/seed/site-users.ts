// Site accounts (SEED_CATALOG=site), applied once by boot after seeding: the owner account only.
//   • admin = the system owner, in «إدارة التشغيل وإدارة المرافق»: system admin + warehouse manager of every
//     warehouse + department manager, so approvals keep resolving until the site adds its own staff.
//   • every other account is soft-deleted (history and audit trail kept; username/e-mail freed for reuse).
//   • the internal "system" account stays: it is the actor of seeded and automated records (audit trail, jobs).
// Idempotent: recorded in setting site.users_applied.
import pg from "pg";

const VERSION = "v1";
/** System admin, warehouse manager, storekeeper, warehouse worker (counting), department manager, requester. */
export const SITE_ROLES = ["ADM", "WM", "SK", "WW", "DM", "REQ"];

export async function applySiteUsers(databaseUrl: string, log = console.log) {
  const c = new pg.Client({ connectionString: databaseUrl });
  await c.connect();
  const q = async (sql: string, p: unknown[] = []) => (await c.query(sql, p)).rows;
  try {
    // roles offered when assigning a role (kept short for the site; editable in Settings → Roles in use)
    await c.query(`INSERT INTO setting (key, value, description_ar, description_en)
                   VALUES ('roles.enabled', $1, 'الأدوار المستخدمة عند إسناد الأدوار', 'Roles offered when assigning roles') ON CONFLICT (key) DO NOTHING`,
      [JSON.stringify(SITE_ROLES)]);
    if ((await q("SELECT value FROM setting WHERE key = 'site.users_applied'"))[0]?.value === VERSION) return;
    const sys = (await q("SELECT id FROM app_user WHERE username = 'system'"))[0]?.id;
    const owner = (await q("SELECT id FROM app_user WHERE username = 'admin' AND deleted_at IS NULL"))[0]?.id;
    if (!sys || !owner) { log("site users: system/admin account missing — skipped"); return; }
    await c.query("BEGIN");
    await c.query("SELECT set_config('app.user_id', $1, true), set_config('app.request_id', 'site-users', true)", [sys]);

    // owner's department
    const exe = (await q("SELECT id FROM org_unit WHERE code = 'EXE'"))[0]?.id ?? null;
    const ofm = (await q(`INSERT INTO org_unit (code, name_ar, name_en, unit_type, parent_id, cost_center_code)
                          VALUES ('OFM', 'إدارة التشغيل وإدارة المرافق', 'Operations & Facilities Management', 'department', $1, 'CC700')
                          ON CONFLICT (code) DO UPDATE SET name_ar = EXCLUDED.name_ar, is_active = true RETURNING id`, [exe]))[0].id;
    await c.query(`UPDATE app_user SET org_unit_id = $2, position_ar = 'مالك النظام', position_en = 'System Owner', manager_id = NULL, status = 'active'
                   WHERE id = $1`, [owner, ofm]);

    // owner's roles: all warehouses, all departments
    for (const code of ["ADM", "WM", "DM"]) {
      await c.query(`INSERT INTO user_role (user_id, role_id, warehouse_ids, org_unit_ids)
                     SELECT $1, id, NULL, NULL FROM role WHERE code = $2
                     ON CONFLICT (user_id, role_id) DO UPDATE SET warehouse_ids = NULL, org_unit_ids = NULL, is_active = true, valid_to = NULL`, [owner, code]);
    }
    await c.query("UPDATE warehouse SET manager_user_id = $1", [owner]);
    await c.query("UPDATE doa_rule SET approver_user_id = $1 WHERE approver_user_id IS NOT NULL AND approver_user_id <> $1", [owner]);

    // every other account: soft delete (rows stay for the audit trail; names freed so they can be re-created)
    const others = await q("SELECT id FROM app_user WHERE id NOT IN ($1, $2) AND deleted_at IS NULL", [owner, sys]);
    const ids = others.map((r) => r.id);
    if (ids.length) {
      await c.query("UPDATE app_user SET manager_id = NULL WHERE manager_id = ANY($1)", [ids]);
      await c.query("UPDATE user_session SET revoked_at = now() WHERE user_id = ANY($1) AND revoked_at IS NULL", [ids]);
      await c.query("UPDATE user_role SET is_active = false, valid_to = current_date WHERE user_id = ANY($1) AND is_active", [ids]);
      await c.query(`UPDATE app_user SET status = 'inactive', deleted_at = now(), deleted_by = $2,
                       username = username || '~deleted-' || left(id::text, 8), email = NULL, employee_no = NULL
                     WHERE id = ANY($1)`, [ids, sys]);
    }
    await c.query(`INSERT INTO setting (key, value, description_ar, description_en) VALUES ('site.users_applied', $1, 'تهيئة حسابات الموقع', 'Site accounts applied')
                   ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`, [JSON.stringify(VERSION)]);
    await c.query("COMMIT");
    log(`site users: owner account kept, ${ids.length} other accounts removed`);
  } catch (e) {
    await c.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    await c.end();
  }
}
