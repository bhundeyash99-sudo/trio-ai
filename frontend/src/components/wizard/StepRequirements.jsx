import React, { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { formatTime12h } from '../../utils/formatters.js';
import {
  WIZARD_COMPACT_INPUT_CLASS,
  WIZARD_INPUT_CLASS,
  WIZARD_LABEL_CLASS,
  WIZARD_TEXTAREA_CLASS
} from './formClasses.js';

export function StepRequirements({ data, onChange }) {
  const [newFixed, setNewFixed] = useState({
    name: '',
    dayNumber: 1,
    startTime: '10:00',
    durationMinutes: 60
  });
  const [newKnown, setNewKnown] = useState({ activityName: '', durationMinutes: 45 });
  const [newRule, setNewRule] = useState({ beforeActivity: '', afterActivity: '' });
  const [newResource, setNewResource] = useState('');

  const handleOptionalNum = (field) => (e) => {
    const raw = e.target.value;
    onChange({ [field]: raw === '' ? '' : Number(raw) });
  };

  const addFixedActivity = () => {
    if (!newFixed.name.trim()) return;
    onChange({
      fixedActivities: [
        ...(data.fixedActivities || []),
        {
          id: `fixed-${Date.now()}`,
          ...newFixed,
          durationMinutes: Number(newFixed.durationMinutes) || 60,
          name: newFixed.name.trim()
        }
      ]
    });
    setNewFixed({ name: '', dayNumber: 1, startTime: '10:00', durationMinutes: 60 });
  };

  const addKnownDuration = () => {
    if (!newKnown.activityName.trim()) return;
    onChange({
      knownActivityDurations: [
        ...(data.knownActivityDurations || []),
        {
          activityName: newKnown.activityName.trim(),
          durationMinutes: Number(newKnown.durationMinutes) || 30
        }
      ]
    });
    setNewKnown({ activityName: '', durationMinutes: 45 });
  };

  const addSequentialRule = () => {
    if (!newRule.beforeActivity.trim() || !newRule.afterActivity.trim()) return;
    onChange({
      sequentialRules: [
        ...(data.sequentialRules || []),
        {
          beforeActivity: newRule.beforeActivity.trim(),
          afterActivity: newRule.afterActivity.trim()
        }
      ]
    });
    setNewRule({ beforeActivity: '', afterActivity: '' });
  };

  const addResource = () => {
    if (!newResource.trim()) return;
    onChange({
      availableResources: [...(data.availableResources || []), newResource.trim()]
    });
    setNewResource('');
  };

  return (
    <div className="space-y-7">
      <div>
        <h2 className="relative pl-3 text-lg font-semibold tracking-tight text-[#092D3B] before:absolute before:left-0 before:top-1.5 before:h-4 before:w-1 before:rounded-full before:bg-[#367889] dark:text-[#FFF1D6] dark:before:bg-[#F5D45E]">
          Additional Requirements
        </h2>
        <p className="mt-1 text-sm text-[#123F50] dark:text-[#FFF1D6]/75">
          Provide any known logistics, breaks, fixed-time sessions, or ordering rules for your{' '}
          <span className="font-medium text-[#092D3B] dark:text-[#F5D45E]">{data.eventType}</span>. Blank optional fields will be estimated automatically.
        </p>
      </div>

      {/* Arrival & Operational Buffers */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <label htmlFor="wizard-guest-arrival" className={WIZARD_LABEL_CLASS}>
            Guest Arrival Time <span className="text-slate-500">(Optional)</span>
          </label>
          <input
            id="wizard-guest-arrival"
            type="time"
            value={data.guestArrivalTime || ''}
            onChange={(e) => onChange({ guestArrivalTime: e.target.value })}
            className={WIZARD_INPUT_CLASS}
          />
        </div>
        <div>
          <label htmlFor="wizard-actual-start" className={WIZARD_LABEL_CLASS}>
            Actual Event Start Time <span className="text-slate-500">(Optional)</span>
          </label>
          <input
            id="wizard-actual-start"
            type="time"
            value={data.actualEventStartTime || ''}
            onChange={(e) => onChange({ actualEventStartTime: e.target.value })}
            className={WIZARD_INPUT_CLASS}
          />
        </div>
        <div>
          <label htmlFor="wizard-min-transition" className={WIZARD_LABEL_CLASS}>Min Transition Buffer (mins)</label>
          <input
            id="wizard-min-transition"
            type="number"
            min={0}
            max={120}
            value={data.minTransitionMinutes === '' ? '' : data.minTransitionMinutes}
            onChange={handleOptionalNum('minTransitionMinutes')}
            placeholder="e.g. 10"
            className={WIZARD_INPUT_CLASS}
          />
        </div>
        <div>
          <label htmlFor="wizard-setup-minutes" className={WIZARD_LABEL_CLASS}>Setup Time Before Event (mins)</label>
          <input
            id="wizard-setup-minutes"
            type="number"
            min={0}
            max={360}
            value={data.setupTimeMinutes === '' ? '' : data.setupTimeMinutes}
            onChange={handleOptionalNum('setupTimeMinutes')}
            placeholder="e.g. 30"
            className={WIZARD_INPUT_CLASS}
          />
        </div>
        <div>
          <label htmlFor="wizard-cleanup-minutes" className={WIZARD_LABEL_CLASS}>Cleanup Time After Event (mins)</label>
          <input
            id="wizard-cleanup-minutes"
            type="number"
            min={0}
            max={360}
            value={data.cleanupTimeMinutes === '' ? '' : data.cleanupTimeMinutes}
            onChange={handleOptionalNum('cleanupTimeMinutes')}
            placeholder="e.g. 30"
            className={WIZARD_INPUT_CLASS}
          />
        </div>
      </div>

      {/* Required Breaks */}
      <div className="rounded-xl border border-[#367889]/25 bg-[#FFFBF2] p-4 dark:border-[#367889]/40 dark:bg-[#092D3B]/65">
        <h3 className="text-sm font-semibold text-[#092D3B] dark:text-[#FFF1D6]">Required Breaks (minutes)</h3>
        <div className="mt-3 grid gap-3.5 sm:grid-cols-3">
          <div className="flex items-center justify-between gap-2 rounded-xl border border-[#367889]/25 bg-white px-3 py-2.5 shadow-2xs dark:border-[#367889]/40 dark:bg-[#123F50]">
            <label
              htmlFor="wizard-lunch-break"
              className="flex items-center gap-2 text-xs font-medium text-[#092D3B] dark:text-[#FFF1D6] cursor-pointer"
            >
              <input
                id="wizard-lunch-break"
                type="checkbox"
                checked={data.requireLunchBreak}
                onChange={(e) => onChange({ requireLunchBreak: e.target.checked })}
                className="h-4 w-4 rounded border-[#367889]/45 accent-[#092D3B] dark:border-[#367889]/60 dark:accent-[#F5D45E]"
              />
              Lunch Break
            </label>
            <input
              type="number"
              aria-label="Lunch break duration in minutes"
              min={15}
              max={180}
              disabled={!data.requireLunchBreak}
              value={data.lunchBreakMinutes === '' ? '' : data.lunchBreakMinutes}
              onChange={handleOptionalNum('lunchBreakMinutes')}
              placeholder="e.g. 45"
              className={`${WIZARD_COMPACT_INPUT_CLASS} !w-20`}
            />
          </div>

          <div className="flex items-center justify-between gap-2 rounded-xl border border-[#367889]/25 bg-white px-3 py-2.5 shadow-2xs dark:border-[#367889]/40 dark:bg-[#123F50]">
            <label
              htmlFor="wizard-dinner-break"
              className="flex items-center gap-2 text-xs font-medium text-[#092D3B] dark:text-[#FFF1D6] cursor-pointer"
            >
              <input
                id="wizard-dinner-break"
                type="checkbox"
                checked={data.requireDinnerBreak}
                onChange={(e) => onChange({ requireDinnerBreak: e.target.checked })}
                className="h-4 w-4 rounded border-[#367889]/45 accent-[#092D3B] dark:border-[#367889]/60 dark:accent-[#F5D45E]"
              />
              Dinner Break
            </label>
            <input
              type="number"
              aria-label="Dinner break duration in minutes"
              min={15}
              max={180}
              disabled={!data.requireDinnerBreak}
              value={data.dinnerBreakMinutes === '' ? '' : data.dinnerBreakMinutes}
              onChange={handleOptionalNum('dinnerBreakMinutes')}
              placeholder="e.g. 60"
              className={`${WIZARD_COMPACT_INPUT_CLASS} !w-20`}
            />
          </div>

          <div className="flex items-center justify-between gap-2 rounded-xl border border-[#367889]/25 bg-white px-3 py-2.5 shadow-2xs dark:border-[#367889]/40 dark:bg-[#123F50]">
            <label
              htmlFor="wizard-refreshment-breaks"
              className="flex items-center gap-2 text-xs font-medium text-[#092D3B] dark:text-[#FFF1D6] cursor-pointer"
            >
              <input
                id="wizard-refreshment-breaks"
                type="checkbox"
                checked={data.requireRefreshmentBreaks}
                onChange={(e) => onChange({ requireRefreshmentBreaks: e.target.checked })}
                className="h-4 w-4 rounded border-[#367889]/45 accent-[#092D3B] dark:border-[#367889]/60 dark:accent-[#F5D45E]"
              />
              Refreshments
            </label>
            <input
              type="number"
              aria-label="Refreshment break duration in minutes"
              min={10}
              max={60}
              disabled={!data.requireRefreshmentBreaks}
              value={data.refreshmentBreakMinutes === '' ? '' : data.refreshmentBreakMinutes}
              onChange={handleOptionalNum('refreshmentBreakMinutes')}
              placeholder="e.g. 15"
              className={`${WIZARD_COMPACT_INPUT_CLASS} !w-20`}
            />
          </div>
        </div>
      </div>

      {/* Fixed-Time Activities */}
      <div className="rounded-xl border border-[#367889]/25 bg-[#FFFBF2] p-4 dark:border-[#367889]/40 dark:bg-[#092D3B]/65">
        <h3 className="text-sm font-semibold text-[#092D3B] dark:text-[#FFF1D6]">Fixed-Time Activities</h3>
        <p className="mt-0.5 text-xs text-[#123F50] dark:text-[#FFF1D6]/75">
          Sessions locked to an exact time (e.g. Opening Keynote at 10:00 AM, Award Ceremony at 5:00 PM).
        </p>

        <div className="mt-3 grid gap-2.5 sm:grid-cols-6">
          <input
            type="text"
            value={newFixed.name}
            onChange={(e) => setNewFixed((f) => ({ ...f, name: e.target.value }))}
            placeholder="e.g. Opening Keynote"
            className={`${WIZARD_COMPACT_INPUT_CLASS} sm:col-span-2`}
          />
          <select
            value={newFixed.dayNumber}
            onChange={(e) => setNewFixed((f) => ({ ...f, dayNumber: Number(e.target.value) }))}
            className={WIZARD_COMPACT_INPUT_CLASS}
          >
            {Array.from({ length: Math.max(1, Number(data.durationDays) || 1) }, (_, i) => i + 1).map(
              (d) => (
                <option key={d} value={d}>
                  Day {d}
                </option>
              )
            )}
          </select>
          <input
            type="time"
            value={newFixed.startTime}
            onChange={(e) => setNewFixed((f) => ({ ...f, startTime: e.target.value }))}
            className={WIZARD_COMPACT_INPUT_CLASS}
          />
          <div className="flex gap-2 sm:col-span-2">
            <input
              type="number"
              min={5}
              max={720}
              value={newFixed.durationMinutes === '' ? '' : newFixed.durationMinutes}
              onChange={(e) =>
                setNewFixed((f) => ({
                  ...f,
                  durationMinutes: e.target.value === '' ? '' : Number(e.target.value)
                }))
              }
              placeholder="e.g. 60 min"
              className={WIZARD_COMPACT_INPUT_CLASS}
              title="Duration in minutes"
            />
            <button
              type="button"
              onClick={addFixedActivity}
              className="inline-flex h-9 shrink-0 items-center justify-center rounded-xl bg-[#123F50] px-3.5 text-xs font-medium text-white shadow-xs transition hover:bg-[#092D3B] dark:border dark:border-[#F5D45E]/45 dark:bg-[#123F50] dark:text-white dark:hover:bg-[#367889]"
              aria-label="Add fixed activity"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
        </div>

        {(data.fixedActivities || []).length > 0 && (
          <div className="mt-3 space-y-2">
            {data.fixedActivities.map((fa, idx) => (
              <div
                key={fa.id || idx}
                className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs shadow-2xs dark:border-zinc-800 dark:bg-zinc-900"
              >
                <div>
                  <span className="font-medium text-slate-900 dark:text-slate-100">{fa.name}</span>{' '}
                  <span className="text-slate-600 dark:text-slate-400">
                    — Day {fa.dayNumber} at {formatTime12h(fa.startTime)} ({fa.durationMinutes} min)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onChange({
                      fixedActivities: data.fixedActivities.filter((_, i) => i !== idx)
                    })
                  }
                  className="text-slate-400 hover:text-rose-500 dark:hover:text-rose-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Known Durations & Sequential Order */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-[#367889]/25 bg-[#FFFBF2] p-4 dark:border-[#367889]/40 dark:bg-[#092D3B]/65">
          <h3 className="text-sm font-semibold text-[#092D3B] dark:text-[#FFF1D6]">Known Activity Durations</h3>
          <div className="mt-2.5 grid gap-2 sm:grid-cols-[1fr_92px_auto]">
            <input
              type="text"
              value={newKnown.activityName}
              onChange={(e) => setNewKnown((k) => ({ ...k, activityName: e.target.value }))}
              placeholder="e.g. Registration"
              className={WIZARD_COMPACT_INPUT_CLASS}
            />
            <input
              type="number"
              min={5}
              max={720}
              value={newKnown.durationMinutes === '' ? '' : newKnown.durationMinutes}
              onChange={(e) =>
                setNewKnown((k) => ({
                  ...k,
                  durationMinutes: e.target.value === '' ? '' : Number(e.target.value)
                }))
              }
              placeholder="e.g. 45"
              className={WIZARD_COMPACT_INPUT_CLASS}
            />
            <button
              type="button"
              onClick={addKnownDuration}
              className="h-9 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              Add
            </button>
          </div>
          {(data.knownActivityDurations || []).length > 0 && (
            <div className="mt-2.5 flex flex-wrap gap-2">
              {data.knownActivityDurations.map((kd, i) => (
                <span
                  key={i}
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-800 shadow-2xs dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                >
                  {kd.activityName}: {kd.durationMinutes}m
                  <button
                    type="button"
                    onClick={() =>
                      onChange({
                        knownActivityDurations: data.knownActivityDurations.filter((_, idx) => idx !== i)
                      })
                    }
                    className="text-slate-400 hover:text-rose-500 dark:hover:text-rose-400"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-[#367889]/25 bg-[#FFFBF2] p-4 dark:border-[#367889]/40 dark:bg-[#092D3B]/65">
          <h3 className="text-sm font-semibold text-[#092D3B] dark:text-[#FFF1D6]">Required Activity Sequence</h3>
          <div className="mt-2.5 grid gap-2 sm:grid-cols-[1fr_auto_1fr_auto]">
            <input
              type="text"
              value={newRule.beforeActivity}
              onChange={(e) => setNewRule((r) => ({ ...r, beforeActivity: e.target.value }))}
              placeholder="e.g. Registration"
              className={WIZARD_COMPACT_INPUT_CLASS}
            />
            <span className="hidden self-center text-xs text-slate-500 sm:inline">→</span>
            <input
              type="text"
              value={newRule.afterActivity}
              onChange={(e) => setNewRule((r) => ({ ...r, afterActivity: e.target.value }))}
              placeholder="e.g. Keynote"
              className={WIZARD_COMPACT_INPUT_CLASS}
            />
            <button
              type="button"
              onClick={addSequentialRule}
              className="h-9 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              Add
            </button>
          </div>
          {(data.sequentialRules || []).length > 0 && (
            <div className="mt-2.5 flex flex-wrap gap-2">
              {data.sequentialRules.map((sr, i) => (
                <span
                  key={i}
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-800 shadow-2xs dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                >
                  {sr.beforeActivity} → {sr.afterActivity}
                  <button
                    type="button"
                    onClick={() =>
                      onChange({
                        sequentialRules: data.sequentialRules.filter((_, idx) => idx !== i)
                      })
                    }
                    className="text-slate-400 hover:text-rose-500 dark:hover:text-rose-400"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Parallel Sessions & Resources */}
      <div className="rounded-xl border border-[#367889]/25 bg-[#FFFBF2] p-4 space-y-4 dark:border-[#367889]/40 dark:bg-[#092D3B]/65">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="flex items-center gap-2.5 text-sm text-[#092D3B] dark:text-[#FFF1D6] cursor-pointer">
            <input
              type="checkbox"
              checked={data.allowParallelSessions}
              onChange={(e) => onChange({ allowParallelSessions: e.target.checked })}
              className="h-4 w-4 rounded border-[#367889]/45 accent-[#092D3B] dark:border-[#367889]/60 dark:accent-[#F5D45E]"
            />
            Allow activities to run simultaneously (parallel tracks)
          </label>
          {data.allowParallelSessions && (
            <div className="flex items-center gap-2 text-xs text-slate-700 dark:text-zinc-300">
              <span>Separate parallel tracks:</span>
              <input
                type="number"
                min={2}
                max={20}
                value={
                  data.availableParallelTracks === ''
                    ? ''
                    : Math.max(2, Number(data.availableParallelTracks) || 2)
                }
                onChange={(e) =>
                  onChange({
                    availableParallelTracks:
                      e.target.value === '' ? '' : Number(e.target.value)
                  })
                }
                placeholder="e.g. 2"
                className={`${WIZARD_COMPACT_INPUT_CLASS} !w-20`}
              />
            </div>
          )}
        </div>

        <div>
          <label htmlFor="wizard-new-resource" className={WIZARD_LABEL_CLASS}>
            Available Venue Rooms / Key Resources
          </label>
          <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
            <input
              id="wizard-new-resource"
              type="text"
              value={newResource}
              onChange={(e) => setNewResource(e.target.value)}
              placeholder="e.g. Main Auditorium, Breakout Room A, Stage Sound System"
              className={WIZARD_COMPACT_INPUT_CLASS}
            />
            <button
              type="button"
              onClick={addResource}
              className="h-9 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              Add Resource
            </button>
          </div>
          {(data.availableResources || []).length > 0 && (
            <div className="mt-2.5 flex flex-wrap gap-2">
              {data.availableResources.map((r, i) => (
                <span
                  key={i}
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-800 shadow-2xs dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                >
                  {r}
                  <button
                    type="button"
                    aria-label={`Remove resource ${r}`}
                    onClick={() =>
                      onChange({
                        availableResources: data.availableResources.filter((_, idx) => idx !== i)
                      })
                    }
                    className="text-slate-400 hover:text-rose-500 dark:hover:text-rose-400"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Venue Restrictions & Free-Text Instructions */}
      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor="wizard-venue-restrictions" className={WIZARD_LABEL_CLASS}>
            Venue Restrictions & Location Notes <span className="text-slate-500">(Optional)</span>
          </label>
          <textarea
            id="wizard-venue-restrictions"
            rows={4}
            value={data.venueRestrictions}
            onChange={(e) => onChange({ venueRestrictions: e.target.value })}
            placeholder="e.g. Pune, Maharashtra — Sound curfew at 9:30 PM, no outside catering permitted, single main stage."
            className={WIZARD_TEXTAREA_CLASS}
          />
        </div>
        <div>
          <label htmlFor="wizard-special-requirements" className={WIZARD_LABEL_CLASS}>
            Event Description & Special Requirements <span className="text-slate-500">(Optional)</span>
          </label>
          <textarea
            id="wizard-special-requirements"
            rows={4}
            value={data.specialRequirements}
            onChange={(e) => onChange({ specialRequirements: e.target.value })}
            placeholder="e.g. A one-day technology conference for students and professionals; vegetarian meals for 40% guests and live streaming setup."
            className={WIZARD_TEXTAREA_CLASS}
          />
        </div>
      </div>
    </div>
  );
}
