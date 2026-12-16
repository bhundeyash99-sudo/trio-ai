import React from 'react';
import { CalendarDays, Info } from 'lucide-react';
import { computeConsecutiveDates } from '../../utils/dateHelpers.js';
import { formatDateDisplay } from '../../utils/formatters.js';
import { WIZARD_COMPACT_INPUT_CLASS } from './formClasses.js';

const PRESETS = [
  { days: 1, title: 'One Day', subtitle: 'Single-day program' },
  { days: 2, title: 'Two Days', subtitle: 'Consecutive 2-day run' },
  { days: 3, title: 'Three Days', subtitle: 'Multi-day event' }
];

export function StepDuration({ data, onChange, errors }) {
  const isPreset = [1, 2, 3].includes(data.durationDays);
  const dates = computeConsecutiveDates(data.startDate, data.durationDays);

  return (
    <div className="space-y-7">
      <div>
        <h2 className="relative pl-3 text-lg font-semibold tracking-tight text-slate-900 before:absolute before:left-0 before:top-1.5 before:h-4 before:w-1 before:rounded-full before:bg-indigo-600 dark:text-zinc-50 dark:before:bg-indigo-500">
          Event Duration
        </h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">
          Choose how many consecutive days your event runs. TRIO automatically maps exact calendar dates from your start date.
        </p>
      </div>

      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        {PRESETS.map((preset) => {
          const active = data.durationDays === preset.days;
          return (
            <button
              key={preset.days}
              type="button"
              aria-pressed={active}
              onClick={() => onChange({ durationDays: preset.days })}
              className={`rounded-xl border p-4 text-left transition ${
                active
                  ? 'border-indigo-500 bg-indigo-50/70 text-slate-900 shadow-2xs dark:border-indigo-500 dark:bg-indigo-500/15 dark:text-zinc-100'
                  : 'border-slate-200 bg-slate-50/60 text-slate-700 hover:border-slate-300 hover:bg-white dark:border-zinc-800 dark:bg-zinc-950/60 dark:text-zinc-300 dark:hover:border-zinc-700'
              }`}
            >
              <div className="text-sm font-semibold">{preset.title}</div>
              <div className="mt-1 text-xs text-slate-500 dark:text-zinc-400">{preset.subtitle}</div>
            </button>
          );
        })}

        <div
          className={`rounded-xl border p-4 transition ${
            !isPreset
              ? 'border-indigo-500 bg-indigo-50/70 shadow-2xs dark:border-indigo-500 dark:bg-indigo-500/15'
              : 'border-slate-200 bg-slate-50/60 hover:border-slate-300 hover:bg-white dark:border-zinc-800 dark:bg-zinc-950/60 dark:hover:border-zinc-700'
          }`}
        >
          <label htmlFor="wizard-custom-days" className="block text-sm font-semibold text-slate-900 dark:text-zinc-200">Custom Days</label>
          <div className="mt-2 flex items-center gap-2">
            <input
              id="wizard-custom-days"
              type="number"
              min={1}
              max={14}
              aria-invalid={Boolean(errors.durationDays)}
              aria-describedby={errors.durationDays ? 'wizard-duration-error' : undefined}
              value={data.durationDays === '' ? '' : data.durationDays}
              onChange={(e) => {
                const raw = e.target.value;
                if (raw === '') {
                  onChange({ durationDays: '' });
                } else {
                  onChange({
                    durationDays: Math.max(1, Math.min(14, Number(raw) || 1))
                  });
                }
              }}
              placeholder="e.g. 4"
              className={`${WIZARD_COMPACT_INPUT_CLASS} !w-20`}
            />
            <span className="text-xs text-slate-500 dark:text-zinc-400">days (1–14)</span>
          </div>
        </div>
      </div>

      {errors.durationDays && (
        <p id="wizard-duration-error" role="alert" className="text-xs text-rose-600 dark:text-rose-400">{errors.durationDays}</p>
      )}

      {/* Consecutive Dates Preview */}
      <div className="rounded-xl border border-slate-200/90 bg-slate-50/60 p-4 dark:border-zinc-800 dark:bg-zinc-950/60">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-zinc-200">
          <CalendarDays className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
          <span>Consecutive Event Dates ({dates.length} day{dates.length > 1 ? 's' : ''})</span>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          {dates.map((dateStr, idx) => (
            <div
              key={dateStr}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-2xs dark:border-zinc-800 dark:bg-zinc-900"
            >
              <span className="font-semibold text-indigo-600 dark:text-indigo-400">Day {idx + 1}:</span>{' '}
              <span className="text-slate-700 dark:text-zinc-200">{formatDateDisplay(dateStr)}</span>
            </div>
          ))}
        </div>

        <div className="mt-3 flex items-start gap-2 text-xs text-slate-500 dark:text-zinc-400">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" />
          <span>
            Multi-day events strictly use consecutive dates from the start date. TRIO will never silently expand or skip dates.
          </span>
        </div>
      </div>
    </div>
  );
}
