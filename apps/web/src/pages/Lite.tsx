// Lite mode (الوضع المبسّط): direct receipts and the one-step issue modal.
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { api } from "../api";
import { useAuth } from "../auth";
import { Empty, Field, Icon, Loading, Modal, PageHead, Section, toast } from "../components/ui";
import { SignaturePad } from "../components/ops";
import { errorText, fmtDate, fmtNum, fmtSar, useL } from "../util";

// ============================================================ list
export function DirectReceiptsPage() {
  const { t, i18n } = useTranslation();
  const { can } = useAuth();
  const L = useL();
  const lang = i18n.language;
  const q = useQuery({ queryKey: ["direct-receipts"], queryFn: () => api.get("/api/direct-receipts") });
  return (
    <>
      <PageHead icon="download" title={t("lite.directReceipts")} lead={t("lite.lead")}
        actions={can("receipt.execute") && <Link className="btn btn--primary" to="/direct-receipts/new"><Icon name="plus" />{t("lite.newReceipt")}</Link>} />
      <section className="card">
        {q.isLoading ? <Loading /> : !q.data?.data.length ? <Empty /> : (
          <div className="table-wrap"><table className="table"><thead><tr>
            <th>{t("lite.receiptNo")}</th><th>{t("ops.warehouse")}</th><th>{t("lite.reference")}</th><th>{t("lite.supplier")}</th>
            <th className="c">{t("ops.lines")}</th><th className="c">{t("ops.value")}</th><th>{t("lite.receivedBy")}</th><th>{t("common.updatedAt")}</th>
          </tr></thead><tbody>{q.data.data.map((d: any) => (
            <tr key={d.id}><td className="mono"><Link to={`/direct-receipts/${d.id}`}>{d.drc_no}</Link></td><td>{L(d, "warehouse_name")}</td>
              <td className="mono">{d.reference ?? "—"}</td><td>{d.supplier_name ?? "—"}</td><td className="n">{d.lines}</td>
              <td className="n">{fmtSar(d.total_value)}</td><td>{L(d, "received_by_name")}</td><td>{fmtDate(d.created_at, lang, true)}</td></tr>
          ))}</tbody></table></div>
        )}
      </section>
    </>
  );
}

// ============================================================ new
interface Line { itemId: string; code: string; name: string; uom: string; batch: boolean; serial: boolean; expiry: boolean;
  qty: string; unitCost: string; lotNo: string; expiryDate: string; serials: string }

