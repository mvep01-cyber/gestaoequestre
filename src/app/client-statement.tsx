"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { FileText, X } from "lucide-react";

export type StatementIssuer = {
  name: string;
  document?: string | null;
  address?: string | null;
  phone?: string | null;
  logoUrl?: string | null;
  pixKey?: string | null;
};
export type StatementParty = {
  id: string;
  name: string;
  document?: string | null;
  phone?: string | null;
  email?: string | null;
};
export type StatementEntry = {
  id: string;
  partyId: string;
  description: string;
  group: string | null;
  category: string;
  amount: number;
  dueDate: string;
  paymentDate: string | null;
  status: string;
};

type Situation = "ABERTO" | "PAGO" | "TODOS";
type EffectiveStatus = "PAGO" | "ATRASADO" | "A_VENCER";

const situations: { value: Situation; label: string }[] = [
  { value: "ABERTO", label: "Em aberto" },
  { value: "PAGO", label: "Pagos" },
  { value: "TODOS", label: "Todos" },
];
const statusLabels: Record<EffectiveStatus, string> = {
  PAGO: "Pago",
  ATRASADO: "Atrasado",
  A_VENCER: "A vencer",
};
const currency = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

function formatDate(value: string) {
  return value.slice(0, 10).split("-").reverse().join("/");
}

function formatMonth(value: string) {
  return value.slice(0, 7).split("-").reverse().join("/");
}

function localToday() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

function effectiveStatus(entry: StatementEntry, today: string): EffectiveStatus {
  if (entry.status === "PAGO" || entry.paymentDate) return "PAGO";
  return entry.dueDate.slice(0, 10) < today ? "ATRASADO" : "A_VENCER";
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char] ?? char
  ));
}

// Folha do resumo: o mesmo CSS serve à prévia em tela e ao documento impresso.
const STATEMENT_CSS = `
.statement-sheet{box-sizing:border-box;max-width:760px;margin:0 auto;padding:38px 42px;background:#fff;color:#1c2a23;font:13px/1.4 Arial,Helvetica,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.statement-sheet *{box-sizing:border-box}
.statement-sheet .st-top{display:flex;justify-content:space-between;gap:20px;padding-bottom:16px;border-bottom:3px solid #174b3a}
.statement-sheet .st-logo{display:flex;align-items:center;gap:12px;min-width:0}
.statement-sheet .st-logo img,.statement-sheet .st-logo i{flex:none;width:56px;height:56px;border-radius:12px;object-fit:contain}
.statement-sheet .st-logo i{display:grid;place-items:center;background:#e7f0e9;color:#174b3a;font-style:normal;font-weight:900;font-size:20px}
.statement-sheet .st-logo strong{display:block;font-size:18px}
.statement-sheet .st-logo small{display:block;color:#64736a;line-height:1.5}
.statement-sheet .st-doc{text-align:right}
.statement-sheet .st-doc h3{margin:0;font-size:17px;letter-spacing:.02em;color:#174b3a}
.statement-sheet .st-doc small{display:block;margin-top:4px;color:#64736a;line-height:1.5}
.statement-sheet .st-info{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin:18px 0}
.statement-sheet .st-info div{padding:11px 13px;border-radius:10px;background:#f6f8f5}
.statement-sheet .st-info span{display:block;margin-bottom:5px;color:#6b7b70;font-size:10px;font-weight:900;letter-spacing:.08em;text-transform:uppercase}
.statement-sheet .st-info strong{font-size:13px;line-height:1.4}
.statement-sheet .st-info small{display:block;color:#64736a}
.statement-sheet table{width:100%;border-collapse:collapse;text-align:left}
.statement-sheet thead{display:table-header-group}
.statement-sheet th{padding:9px 10px;background:#eef3ef;color:#6b7b70;font-size:10px;letter-spacing:.04em;text-transform:uppercase;white-space:nowrap}
.statement-sheet td{padding:9px 10px;border-bottom:1px solid #edf0ec;font-size:12px}
.statement-sheet tr{break-inside:avoid}
.statement-sheet .r{text-align:right;white-space:nowrap}
.statement-sheet .st-group td{background:#f6f8f5;font-weight:700}
.statement-sheet .st-badge{display:inline-block;padding:4px 9px;border-radius:99px;background:#e7f0e9;color:#174b3a;font-size:11px;font-weight:700;white-space:nowrap}
.statement-sheet .st-badge.late{background:#fde8e8;color:#9b2c2c}
.statement-sheet .st-badge.soon{background:#fff1db;color:#795019}
.statement-sheet .st-totals{display:flex;justify-content:flex-end;margin-top:16px;break-inside:avoid}
.statement-sheet .st-totals dl{display:grid;gap:7px;width:330px;margin:0}
.statement-sheet .st-totals dl div{display:flex;justify-content:space-between;font-size:13px}
.statement-sheet .st-totals dt{color:#64736a}
.statement-sheet .st-totals dd{margin:0;font-weight:700}
.statement-sheet .st-totals .st-late dd{color:#9b2c2c}
.statement-sheet .st-totals .st-grand{margin-top:5px;padding:13px 14px;border-radius:10px;background:#174b3a;color:#fff}
.statement-sheet .st-totals .st-grand dt,.statement-sheet .st-totals .st-grand dd{color:#fff}
.statement-sheet .st-totals .st-grand dd{font-size:19px}
.statement-sheet .st-pay{margin-top:20px;padding:14px;border:1px dashed #b9c9bd;border-radius:10px;break-inside:avoid}
.statement-sheet .st-pay p{margin:0;color:#3f5348;font-size:12px;line-height:1.55}
.statement-sheet .st-foot{margin-top:18px;padding-top:11px;border-top:1px solid #e3e7e1;color:#64736a;font-size:10px}
.statement-sheet .st-empty{padding:26px;text-align:center;color:#64736a}
@media(max-width:700px){.statement-sheet{padding:24px 18px}.statement-sheet .st-top{flex-direction:column}.statement-sheet .st-doc{text-align:left}.statement-sheet .st-info{grid-template-columns:1fr}.statement-sheet .st-totals dl{width:100%}}
`;

