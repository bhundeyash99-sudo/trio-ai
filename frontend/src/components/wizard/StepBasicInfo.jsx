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
    <div className="space-y-8">
      {/* Dynamic Event Theme Illustration Banner */}
      <div
        key={theme.key}
        className="trio-create-theme-banner animate-theme-switch flex flex-wrap items-center justify-between gap-5 rounded-xl border border-[#367889]/35 bg-[#FFF1D6] px-6 py-5 transition-colors dark:border-[#367889]/45 dark:bg-[#092D3B] sm:px-7 sm:py-6"
      >
        <div className="flex items-center gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[#367889]/35 bg-white/90 text-2xl shadow-2xs dark:border-[#F5D45E]/35 dark:bg-[#092D3B] sm:h-14 sm:w-14">
            <span aria-hidden="true">{theme.primaryEmoji}</span>
          </div>
          <div className="space-y-0.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#367889] dark:text-[#F5D45E]">
              Active Event Theme
            </div>
            <div className="text-base font-semibold text-[#092D3B] dark:text-[#FFF1D6]">
              {theme.label}
            </div>
            <div className="text-xs text-[#123F50] dark:text-[#FFF1D6]/75">{theme.tagline}</div>
          </div>
        </div>

        <div
          className="flex items-center gap-2.5 rounded-full border border-[#367889]/25 bg-white/90 px-4 py-2 text-lg shadow-2xs dark:border-[#367889]/45 dark:bg-[#092D3B]/90"
          aria-label={`${theme.label} decorative icons`}
        >
          {theme.emojis.map((emoji, idx) => (
            <span key={idx} className="leading-none">
              {emoji}
            </span>
          ))}
        </div>
      </div>

      <div>
        <h2 className="relative pl-3 text-lg font-semibold tracking-tight text-[#092D3B] before:absolute before:left-0 before:top-1.5 before:h-4 before:w-1 before:rounded-full before:bg-[#367889] dark:text-[#FFF1D6] dark:before:bg-[#F5D45E]">
          Basic Information
        </h2>
        <p className="mt-1.5 text-sm text-[#123F50] dark:text-[#FFF1D6]/75">
          Define the core parameters of your event so TRIO can size logistics, schedules, and budgets accurately.
        </p>
      </div>

      <div className="grid gap-6 sm:grid-cols-2">
        <div>
          <label htmlFor="wizard-event-name" className={WIZARD_LABEL_CLASS}>
            Event Name <span className="text-rose-500">*</span>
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
            Event Category <span className="text-rose-500">*</span>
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
            Start Date <span className="text-rose-500">*</span>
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
            Number of Guests <span className="text-rose-500">*</span>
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

        <div>
          <label htmlFor="wizard-total-budget" className={WIZARD_LABEL_CLASS}>
            Estimated Budget <span className="text-rose-500">*</span>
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
      </div>
    </div>
  );
}