export function DirectReceiptFormPage() {
  const { t, i18n } = useTranslation();
  const L = useL();
  const nav = useNavigate();
  const qc = useQueryClient();
  const lang = i18n.language;
  const whs = useQuery({ queryKey: ["warehouses"], queryFn: () => api.get("/api/warehouses") });
  const [f, setF] = useState({ warehouseId: "", reference: "", supplierName: "", notes: "" });
  const [lines, setLines] = useState<Line[]>([]);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (!f.warehouseId && whs.data?.data[0]) setF((x) => ({ ...x, warehouseId: whs.data.data[0].id })); }, [whs.data]);
  const items = useQuery({ queryKey: ["items-drc", search], queryFn: () => api.get("/api/items", { q: search, status: "active", pageSize: 8 }), enabled: search.length >= 2 });
  const set = (i: number, p: Partial<Line>) => setLines(lines.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const valid = lines.length > 0 && lines.every((l) => Number(l.qty) > 0 && Number(l.unitCost) >= 0 && l.unitCost !== ""
    && (!l.batch || l.lotNo.trim()) && (!l.expiry || l.expiryDate) && (!l.serial || l.serials.split("\n").filter((s) => s.trim()).length === Number(l.qty)));
  const total = lines.reduce((a, l) => a + (Number(l.qty) || 0) * (Number(l.unitCost) || 0), 0);

  async function save() {
    setBusy(true);
    try {
      const r = await api.post("/api/direct-receipts", {
        warehouseId: f.warehouseId, reference: f.reference || null, supplierName: f.supplierName || null, notes: f.notes || null,
        lines: lines.map((l) => ({ itemId: l.itemId, qty: Number(l.qty), unitCost: Number(l.unitCost), lotNo: l.batch ? l.lotNo : null,
          expiryDate: l.expiryDate || null, serialNos: l.serial ? l.serials.split("\n").map((s) => s.trim()).filter(Boolean) : null })),
      });
      toast.success(t("lite.posted"));
      qc.invalidateQueries({ queryKey: ["direct-receipts"] }); qc.invalidateQueries({ queryKey: ["dashboard"] });
      nav(`/direct-receipts/${r.id}`);
    } catch (e) { toast.error(errorText(e, lang)); } finally { setBusy(false); }
  }

  return (
    <>
      <PageHead icon="plus" title={t("lite.newReceipt")} lead={t("lite.lead")} crumbs={<Link to="/direct-receipts">{t("lite.directReceipts")}</Link>} />
      <div className="grid grid--2-1">
        <div>
          <Section icon="report" title={t("common.details")}>
            <div className="form-grid">
              <Field label={t("ops.warehouse")} required><select className="select" value={f.warehouseId} onChange={(e) => setF({ ...f, warehouseId: e.target.value })}>
                {(whs.data?.data ?? []).map((w: any) => <option key={w.id} value={w.id}>{L(w)}</option>)}</select></Field>
              <Field label={t("lite.reference")}><input className="input mono" dir="ltr" value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} /></Field>
              <Field label={t("lite.supplier")}><input className="input" value={f.supplierName} onChange={(e) => setF({ ...f, supplierName: e.target.value })} /></Field>
              <Field label={t("lite.notes")}><input className="input" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
            </div>
          </Section>
          <Section icon="table" title={t("ops.lines")}>
            <div className="field" style={{ position: "relative" }}>
              <label>{t("lite.addLine")}</label>
              <div className="input-wrap"><Icon name="search" /><input className="input" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("lite.searchItem")} /></div>
              {search.length >= 2 && items.data?.data.length > 0 && (
                <div className="dup-list">{items.data.data.filter((x: any) => x.item_type !== "non_stock" && !lines.some((l) => l.itemId === x.id)).map((x: any) => (
                  <button key={x.id} type="button" className="dup" style={{ cursor: "pointer", font: "inherit", textAlign: "start" }}
                    onClick={() => { setLines([...lines, { itemId: x.id, code: x.item_code, name: L(x), uom: L(x, "uom_name"), batch: x.track_batch, serial: x.track_serial,
                      expiry: x.track_expiry, qty: "1", unitCost: "", lotNo: "", expiryDate: "", serials: "" }]); setSearch(""); }}>
                    <span><span className="mono">{x.item_code}</span> · {L(x)}</span><span className="muted">{L(x, "uom_name")}</span></button>
                ))}</div>
              )}
            </div>
            {lines.length === 0 ? <Empty /> : (
              <div className="table-wrap"><table className="table"><thead><tr>
                <th>{t("ops.item")}</th><th className="c">{t("ops.qty")}</th><th className="c">{t("lite.unitCost")}</th><th>{t("lite.lotNo")} / {t("lite.expiry")}</th><th className="c">{t("lite.lineValue")}</th><th></th>
              </tr></thead><tbody>{lines.map((l, i) => (
                <tr key={l.itemId}>
                  <td><span className="mono">{l.code}</span><br />{l.name}</td>
                  <td className="c"><input className="input qty-input" type="number" min={0} step={l.serial ? 1 : "any"} value={l.qty} onChange={(e) => set(i, { qty: e.target.value })} /> <small className="muted">{l.uom}</small></td>
                  <td className="c"><input className="input qty-input" type="number" min={0} step="any" value={l.unitCost} onChange={(e) => set(i, { unitCost: e.target.value })} /></td>
                  <td>
                    {l.batch && <input className="input mono" dir="ltr" placeholder={t("lite.lotNo")} value={l.lotNo} onChange={(e) => set(i, { lotNo: e.target.value })} style={{ marginBottom: 4 }} />}
                    {l.expiry && <input className="input" type="date" value={l.expiryDate} onChange={(e) => set(i, { expiryDate: e.target.value })} style={{ marginBottom: 4 }} />}
                    {l.serial && <textarea className="input mono" dir="ltr" rows={3} placeholder={t("lite.serials")} value={l.serials} onChange={(e) => set(i, { serials: e.target.value })} />}
                    {!l.batch && !l.serial && !l.expiry && <span className="muted">—</span>}
                  </td>
                  <td className="n">{fmtSar((Number(l.qty) || 0) * (Number(l.unitCost) || 0))}</td>
                  <td className="actions"><button className="btn btn--ghost btn--sm" onClick={() => setLines(lines.filter((_, j) => j !== i))}>{t("common.delete")}</button></td>
                </tr>
              ))}</tbody></table></div>
            )}
          </Section>
        </div>
        <div>
          <section className="card section">
            <dl className="dl"><div><dt>{t("ops.value")}</dt><dd><b>{fmtSar(total)}</b></dd></div>
              <div><dt>{t("lite.bin")}</dt><dd>{t("lite.defaultBin")}</dd></div></dl>
          </section>
          <div className="form-actions" style={{ justifyContent: "stretch", flexDirection: "column" }}>
            <button className="btn btn--primary btn--block" disabled={busy || !valid || !f.warehouseId} onClick={save}><Icon name="check" />{t("lite.post")}</button>
          </div>
        </div>
      </div>
    </>
  );
}

