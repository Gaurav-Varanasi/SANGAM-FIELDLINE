import { FormEvent, useState } from 'react';
import { Check, Plus, Trash2 } from 'lucide-react';
import { Dealer, FollowUp, FollowUpFormInput, FollowUpPriority } from '../types';
import {
  formatShortDate,
  isFollowUpOverdue,
  validateFollowUpInput,
} from '../utils/visitLogic';

type FollowUpFilter = 'open' | 'overdue' | 'completed' | 'all';

interface FollowUpsViewProps {
  todayIso: string;
  followUps: FollowUp[];
  dealers: Dealer[];
  dealersById: Map<string, Dealer>;
  onToggleFollowUp: (id: string) => void;
  onAddFollowUp: (input: FollowUpFormInput) => void;
  onDeleteFollowUp: (id: string) => void;
}

export function FollowUpsView({
  todayIso,
  followUps,
  dealers,
  dealersById,
  onToggleFollowUp,
  onAddFollowUp,
  onDeleteFollowUp,
}: FollowUpsViewProps) {
  const [filter, setFilter] = useState<FollowUpFilter>('open');
  const [showAddForm, setShowAddForm] = useState(false);
  const [dealerId, setDealerId] = useState('');
  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState(todayIso);
  const [priority, setPriority] = useState<FollowUpPriority>('Normal');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const openCount = followUps.filter((f) => !f.completed).length;
  const overdueCount = followUps.filter((f) => isFollowUpOverdue(f, todayIso)).length;
  const completedCount = followUps.filter((f) => f.completed).length;

  const filtered = followUps
    .filter((f) => {
      if (filter === 'open') return !f.completed;
      if (filter === 'overdue') return isFollowUpOverdue(f, todayIso);
      if (filter === 'completed') return f.completed;
      return true;
    })
    .sort((a, b) => {
      if (a.completed !== b.completed) return a.completed ? 1 : -1;
      return a.dueDate.localeCompare(b.dueDate);
    });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const input: FollowUpFormInput = { dealerId, title, dueDate, priority };
    const nextErrors = validateFollowUpInput(input);
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }
    onAddFollowUp(input);
    setDealerId('');
    setTitle('');
    setDueDate(todayIso);
    setPriority('Normal');
    setErrors({});
    setShowAddForm(false);
  };

  const tabs: Array<{ id: FollowUpFilter; label: string; count: number }> = [
    { id: 'open', label: 'Open', count: openCount },
    { id: 'overdue', label: 'Overdue', count: overdueCount },
    { id: 'completed', label: 'Completed', count: completedCount },
    { id: 'all', label: 'All', count: followUps.length },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Follow-ups
          </h1>
          <p className="mt-1 text-sm text-slate-500 tabular-nums">
            {openCount} open commitments
            {overdueCount > 0 ? ` · ${overdueCount} overdue` : ''}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowAddForm((prev) => !prev)}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 hover:border-slate-400 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{showAddForm ? 'Close Form' : 'New Follow-up'}</span>
        </button>
      </div>

      {showAddForm && (
        <form
          onSubmit={handleSubmit}
          noValidate
          className="p-5 border border-slate-200 rounded-xl bg-slate-50/50 space-y-4"
        >
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            <div className="md:col-span-5">
              <label
                htmlFor="fu-title"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Action Item
              </label>
              <input
                id="fu-title"
                type="text"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (errors.title) setErrors((prev) => ({ ...prev, title: '' }));
                }}
                placeholder="e.g., Send Q1 volume rebate quote"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
              />
              {errors.title && (
                <p className="mt-1 text-xs text-red-600">{errors.title}</p>
              )}
            </div>

            <div className="md:col-span-3">
              <label
                htmlFor="fu-dealer"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Dealer
              </label>
              <select
                id="fu-dealer"
                value={dealerId}
                onChange={(e) => {
                  setDealerId(e.target.value);
                  if (errors.dealerId) setErrors((prev) => ({ ...prev, dealerId: '' }));
                }}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
              >
                <option value="">Select dealer...</option>
                {dealers.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
              {errors.dealerId && (
                <p className="mt-1 text-xs text-red-600">{errors.dealerId}</p>
              )}
            </div>

            <div className="md:col-span-2">
              <label
                htmlFor="fu-due"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Due Date
              </label>
              <input
                id="fu-due"
                type="date"
                value={dueDate}
                onChange={(e) => {
                  setDueDate(e.target.value);
                  if (errors.dueDate) setErrors((prev) => ({ ...prev, dueDate: '' }));
                }}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
              />
              {errors.dueDate && (
                <p className="mt-1 text-xs text-red-600">{errors.dueDate}</p>
              )}
            </div>

            <div className="md:col-span-2">
              <label
                htmlFor="fu-priority"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Priority
              </label>
              <select
                id="fu-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as FollowUpPriority)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
              >
                <option value="Normal">Normal</option>
                <option value="High">High</option>
              </select>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setShowAddForm(false);
                setErrors({});
              }}
              className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors"
            >
              Save Follow-up
            </button>
          </div>
        </form>
      )}

      <div className="pb-4 border-b border-slate-200">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
          {tabs.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap tabular-nums ${
                  active
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label} ({tab.count})
              </button>
            );
          })}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="py-16 text-center border-b border-slate-200">
          <p className="text-sm font-medium text-slate-900">
            No {filter === 'all' ? '' : `${filter} `}follow-ups
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Commitments added during visits or manually will appear here.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-slate-100" data-testid="followups-list">
          {filtered.map((item) => {
            const dealer = dealersById.get(item.dealerId);
            const overdue = isFollowUpOverdue(item, todayIso);
            return (
              <li
                key={item.id}
                className="py-4 flex items-start justify-between gap-4 hover:bg-slate-50/70 -mx-3 px-3 rounded-lg transition-colors"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => onToggleFollowUp(item.id)}
                    aria-label={
                      item.completed
                        ? `Reopen "${item.title}"`
                        : `Mark "${item.title}" as complete`
                    }
                    className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center transition-colors shrink-0 ${
                      item.completed
                        ? 'bg-slate-900 border-slate-900 text-white'
                        : 'border-slate-300 text-transparent hover:border-slate-500'
                    }`}
                  >
                    <Check className="w-3 h-3" aria-hidden="true" />
                  </button>

                  <div className="min-w-0">
                    <p
                      className={`text-sm font-medium ${
                        item.completed
                          ? 'text-slate-400 line-through'
                          : 'text-slate-900'
                      }`}
                    >
                      {item.title}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                      <span>{dealer?.name ?? 'Unknown Dealer'}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={`font-mono tabular-nums ${
                          overdue ? 'text-red-600 font-medium' : 'text-slate-500'
                        }`}
                      >
                        {overdue ? 'Overdue · ' : 'Due '}
                        {formatShortDate(item.dueDate, todayIso)}
                      </span>
                      {item.priority === 'High' && !item.completed && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-amber-700 font-medium">High priority</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onDeleteFollowUp(item.id)}
                  aria-label={`Delete follow-up "${item.title}"`}
                  className="p-1.5 text-slate-400 hover:text-red-600 rounded-md transition-colors shrink-0"
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