const PRINT_CSS = `
@page{size:A4;margin:12mm}
html,body{margin:0;background:#fff}
.statement-sheet{max-width:none;padding:0}
`;

export function ClientStatement({
  issuer,
  parties,
  entries,
  partyLabel = "Cliente",
}: {
  issuer: StatementIssuer;
  parties: StatementParty[];
  entries: StatementEntry[];
  partyLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [today, setToday] = useState("");
  const [partyId, setPartyId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [situation, setSituation] = useState<Situation>("ABERTO");
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const sheetRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const availableParties = useMemo(() => {
    const withEntries = new Set(entries.map((entry) => entry.partyId));
    return parties.filter((party) => withEntries.has(party.id));
  }, [parties, entries]);
  const party = availableParties.find((item) => item.id === partyId) ?? availableParties[0] ?? null;

  const visible = useMemo(() => {
    if (!party) return [];
    return entries
      .filter((entry) => {
        if (entry.partyId !== party.id) return false;
        const month = entry.dueDate.slice(0, 7);
        if (from && month < from) return false;
        if (to && month > to) return false;
        const paid = effectiveStatus(entry, today) === "PAGO";
        if (situation === "ABERTO") return !paid;
        if (situation === "PAGO") return paid;
        return true;
      })
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.description.localeCompare(b.description, "pt-BR"));
  }, [entries, party, from, to, situation, today]);

  const noun = partyLabel === "Cliente" ? "cliente" : partyLabel;
  const selected = useMemo(() => visible.filter((entry) => !excluded.has(entry.id)), [visible, excluded]);
  const totals = selected.reduce(
    (result, entry) => {
      const cents = Math.round(entry.amount * 100);
      const status = effectiveStatus(entry, today);
      if (status === "PAGO") result.paid += cents;
      else {
        result.open += cents;
        if (status === "ATRASADO") result.late += cents;
      }
      return result;
    },
    { paid: 0, open: 0, late: 0 },
  );

  const groups = useMemo(() => {
    const map = new Map<string, StatementEntry[]>();
    for (const entry of selected) {
      const key = entry.group ?? "";
      map.set(key, [...(map.get(key) ?? []), entry]);
    }
    const keys = [...map.keys()].sort((a, b) =>
      a === "" ? 1 : b === "" ? -1 : a.localeCompare(b, "pt-BR"));
    return keys.map((key) => ({ key, items: map.get(key) ?? [] }));
  }, [selected]);
  const hasNamedGroups = groups.some((group) => group.key !== "");

  function openDialog() {
    setToday(localToday());
    setFrom("");
    setTo("");
    setSituation("ABERTO");
    setExcluded(new Set());
    setOpen(true);
  }

  function resetSelection() {
    setExcluded(new Set());
  }

  function toggle(id: string) {
    setExcluded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function generatePdf() {
    const sheet = sheetRef.current;
    if (!sheet || !party || selected.length === 0) return;
    const title = `Resumo financeiro - ${party.name}`;
    const previousTitle = document.title;
    const frame = document.createElement("iframe");
    frame.setAttribute("aria-hidden", "true");
    frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
    frame.srcdoc = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>${STATEMENT_CSS}${PRINT_CSS}</style></head><body>${sheet.outerHTML}</body></html>`;
    frame.onload = () => {
      const printWindow = frame.contentWindow;
      if (!printWindow) {
        frame.remove();
        return;
      }
      document.title = title;
      printWindow.onafterprint = () => {
        document.title = previousTitle;
        frame.remove();
      };
      printWindow.focus();
      printWindow.print();
    };
    document.body.appendChild(frame);
  }

  const period = from || to
    ? `${from ? formatMonth(from) : "início"} a ${to ? formatMonth(to) : "hoje"}`
    : "Todos os períodos";
  const contactLines = party ? [party.phone, party.email].filter(Boolean) : [];

  return (
    <>
      <button type="button" className="button button-secondary" onClick={openDialog}>
        <FileText size={18} /> Resumo do {noun}
      </button>
      {open && (
        <div className="statement-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setOpen(false);
        }}>
          <style>{STATEMENT_CSS}</style>
          <section className="statement-dialog" role="dialog" aria-modal="true" aria-labelledby="statement-title">
            <div className="statement-head">
              <div>
                <span className="eyebrow">Financeiro</span>
                <h2 id="statement-title">Resumo financeiro do {noun}</h2>
                <p className="statement-steps"><span><b>1</b> Selecionar e conferir</span> › <span><b>2</b> Gerar PDF</span></p>
              </div>
              <button type="button" className="statement-close" aria-label="Fechar" onClick={() => setOpen(false)}><X size={22} /></button>
            </div>

            {!party ? (
              <p className="statement-none">Não há lançamentos de receita para gerar resumo.</p>
            ) : (
              <div className="statement-body">
                <div className="statement-filters">
                  <label className="statement-field">{partyLabel}
                    <select value={party.id} onChange={(event) => { setPartyId(event.target.value); resetSelection(); }}>
                      {availableParties.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                    </select>
                  </label>
                  <div className="statement-row">
                    <label className="statement-field">Vencimento de
                      <input type="month" value={from} onChange={(event) => { setFrom(event.target.value); resetSelection(); }} />
                    </label>
                    <label className="statement-field">até
                      <input type="month" value={to} onChange={(event) => { setTo(event.target.value); resetSelection(); }} />
                    </label>
                  </div>
                  {from && to && from > to && <p className="client-form-error" role="alert">O mês inicial não pode ser posterior ao final.</p>}
                  <div className="statement-field" id="statement-situation">Situação</div>
                  <div className="statement-chips" role="group" aria-labelledby="statement-situation">
                    {situations.map((item) => (
                      <button key={item.value} type="button" className={situation === item.value ? "on" : ""} aria-pressed={situation === item.value}
                        onClick={() => { setSituation(item.value); resetSelection(); }}>{item.label}</button>
                    ))}
                  </div>
                  <div className="statement-list-title">
                    <span>Lançamentos</span>
                    <span>
                      <button type="button" onClick={resetSelection}>Marcar todos</button> · <button type="button" onClick={() => setExcluded(new Set(visible.map((entry) => entry.id)))}>Limpar</button>
                    </span>
                  </div>
                  {visible.length === 0 && <p className="statement-none">Nenhum lançamento no período.</p>}
                  {visible.map((entry) => {
                    const status = effectiveStatus(entry, today);
                    const checked = !excluded.has(entry.id);
                    return (
                      <label key={entry.id} className={`statement-item${checked ? "" : " off"}`}>
                        <input type="checkbox" checked={checked} onChange={() => toggle(entry.id)} />
                        <span className="statement-item-text">
                          <strong>{entry.description}</strong>
                          <small>{[entry.group, entry.category, `venc. ${formatDate(entry.dueDate)}`].filter(Boolean).join(" · ")}</small>
                          <em className={`st-state st-state-${status.toLowerCase()}`}>{statusLabels[status]}</em>
                        </span>
                        <span className="statement-item-value">{currency.format(entry.amount)}</span>
                      </label>
                    );
                  })}
                </div>

                <div className="statement-preview">
                  <div className="statement-sheet" ref={sheetRef}>
                    <div className="st-top">
                      <div className="st-logo">
                        {issuer.logoUrl
                          // eslint-disable-next-line @next/next/no-img-element
                          ? <img src={issuer.logoUrl} alt="" />
                          : <i aria-hidden="true">{issuer.name.trim().slice(0, 2).toLocaleUpperCase("pt-BR")}</i>}
                        <div>
                          <strong>{issuer.name}</strong>
                          <small>
                            {issuer.document && <>{issuer.document}<br /></>}
                            {issuer.address && <>{issuer.address}</>}
                          </small>
                        </div>
                      </div>
                      <div className="st-doc">
                        <h3>RESUMO FINANCEIRO</h3>
                        <small>Emitido em {formatDate(today)}<br />Período: {period}</small>
                      </div>
                    </div>
                    <div className="st-info">
                      <div>
                        <span>{partyLabel}</span>
                        <strong>{party.name}</strong>
                        {party.document && <small>{party.document}</small>}
                      </div>
                      <div>
                        <span>Contato</span>
                        {contactLines.length > 0
                          ? <><strong>{contactLines[0]}</strong>{contactLines[1] && <small>{contactLines[1]}</small>}</>
                          : <strong>—</strong>}
                      </div>
                    </div>
                    {selected.length === 0 ? (
                      <div className="st-empty">Selecione ao menos um lançamento à esquerda para montar o resumo.</div>
                    ) : (
                      <>
                        <table>
                          <thead>
                            <tr><th>Descrição</th><th>Categoria</th><th className="r">Vencimento</th><th>Situação</th><th className="r">Valor</th></tr>
                          </thead>
                          <tbody>
                            {groups.map((group) => (
                              <GroupRows key={group.key} group={group} named={hasNamedGroups} today={today} />
                            ))}
                          </tbody>
                        </table>
                        <div className="st-totals">
                          <dl>
                            <div><dt>Itens selecionados</dt><dd>{selected.length}</dd></div>
                            <div><dt>Já pagos</dt><dd>{currency.format(totals.paid / 100)}</dd></div>
                            <div className="st-late"><dt>Em atraso</dt><dd>{currency.format(totals.late / 100)}</dd></div>
                            <div className="st-grand"><dt>TOTAL A PAGAR</dt><dd>{currency.format(totals.open / 100)}</dd></div>
                          </dl>
                        </div>
                        {(issuer.pixKey || issuer.phone) && (
                          <div className="st-pay">
                            <p>
                              <b>Como pagar</b><br />
                              {issuer.pixKey && <>PIX: {issuer.pixKey}<br />Informe o nome do {noun} no comprovante.<br /></>}
                              {issuer.phone && <>Dúvidas: {issuer.phone}</>}
                            </p>
                          </div>
                        )}
                      </>
                    )}
                    <div className="st-foot">{issuer.name} · gerado pelo Campo Vivo</div>
                  </div>
                </div>
              </div>
            )}

            <div className="statement-foot">
              <span>Confira os valores. O PDF só é gerado depois de você confirmar.</span>
              <div>
                <button type="button" className="button button-quiet" onClick={() => setOpen(false)}>Cancelar</button>
                <button type="button" className="button button-primary" disabled={!party || selected.length === 0} onClick={generatePdf}>Gerar PDF</button>
              </div>
            </div>
          </section>
        </div>
      )}
    </>
  );
}

function GroupRows({
  group,
  named,
  today,
}: {
  group: { key: string; items: StatementEntry[] };
  named: boolean;
  today: string;
}) {
  const subtotal = group.items.reduce((sum, entry) => sum + Math.round(entry.amount * 100), 0);
  return (
    <>
      {named && (
        <tr className="st-group">
          <td colSpan={4}>{group.key || "Outros lançamentos"}</td>
          <td className="r">{currency.format(subtotal / 100)}</td>
        </tr>
      )}
      {group.items.map((entry) => {
        const status = effectiveStatus(entry, today);
        return (
          <tr key={entry.id}>
            <td>{entry.description}</td>
            <td>{entry.category}</td>
            <td className="r">{formatDate(entry.dueDate)}</td>
            <td><span className={`st-badge${status === "ATRASADO" ? " late" : status === "A_VENCER" ? " soon" : ""}`}>{statusLabels[status]}</span></td>
            <td className="r">{currency.format(entry.amount)}</td>
          </tr>
        );
      })}
    </>
  );
}
