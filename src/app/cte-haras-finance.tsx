"use client";

import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { limitFinanceDescription } from "@/lib/finance-description";
import { ClientStatement, type StatementIssuer, type StatementParty } from "./client-statement";

type FinanceClient = { id: string; nome: string };
type FinanceAccount = {
  id: string;
  nome: string;
  tipo: string;
  chave_pix: string | null;
  saldo_atual: number;
};
type FinanceEntry = {
  id: string;
  proprietario_id: string;
  cliente_nome: string;
  equino_nome?: string | null;
  descricao: string;
  valor: number;
  competencia: string | null;
  data_vencimento: string;
  data_pagamento: string | null;
  conta_bancaria_id: string | null;
  conta_informada: string | null;
  natureza: string;
  categoria: string;
  status: string;
};
type EntryForm = {
  id: string;
  clientId: string;
  description: string;
  nature: "RECEITA" | "DESPESA";
  category: string;
  amount: string;
  competence: string;
  dueDate: string;
  paymentDate: string;
  accountId: string;
  accountText: string;
};
type AccountForm = { name: string; type: string; pixKey: string };

const categories: Record<string, string> = {
  MENSALIDADE: "Mensalidade",
  REPASSE_EXTRA: "Repasse extra",
  PARCELA_VENDA: "Parcela de venda",
  COMISSAO: "Comissão",
  ALIMENTACAO_FENO: "Alimentação / feno",
  OPERACIONAL: "Operacional",
};
const statuses: Record<string, string> = {
  PENDENTE: "Pendente",
  PAGO: "Pago",
  ATRASADO: "Atrasado",
};
const accountTypes: Record<string, string> = {
  CONTA_CORRENTE: "Conta corrente",
  PIX: "PIX",
  DINHEIRO: "Dinheiro",
  OUTRO: "Outro",
};
const currency = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function formatDate(value: string | null) {
  return value ? value.slice(0, 10).split("-").reverse().join("/") : "—";
}

function formatCompetence(value: string | null) {
  return value ? value.slice(0, 7).split("-").reverse().join("/") : "—";
}

