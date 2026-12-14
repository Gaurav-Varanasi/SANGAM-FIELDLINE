import { VisitStatus } from '../types';

interface StatusTextProps {
  status: VisitStatus;
}

const STATUS_CLASS: Record<VisitStatus, string> = {
  Completed: 'text-emerald-700',
  'In Progress': 'text-amber-700',
  Scheduled: 'text-blue-700',
  Cancelled: 'text-slate-400 line-through',
};

export function StatusText({ status }: StatusTextProps) {
  return (
    <span className={`text-xs font-medium whitespace-nowrap ${STATUS_CLASS[status]}`}>
      {status}
    </span>
  );
}
