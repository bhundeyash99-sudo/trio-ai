import React, { useEffect, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell
} from 'recharts';
import { AlertCircle, CheckCircle2, Edit3, Info, RefreshCw } from 'lucide-react';
import { formatCurrency } from '../../utils/formatters.js';
import { CURRENCIES } from '../../utils/constants.js';
import { DEFAULT_CHART_PALETTE } from '../../utils/eventTheme.js';
import { useEventTheme } from '../../context/EventThemeContext.jsx';
import { useThemeMode } from '../../context/ThemeModeContext.jsx';

export function BudgetTab({ event, onReviseBudget, revising }) {
  const { activeTheme } = useEventTheme();
  const { isDark } = useThemeMode();
  const chartColors = activeTheme.chartPalette || DEFAULT_CHART_PALETTE;
  const budget = event.verification?.budgetAnalysis;

  const [editingBudget, setEditingBudget] = useState(false);
  const [draftBudget, setDraftBudget] = useState(event.input.totalBudget);
  const [draftCurrency, setDraftCurrency] = useState(event.input.currency || 'INR');
  const [budgetError, setBudgetError] = useState('');

  useEffect(() => {
    setDraftBudget(event.input.totalBudget);
    setDraftCurrency(event.input.currency || 'INR');
    setEditingBudget(false);
    setBudgetError('');
  }, [event.id, event.input.totalBudget, event.input.currency]);

  if (!budget) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500 dark:border-slate-800 dark:bg-[#101727] dark:text-slate-400">
        Budget analysis will appear once Workhorse and the programmatic validator complete.
      </div>
    );
  }

  const nonZeroCategories = budget.categories.filter((c) => c.allocatedAmount > 0);
  const hasBudgetWarning =
    (budget.validation?.warnings?.length || 0) > 0 ||
    (budget.validation?.errors?.length || 0) > 0 ||
    budget.isOverspent;

  const handleRerunBudget = async (e) => {
    e.preventDefault();
    const numericBudget = Number(draftBudget);
    if (!Number.isFinite(numericBudget) || numericBudget <= 0) {
      setBudgetError('Please enter a valid positive budget amount.');
      return;
    }
    setBudgetError('');
    await onReviseBudget({
      instructions: `Updated total budget to ${draftCurrency} ${numericBudget.toLocaleString()}. Re-allocate categories, ensure adequate Emergency reserve and per-guest coverage, and resolve budget warnings.`,
      updatedInput: {
        totalBudget: numericBudget,
        currency: draftCurrency
      }
    });
    setEditingBudget(false);
  };

  const handleCancelEdit = () => {
    setDraftBudget(event.input.totalBudget);
    setDraftCurrency(event.input.currency || 'INR');
    setBudgetError('');
    setEditingBudget(false);
  };

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800/80 dark:bg-[#101727]">
          <div className="text-xs text-slate-500 dark:text-slate-400">Total Available Budget</div>
          <div className="mt-1.5 text-lg font-semibold text-slate-900 dark:text-slate-100">
            {formatCurrency(budget.totalBudget, budget.currency)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800/80 dark:bg-[#101727]">
          <div className="text-xs text-slate-500 dark:text-slate-400">Total Allocated</div>
          <div className="mt-1.5 text-lg font-semibold text-violet-700 dark:text-violet-300">
            {formatCurrency(budget.totalAllocated, budget.currency)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800/80 dark:bg-[#101727]">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {budget.isOverspent ? 'Overspent By' : 'Remaining Balance'}
          </div>
          <div
            className={`mt-1.5 text-lg font-semibold ${
              budget.isOverspent ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {formatCurrency(
              budget.isOverspent ? budget.overspentAmount : budget.remainingBalance,
              budget.currency
            )}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800/80 dark:bg-[#101727]">
          <div className="text-xs text-slate-500 dark:text-slate-400">Budget Per Guest</div>
          <div className="mt-1.5 text-lg font-semibold text-cyan-700 dark:text-cyan-300">
            {formatCurrency(budget.perGuestBudget, budget.currency)}
          </div>
        </div>
      </div>

      {/* Charts */}
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800/80 dark:bg-[#101727]">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Category Allocation</h3>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={nonZeroCategories} layout="vertical" margin={{ left: 20, right: 20 }}>
                <XAxis type="number" hide />
                <YAxis
                  type="category"
                  dataKey="category"
                  width={130}
                  tick={{ fill: isDark ? '#94a3b8' : '#475569', fontSize: 11 }}
                />
                <Tooltip
                  formatter={(val) => formatCurrency(val, budget.currency)}
                  contentStyle={{
                    backgroundColor: isDark ? '#0b111d' : '#ffffff',
                    borderColor: isDark ? '#334155' : '#e2e8f0',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: isDark ? '#f1f5f9' : '#0f172a'
                  }}
                />
                <Bar dataKey="allocatedAmount" radius={[0, 4, 4, 0]}>
                  {nonZeroCategories.map((_, idx) => (
                    <Cell key={idx} fill={chartColors[idx % chartColors.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800/80 dark:bg-[#101727]">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Budget Share (%)</h3>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={nonZeroCategories}
                  dataKey="allocatedAmount"
                  nameKey="category"
                  innerRadius={55}
                  outerRadius={90}
                  paddingAngle={2}
                >
                  {nonZeroCategories.map((_, idx) => (
                    <Cell key={idx} fill={chartColors[idx % chartColors.length]} />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(val) => formatCurrency(val, budget.currency)}
                  contentStyle={{
                    backgroundColor: isDark ? '#0b111d' : '#ffffff',
                    borderColor: isDark ? '#334155' : '#e2e8f0',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: isDark ? '#f1f5f9' : '#0f172a'
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Programmatic Validation & Adjustments */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800/80 dark:bg-[#101727]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {budget.validation.passed && !hasBudgetWarning ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <AlertCircle
                className={`h-4 w-4 ${
                  budget.validation.passed ? 'text-amber-500 dark:text-amber-400' : 'text-rose-600 dark:text-rose-400'
                }`}
              />
            )}
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Programmatic Budget Validation
            </h3>
          </div>

          {hasBudgetWarning && !editingBudget && onReviseBudget && (
            <button
              type="button"
              aria-expanded={editingBudget}
              disabled={revising || event.pipelineStatus === 'running'}
              onClick={() => setEditingBudget(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-45 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200 dark:hover:bg-amber-500/25"
            >
              <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Edit Budget</span>
            </button>
          )}
        </div>

        <div className="mt-3 space-y-2 text-xs">
          {budget.validation.errors.map((e, i) => (
            <p key={i} className="text-rose-700 dark:text-rose-300">
              • Error: {e}
            </p>
          ))}
          {budget.validation.warnings.map((w, i) => (
            <p key={i} className="text-amber-800 dark:text-amber-300">
              • Warning: {w}
            </p>
          ))}
          {budget.suggestedAdjustments.map((a, i) => (
            <p key={i} className="text-cyan-700 dark:text-cyan-300">
              • Suggested adjustment: {a}
            </p>
          ))}
          {budget.validation.passed &&
            budget.validation.warnings.length === 0 && (
              <p className="text-emerald-700 dark:text-emerald-300">
                All programmatic budget checks passed with adequate reserve and zero overspending.
              </p>
            )}
        </div>

        {/* Inline Budget Edit & Rerun Form */}
        {editingBudget && (
          <form
            onSubmit={handleRerunBudget}
            className="mt-4 space-y-3 rounded-xl border border-violet-200 bg-slate-50 p-4 dark:border-violet-500/30 dark:bg-[#0b111d]"
          >
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-200">
              Update total budget and rerun planning & validation
            </div>
            <div className="grid gap-3 sm:grid-cols-4">
              <div className="sm:col-span-2">
                <label
                  htmlFor="budget-edit-total"
                  className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                >
                  New Total Budget
                </label>
                <input
                  id="budget-edit-total"
                  type="number"
                  min={1}
                  aria-invalid={Boolean(budgetError)}
                  aria-describedby={budgetError ? 'budget-edit-error' : undefined}
                  value={draftBudget}
                  onChange={(e) => setDraftBudget(e.target.value)}
                  className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-violet-500 focus:outline-none dark:border-slate-700 dark:bg-[#101727] dark:text-slate-100"
                />
              </div>
              <div>
                <label
                  htmlFor="budget-edit-currency"
                  className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                >
                  Currency
                </label>
                <select
                  id="budget-edit-currency"
                  value={draftCurrency}
                  onChange={(e) => setDraftCurrency(e.target.value)}
                  className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-violet-500 focus:outline-none dark:border-slate-700 dark:bg-[#101727] dark:text-slate-100"
                >
                  {CURRENCIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-end gap-2">
                <button
                  type="submit"
                  disabled={revising || event.pipelineStatus === 'running'}
                  className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-violet-600 px-3 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${revising ? 'animate-spin' : ''}`} aria-hidden="true" />
                  <span>{revising ? 'Running...' : 'Rerun'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleCancelEdit}
                  className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#101727] dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
              </div>
            </div>
            {budgetError && (
              <p id="budget-edit-error" role="alert" className="text-xs text-rose-600 dark:text-rose-400">
                {budgetError}
              </p>
            )}
          </form>
        )}

        <div className="mt-3 flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-[#0b111d] dark:text-slate-400">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" />
          <span>{budget.disclaimer}</span>
        </div>
      </div>

      {/* Category Breakdown Table */}
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800/80 dark:bg-[#101727]">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-[#0d1422] dark:text-slate-400">
            <tr>
              <th className="px-4 py-3 font-semibold">Category</th>
              <th className="px-4 py-3 font-semibold">Estimated Amount</th>
              <th className="px-4 py-3 font-semibold">% of Total</th>
              <th className="px-4 py-3 font-semibold">Planning Rationale</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {budget.categories.map((cat) => (
              <tr key={cat.category} className="hover:bg-slate-50 dark:hover:bg-[#151e30]/60">
                <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-200">{cat.category}</td>
                <td className="px-4 py-3 font-mono text-slate-800 dark:text-slate-200">
                  {formatCurrency(cat.allocatedAmount, budget.currency)}
                </td>
                <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{cat.percentageOfTotal}%</td>
                <td className="px-4 py-3 text-slate-600 dark:text-slate-400">{cat.rationale}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
