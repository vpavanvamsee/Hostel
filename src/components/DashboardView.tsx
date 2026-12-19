import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Lock,
  Printer,
  ShieldAlert,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { Member, NavTab, WorkspaceData } from '../types/ledger';
import {
  formatCompactINR,
  formatINR,
  formatMonthLabel,
  getPreviousMonth,
  getRecentMonths,
} from '../lib/format';

interface DashboardViewProps {
  data: WorkspaceData;
  selectedMonth: string;
  onChangeMonth: (month: string) => void;
  activeMember: Member;
  onNavigate: (tab: NavTab) => void;
  onPrintPnL: () => void;
}

const CHART_COLORS = [
  '#0F766E',
  '#0284C7',
  '#D97706',
  '#64748B',
  '#DC2626',
  '#059669',
  '#7C3AED',
  '#475569',
];

function shiftMonth(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  const dt = new Date(y, m - 1 + delta, 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
}

export function DashboardView({
  data,
  selectedMonth,
  onChangeMonth,
  activeMember,
  onNavigate,
  onPrintPnL,
}: DashboardViewProps) {
  const [eventFilterId, setEventFilterId] = useState<string>('all');

  const canViewPnL = activeMember.role === 'admin' || activeMember.canViewPnL;

  const activeTransactions = useMemo(
    () => data.transactions.filter((t) => !t.isDeleted),
    [data.transactions]
  );

  const activeStudents = useMemo(
    () => data.students.filter((s) => !s.isDeleted && s.active),
    [data.students]
  );

  const catMap = useMemo(
    () => new Map(data.categories.map((c) => [c.id, c])),
    [data.categories]
  );

  const monthEvents = useMemo(
    () => data.events.filter((e) => !e.isDeleted),
    [data.events]
  );

  const isMonthLocked = data.settings.lockedMonths.includes(selectedMonth);

  const stats = useMemo(() => {
    const prevMonth = getPreviousMonth(selectedMonth);
    const filteredMonthTx = activeTransactions.filter(
      (t) =>
        t.month === selectedMonth && (eventFilterId === 'all' || t.eventId === eventFilterId)
    );
    const prevMonthTx = activeTransactions.filter(
      (t) => t.month === prevMonth && (eventFilterId === 'all' || t.eventId === eventFilterId)
    );

    let income = 0;
    let expense = 0;
    let messExpense = 0;
    let depositsIn = 0;
    let depositsOut = 0;
    const expByCat = new Map<string, number>();
    const prevExpByCat = new Map<string, number>();
    const dailyExpense = new Map<string, number>();

    for (const tx of filteredMonthTx) {
      if (tx.type === 'deposit') {
        depositsIn += tx.amount;
        continue;
      }
      if (tx.type === 'deposit_refund') {
        depositsOut += tx.amount;
        continue;
      }
      if (tx.type === 'settlement') continue;

      const cat = catMap.get(tx.categoryId);
      if (tx.type === 'income') {
        income += tx.amount;
      } else if (tx.type === 'expense') {
        expense += tx.amount;
        if (cat?.isMess) messExpense += tx.amount;
        const catName = cat?.name ?? 'Misc';
        expByCat.set(catName, (expByCat.get(catName) ?? 0) + tx.amount);
        const day = tx.date.slice(8, 10);
        dailyExpense.set(day, (dailyExpense.get(day) ?? 0) + tx.amount);
      }
    }

    for (const tx of prevMonthTx) {
      if (tx.type !== 'expense') continue;
      const cat = catMap.get(tx.categoryId);
      const catName = cat?.name ?? 'Misc';
      prevExpByCat.set(catName, (prevExpByCat.get(catName) ?? 0) + tx.amount);
    }

    // All-time net refundable security deposits held (liability, excluded from P&L)
    let allTimeDepositHeld = 0;
    for (const tx of activeTransactions) {
      if (tx.type === 'deposit') allTimeDepositHeld += tx.amount;
      if (tx.type === 'deposit_refund') allTimeDepositHeld -= tx.amount;
    }

    // Student dues for selectedMonth
    const feePaidByStudent = new Map<string, number>();
    for (const tx of activeTransactions) {
      if (
        tx.type === 'income' &&
        tx.studentId &&
        (tx.forMonth === selectedMonth || (!tx.forMonth && tx.month === selectedMonth))
      ) {
        feePaidByStudent.set(tx.studentId, (feePaidByStudent.get(tx.studentId) ?? 0) + tx.amount);
      }
    }
    let expectedFees = 0;
    let totalDues = 0;
    let unpaidCount = 0;
    for (const stu of activeStudents) {
      expectedFees += stu.monthlyFee;
      const paid = feePaidByStudent.get(stu.id) ?? 0;
      const due = Math.max(0, stu.monthlyFee - paid);
      if (due > 0) {
        totalDues += due;
        unpaidCount += 1;
      }
    }

    // MoM category spike alerts (>= 20% and >= ₹500 increase)
    const spikes: Array<{ category: string; current: number; previous: number; pct: number }> = [];
    for (const [catName, currAmt] of expByCat.entries()) {
      const prevAmt = prevExpByCat.get(catName) ?? 0;
      if (prevAmt > 0 && currAmt - prevAmt >= 500) {
        const pct = Math.round(((currAmt - prevAmt) / prevAmt) * 100);
        if (pct >= 20) {
          spikes.push({ category: catName, current: currAmt, previous: prevAmt, pct });
        }
      }
    }
    spikes.sort((a, b) => b.pct - a.pct);

    const donutData = Array.from(expByCat.entries())
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);

    const [y, m] = selectedMonth.split('-').map(Number);
    const daysInMonth = new Date(y, m, 0).getDate();
    const dailyData = Array.from({ length: daysInMonth }, (_, i) => {
      const dayStr = String(i + 1).padStart(2, '0');
      return { day: String(i + 1), expense: dailyExpense.get(dayStr) ?? 0 };
    });

    const avgMessPerStudent =
      activeStudents.length > 0 ? Math.round(messExpense / activeStudents.length) : 0;

    return {
      income,
      expense,
      profit: income - expense,
      messExpense,
      avgMessPerStudent,
      depositsIn,
      depositsOut,
      allTimeDepositHeld,
      expectedFees,
      totalDues,
      unpaidCount,
      spikes,
      donutData,
      dailyData,
      prevMonth,
    };
  }, [activeTransactions, activeStudents, catMap, selectedMonth, eventFilterId]);

  const sixMonthSeries = useMemo(() => {
    const months = getRecentMonths(selectedMonth, 6);
    return months.map((m) => {
      let income = 0;
      let expense = 0;
      for (const tx of activeTransactions) {
        if (tx.month !== m) continue;
        if (eventFilterId !== 'all' && tx.eventId !== eventFilterId) continue;
        if (tx.type === 'income') income += tx.amount;
        if (tx.type === 'expense') expense += tx.amount;
      }
      return {
        label: formatMonthLabel(m, true),
        income,
        expense,
        profit: income - expense,
      };
    });
  }, [activeTransactions, selectedMonth, eventFilterId]);

  const eventSummary = useMemo(() => {
    return monthEvents.map((ev) => {
      let income = 0;
      let expense = 0;
      for (const tx of activeTransactions) {
        if (tx.eventId !== ev.id) continue;
        if (tx.type === 'income') income += tx.amount;
        if (tx.type === 'expense') expense += tx.amount;
      }
      return { ...ev, income, expense, net: income - expense };
    });
  }, [monthEvents, activeTransactions]);

  if (!canViewPnL) {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 sm:p-12 text-center max-w-xl mx-auto mt-8">
        <ShieldAlert className="h-10 w-10 text-amber-600 dark:text-amber-400 mx-auto" />
        <h2 className="mt-4 font-display text-xl font-semibold text-slate-900 dark:text-white">
          P&amp;L access is restricted
        </h2>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          Your current profile ({activeMember.name} · {activeMember.role}) does not have the{' '}
          <span className="font-medium">canViewPnL</span> permission enabled. Ask an admin to update
          your role in Settings, or use the Cash Ledger and Tasks tabs.
        </p>
        <div className="mt-6 flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('ledger')}
            className="min-h-[42px] rounded-xl px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 transition-colors"
          >
            Open Cash Ledger
          </button>
          <button
            type="button"
            onClick={() => onNavigate('tasks')}
            className="min-h-[42px] rounded-xl px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 transition-colors"
          >
            View Tasks
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              Monthly Overview
            </h1>
            {isMonthLocked && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-400">
                <Lock className="h-3.5 w-3.5" />
                Books locked
              </span>
            )}
          </div>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            Operating P&amp;L excludes refundable security deposits · {activeStudents.length} active
            students
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="inline-flex items-center rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <button
              type="button"
              onClick={() => onChangeMonth(shiftMonth(selectedMonth, -1))}
              className="min-h-[40px] min-w-[38px] flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-l-xl"
              aria-label="Previous month"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="px-3 text-sm font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap tabular-nums">
              {formatMonthLabel(selectedMonth)}
            </span>
            <button
              type="button"
              onClick={() => onChangeMonth(shiftMonth(selectedMonth, 1))}
              className="min-h-[40px] min-w-[38px] flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-r-xl"
              aria-label="Next month"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <select
            value={eventFilterId}
            onChange={(e) => setEventFilterId(e.target.value)}
            aria-label="Filter P&L by event"
            className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 text-sm text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-600/30"
          >
            <option value="all">All P&amp;L entries</option>
            {monthEvents.map((ev) => (
              <option key={ev.id} value={ev.id}>
                Event: {ev.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={onPrintPnL}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Printer className="h-4 w-4" />
            <span>Print P&amp;L</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Operating Income
          </div>
          <div className="mt-2 font-mono text-xl sm:text-2xl font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
            {formatINR(stats.income)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            Excludes deposits
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Operating Expenses
          </div>
          <div className="mt-2 font-mono text-xl sm:text-2xl font-semibold text-red-700 dark:text-red-400 tabular-nums">
            {formatINR(stats.expense)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            Mess avg {formatINR(stats.avgMessPerStudent)} / student
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Net Profit / (Loss)
          </div>
          <div
            className={`mt-2 font-mono text-xl sm:text-2xl font-semibold tabular-nums ${
              stats.profit >= 0
                ? 'text-slate-900 dark:text-white'
                : 'text-red-700 dark:text-red-400'
            }`}
          >
            {formatINR(stats.profit)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            {stats.income > 0
              ? `${Math.round((stats.profit / stats.income) * 100)}% margin`
              : 'No revenue yet'}
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('students')}
          className="text-left rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 hover:border-teal-600/60 dark:hover:border-teal-500/60 transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Pending Student Dues
            </span>
            <ArrowUpRight className="h-3.5 w-3.5 text-slate-400" />
          </div>
          <div className="mt-2 font-mono text-xl sm:text-2xl font-semibold text-amber-700 dark:text-amber-400 tabular-nums">
            {formatINR(stats.totalDues)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            {stats.unpaidCount} of {activeStudents.length} students unpaid
          </div>
        </button>
      </div>

      {/* Refundable Deposits Callout Row (clean, unboxed hairline surface) */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-900/60 px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm">
        <div className="text-slate-700 dark:text-slate-300">
          <span className="font-semibold">Refundable Security Deposits Held:</span>{' '}
          <span className="font-mono font-semibold tabular-nums">
            {formatINR(stats.allTimeDepositHeld)}
          </span>
        </div>
        <div className="text-xs text-slate-500 dark:text-slate-400">
          This month: +{formatINR(stats.depositsIn)} received · -{formatINR(stats.depositsOut)} refunded (kept out of P&amp;L)
        </div>
      </div>

      {/* MoM Spike Alerts */}
      {stats.spikes.length > 0 && (
        <section className="rounded-2xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/25 p-4 sm:p-5">
          <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200 font-semibold text-sm mb-3">
            <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>
              Month-over-month expense spikes vs {formatMonthLabel(stats.prevMonth, true)}
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {stats.spikes.map((sp) => (
              <div
                key={sp.category}
                className="flex items-center justify-between gap-3 py-2 border-b md:border-b-0 border-amber-200/70 dark:border-amber-900/40 last:border-b-0"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                    {sp.category}
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
                    {formatINR(sp.previous)} → {formatINR(sp.current)}
                  </div>
                </div>
                <span className="font-mono text-sm font-semibold text-amber-800 dark:text-amber-300 tabular-nums whitespace-nowrap shrink-0">
                  +{sp.pct}%
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Charts Row 1: 6-Month Composed + Expense Donut */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        <section className="xl:col-span-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="mb-4">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Income vs Expense vs Profit (6 Months)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Operating cash performance in INR
            </p>
          </div>
          <div className="h-[290px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={sixMonthSeries} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis
                  tickFormatter={(v) => formatCompactINR(Number(v))}
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  formatter={(value: unknown, name: unknown) => [
                    formatINR(Number(value)),
                    String(name),
                  ]}
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1px solid #E2E8F0',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="income" name="Income" fill="#0F766E" radius={[6, 6, 0, 0]} maxBarSize={32} />
                <Bar dataKey="expense" name="Expense" fill="#DC2626" radius={[6, 6, 0, 0]} maxBarSize={32} />
                <Line
                  type="monotone"
                  dataKey="profit"
                  name="Net Profit"
                  stroke="#0284C7"
                  strokeWidth={2.5}
                  dot={{ r: 3.5 }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col">
          <div className="mb-3">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Expense Breakdown
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {formatMonthLabel(selectedMonth)}
            </p>
          </div>
          {stats.donutData.length > 0 ? (
            <>
              <div className="h-[190px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={stats.donutData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={52}
                      outerRadius={80}
                      paddingAngle={2}
                    >
                      {stats.donutData.map((entry, idx) => (
                        <Cell key={entry.name} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(value: unknown) => formatINR(Number(value))} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-3 space-y-1.5 max-h-36 overflow-y-auto pr-1">
                {stats.donutData.slice(0, 6).map((item, idx) => (
                  <div key={item.name} className="flex items-center justify-between text-xs gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="h-2.5 w-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                      />
                      <span className="truncate text-slate-700 dark:text-slate-300">{item.name}</span>
                    </div>
                    <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100 shrink-0">
                      {formatINR(item.value)}
                    </span>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center text-sm text-slate-500 dark:text-slate-400 py-10">
              No expenses recorded for this month.
            </div>
          )}
        </section>
      </div>

      {/* Charts Row 2: Daily Expense Trend + Event P&L Summary */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        <section className="xl:col-span-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Daily Expense Trend
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Day-by-day outflow for {formatMonthLabel(selectedMonth)}
              </p>
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
              Mess total {formatINR(stats.messExpense)} · {formatINR(stats.avgMessPerStudent)} / student
            </div>
          </div>
          <div className="h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={stats.dailyData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="dailyExpFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0F766E" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#0F766E" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis
                  tickFormatter={(v) => formatCompactINR(Number(v))}
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  labelFormatter={(d) => `Day ${d}`}
                  formatter={(value: unknown) => [formatINR(Number(value)), 'Expenses']}
                />
                <Area
                  type="monotone"
                  dataKey="expense"
                  stroke="#0F766E"
                  strokeWidth={2}
                  fill="url(#dailyExpFill)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white mb-1">
            Event P&amp;L Tracker
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Separate contributions vs expenses per event
          </p>
          {eventSummary.length > 0 ? (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {eventSummary.map((ev) => (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => setEventFilterId(eventFilterId === ev.id ? 'all' : ev.id)}
                  className={`w-full py-3 text-left transition-colors ${
                    eventFilterId === ev.id ? 'text-teal-700 dark:text-teal-400' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {ev.name}
                    </span>
                    <span
                      className={`font-mono text-sm font-semibold tabular-nums shrink-0 ${
                        ev.net >= 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-red-700 dark:text-red-400'
                      }`}
                    >
                      {formatINR(ev.net)}
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    In {formatINR(ev.income)} · Out {formatINR(ev.expense)}
                    {ev.budget ? ` · Budget ${formatINR(ev.budget)}` : ''}
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <div className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
              No events added yet. Add one under Settings.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