// ============================================================ detail
export function DirectReceiptDetailPage() {
  const { id } = useParams();
  const { t, i18n } = useTranslation();
  const L = useL();
  const lang = i18n.language;
  const q = useQuery({ queryKey: ["direct-receipt", id], queryFn: () => api.get(`/api/direct-receipts/${id}`) });
  if (q.isLoading) return <Loading />;
  const d: any = q.data;
  if (!d) return <Empty text={t("errors.notFound")} />;
  return (
    <>
      <PageHead icon="download" title={`${t("lite.directReceipts")} — ${d.drc_no}`} crumbs={<Link to="/direct-receipts">{t("lite.directReceipts")}</Link>}
        lead={<>{L(d, "warehouse_name")} · {fmtDate(d.created_at, lang, true)}</>} />
      <section className="card section">
        <dl className="dl">
          <div><dt>{t("lite.reference")}</dt><dd className="mono">{d.reference ?? "—"}</dd></div>
          <div><dt>{t("lite.supplier")}</dt><dd>{d.supplier_name ?? "—"}</dd></div>
          <div><dt>{t("lite.receivedBy")}</dt><dd>{L(d, "received_by_name")}</dd></div>
          <div><dt>{t("ops.value")}</dt><dd><b>{fmtSar(d.total_value)}</b></dd></div>
          {d.notes && <div style={{ gridColumn: "1 / -1" }}><dt>{t("lite.notes")}</dt><dd>{d.notes}</dd></div>}
        </dl>
      </section>
      <Section icon="table" title={t("ops.lines")}>
        <div className="table-wrap"><table className="table"><thead><tr>
          <th>#</th><th>{t("ops.item")}</th><th>{t("lite.bin")}</th><th>{t("ops.lot")}</th><th className="c">{t("ops.qty")}</th><th className="c">{t("lite.unitCost")}</th><th className="c">{t("lite.lineValue")}</th>
        </tr></thead><tbody>{d.lines.map((l: any) => (
          <tr key={l.id}><td className="n">{l.line_no}</td><td><Link className="mono" to={`/items/${l.item_id}?tab=stock`}>{l.item_code}</Link><br />{L(l)}</td>
            <td className="mono">{l.location_code}</td><td className="mono">{l.serial_no ?? l.lot_no ?? "—"}{l.expiry_date && <><br /><small>{fmtDate(l.expiry_date, lang)}</small></>}</td>
            <td className="n">{fmtNum(l.qty)}</td><td className="n">{fmtNum(l.unit_cost)}</td><td className="n">{fmtSar(l.value)}</td></tr>
        ))}</tbody></table></div>
      </Section>
    </>
  );
}

// ============================================================ one-step issue
export function IssueDirectModal({ m, onClose, onSubmit }: { m: any; onClose: () => void; onSubmit: (b: any) => void }) {
  const { t, i18n } = useTranslation();
  const L = useL();
  const [receiver, setReceiver] = useState(i18n.language === "ar" ? m.requester_ar : m.requester_en);
  const [self, setSelf] = useState(true);
  const [sig, setSig] = useState<string | null>(null);
  const rows = m.lines.map((l: any) => ({ ...l, rem: Number(l.qty_approved ?? l.qty_requested) - Number(l.qty_issued) })).filter((l: any) => l.rem > 0);
  return (
    <Modal wide title={t("lite.issueDirect")} onClose={onClose} footer={<><button className="btn btn--secondary" onClick={onClose}>{t("common.cancel")}</button>
      <button className="btn btn--primary" disabled={!sig || receiver.trim().length < 3}
        onClick={() => onSubmit({ receivedByUserId: self ? m.requester_id : null, receivedByName: receiver, signaturePng: sig })}>{t("common.confirm")}</button></>}>
      <p className="muted" style={{ marginTop: 0 }}>{t("lite.issueDirectLead")}</p>
      <div className="table-wrap" style={{ marginBottom: 16 }}><table className="table"><thead><tr><th>{t("ops.item")}</th><th className="c">{t("lite.toIssue")}</th><th className="c">{t("ops.available")}</th></tr></thead>
        <tbody>{rows.map((l: any) => <tr key={l.id}><td><span className="mono">{l.item_code}</span><br />{L(l)}</td>
          <td className="n">{fmtNum(l.rem)} <small className="muted">{l.uom_code}</small></td><td className="n">{l.available === undefined ? "—" : fmtNum(l.available)}</td></tr>)}</tbody></table></div>
      <label className="check" style={{ marginBottom: 10 }}><input type="checkbox" checked={self} onChange={(e) => setSelf(e.target.checked)} />{t("ops.requester")}</label>
      <Field label={t("ops.receiverName")} required><input className="input" value={receiver} onChange={(e) => setReceiver(e.target.value)} /></Field>
      <SignaturePad onChange={setSig} />
    </Modal>
  );
}
