import { FormEvent, useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import {
  Dealer,
  OrderDiscountInput,
  OrderDiscountType,
  Product,
  Visit,
  VisitOrderItem,
} from '../types';
import { formatCurrencyExact } from '../utils/visitLogic';
import {
  DEFAULT_ORDER_DISCOUNT,
  calculateOrderSummary,
} from '../utils/orderBilling';
import { VisitOrderEditor } from './VisitOrderEditor';

interface CompleteVisitModalProps {
  visit: Visit | null;
  dealer?: Dealer;
  products: Product[];
  todayIso: string;
  onClose: () => void;
  onConfirm: (payload: {
    visitId: string;
    orderValue: number;
    orderItems: VisitOrderItem[];
    discountType?: OrderDiscountType;
    discountPercent?: number;
    discountAmount?: number;
    newlyMappedProductIds: string[];
    outcome: string;
    notes: string;
    followUpTitle?: string;
    followUpDueDate?: string;
  }) => void;
}

export function CompleteVisitModal({
  visit,
  dealer,
  products,
  todayIso,
  onClose,
  onConfirm,
}: CompleteVisitModalProps) {
  const [orderValue, setOrderValue] = useState('');
  const [orderItems, setOrderItems] = useState<VisitOrderItem[]>([]);
  const [orderDiscount, setOrderDiscount] = useState<OrderDiscountInput>(
    DEFAULT_ORDER_DISCOUNT
  );
  const [newlyMappedProductIds, setNewlyMappedProductIds] = useState<string[]>([]);
  const [outcome, setOutcome] = useState('');
  const [notes, setNotes] = useState('');
  const [followUpTitle, setFollowUpTitle] = useState('');
  const [followUpDueDate, setFollowUpDueDate] = useState(todayIso);
  const [error, setError] = useState('');

  useEffect(() => {
    if (visit) {
      const existingItems = visit.orderItems ?? [];
      setOrderItems(existingItems);
      setOrderDiscount({
        discountType: visit.discountType === 'amount' ? 'amount' : 'percent',
        discountPercent: visit.discountPercent ?? 0,
        discountAmount: visit.discountAmount ?? 0,
      });
      setNewlyMappedProductIds([]);
      setOrderValue(visit.orderValue > 0 ? String(visit.orderValue) : '');
      setOutcome(visit.outcome ?? '');
      setNotes(visit.notes);
      setFollowUpTitle('');
      setFollowUpDueDate(todayIso);
      setError('');
    }
  }, [visit, todayIso]);

  const hasOrderItems = orderItems.length > 0;
  const orderSummary = useMemo(
    () => calculateOrderSummary(orderItems, 0, orderDiscount),
    [orderItems, orderDiscount]
  );
  const autoOrderTotal = orderSummary.grandTotal;

  if (!visit) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const numericOrder = hasOrderItems
      ? autoOrderTotal
      : orderValue.trim() === ''
        ? 0
        : Number(orderValue);
    if (Number.isNaN(numericOrder) || numericOrder < 0) {
      setError('Order value must be a valid non-negative number.');
      return;
    }
    if (followUpTitle.trim() && !followUpDueDate.trim()) {
      setError('Please select a due date for the follow-up task.');
      return;
    }

    onConfirm({
      visitId: visit.id,
      orderValue: numericOrder,
      orderItems,
      discountType: hasOrderItems ? orderSummary.discountType : 'percent',
      discountPercent: hasOrderItems ? orderSummary.discountPercent : 0,
      discountAmount: hasOrderItems ? orderSummary.discountAmount : 0,
      newlyMappedProductIds,
      outcome: outcome.trim(),
      notes: notes.trim(),
      followUpTitle: followUpTitle.trim() || undefined,
      followUpDueDate: followUpTitle.trim() ? followUpDueDate : undefined,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="complete-visit-title"
    >
      <div
        className="fixed inset-0 bg-slate-900/30 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-3xl bg-white border border-slate-200 rounded-xl shadow-xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <h2
              id="complete-visit-title"
              className="text-base font-semibold text-slate-900"
            >
              Complete Visit &amp; Record Order
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {dealer?.name ?? 'Dealer'} · {visit.purpose}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close complete visit dialog"
            className="p-1.5 text-slate-400 hover:text-slate-900 rounded-md"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="p-6 space-y-4">
          {error && <p className="text-xs text-red-600">{error}</p>}

          <VisitOrderEditor
            dealer={dealer}
            products={products}
            orderItems={orderItems}
            newlyMappedProductIds={newlyMappedProductIds}
            discount={orderDiscount}
            onChangeOrderItems={(next) => {
              setOrderItems(next);
              if (next.length === 0) {
                setOrderDiscount(DEFAULT_ORDER_DISCOUNT);
              }
              setError('');
            }}
            onChangeNewlyMappedProductIds={setNewlyMappedProductIds}
            onChangeDiscount={setOrderDiscount}
          />

          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label
                htmlFor="complete-order"
                className="block text-xs font-medium text-slate-700"
              >
                Order Collected (₹ INR)
              </label>
              {hasOrderItems && (
                <span className="text-[11px] font-medium text-emerald-700">
                  Auto-calculated from {orderItems.length} product
                  {orderItems.length === 1 ? '' : 's'}
                </span>
              )}
            </div>
            {hasOrderItems ? (
              <div
                id="complete-order"
                className="px-3 py-2 text-sm font-mono font-semibold text-slate-900 bg-slate-50 border border-slate-200 rounded-lg tabular-nums flex flex-wrap items-center justify-between gap-2"
              >
                <span>{formatCurrencyExact(autoOrderTotal)}</span>
                <span className="text-[11px] font-mono font-normal text-slate-600">
                  Trade {formatCurrencyExact(orderSummary.tradeSubtotal)} + GST{' '}
                  {formatCurrencyExact(orderSummary.totalGst)}
                  {orderSummary.discountAmount > 0
                    ? ` − Disc ${formatCurrencyExact(orderSummary.discountAmount)}`
                    : ''}
                  {orderSummary.totalFreeQty > 0
                    ? ` · ${orderSummary.totalFreeQty} Free`
                    : ''}
                </span>
              </div>
            ) : (
              <div className="relative">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono text-sm text-slate-400"
                >
                  ₹
                </span>
                <input
                  id="complete-order"
                  type="number"
                  min="0"
                  step="0.01"
                  value={orderValue}
                  onChange={(e) => {
                    setOrderValue(e.target.value);
                    setError('');
                  }}
                  placeholder="0 (or enter product quantities above)"
                  className="w-full pl-7 pr-3 py-2 text-sm font-mono text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
                />
              </div>
            )}
          </div>

          <div>
            <label
              htmlFor="complete-outcome"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Outcome Summary
            </label>
            <input
              id="complete-outcome"
              type="text"
              value={outcome}
              onChange={(e) => setOutcome(e.target.value)}
              placeholder="e.g., Confirmed monthly pharma order & stockist dispatch"
              className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="complete-notes"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Visit Notes
            </label>
            <textarea
              id="complete-notes"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none resize-none"
            />
          </div>

          <div className="pt-3 border-t border-slate-100 space-y-2.5">
            <label
              htmlFor="complete-fu"
              className="block text-xs font-medium text-slate-500"
            >
              Add Follow-up (optional)
            </label>
            <input
              id="complete-fu"
              type="text"
              value={followUpTitle}
              onChange={(e) => setFollowUpTitle(e.target.value)}
              placeholder="e.g., Share GST invoice copy by Friday"
              className="w-full px-3 py-2 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
            />
            {followUpTitle.trim() && (
              <input
                type="date"
                aria-label="Follow-up due date"
                value={followUpDueDate}
                onChange={(e) => setFollowUpDueDate(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
              />
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors"
            >
              Check Out &amp; Complete
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
