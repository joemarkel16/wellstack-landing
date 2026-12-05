import { NumberField, SelectField, TextField } from "../components/fields";
import { Icon } from "../components/icons";
import { uid, type Account, type Debt, type Expense, type Goal, type Profile } from "../engine/types";
import { money } from "../format";
import { useVault } from "../state/session";

type ListKey = "expenses" | "accounts" | "debts" | "goals";

export function ProfileEditor() {
  const { profile, updateProfile } = useVault();
  const set = <K extends keyof Profile>(key: K, patch: Partial<Profile[K]>) =>
    updateProfile((p) => ({ ...p, [key]: { ...(p[key] as object), ...patch } }));
  const setItem = <K extends ListKey>(key: K, id: string, patch: Partial<Profile[K][number]>) =>
    updateProfile((p) => ({ ...p, [key]: (p[key] as { id: string }[]).map((x) => (x.id === id ? { ...x, ...patch } : x)) }));
  const add = <K extends ListKey>(key: K, item: Profile[K][number]) => updateProfile((p) => ({ ...p, [key]: [...p[key], item] }));
  const remove = (key: ListKey, id: string) => updateProfile((p) => ({ ...p, [key]: (p[key] as { id: string }[]).filter((x) => x.id !== id) }));

  const total = (xs: { monthly?: number; balance?: number }[], f: "monthly" | "balance") => xs.reduce((a, x) => a + (x[f] ?? 0), 0);

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Profile</p>
          <h1>Your numbers</h1>
          <p className="muted with-icon">
            <Icon name="lock" size={14} /> Changes are encrypted on this device and saved automatically.
          </p>
        </div>
      </header>

      <section className="card">
        <h2>About you</h2>
        <div className="form-grid">
          <NumberField label="Age" value={profile.about.age} min={16} max={100} onChange={(age) => set("about", { age })} />
          <NumberField label="Target retirement age" value={profile.about.retirementAge} min={30} max={100} onChange={(retirementAge) => set("about", { retirementAge })} />
          <NumberField label="Dependents" value={profile.about.dependents} max={20} onChange={(dependents) => set("about", { dependents })} />
          <SelectField
            label="Income stability"
            value={profile.about.incomeStability}
            options={[
              { value: "stable", label: "Stable (salaried)" },
              { value: "variable", label: "Variable (freelance, commission)" },
            ]}
            onChange={(incomeStability) => set("about", { incomeStability })}
          />
        </div>
      </section>

      <section className="card">
        <h2>Income</h2>
        <div className="form-grid">
          <NumberField label="Monthly take-home pay" prefix="$" value={profile.income.monthlyNet} onChange={(monthlyNet) => set("income", { monthlyNet })} hint="After taxes and payroll deductions." />
          <NumberField label="Gross annual salary" prefix="$" value={profile.income.grossAnnual} onChange={(grossAnnual) => set("income", { grossAnnual })} hint="Used for employer-match math." />
        </div>
      </section>

      <ListCard
        title="Monthly expenses"
        summary={`${money(total(profile.expenses, "monthly"))}/mo`}
        empty="Add rent, groceries, utilities, subscriptions…"
        onAdd={() => add("expenses", { id: uid(), name: "", monthly: 0, kind: "need" } satisfies Expense)}
        items={profile.expenses}
        render={(e: Expense) => (
          <>
            <TextField label="Name" value={e.name} onChange={(name) => setItem("expenses", e.id, { name })} />
            <NumberField label="Monthly" prefix="$" value={e.monthly} onChange={(monthly) => setItem("expenses", e.id, { monthly })} />
            <SelectField
              label="Type"
              value={e.kind}
              options={[
                { value: "need", label: "Need" },
                { value: "want", label: "Want" },
              ]}
              onChange={(kind) => setItem("expenses", e.id, { kind })}
            />
          </>
        )}
        onRemove={(id) => remove("expenses", id)}
      />

      <ListCard
        title="Accounts"
        summary={money(total(profile.accounts, "balance"))}
        empty="Add checking, savings, brokerage and retirement accounts."
        onAdd={() => add("accounts", { id: uid(), name: "", type: "cash", balance: 0 } satisfies Account)}
        items={profile.accounts}
        render={(a: Account) => (
          <>
            <TextField label="Name" value={a.name} onChange={(name) => setItem("accounts", a.id, { name })} />
            <NumberField label="Balance" prefix="$" value={a.balance} onChange={(balance) => setItem("accounts", a.id, { balance })} />
            <SelectField
              label="Type"
              value={a.type}
              options={[
                { value: "cash", label: "Cash / savings" },
                { value: "investment", label: "Taxable investment" },
                { value: "retirement", label: "Retirement" },
              ]}
              onChange={(type) => setItem("accounts", a.id, { type })}
            />
          </>
        )}
        onRemove={(id) => remove("accounts", id)}
      />

      <ListCard
        title="Debts"
        summary={money(total(profile.debts, "balance"))}
        empty="Add credit cards, loans and lines of credit."
        onAdd={() => add("debts", { id: uid(), name: "", balance: 0, apr: 0, minPayment: 0 } satisfies Debt)}
        items={profile.debts}
        render={(d: Debt) => (
          <>
            <TextField label="Name" value={d.name} onChange={(name) => setItem("debts", d.id, { name })} />
            <NumberField label="Balance" prefix="$" value={d.balance} onChange={(balance) => setItem("debts", d.id, { balance })} />
            <NumberField label="APR" suffix="%" value={d.apr} max={100} step={0.1} onChange={(apr) => setItem("debts", d.id, { apr })} />
            <NumberField label="Min. payment" prefix="$" value={d.minPayment} onChange={(minPayment) => setItem("debts", d.id, { minPayment })} />
          </>
        )}
        onRemove={(id) => remove("debts", id)}
      />

      <ListCard
        title="Savings goals"
        summary={`${profile.goals.length} goal${profile.goals.length === 1 ? "" : "s"}`}
        empty="A home down payment, a car, a sabbatical…"
        onAdd={() => {
          const d = new Date();
          d.setFullYear(d.getFullYear() + 2);
          add("goals", { id: uid(), name: "", target: 0, saved: 0, targetDate: d.toISOString().slice(0, 10) } satisfies Goal);
        }}
        items={profile.goals}
        render={(g: Goal) => (
          <>
            <TextField label="Goal" value={g.name} onChange={(name) => setItem("goals", g.id, { name })} />
            <NumberField label="Target" prefix="$" value={g.target} onChange={(target) => setItem("goals", g.id, { target })} />
            <NumberField label="Saved so far" prefix="$" value={g.saved} onChange={(saved) => setItem("goals", g.id, { saved })} />
            <TextField label="Target date" type="date" value={g.targetDate} onChange={(targetDate) => targetDate && setItem("goals", g.id, { targetDate })} />
          </>
        )}
        onRemove={(id) => remove("goals", id)}
      />
    </div>
  );
}

function ListCard<T extends { id: string }>({
  title,
  summary,
  empty,
  items,
  render,
  onAdd,
  onRemove,
}: {
  title: string;
  summary: string;
  empty: string;
  items: T[];
  render: (item: T) => React.ReactNode;
  onAdd: () => void;
  onRemove: (id: string) => void;
}) {
  return (
    <section className="card">
      <div className="card-head">
        <h2>{title}</h2>
        <span className="muted">{summary}</span>
      </div>
      {items.length === 0 && <p className="muted empty">{empty}</p>}
      <div className="list-rows">
        {items.map((item) => (
          <div key={item.id} className="list-row">
            {render(item)}
            <button className="icon-btn" aria-label="Remove" title="Remove" onClick={() => onRemove(item.id)}>
              <Icon name="trash" size={16} />
            </button>
          </div>
        ))}
      </div>
      <button className="btn ghost sm" onClick={onAdd}>
        <Icon name="plus" size={16} /> Add
      </button>
    </section>
  );
}
