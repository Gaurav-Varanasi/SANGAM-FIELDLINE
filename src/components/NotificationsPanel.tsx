import { useEffect, useState } from 'react';
import { Bell, CheckCheck, PhoneCall, ShoppingBag, Trash2, X } from 'lucide-react';
import { OrderNotification } from '../types';
import { formatCurrencyExact, formatShortDate } from '../utils/visitLogic';
import {
  countUnreadNotifications,
  formatNotificationRelativeTime,
} from '../utils/orderNotifications';

interface NotificationsPanelProps {
  open: boolean;
  notifications: OrderNotification[];
  todayIso: string;
  onClose: () => void;
  onSelectNotification: (notification: OrderNotification) => void;
  onMarkRead: (notificationId: string) => void;
  onMarkAllRead: () => void;
  onDeleteNotification: (notificationId: string) => void;
}

export function NotificationsBellButton({
  unreadCount,
  open,
  onClick,
}: {
  unreadCount: number;
  open: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      data-testid="notifications-bell-btn"
      aria-label={
        unreadCount > 0
          ? `Notifications (${unreadCount} unread)`
          : 'Notifications'
      }
      aria-expanded={open}
      onClick={onClick}
      className={`relative inline-flex items-center justify-center p-2 rounded-lg border transition-colors shrink-0 ${
        open
          ? 'bg-slate-900 text-white border-slate-900'
          : 'bg-white text-slate-600 border-slate-200 hover:text-slate-900 hover:bg-slate-50 hover:border-slate-300'
      }`}
    >
      <Bell className="w-4 h-4" aria-hidden="true" />
      {unreadCount > 0 && (
        <span
          data-testid="notifications-unread-badge"
          className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 inline-flex items-center justify-center rounded-full bg-emerald-600 text-white font-mono text-[10px] font-semibold leading-none ring-2 ring-white tabular-nums"
        >
          {unreadCount > 99 ? '99+' : unreadCount}
        </span>
      )}
    </button>
  );
}

export function NotificationsPanel({
  open,
  notifications,
  todayIso,
  onClose,
  onSelectNotification,
  onMarkRead,
  onMarkAllRead,
  onDeleteNotification,
}: NotificationsPanelProps) {
  const [filter, setFilter] = useState<'all' | 'unread'>('all');

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const unreadCount = countUnreadNotifications(notifications);
  const visible =
    filter === 'unread'
      ? notifications.filter((item) => !item.read)
      : notifications;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end sm:items-start sm:pt-16 sm:pr-6 lg:pr-10"
      role="dialog"
      aria-modal="true"
      aria-label="Order notifications"
    >
      <div
        className="fixed inset-0 bg-slate-900/20 sm:bg-transparent backdrop-blur-[1px] sm:backdrop-blur-none"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        data-testid="notifications-panel"
        className="relative z-10 w-full sm:w-[400px] max-w-full bg-white border-l sm:border border-slate-200 sm:rounded-xl shadow-2xl h-full sm:h-auto sm:max-h-[calc(100vh-5.5rem)] flex flex-col overflow-hidden"
      >
        <div className="shrink-0 px-4 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-900">Notifications</h2>
            <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
              {unreadCount > 0
                ? `${unreadCount} unread order alert${unreadCount === 1 ? '' : 's'}`
                : 'All caught up'}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={onMarkAllRead}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-emerald-700 hover:text-emerald-900 hover:bg-emerald-50 rounded-md transition-colors whitespace-nowrap"
              >
                <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Mark all read</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close notifications"
              className="p-1.5 text-slate-400 hover:text-slate-900 rounded-md"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="shrink-0 px-4 border-b border-slate-100 flex items-center gap-4 bg-slate-50/50">
          <button
            type="button"
            onClick={() => setFilter('all')}
            className={`py-2 text-xs font-medium border-b-2 transition-colors ${
              filter === 'all'
                ? 'border-slate-900 text-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            All ({notifications.length})
          </button>
          <button
            type="button"
            onClick={() => setFilter('unread')}
            className={`py-2 text-xs font-medium border-b-2 transition-colors ${
              filter === 'unread'
                ? 'border-slate-900 text-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            Unread ({unreadCount})
          </button>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {visible.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <Bell
                className="w-6 h-6 text-slate-300 mx-auto mb-2.5"
                aria-hidden="true"
              />
              <p className="text-sm font-medium text-slate-900">
                {filter === 'unread' ? 'No unread notifications' : 'No order notifications yet'}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {filter === 'unread'
                  ? 'Switch to All to review earlier order alerts.'
                  : 'Alerts appear automatically whenever an order is booked or assigned.'}
              </p>
            </div>
          ) : (
            visible.map((item) => {
              const isTelephonic = item.orderSource === 'telephonic';
              return (
                <div
                  key={item.id}
                  data-testid={`notification-row-${item.id}`}
                  className={`group flex items-start gap-3 px-4 py-3.5 transition-colors ${
                    item.read
                      ? 'bg-white hover:bg-slate-50/80'
                      : 'bg-emerald-50/40 hover:bg-emerald-50/70'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectNotification(item)}
                    className="flex-1 min-w-0 flex items-start gap-3 text-left"
                  >
                    <div className="relative mt-0.5 shrink-0">
                      <span
                        className={`flex h-8 w-8 items-center justify-center rounded-lg border ${
                          isTelephonic
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                            : 'bg-slate-50 border-slate-200 text-slate-700'
                        }`}
                      >
                        {isTelephonic ? (
                          <PhoneCall className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : (
                          <ShoppingBag className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                      </span>
                      {!item.read && (
                        <span
                          aria-label="Unread"
                          className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-emerald-600 ring-2 ring-white"
                        />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p
                          className={`text-xs leading-snug ${
                            item.read
                              ? 'font-medium text-slate-800'
                              : 'font-semibold text-slate-900'
                          }`}
                        >
                          {item.title}
                        </p>
                        <span className="font-mono text-[10px] text-slate-400 whitespace-nowrap shrink-0 mt-0.5">
                          {formatNotificationRelativeTime(
                            item.createdAtIso,
                            item.createdAtMs
                          )}
                        </span>
                      </div>

                      <p className="mt-0.5 text-xs text-slate-600 leading-snug">
                        {item.message}
                      </p>

                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-slate-500">
                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                          {formatCurrencyExact(item.orderValue)}
                        </span>
                        {item.itemCount > 0 && (
                          <span className="tabular-nums">
                            {item.itemCount} item{item.itemCount === 1 ? '' : 's'}
                          </span>
                        )}
                        {item.dispatchDate && (
                          <span>
                            Dispatch {formatShortDate(item.dispatchDate, todayIso)}
                          </span>
                        )}
                        <span>
                          {item.eventType === 'order_assigned'
                            ? 'Assigned to you'
                            : isTelephonic
                              ? 'Telephonic'
                              : 'Field visit'}
                        </span>
                      </div>
                    </div>
                  </button>

                  <div className="flex flex-col items-center gap-1 shrink-0 mt-0.5">
                    {!item.read && (
                      <button
                        type="button"
                        onClick={() => onMarkRead(item.id)}
                        title="Mark as read"
                        aria-label="Mark notification as read"
                        className="p-1 text-slate-400 hover:text-emerald-700 rounded-md transition-colors"
                      >
                        <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDeleteNotification(item.id)}
                      title="Dismiss notification"
                      aria-label="Dismiss notification"
                      className="p-1 text-slate-300 hover:text-red-600 rounded-md transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
