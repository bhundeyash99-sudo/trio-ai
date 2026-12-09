import React from 'react';
import { getEventTheme } from '../../utils/eventTheme.js';
import { useThemeMode } from '../../context/ThemeModeContext.jsx';
import { WIZARD_INPUT_CLASS, WIZARD_LABEL_CLASS } from './formClasses.js';
import { CURRENCIES, EVENT_TYPES } from '../../utils/constants.js';

export { CURRENCIES, EVENT_TYPES };

export function StepBasicInfo({ data, onChange, errors }) {
  const { isDark } = useThemeMode();
  const theme = getEventTheme(data.eventType, data.eventName, isDark);

  const handleNumberChange = (field) => (e) => {
    const raw = e.target.value;
    onChange({ [field]: raw === '' ? '' : Number(raw) });
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Basic Information</h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Define the core parameters of your event so TRIO can size logistics, schedules, and budgets accurately.
        </p>
      </div>

      {/* Dynamic Event Theme Illustration Banner */}
      <div
        key={theme.key}
        className="animate-theme-switch flex flex-wrap items-center justify-between gap-4 rounded-xl border px-4 py-3.5 transition-colors"
        style={{
          background: theme.headerGradient,
          borderColor: theme.softBorder
        }}
      >
        <div className="flex items-center gap-3">
          <div
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border text-xl"
            style={{
              backgroundColor: theme.softBg,
              borderColor: theme.softBorder
            }}
          >
            <span aria-hidden="true">{theme.primaryEmoji}</span>
          </div>
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Active Event Theme
            </div>
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {theme.label}
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-400">{theme.tagline}</div>
          </div>
        </div>

        <div
          className="flex items-center gap-2 rounded-full border bg-white/90 px-3.5 py-1.5 text-base dark:bg-[#0b111d]/90"
          style={{ borderColor: theme.softBorder }}
          aria-label={`${theme.label} decorative icons`}
        >
          {theme.emojis.map((emoji, idx) => (
            <span key={idx} className="leading-none">
              {emoji}
            </span>
          ))}
        </div>
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor="wizard-event-name" className={WIZARD_LABEL_CLASS}>
            Event Name <span className="text-rose-600">*</span>
          </label>
          <input
            id="wizard-event-name"
            type="text"
            value={data.eventName}
            onChange={(e) => onChange({ eventName: e.target.value })}
            placeholder="e.g. Annual Tech Summit"
            aria-invalid={Boolean(errors.eventName)}
            aria-describedby={errors.eventName ? 'wizard-event-name-error' : undefined}
            className={WIZARD_INPUT_CLASS}
          />
          {errors.eventName && (
            <p id="wizard-event-name-error" role="alert" className="mt-1.5 text-xs text-rose-700 dark:text-rose-400">
              {errors.eventName}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="wizard-event-type" className={WIZARD_LABEL_CLASS}>
            Event Category <span className="text-rose-600">*</span>
          </label>
          <select
            id="wizard-event-type"
            value={data.eventType}
            onChange={(e) => onChange({ eventType: e.target.value })}
            className={WIZARD_INPUT_CLASS}
          >
            {EVENT_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="wizard-start-date" className={WIZARD_LABEL_CLASS}>
            Start Date <span className="text-rose-600">*</span>
          </label>
          <input
            id="wizard-start-date"
            type="date"
            value={data.startDate}
            onChange={(e) => onChange({ startDate: e.target.value })}
            aria-invalid={Boolean(errors.startDate)}
            aria-describedby={errors.startDate ? 'wizard-start-date-error' : undefined}
            className={WIZARD_INPUT_CLASS}
          />
          {errors.startDate && (
            <p id="wizard-start-date-error" role="alert" className="mt-1.5 text-xs text-rose-700 dark:text-rose-400">
              {errors.startDate}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="wizard-guest-count" className={WIZARD_LABEL_CLASS}>
            Number of Guests <span className="text-rose-600">*</span>
          </label>
          <input
            id="wizard-guest-count"
            type="number"
            min={1}
            max={1000000}
            value={data.guestCount === '' ? '' : data.guestCount}
            onChange={handleNumberChange('guestCount')}
            placeholder="e.g. 150"
            aria-invalid={Boolean(errors.guestCount)}
            aria-describedby={errors.guestCount ? 'wizard-guest-count-error' : undefined}
            className={WIZARD_INPUT_CLASS}
          />
          {errors.guestCount && (
            <p id="wizard-guest-count-error" role="alert" className="mt-1.5 text-xs text-rose-700 dark:text-rose-400">
              {errors.guestCount}
            </p>
          )}
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div className="col-span-2">
            <label htmlFor="wizard-total-budget" className={WIZARD_LABEL_CLASS}>
              Estimated Budget <span className="text-rose-600">*</span>
            </label>
            <input
              id="wizard-total-budget"
              type="number"
              min={1}
              value={data.totalBudget === '' ? '' : data.totalBudget}
              onChange={handleNumberChange('totalBudget')}
              placeholder="e.g. 50000"
              aria-invalid={Boolean(errors.totalBudget)}
              aria-describedby={errors.totalBudget ? 'wizard-total-budget-error' : undefined}
              className={WIZARD_INPUT_CLASS}
            />
            {errors.totalBudget && (
              <p id="wizard-total-budget-error" role="alert" className="mt-1.5 text-xs text-rose-700 dark:text-rose-400">
                {errors.totalBudget}
              </p>
            )}
          </div>
          <div>
            <label htmlFor="wizard-currency" className={WIZARD_LABEL_CLASS}>Currency</label>
            <select
              id="wizard-currency"
              value={data.currency}
              onChange={(e) => onChange({ currency: e.target.value })}
              className={WIZARD_INPUT_CLASS}
            >
              {CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>
    </div>
  );
}