function csvCell(value: string | number | null) {
  let text = String(value ?? "");
  if (/^[\s]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export function CteHarasFinance({
  demo,
  entries: initialEntries,
  accounts: initialAccounts,
  clients,
  action,
  billing,
  statementIssuer,
  statementClients = [],
}: {
  demo: boolean;
  entries: FinanceEntry[];
  accounts: FinanceAccount[];
  clients: FinanceClient[];
  action: (name: string, fields?: Record<string, unknown>) => Promise<unknown>;
  billing?: ReactNode;
  statementIssuer: StatementIssuer;
  statementClients?: StatementParty[];
}) {
  const router = useRouter();
  const entries = initialEntries;
  const accounts = initialAccounts;
  const [search, setSearch] = useState("");
  const [competence, setCompetence] = useState("");
  const [dueFrom, setDueFrom] = useState("");
  const [dueTo, setDueTo] = useState("");
  const [nature, setNature] = useState("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");
  const [clientFilter, setClientFilter] = useState("");
  const [entryForm, setEntryForm] = useState<EntryForm | null>(null);
  const [accountForm, setAccountForm] = useState<AccountForm | null>(null);
  const [selectedEntry, setSelectedEntry] = useState<FinanceEntry | null>(null);
  const [selectedAccounts, setSelectedAccounts] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState("");

  const filtered = useMemo(() => {
    const query = search.trim().toLocaleLowerCase("pt-BR");
    return entries.filter((entry) =>
      (!competence || entry.competencia?.slice(0, 7) === competence) &&
      (!dueFrom || entry.data_vencimento.slice(0, 10) >= dueFrom) &&
      (!dueTo || entry.data_vencimento.slice(0, 10) <= dueTo) &&
      (!nature || entry.natureza === nature) &&
      (!category || entry.categoria === category) &&
      (!status || entry.status === status) &&
      (!clientFilter || entry.proprietario_id === clientFilter) &&
      (!query ||
        [
          entry.descricao,
          entry.cliente_nome,
          entry.natureza,
          categories[entry.categoria] ?? entry.categoria,
          entry.data_vencimento,
          entry.data_pagamento ?? "",
          statuses[entry.status] ?? entry.status,
        ]
          .join(" ")
          .toLocaleLowerCase("pt-BR")
          .includes(query)),
    );
  }, [entries, search, competence, dueFrom, dueTo, nature, category, status, clientFilter]);

  const totals = filtered.reduce(
    (result, entry) => {
      const cents = Math.round(entry.valor * 100);
      if (entry.natureza === "RECEITA") result.receitas += cents;
      if (entry.natureza === "DESPESA") result.despesas += cents;
      if (entry.status === "PENDENTE" || entry.status === "ATRASADO") result.pendentes += 1;
      return result;
    },
    { receitas: 0, despesas: 0, pendentes: 0 },
  );

  function accountLabel(entry: FinanceEntry) {
    return entry.conta_informada ||
      accounts.find((account) => account.id === entry.conta_bancaria_id)?.nome ||
      "—";
  }

  function exportCsv() {
    const rows: (string | number | null)[][] = [
      ["Descrição", "Cliente", "Natureza", "Categoria", "Valor", "Competência", "Vencimento", "Pagamento", "Status", "Conta"],
      ...filtered.map((entry) => [
        entry.descricao, entry.cliente_nome, entry.natureza,
        categories[entry.categoria] ?? entry.categoria,
        entry.valor.toFixed(2).replace(".", ","), entry.competencia, entry.data_vencimento,
        entry.data_pagamento, statuses[entry.status] ?? entry.status,
        entry.conta_informada || accounts.find((account) => account.id === entry.conta_bancaria_id)?.nome || "",
      ]),
    ];
    const blob = new Blob(["\uFEFF", rows.map((row) => row.map(csvCell).join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "financeiro-cte-haras.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  function openEntryForm(entry?: FinanceEntry) {
    setFeedback("");
    setEntryForm(
      entry
        ? {
            id: entry.id,
            clientId: entry.proprietario_id,
            description: entry.descricao,
            nature: entry.natureza === "DESPESA" ? "DESPESA" : "RECEITA",
            category: entry.categoria,
            amount: String(entry.valor),
            competence: entry.competencia?.slice(0, 7) ?? "",
            dueDate: entry.data_vencimento.slice(0, 10),
            paymentDate: entry.data_pagamento?.slice(0, 10) ?? "",
            accountId: entry.conta_bancaria_id ?? "",
            accountText: entry.conta_informada ?? "",
          }
        : {
            id: "",
            clientId: "",
            description: "",
            nature: "RECEITA",
            category: "MENSALIDADE",
            amount: "",
            competence: "",
            dueDate: "",
            paymentDate: "",
            accountId: "",
            accountText: "",
          },
    );
  }

  async function saveEntry(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!entryForm || demo) return;
    if (entryForm.paymentDate && !entryForm.accountId) {
      setFeedback("Selecione a conta bancária para registrar o pagamento.");
      return;
    }

    setSaving(true);
    setFeedback("");
    try {
      const result = await action(entryForm.id ? "updateFinanceEntry" : "createFinanceEntry", {
        id: entryForm.id || undefined,
        clientId: entryForm.clientId,
        description: entryForm.description,
        nature: entryForm.nature,
        category: entryForm.category,
        amount: entryForm.amount,
        competence: entryForm.competence ? `${entryForm.competence}-01` : null,
        dueDate: entryForm.dueDate,
        paymentDate: entryForm.paymentDate || null,
        accountId: entryForm.paymentDate ? entryForm.accountId : null,
        accountText: entryForm.accountText,
      });
      if (!isRecord(result) || !isRecord(result.entry) || typeof result.entry.id !== "string") {
        throw new Error("O servidor não confirmou o lançamento financeiro.");
      }
      setEntryForm(null);
      setFeedback(entryForm.id ? "Lançamento atualizado." : "Lançamento cadastrado.");
      router.refresh();
    } catch (error) {
      console.error("Falha ao salvar lançamento CTE/Haras:", error);
      setFeedback(error instanceof Error ? error.message : "Não foi possível salvar o lançamento.");
    } finally {
      setSaving(false);
    }
  }

  async function saveAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!accountForm || demo) return;
    setSaving(true);
    setFeedback("");
    try {
      const result = await action("createFinanceAccount", {
        name: accountForm.name,
        type: accountForm.type,
        pixKey: accountForm.pixKey,
      });
      if (!isRecord(result) || !isRecord(result.account) || typeof result.account.id !== "string") {
        throw new Error("O servidor não confirmou a conta financeira.");
      }
      setAccountForm(null);
      setFeedback("Conta financeira cadastrada.");
      router.refresh();
    } catch (error) {
      console.error("Falha ao cadastrar conta CTE/Haras:", error);
      setFeedback(error instanceof Error ? error.message : "Não foi possível cadastrar a conta.");
    } finally {
      setSaving(false);
    }
  }

  async function removeEntry(entry: FinanceEntry) {
    if (!window.confirm(`Excluir o lançamento "${entry.descricao}"?`)) return;
    setSaving(true);
    setFeedback("");
    try {
      const result = await action("deleteFinanceEntry", { id: entry.id });
      if (!isRecord(result) || result.deleted !== true) {
        throw new Error("O servidor não confirmou a exclusão do lançamento.");
      }
      setFeedback("Lançamento excluído.");
      router.refresh();
    } catch (error) {
      console.error("Falha ao excluir lançamento CTE/Haras:", error);
      setFeedback(error instanceof Error ? error.message : "Não foi possível excluir o lançamento.");
    } finally {
      setSaving(false);
    }
  }

  async function payEntry(entry: FinanceEntry) {
    const accountId = selectedAccounts[entry.id];
    if (!accountId) {
      setFeedback("Selecione a conta bancária antes de dar baixa.");
      return;
    }
    setSaving(true);
    setFeedback("");
    try {
      const result = await action("payFinanceEntry", { id: entry.id, accountId });
      if (!isRecord(result) || result.updated !== true) {
        throw new Error("O servidor não confirmou o pagamento.");
      }
      setFeedback("Pagamento registrado e saldo atualizado.");
      router.refresh();
    } catch (error) {
      console.error("Falha ao dar baixa no lançamento CTE/Haras:", error);
      setFeedback(error instanceof Error ? error.message : "Não foi possível registrar o pagamento.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="cte-finance">
      {feedback && !entryForm && !accountForm && <p className="feedback-message" role="status">{feedback}</p>}
      {demo && <p className="finance-note">Modo demonstração: os dados financeiros são somente para visualização.</p>}

      <div className="finance-metrics">
        <div className="panel finance-metric"><span className="eyebrow">Receitas</span><strong>{currency.format(totals.receitas / 100)}</strong><span className="finance-metric-caption">Lançamentos exibidos</span></div>
        <div className="panel finance-metric"><span className="eyebrow">Despesas</span><strong>{currency.format(totals.despesas / 100)}</strong><span className="finance-metric-caption">Lançamentos exibidos</span></div>
        <div className="panel finance-metric"><span className="eyebrow">Pendentes</span><strong>{totals.pendentes}</strong><span className="finance-metric-caption">Lançamentos pendentes ou atrasados</span></div>
      </div>

      <div className="provider-toolbar">
        <input className="provider-search" type="search" placeholder="Buscar lançamento" aria-label="Buscar lançamento" value={search} onChange={(event) => setSearch(event.target.value)} />
        <div className="cte-finance-actions">
          <ClientStatement
            issuer={{ ...statementIssuer, pixKey: accounts.find((account) => account.chave_pix)?.chave_pix ?? null }}
            parties={statementClients}
            entries={entries
              .filter((entry) => entry.natureza === "RECEITA")
              .map((entry) => ({
                id: entry.id,
                partyId: entry.proprietario_id,
                description: entry.descricao,
                group: entry.equino_nome ?? null,
                category: categories[entry.categoria] ?? entry.categoria,
                amount: entry.valor,
                dueDate: entry.data_vencimento,
                paymentDate: entry.data_pagamento,
                status: entry.status,
              }))}
          />
          <button className="button button-secondary" onClick={exportCsv}>Exportar CSV</button>
          <button className="button button-secondary" disabled={saving || demo} onClick={() => {
            setFeedback("");
            setAccountForm({ name: "", type: "CONTA_CORRENTE", pixKey: "" });
          }}>Nova conta</button>
          <button className="button button-primary" disabled={saving || demo} onClick={() => openEntryForm()}>＋ Novo lançamento</button>
        </div>
      </div>

      <details className="cte-finance-filters">
        <summary>Filtros</summary>
        <div className="admin-finance-filters">
          <label>Competência<input type="month" value={competence} onChange={(event) => setCompetence(event.target.value)} /></label>
          <label>Vencimento de<input type="date" value={dueFrom} onChange={(event) => setDueFrom(event.target.value)} /></label>
          <label>Vencimento até<input type="date" value={dueTo} onChange={(event) => setDueTo(event.target.value)} /></label>
          <label>Natureza<select value={nature} onChange={(event) => setNature(event.target.value)}><option value="">Todas</option><option value="RECEITA">Receita</option><option value="DESPESA">Despesa</option></select></label>
          <label>Categoria<select value={category} onChange={(event) => setCategory(event.target.value)}><option value="">Todas</option>{Object.entries(categories).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label>Status<select value={status} onChange={(event) => setStatus(event.target.value)}><option value="">Todos</option>{Object.entries(statuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label>Cliente<select value={clientFilter} onChange={(event) => setClientFilter(event.target.value)}><option value="">Todos</option>{clients.map((client) => <option key={client.id} value={client.id}>{client.nome}</option>)}</select></label>
        </div>
        {dueFrom && dueTo && dueFrom > dueTo && <p className="client-form-error" role="alert">O vencimento inicial não pode ser posterior ao final.</p>}
      </details>

      <div className="provider-table-wrap" role="region" aria-label="Lançamentos financeiros" tabIndex={0}>
        <table className="provider-table">
          <thead>
            <tr>
              <th scope="col">Descrição</th>
              <th scope="col">Natureza</th>
              <th scope="col">Categoria</th>
              <th scope="col">Valor</th>
              <th scope="col">Vencimento</th>
              <th scope="col">Status</th>
              <th scope="col">Ações</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((entry) => (
              <tr key={entry.id}>
                <td>{entry.descricao}</td>
                <td>{entry.natureza === "RECEITA" ? "Receita" : "Despesa"}</td>
                <td>{categories[entry.categoria] ?? entry.categoria}</td>
                <td>{currency.format(entry.valor)}</td>
                <td>{formatDate(entry.data_vencimento)}</td>
                <td><span className={`finance-status finance-status-${entry.status.toLowerCase()}`}>{statuses[entry.status] ?? entry.status}</span></td>
                <td>
                  <div className="provider-row-actions">
                    <button className="button button-secondary provider-small-button" aria-label={`Visualizar ${entry.descricao}`} onClick={() => setSelectedEntry(entry)}>Visualizar</button>
                    <button className="button button-quiet provider-small-button" disabled={saving || demo} aria-label={`Alterar ${entry.descricao}`} onClick={() => openEntryForm(entry)}>Alterar</button>
                    <button className="button button-quiet provider-small-button" disabled={saving || demo} aria-label={`Excluir ${entry.descricao}`} onClick={() => void removeEntry(entry)}>Excluir</button>
                    {entry.status !== "PAGO" && accounts.length > 0 && (
                      <div className="finance-settlement">
                        <select
                          aria-label={`Conta bancária de ${entry.descricao}`}
                          value={selectedAccounts[entry.id] ?? ""}
                          disabled={saving || demo}
                          onChange={(event) => setSelectedAccounts((current) => ({ ...current, [entry.id]: event.target.value }))}
                        >
                          <option value="">Conta para baixa</option>
                          {accounts.map((account) => <option value={account.id} key={account.id}>{account.nome}</option>)}
                        </select>
                        <button className="button button-complete provider-small-button" disabled={saving || demo} onClick={() => void payEntry(entry)}>Baixar</button>
                      </div>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {filtered.length === 0 && <tr><td className="provider-empty" colSpan={7}>Nenhum registro encontrado.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="provider-note">
        Os lançamentos pertencem ao seu CTE/Haras. A baixa registra o pagamento na conta escolhida e atualiza o saldo.
        {accounts.length > 0 && (
          <div className="cte-finance-accounts">
            {accounts.map((account) => (
              <span key={account.id}>{account.nome} · {accountTypes[account.tipo] ?? account.tipo} <strong>{currency.format(Number(account.saldo_atual))}</strong></span>
            ))}
          </div>
        )}
      </div>

      {billing}

      {entryForm && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget && !saving) setEntryForm(null);
        }}>
          <section className="modal-card provider-modal" role="dialog" aria-modal="true" aria-labelledby="finance-entry-title">
            <div className="provider-modal-heading">
              <h2 id="finance-entry-title">{entryForm.id ? "Alterar — Lançamento CTE/Haras" : "Lançamento CTE/Haras"}</h2>
              <button type="button" className="provider-close" aria-label="Fechar" disabled={saving} onClick={() => setEntryForm(null)}>×</button>
            </div>
            <form onSubmit={(event) => void saveEntry(event)}>
              <div className="provider-form-grid">
                <label className="provider-field" htmlFor="finance-entry-description">Descrição<input id="finance-entry-description" required value={entryForm.description} onChange={(event) => setEntryForm({ ...entryForm, description: limitFinanceDescription(event.target.value) })} /></label>
                <label className="provider-field" htmlFor="finance-entry-nature">Natureza<select id="finance-entry-nature" value={entryForm.nature} onChange={(event) => setEntryForm({ ...entryForm, nature: event.target.value === "DESPESA" ? "DESPESA" : "RECEITA" })}><option value="RECEITA">Receita</option><option value="DESPESA">Despesa</option></select></label>
                <label className="provider-field" htmlFor="finance-entry-category">Categoria<select id="finance-entry-category" value={entryForm.category} onChange={(event) => setEntryForm({ ...entryForm, category: event.target.value })}>{Object.entries(categories).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
                <label className="provider-field" htmlFor="finance-entry-client">Cliente<select id="finance-entry-client" required value={entryForm.clientId} onChange={(event) => setEntryForm({ ...entryForm, clientId: event.target.value })}><option value="">Selecione</option>{clients.map((client) => <option key={client.id} value={client.id}>{client.nome}</option>)}</select></label>
                <label className="provider-field" htmlFor="finance-entry-amount">Valor (R$)<input id="finance-entry-amount" type="number" min="0.01" max="9999999999.99" step="0.01" required value={entryForm.amount} onChange={(event) => setEntryForm({ ...entryForm, amount: event.target.value })} /></label>
                <label className="provider-field" htmlFor="finance-entry-competence">Competência (opcional)<input id="finance-entry-competence" type="month" value={entryForm.competence} onChange={(event) => setEntryForm({ ...entryForm, competence: event.target.value })} /></label>
                <label className="provider-field" htmlFor="finance-entry-due">Vencimento<input id="finance-entry-due" type="date" required value={entryForm.dueDate} onChange={(event) => setEntryForm({ ...entryForm, dueDate: event.target.value })} /></label>
                <label className="provider-field" htmlFor="finance-entry-payment">Pagamento (opcional)<input id="finance-entry-payment" type="date" value={entryForm.paymentDate} onChange={(event) => setEntryForm({ ...entryForm, paymentDate: event.target.value, accountId: event.target.value ? entryForm.accountId : "" })} /></label>
                <label className="provider-field" htmlFor="finance-entry-account">Conta para baixa{entryForm.paymentDate ? "" : " (opcional)"}
                  <select id="finance-entry-account" required={Boolean(entryForm.paymentDate)} value={entryForm.accountId} onChange={(event) => setEntryForm({ ...entryForm, accountId: event.target.value })}>
                    <option value="">Selecione</option>
                    {accounts.map((account) => <option key={account.id} value={account.id}>{account.nome}</option>)}
                  </select>
                </label>
                <label className="provider-field" htmlFor="finance-entry-account-text">Conta informada (opcional)<input id="finance-entry-account-text" maxLength={120} value={entryForm.accountText} onChange={(event) => setEntryForm({ ...entryForm, accountText: event.target.value })} /></label>
              </div>
              {feedback && <p className="client-form-error" role="alert">{feedback}</p>}
              {clients.length === 0 && <p className="provider-form-note">Cadastre um cliente vinculado ao seu login antes de criar um lançamento.</p>}
              <div className="provider-form-actions">
                <button type="button" className="button button-quiet" disabled={saving} onClick={() => setEntryForm(null)}>Cancelar</button>
                <button className="button button-primary" disabled={saving || clients.length === 0}>{saving ? "Salvando..." : "Salvar"}</button>
              </div>
            </form>
          </section>
        </div>
      )}

      {accountForm && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget && !saving) setAccountForm(null);
        }}>
          <section className="modal-card provider-modal" role="dialog" aria-modal="true" aria-labelledby="finance-account-title">
            <div className="provider-modal-heading">
              <h2 id="finance-account-title">Conta financeira</h2>
              <button type="button" className="provider-close" aria-label="Fechar" disabled={saving} onClick={() => setAccountForm(null)}>×</button>
            </div>
            <form onSubmit={(event) => void saveAccount(event)}>
              <div className="provider-form-grid">
                <label className="provider-field" htmlFor="finance-account-name">Nome da conta<input id="finance-account-name" required maxLength={120} value={accountForm.name} onChange={(event) => setAccountForm({ ...accountForm, name: event.target.value })} /></label>
                <label className="provider-field" htmlFor="finance-account-type">Tipo<select id="finance-account-type" value={accountForm.type} onChange={(event) => setAccountForm({ ...accountForm, type: event.target.value })}>{Object.entries(accountTypes).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
                <label className="provider-field" htmlFor="finance-account-pix">Chave PIX (opcional)<input id="finance-account-pix" maxLength={200} value={accountForm.pixKey} onChange={(event) => setAccountForm({ ...accountForm, pixKey: event.target.value })} /></label>
              </div>
              {feedback && <p className="client-form-error" role="alert">{feedback}</p>}
              <div className="provider-form-actions">
                <button type="button" className="button button-quiet" disabled={saving} onClick={() => setAccountForm(null)}>Cancelar</button>
                <button className="button button-primary" disabled={saving}>{saving ? "Salvando..." : "Salvar"}</button>
              </div>
            </form>
          </section>
        </div>
      )}

      {selectedEntry && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setSelectedEntry(null);
        }}>
          <section className="modal-card provider-modal" role="dialog" aria-modal="true" aria-labelledby="finance-detail-title">
            <div className="provider-modal-heading">
              <h2 id="finance-detail-title">Visualizar registro</h2>
              <button type="button" className="provider-close" aria-label="Fechar" onClick={() => setSelectedEntry(null)}>×</button>
            </div>
            <div className="provider-form-grid">
              <div className="provider-field"><span>Descrição</span><strong>{selectedEntry.descricao}</strong></div>
              <div className="provider-field"><span>Natureza</span><strong>{selectedEntry.natureza === "RECEITA" ? "Receita" : "Despesa"}</strong></div>
              <div className="provider-field"><span>Categoria</span><strong>{categories[selectedEntry.categoria] ?? selectedEntry.categoria}</strong></div>
              <div className="provider-field"><span>Cliente</span><strong>{selectedEntry.cliente_nome}</strong></div>
              <div className="provider-field"><span>Valor</span><strong>{currency.format(selectedEntry.valor)}</strong></div>
              <div className="provider-field"><span>Competência</span><strong>{formatCompetence(selectedEntry.competencia)}</strong></div>
              <div className="provider-field"><span>Vencimento</span><strong>{formatDate(selectedEntry.data_vencimento)}</strong></div>
              <div className="provider-field"><span>Pagamento</span><strong>{formatDate(selectedEntry.data_pagamento)}</strong></div>
              <div className="provider-field"><span>Status</span><strong>{statuses[selectedEntry.status] ?? selectedEntry.status}</strong></div>
              <div className="provider-field"><span>Conta</span><strong>{accountLabel(selectedEntry)}</strong></div>
            </div>
            <div className="provider-form-actions"><button type="button" className="button button-secondary" onClick={() => setSelectedEntry(null)}>Fechar</button></div>
          </section>
        </div>
      )}
    </div>
  );
}
