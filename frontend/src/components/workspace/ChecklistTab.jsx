import React, { useState } from 'react';
import { CheckSquare, Edit2, Plus, Square, Trash2, Check, X } from 'lucide-react';
import { StatusBadge } from '../common/StatusBadge.jsx';
import { TASK_CATEGORIES, TASK_PRIORITIES } from '../../utils/constants.js';

const CATEGORIES = ['All', ...TASK_CATEGORIES];

export function ChecklistTab({ checklist = [], onChecklistAction }) {
  const [filter, setFilter] = useState('All');
  const [newTask, setNewTask] = useState({
    taskName: '',
    category: 'Before the event',
    priority: 'Medium',
    assignedResponsibility: 'Event Coordinator',
    deadlineLabel: '3 days before event'
  });
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState({});

  const completedCount = checklist.filter((t) => t.completed).length;
  const pct = checklist.length > 0 ? Math.round((completedCount / checklist.length) * 100) : 0;

  const visibleTasks =
    filter === 'All' ? checklist : checklist.filter((t) => t.category === filter);

  const handleAdd = async (e) => {
    e.preventDefault();
    if (!newTask.taskName.trim()) return;
    await onChecklistAction({ action: 'add', ...newTask });
    setNewTask({
      taskName: '',
      category: 'Before the event',
      priority: 'Medium',
      assignedResponsibility: 'Event Coordinator',
      deadlineLabel: '3 days before event'
    });
  };

  const startEdit = (task) => {
    setEditingId(task.id);
    setEditForm({
      taskName: task.taskName,
      priority: task.priority,
      assignedResponsibility: task.assignedResponsibility,
      deadlineLabel: task.deadlineLabel
    });
  };

  const saveEdit = async (taskId) => {
    await onChecklistAction({ action: 'update', taskId, ...editForm });
    setEditingId(null);
  };

  return (
    <div className="space-y-6">
      {/* Progress Card */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800/80 dark:bg-[#101727]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Preparation Progress</h3>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
              {completedCount} of {checklist.length} actionable tasks completed
            </p>
          </div>
          <span className="font-mono text-sm font-semibold text-cyan-700 dark:text-cyan-300">{pct}%</span>
        </div>
        <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
          <div
            className="h-full rounded-full bg-gradient-to-r from-violet-500 to-cyan-400 transition-all duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      {/* Add Task Form */}
      <form
        onSubmit={handleAdd}
        className="grid gap-2.5 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800/80 dark:bg-[#101727] sm:grid-cols-6"
      >
        <input
          type="text"
          aria-label="New task name"
          value={newTask.taskName}
          onChange={(e) => setNewTask((t) => ({ ...t, taskName: e.target.value }))}
          placeholder="Add a preparation or execution task..."
          className="h-9 rounded-lg border border-slate-300 bg-slate-50 px-3 text-xs text-slate-900 placeholder-slate-400 focus:border-violet-500 focus:outline-none dark:border-slate-700 dark:bg-[#0b111d] dark:text-slate-100 dark:placeholder-slate-500 sm:col-span-2"
        />
        <select
          aria-label="Task timing category"
          value={newTask.category}
          onChange={(e) => setNewTask((t) => ({ ...t, category: e.target.value }))}
          className="h-9 rounded-lg border border-slate-300 bg-slate-50 px-2.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#0b111d] dark:text-slate-100"
        >
          {TASK_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select
          aria-label="Task priority"
          value={newTask.priority}
          onChange={(e) => setNewTask((t) => ({ ...t, priority: e.target.value }))}
          className="h-9 rounded-lg border border-slate-300 bg-slate-50 px-2.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#0b111d] dark:text-slate-100"
        >
          {TASK_PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
        <input
          type="text"
          aria-label="Task assigned responsibility"
          value={newTask.assignedResponsibility}
          onChange={(e) =>
            setNewTask((t) => ({ ...t, assignedResponsibility: e.target.value }))
          }
          placeholder="Owner"
          className="h-9 rounded-lg border border-slate-300 bg-slate-50 px-3 text-xs text-slate-900 placeholder-slate-400 dark:border-slate-700 dark:bg-[#0b111d] dark:text-slate-100 dark:placeholder-slate-500"
        />
        <button
          type="submit"
          className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-violet-600 px-3 text-xs font-semibold text-white hover:bg-violet-500"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add Task
        </button>
      </form>

      {/* Filter Tabs */}
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter tasks by stage">
        {CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            aria-pressed={filter === cat}
            onClick={() => setFilter(cat)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
              filter === cat
                ? 'border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-500/40 dark:bg-violet-500/15 dark:text-violet-200'
                : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-800 dark:bg-[#101727] dark:text-slate-400 dark:hover:border-slate-700'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Checklist Rows */}
      <div className="space-y-2.5">
        {visibleTasks.map((task) => {
          const isEditing = editingId === task.id;
          return (
            <div
              key={task.id}
              className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800/80 dark:bg-[#101727] sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex flex-1 items-start gap-3">
                <button
                  type="button"
                  onClick={() => onChecklistAction({ action: 'toggle', taskId: task.id })}
                  className="mt-0.5 text-violet-600 hover:text-violet-500 dark:text-violet-400 dark:hover:text-violet-300"
                  aria-pressed={Boolean(task.completed)}
                  aria-label={`Mark ${task.taskName} as ${task.completed ? 'incomplete' : 'complete'}`}
                >
                  {task.completed ? (
                    <CheckSquare className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <Square className="h-4 w-4 text-slate-400 dark:text-slate-500" />
                  )}
                </button>

                {isEditing ? (
                  <div className="grid flex-1 gap-2 sm:grid-cols-3">
                    <input
                      type="text"
                      aria-label="Edit task name"
                      value={editForm.taskName}
                      onChange={(e) =>
                        setEditForm((f) => ({ ...f, taskName: e.target.value }))
                      }
                      className="h-8 rounded border border-slate-300 bg-slate-50 px-2.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#0b111d] dark:text-slate-100"
                    />
                    <select
                      aria-label="Edit task priority"
                      value={editForm.priority}
                      onChange={(e) =>
                        setEditForm((f) => ({ ...f, priority: e.target.value }))
                      }
                      className="h-8 rounded border border-slate-300 bg-slate-50 px-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#0b111d] dark:text-slate-100"
                    >
                      {TASK_PRIORITIES.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      aria-label="Edit assigned responsibility"
                      value={editForm.assignedResponsibility}
                      onChange={(e) =>
                        setEditForm((f) => ({
                          ...f,
                          assignedResponsibility: e.target.value
                        }))
                      }
                      className="h-8 rounded border border-slate-300 bg-slate-50 px-2.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#0b111d] dark:text-slate-100"
                    />
                  </div>
                ) : (
                  <div>
                    <div
                      className={`text-sm font-medium ${
                        task.completed ? 'text-slate-400 line-through dark:text-slate-500' : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {task.taskName}
                    </div>
                    {task.description && (
                      <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">{task.description}</p>
                    )}
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                      <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-slate-700 dark:border-slate-700/80 dark:bg-[#0b111d] dark:text-slate-300">
                        {task.category}
                      </span>
                      <span>Owner: {task.assignedResponsibility}</span>
                      <span>·</span>
                      <span>Due: {task.deadlineLabel}</span>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 self-end sm:self-center">
                <StatusBadge status={task.priority} />
                {isEditing ? (
                  <>
                    <button
                      type="button"
                      onClick={() => saveEdit(task.id)}
                      aria-label={`Save changes to ${task.taskName}`}
                      className="rounded p-1.5 text-emerald-600 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-500/15"
                    >
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      aria-label={`Cancel editing ${task.taskName}`}
                      className="rounded p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => startEdit(task)}
                      aria-label={`Edit ${task.taskName}`}
                      className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                      title="Edit task"
                    >
                      <Edit2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onChecklistAction({ action: 'delete', taskId: task.id })}
                      aria-label={`Delete ${task.taskName}`}
                      className="rounded p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:text-slate-500 dark:hover:bg-rose-500/15 dark:hover:text-rose-400"
                      title="Delete task"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
