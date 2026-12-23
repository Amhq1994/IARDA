import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../api";
import { useAuth } from "../auth";
import { Icon, Loading, PageHead, Section } from "../components/ui";
import { fmtDate, fmtNum, useL } from "../util";
import { useMode } from "../mode";

function Kpi({ icon, label, value, to, tone }: { icon: string; label: string; value: number | string; to?: string; tone?: "gold" }) {
  const body = (
    <div className="card kpi">
      <div className="kpi__top"><span className="kpi__label">{label}</span><span className="kpi__icon"><Icon name={icon} /></span></div>
      <div className="kpi__value" style={tone === "gold" ? { color: "var(--iarda-gold)" } : undefined}>{typeof value === "number" ? fmtNum(value) : value}</div>
    </div>
  );
  return to ? <Link to={to} style={{ textDecoration: "none" }}>{body}</Link> : body;
}

export function DashboardPage() {
  const { t, i18n } = useTranslation();
  const { me, can } = useAuth();
  const L = useL();
  const lang = i18n.language;
  const q = useQuery({ queryKey: ["dashboard"], queryFn: () => api.get("/api/dashboard"), enabled: can("dashboard.view", "mobile.tasks") });
  const d: any = q.data ?? {};
  const lite = useMode() === "lite";
  const name = lang === "ar" ? me?.nameAr : me?.nameEn;

  const ar = lang === "ar";
  const tx = (a: string, e: string) => (ar ? a : e);
  const showLow = d.lowStock && d.lowStock.length > 0;

  // simplified home page: four headline numbers, stock by warehouse, items running low
  return (
    <>
      <PageHead icon="dashboard" title={t("dash.welcome", { name })} lead={`${t("app.name")} · ${fmtDate(new Date().toISOString(), lang)}`}
        actions={<>
          {can("request.create") && <Link className="btn btn--primary btn--sm" to="/requests/new">{tx("طلب مواد جديد", "New material request")}</Link>}
          {lite && can("receipt.execute") && <Link className="btn btn--secondary btn--sm" to="/direct-receipts/new">{t("lite.newReceipt")}</Link>}
        </>} />
      {q.isLoading && <Loading />}

      <section className="grid grid--kpi section">
        <Kpi icon="check" label={tx("بانتظار اعتمادي", "Awaiting my approval")} value={d.myApprovals ?? 0} to="/approvals" tone={d.myApprovals ? "gold" : undefined} />
        {d.operations
          ? <Kpi icon="report" label={t("ops.fulfil")} value={d.operations.to_fulfil} to="/requests?view=fulfil" />
          : d.myRequests && <Kpi icon="report" label={t("ops.myRequests")} value={d.myRequests.open} to="/requests?view=mine" />}
        {d.byWarehouse
          ? <Kpi icon="table" label={tx("الأصناف المتوفرة", "Items in stock")} value={d.byWarehouse.reduce((a: number, w: any) => a + w.in_stock, 0)} to="/stock" />
          : d.items && <Kpi icon="table" label={t("dash.activeItems")} value={d.items.active} to="/items?status=active" />}
        {d.stock
          ? <Kpi icon="alert" label={t("ops.belowRop")} value={d.stock.below_rop} to="/stock?below=rop" tone={d.stock.below_rop ? "gold" : undefined} />
          : d.myRequests && <Kpi icon="download" label={t("mrStatus.ready_for_delivery")} value={d.myRequests.ready} to="/requests?view=mine" tone="gold" />}
      </section>

      <div className={showLow ? "grid grid--2-1" : undefined}>
        <div>
          {d.byWarehouse?.length > 0 && (
            <Section icon="map" title={t("wh.title")}>
              <div className="table-wrap"><table className="table"><thead><tr>
                <th>{t("common.warehouse")}</th><th className="c">{tx("الأصناف", "Items")}</th><th className="c">{tx("الكمية", "Quantity")}</th>
                <th className="c">{tx("تحت حد الطلب", "Below reorder")}</th>
              </tr></thead><tbody>
                {d.byWarehouse.map((w: any) => (
                  <tr key={w.id}><td><Link to={`/stock?warehouseId=${w.id}`}>{L(w)}</Link></td>
                    <td className="n">{fmtNum(w.in_stock)} / {fmtNum(w.items)}</td><td className="n">{fmtNum(Number(w.qty))}</td>
                    <td className="n" style={w.low ? { color: "var(--iarda-gold)", fontWeight: 700 } : undefined}>{fmtNum(w.low)}</td></tr>
                ))}
              </tbody></table></div>
            </Section>
          )}
          {d.expiringLots?.length > 0 && (
            <Section icon="calendar" title={tx("دفعات قاربت على الانتهاء", "Lots nearing expiry")}>
              <div className="table-wrap"><table className="table"><thead><tr><th>{t("ops.item")}</th><th className="c">{t("ops.warehouse")}</th><th className="c">{t("ops.qty")}</th><th>{t("ops.expiry")}</th></tr></thead>
                <tbody>{d.expiringLots.map((x: any, i: number) => (
                  <tr key={i}><td><Link to={`/items/${x.item_id}?tab=stock`}>{L(x)}</Link></td>
                    <td className="c mono">{x.warehouse_code}</td><td className="n">{fmtNum(x.qty)}</td><td style={{ color: "var(--iarda-error)" }}>{fmtDate(x.expiry_date, lang)}</td></tr>
                ))}</tbody></table></div>
            </Section>
          )}
          {d.pendingApprovals?.length > 0 && (
            <Section icon="check" title={t("item.pendingMine")}>
              <div className="table-wrap"><table className="table"><tbody>
                {d.pendingApprovals.map((r: any) => (
                  <tr key={r.id}><td className="mono"><Link to={`/items/${r.id}`}>{r.item_code}</Link></td><td>{L(r)}</td><td>{fmtDate(r.updated_at, lang)}</td></tr>
                ))}
              </tbody></table></div>
            </Section>
          )}
        </div>
        {showLow && (
          <div>
            <Section icon="alert" title={tx("أصناف قاربت على النفاد", "Items running low")} actions={<Link className="btn btn--ghost btn--sm" to="/stock?below=rop">{tx("الكل", "All")}</Link>}>
              {d.lowStock.map((x: any) => (
                <div className="kpi-target" key={`${x.item_id}-${x.warehouse_code}`}>
                  <span><Link to={`/items/${x.item_id}?tab=stock`}>{L(x)}</Link><br /><small className="muted mono">{x.warehouse_code}</small></span>
                  <b className={Number(x.free) <= 0 ? "text-gold" : undefined}>{fmtNum(Number(x.free))}</b>
                </div>
              ))}
            </Section>
          </div>
        )}
      </div>
    </>
  );
}
