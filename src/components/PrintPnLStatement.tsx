import type { WorkspaceData } from '../types/ledger';
import { formatDateIST, formatINR, formatMonthLabel, getTodayIST } from '../lib/format';

interface PrintPnLStatementProps {
  data: WorkspaceData;
  month: string;
}

export function PrintPnLStatement({ data, month }: PrintPnLStatementProps) {
  const catMap = new Map(data.categories.map((c) => [c.id, c]));
  const monthTx = data.transactions.filter((t) => !t.isDeleted && t.month === month);

  const incomeByCat = new Map<string, number>();
  const expenseByCat = new Map<string, number>();
  let totalIncome = 0;
  let totalExpense = 0;
  let depositsReceived = 0;
  let depositsRefunded = 0;

  for (const tx of monthTx) {
    if (tx.type === 'deposit') {
      depositsReceived += tx.amount;
      continue;
    }
    if (tx.type === 'deposit_refund') {
      depositsRefunded += tx.amount;
      continue;
    }
    if (tx.type === 'settlement') continue;

    const catName = catMap.get(tx.categoryId)?.name ?? 'Other';
    if (tx.type === 'income') {
      totalIncome += tx.amount;
      incomeByCat.set(catName, (incomeByCat.get(catName) ?? 0) + tx.amount);
    } else if (tx.type === 'expense') {
      totalExpense += tx.amount;
      expenseByCat.set(catName, (expenseByCat.get(catName) ?? 0) + tx.amount);
    }
  }

  const netProfit = totalIncome - totalExpense;
  const activeStudents = data.students.filter((s) => !s.isDeleted && s.active).length;

  return (
    <div className="print-only p-4 text-slate-900 bg-white">
      <div className="border-b-2 border-slate-900 pb-4 mb-6 flex justify-between items-start">
        <div>
          <h1 className="text-2xl font-bold">{data.settings.hostelName}</h1>
          {data.settings.address && <p className="text-xs text-slate-600 mt-1">{data.settings.address}</p>}
          {data.settings.phone && <p className="text-xs text-slate-600">{data.settings.phone}</p>}
        </div>
        <div className="text-right">
          <div className="text-sm font-semibold">Monthly Profit &amp; Loss Statement</div>
          <div className="text-lg font-bold">{formatMonthLabel(month)}</div>
          <div className="text-xs text-slate-500 mt-1">Printed: {formatDateIST(getTodayIST())}</div>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-4 mb-6 text-sm">
        <div className="border border-slate-300 rounded p-3">
          <div className="text-xs text-slate-500">Operating Income</div>
          <div className="text-lg font-bold font-mono tabular-nums mt-0.5">{formatINR(totalIncome)}</div>
        </div>
        <div className="border border-slate-300 rounded p-3">
          <div className="text-xs text-slate-500">Operating Expenses</div>
          <div className="text-lg font-bold font-mono tabular-nums mt-0.5">{formatINR(totalExpense)}</div>
        </div>
        <div className="border border-slate-300 rounded p-3">
          <div className="text-xs text-slate-500">Net Profit / (Loss)</div>
          <div className="text-lg font-bold font-mono tabular-nums mt-0.5">{formatINR(netProfit)}</div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-6 mb-6">
        <div>
          <h2 className="text-sm font-bold border-b border-slate-400 pb-1 mb-2">Income Breakdown</h2>
          <table className="w-full text-xs">
            <tbody>
              {Array.from(incomeByCat.entries()).map(([name, amt]) => (
                <tr key={name} className="border-b border-slate-200">
                  <td className="py-1.5">{name}</td>
                  <td className="py-1.5 text-right font-mono tabular-nums">{formatINR(amt)}</td>
                </tr>
              ))}
              {incomeByCat.size === 0 && (
                <tr>
                  <td className="py-2 text-slate-500" colSpan={2}>No operating income recorded.</td>
                </tr>
              )}
              <tr className="font-bold">
                <td className="pt-2">Total Operating Income</td>
                <td className="pt-2 text-right font-mono tabular-nums">{formatINR(totalIncome)}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div>
          <h2 className="text-sm font-bold border-b border-slate-400 pb-1 mb-2">Expense Breakdown</h2>
          <table className="w-full text-xs">
            <tbody>
              {Array.from(expenseByCat.entries())
                .sort((a, b) => b[1] - a[1])
                .map(([name, amt]) => (
                  <tr key={name} className="border-b border-slate-200">
                    <td className="py-1.5">{name}</td>
                    <td className="py-1.5 text-right font-mono tabular-nums">{formatINR(amt)}</td>
                  </tr>
                ))}
              {expenseByCat.size === 0 && (
                <tr>
                  <td className="py-2 text-slate-500" colSpan={2}>No operating expenses recorded.</td>
                </tr>
              )}
              <tr className="font-bold">
                <td className="pt-2">Total Operating Expenses</td>
                <td className="pt-2 text-right font-mono tabular-nums">{formatINR(totalExpense)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div className="border-t border-slate-300 pt-3 text-xs text-slate-600 flex justify-between">
        <span>
          Refundable Deposits (excluded from P&amp;L): Received {formatINR(depositsReceived)} · Refunded{' '}
          {formatINR(depositsRefunded)}
        </span>
        <span>Active Students: {activeStudents}</span>
      </div>
    </div>
  );
}
