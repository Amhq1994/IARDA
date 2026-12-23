import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { api } from "../api";
import { Loading, PageHead, toast } from "../components/ui";
import { errorText, fmtDate, useL } from "../util";
import { ROLES } from "@iarda/shared";

export function SettingsPage() {
  const { t, i18n } = useTranslation();
  const L = useL();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["settings"], queryFn: () => api.get("/api/settings") });
  const [edit, setEdit] = useState<Record<string, string>>({});
  if (q.isLoading) return <Loading />;
  return (
    <>
      <PageHead icon="settings" title={t("admin.settings")} />
      {(() => {
        const m = q.data.data.find((s: any) => s.key === "app.mode");
        if (!m) return null;
        const ar = i18n.language === "ar";
        const setMode = async (value: "full" | "lite") => {
          try {
            await api.put("/api/settings/app.mode", { value, version: m.version });
            toast.success(t("common.saved")); qc.invalidateQueries({ queryKey: ["settings"] }); qc.invalidateQueries({ queryKey: ["config"] });
          } catch (e) { toast.error(errorText(e, i18n.language)); }
        };
        return (
          <section className="card section">
            <b>{ar ? "وضع التشغيل" : "Operating mode"}</b>
            <p className="muted" style={{ margin: "4px 0 12px" }}>{ar
              ? "الوضع المبسّط لمستودع أو موقع صغير: الأصناف والأرصدة، الاستلام المباشر، طلبات المواد والاعتماد مع الصرف بخطوة واحدة، والجرد."
              : "Lite mode for a small warehouse or site: items & balances, direct receipt, material requests with approval and one-step issue, and counting."}</p>
            <div className="form-actions" style={{ justifyContent: "flex-start" }}>
              <button className={`btn ${m.value === "full" ? "btn--primary" : "btn--secondary"}`} onClick={() => m.value !== "full" && setMode("full")}>{ar ? "النظام الكامل" : "Full system"}</button>
              <button className={`btn ${m.value === "lite" ? "btn--primary" : "btn--secondary"}`} onClick={() => m.value !== "lite" && setMode("lite")}>{ar ? "الوضع المبسّط" : "Lite mode"}</button>
            </div>
          </section>
        );
      })()}
      {(() => {
        const r = q.data.data.find((s: any) => s.key === "roles.enabled");
        if (!r) return null;
        const ar = i18n.language === "ar";
        const on: string[] = r.value ?? Object.keys(ROLES);
        const toggle = async (code: string, checked: boolean) => {
          const value = Object.keys(ROLES).filter((k) => k === "ADM" || (k === code ? checked : on.includes(k)));
          try {
            await api.put("/api/settings/roles.enabled", { value, version: r.version });
            toast.success(t("common.saved")); qc.invalidateQueries({ queryKey: ["settings"] }); qc.invalidateQueries({ queryKey: ["config"] });
          } catch (e) { toast.error(errorText(e, i18n.language)); }
        };
        return (
          <section className="card section">
            <b>{ar ? "الأدوار المستخدمة" : "Roles in use"}</b>
            <p className="muted" style={{ margin: "4px 0 12px" }}>{ar
              ? "الأدوار التي تظهر عند إسناد دور لمستخدم. إخفاء دور لا يحذفه ولا يسحبه ممن يحمله."
              : "Roles offered when assigning a role to a user. Hiding a role neither deletes it nor revokes it from its holders."}</p>
            <div className="checks">{Object.entries(ROLES).map(([k, v]) => (
              <label key={k} className="check"><input type="checkbox" checked={k === "ADM" || on.includes(k)} disabled={k === "ADM"}
                onChange={(e) => toggle(k, e.target.checked)} />{v[ar ? "ar" : "en"]}</label>
            ))}</div>
          </section>
        );
      })()}
      <section className="card">
        <div className="table-wrap"><table className="table"><thead><tr><th>{t("common.name")}</th><th>{t("admin.value")}</th><th>{t("common.updatedAt")}</th><th></th></tr></thead>
          <tbody>{q.data.data.map((s: any) => {
            const val = edit[s.key] ?? JSON.stringify(s.value);
            const dirty = edit[s.key] !== undefined && edit[s.key] !== JSON.stringify(s.value);
            return (
              <tr key={s.key}>
                <td>{L(s, "description")}<br /><small className="mono muted">{s.key}</small></td>
                <td><input className="input mono" dir="ltr" value={val} onChange={(e) => setEdit({ ...edit, [s.key]: e.target.value })} /></td>
                <td>{fmtDate(s.updated_at, i18n.language)}</td>
                <td className="actions"><button className="btn btn--primary btn--sm" disabled={!dirty} onClick={async () => {
                  try {
                    await api.put(`/api/settings/${s.key}`, { value: JSON.parse(val), version: s.version });
                    toast.success(t("common.saved")); setEdit(({ [s.key]: _, ...rest }) => rest); qc.invalidateQueries({ queryKey: ["settings"] }); qc.invalidateQueries({ queryKey: ["config"] });
                  } catch (e) { toast.error(e instanceof SyntaxError ? "JSON" : errorText(e, i18n.language)); }
                }}>{t("common.save")}</button></td>
              </tr>
            );
          })}</tbody></table></div>
      </section>
    </>
  );
}
