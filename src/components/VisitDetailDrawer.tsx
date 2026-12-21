import { useEffect, useState } from 'react';
import { MapPin, Package, Trash2, X } from 'lucide-react';
import {
  Dealer,
  OrderDiscountInput,
  Product,
  Route,
  Visit,
  VisitOrderItem,
} from '../types';
import {
  calculateVisitDurationMinutes,
  formatCurrency,
  formatCurrencyExact,
  formatShortDate,
  formatTime12h,
  getDefaultDispatchDateForDealer,
} from '../utils/visitLogic';
import {
  DEFAULT_ORDER_DISCOUNT,
  buildOrderWhatsAppHref,
  calculateOrderLineBreakdown,
  calculateOrderSummary,
} from '../utils/orderBilling';
import { COMPANY_PROFILE } from '../data/companyProfile';
import { StatusText } from './StatusText';
import { VisitOrderEditor } from './VisitOrderEditor';
import { DealerContactActions } from './DealerContactActions';

interface VisitDetailDrawerProps {
  visit: Visit | null;
  dealer?: Dealer;
  route?: Route;
  products: Product[];
  todayIso: string;
  isAdmin: boolean;
  canEditOrder?: boolean;
  canDelete?: boolean;
  ownerName?: string;
  ownerRoleLabel?: string;
  initialEditOrder?: boolean;
  onClose: () => void;
  onCheckIn: (visitId: string) => void;
  onStartComplete: (visit: Visit) => void;
  onCancelVisit: (visitId: string) => void;
  onReopenVisit: (visitId: string) => void;
  onUpdateNotes: (visitId: string, notes: string) => void;
  onUpdateVisitOrder?: (
    visit: Visit,
    orderItems: VisitOrderItem[],
    orderValue: number,
    newlyMappedProductIds: string[],
    discount?: OrderDiscountInput,
    dispatchDate?: string
  ) => Promise<void> | void;
  onDeleteVisit: (visitId: string) => void;
  onOpenOnMap?: (visit: Visit) => void;
}

export function VisitDetailDrawer({
  visit,
  dealer,
  route,
  products,
  todayIso,
  isAdmin,
  canEditOrder,
  canDelete = true,
  ownerName,
  ownerRoleLabel,
  initialEditOrder = false,
  onClose,
  onCheckIn,
  onStartComplete,
  onCancelVisit,
  onReopenVisit,
  onUpdateNotes,
  onUpdateVisitOrder,
  onDeleteVisit,
  onOpenOnMap,
}: VisitDetailDrawerProps) {
  const [notesDraft, setNotesDraft] = useState('');
  const [notesSaved, setNotesSaved] = useState(false);
  const [editingOrder, setEditingOrder] = useState(false);
  const [orderDraft, setOrderDraft] = useState<VisitOrderItem[]>([]);
  const [discountDraft, setDiscountDraft] = useState<OrderDiscountInput>(
    DEFAULT_ORDER_DISCOUNT
  );
  const [dispatchDateDraft, setDispatchDateDraft] = useState('');
  const [newMappingDraft, setNewMappingDraft] = useState<string[]>([]);
  const [savingOrder, setSavingOrder] = useState(false);

  const initialDiscountForVisit = (v: Visit): OrderDiscountInput => ({
    discountType: v.discountType === 'amount' ? 'amount' : 'percent',
    discountPercent: v.discountPercent ?? 0,
    discountAmount: v.discountAmount ?? 0,
  });

  const resolveInitialDispatch = (v: Visit): string => {
    if (v.dispatchDate && /^\d{4}-\d{2}-\d{2}$/.test(v.dispatchDate)) {
      return v.dispatchDate;
    }
    return getDefaultDispatchDateForDealer(
      dealer,
      route ? [route] : [],
      v.date || todayIso
    ).date;
  };

  const visitIsTerminal = visit
    ? visit.status === 'Completed' || visit.status === 'Cancelled'
    : false;
  const canEditNotes = !visitIsTerminal || isAdmin;
  const effectiveCanEditOrder = canEditOrder ?? canEditNotes;

  useEffect(() => {
    if (visit) {
      setNotesDraft(visit.notes);
      setNotesSaved(false);
      setEditingOrder(
        Boolean(initialEditOrder && effectiveCanEditOrder && onUpdateVisitOrder && dealer)
      );
      setOrderDraft(visit.orderItems ?? []);
      setDiscountDraft(initialDiscountForVisit(visit));
      setDispatchDateDraft(resolveInitialDispatch(visit));
      setNewMappingDraft([]);
    }
  }, [visit?.id, initialEditOrder]);

  useEffect(() => {
    if (visit && !editingOrder) {
      setNotesDraft(visit.notes);
      setOrderDraft(visit.orderItems ?? []);
      setDiscountDraft(initialDiscountForVisit(visit));
      setDispatchDateDraft(resolveInitialDispatch(visit));
    }
  }, [visit]);

  if (!visit) return null;

  const duration = calculateVisitDurationMinutes(visit.checkInTime, visit.checkOutTime);
  const isTerminal = visitIsTerminal;
  const notesChanged = notesDraft !== visit.notes;
  const orderItems = visit.orderItems ?? [];
  const visitDiscount = initialDiscountForVisit(visit);
  const orderSummary = calculateOrderSummary(
    orderItems,
    visit.orderValue,
    visitDiscount
  );
  const orderWhatsAppHref =
    dealer?.phone && (orderItems.length > 0 || visit.orderValue > 0)
      ? buildOrderWhatsAppHref(
          {
            visitId: visit.id,
            dealerId: visit.dealerId,
            dealerName: dealer.name,
            dealerCode: dealer.code,
            dealerPhone: dealer.phone,
            dealerRouteName: dealer.routeName,
            date: visit.date,
            purpose: visit.purpose,
            salespersonName: ownerName || '',
            orderItems,
            orderValue: visit.orderValue,
            discountType: orderSummary.discountType,
            discountPercent: orderSummary.discountPercent,
            discountAmount: orderSummary.discountAmount,
            dispatchDate: visit.dispatchDate || '',
            notes: visit.notes,
          },
          COMPANY_PROFILE.name,
          COMPANY_PROFILE.address
        )
      : null;

  const defaultDispatchInfo = getDefaultDispatchDateForDealer(
    dealer,
    route ? [route] : [],
    visit.date || todayIso
  );

  const handleSaveNotes = () => {
    onUpdateNotes(visit.id, notesDraft.trim());
    setNotesSaved(true);
  };

  const handleSaveOrder = async () => {
    if (!onUpdateVisitOrder) return;
    setSavingOrder(true);
    try {
      const draftSummary = calculateOrderSummary(orderDraft, 0, discountDraft);
      const nextTotal = orderDraft.length > 0 ? draftSummary.grandTotal : 0;
      const nextDiscount: OrderDiscountInput =
        orderDraft.length > 0
          ? {
              discountType: draftSummary.discountType,
              discountPercent: draftSummary.discountPercent,
              discountAmount: draftSummary.discountAmount,
            }
          : DEFAULT_ORDER_DISCOUNT;
      const nextDispatch =
        orderDraft.length > 0
          ? /^\d{4}-\d{2}-\d{2}$/.test(dispatchDateDraft.trim())
            ? dispatchDateDraft.trim()
            : defaultDispatchInfo.date
          : '';
      await onUpdateVisitOrder(
        visit,
        orderDraft,
        nextTotal,
        newMappingDraft,
        nextDiscount,
        nextDispatch
      );
      setEditingOrder(false);
      setNewMappingDraft([]);
    } finally {
      setSavingOrder(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="visit-drawer-title"
    >
      <div
        className="fixed inset-0 bg-slate-900/20 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-lg bg-white border-l border-slate-200 h-full flex flex-col shadow-xl">
        <div className="flex items-start justify-between px-6 py-5 border-b border-slate-200">
          <div className="min-w-0 pr-4">
            <h2
              id="visit-drawer-title"
              className="text-base font-semibold text-slate-900 truncate"
            >
              {dealer?.name ?? 'Dealer Visit'}
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              <span>{visit.purpose}</span>
              <span aria-hidden="true"> · </span>
              <StatusText status={visit.status} />
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close visit details"
            className="p-1.5 text-slate-400 hover:text-slate-900 rounded-md"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-6 space-y-6">
          <dl className="grid grid-cols-2 gap-y-4 gap-x-6 pb-6 border-b border-slate-200 text-xs">
            <div>
              <dt className="text-slate-500">Scheduled</dt>
              <dd className="mt-1 font-mono font-medium text-slate-900 tabular-nums">
                {formatShortDate(visit.date, todayIso)} · {formatTime12h(visit.scheduledTime)}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Order Value</dt>
              <dd className="mt-1 font-mono font-medium text-slate-900 tabular-nums">
                {visit.orderValue > 0 ? formatCurrency(visit.orderValue) : '—'}
              </dd>
            </div>
            {visit.dispatchDate && (
              <div>
                <dt className="text-slate-500">Dispatch Date</dt>
                <dd className="mt-1 font-mono font-medium text-slate-900 tabular-nums">
                  {formatShortDate(visit.dispatchDate, todayIso)}
                </dd>
              </div>
            )}
            {(visit.orderValue > 0 || orderItems.length > 0 || Boolean(visit.dispatchDate)) && (
              <div>
                <dt className="text-slate-500">Dispatch Status</dt>
                <dd className="mt-1 font-medium text-slate-900">
                  {visit.dispatchStatus || 'Pending'}
                </dd>
              </div>
            )}
            <div>
              <dt className="text-slate-500">Check-in / Out</dt>
              <dd className="mt-1 font-mono text-slate-900 tabular-nums">
                {visit.checkInTime ? formatTime12h(visit.checkInTime) : '—'}
                {visit.checkOutTime ? ` – ${formatTime12h(visit.checkOutTime)}` : ''}
                {duration !== null ? ` (${duration}m)` : ''}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Contact</dt>
              <dd className="mt-1 text-slate-900">
                {dealer?.contactName ?? '—'}
              </dd>
            </div>
            {ownerName && (
              <div className="col-span-2">
                <dt className="text-slate-500">Salesperson</dt>
                <dd className="mt-1 text-slate-900 font-medium">
                  {ownerName}
                  {ownerRoleLabel ? (
                    <span className="ml-1.5 font-mono text-[11px] font-normal text-slate-500">
                      ({ownerRoleLabel})
                    </span>
                  ) : null}
                </dd>
              </div>
            )}
          </dl>

          <div className="pb-6 border-b border-slate-200 space-y-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <p className="font-medium text-slate-500 inline-flex items-center gap-1.5">
                <Package className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                <span>
                  Product Order
                  {orderItems.length > 0
                    ? ` (${orderSummary.itemCount} item${orderSummary.itemCount === 1 ? '' : 's'} · ${orderSummary.totalPaidQty} paid${orderSummary.totalFreeQty > 0 ? ` + ${orderSummary.totalFreeQty} free` : ''})`
                    : ''}
                </span>
              </p>
              {effectiveCanEditOrder && onUpdateVisitOrder && dealer && (
                <button
                  type="button"
                  onClick={() => {
                    if (editingOrder) {
                      setEditingOrder(false);
                      setOrderDraft(visit.orderItems ?? []);
                      setDiscountDraft(initialDiscountForVisit(visit));
                      setNewMappingDraft([]);
                    } else {
                      setOrderDraft(visit.orderItems ?? []);
                      setDiscountDraft(initialDiscountForVisit(visit));
                      setDispatchDateDraft(resolveInitialDispatch(visit));
                      setNewMappingDraft([]);
                      setEditingOrder(true);
                    }
                  }}
                  className="text-xs font-medium text-slate-700 hover:text-slate-900 underline underline-offset-2 whitespace-nowrap"
                >
                  {editingOrder
                    ? 'Cancel'
                    : orderItems.length > 0 || visit.orderValue > 0
                      ? 'Edit Order'
                      : 'Add Order'}
                </button>
              )}
            </div>

            {editingOrder ? (
              <div className="space-y-3">
                <VisitOrderEditor
                  dealer={dealer}
                  products={products}
                  orderItems={orderDraft}
                  newlyMappedProductIds={newMappingDraft}
                  discount={discountDraft}
                  onChangeOrderItems={(next) => {
                    setOrderDraft(next);
                    if (next.length === 0) {
                      setDiscountDraft(DEFAULT_ORDER_DISCOUNT);
                    }
                  }}
                  onChangeNewlyMappedProductIds={setNewMappingDraft}
                  onChangeDiscount={setDiscountDraft}
                />
                {orderDraft.length > 0 && (
                  <div className="pt-1">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                      <label
                        htmlFor="drawer-dispatch-date"
                        className="text-xs font-medium text-slate-700"
                      >
                        Date of Dispatch
                      </label>
                      <span className="text-[11px] text-slate-500">
                        {defaultDispatchInfo.isRouteScheduled
                          ? `Next route day: ${defaultDispatchInfo.visitDay} (${defaultDispatchInfo.date})`
                          : `Default next day (${defaultDispatchInfo.date})`}
                      </span>
                    </div>
                    <input
                      id="drawer-dispatch-date"
                      data-testid="drawer-dispatch-date"
                      type="date"
                      value={dispatchDateDraft}
                      onChange={(e) => setDispatchDateDraft(e.target.value)}
                      className="w-full sm:w-56 px-3 py-1.5 text-xs font-mono tabular-nums text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
                    />
                  </div>
                )}
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    disabled={savingOrder}
                    onClick={() => {
                      setEditingOrder(false);
                      setOrderDraft(visit.orderItems ?? []);
                      setDiscountDraft(initialDiscountForVisit(visit));
                      setDispatchDateDraft(resolveInitialDispatch(visit));
                      setNewMappingDraft([]);
                    }}
                    className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={savingOrder}
                    onClick={() => void handleSaveOrder()}
                    className="px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50 transition-colors"
                  >
                    {savingOrder ? 'Saving...' : 'Save Product Order'}
                  </button>
                </div>
              </div>
            ) : orderItems.length > 0 ? (
              <div className="space-y-2.5">
                <div className="rounded-lg border border-slate-200 divide-y divide-slate-100 overflow-hidden">
                  {orderItems.map((item) => {
                    const b = calculateOrderLineBreakdown({
                      quantity: item.quantity,
                      freeQuantity: item.freeQuantity ?? 0,
                      unitPrice: item.unitPrice,
                      gstPercent: item.gstPercent ?? 0,
                    });
                    return (
                      <div
                        key={item.productId}
                        className="px-3 py-2 flex items-start justify-between gap-3 bg-white"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-slate-900 truncate">
                            {item.productName}
                          </p>
                          <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                            {item.productCode}
                            {item.packSize ? ` · ${item.packSize}` : ''}
                            <span>
                              {' '}
                              · {b.quantity}
                              {b.freeQuantity > 0 ? ` (+${b.freeQuantity} free)` : ''} ×{' '}
                              {formatCurrencyExact(b.unitPrice)}
                              {b.gstPercent > 0 ? ` + ${b.gstPercent}% GST` : ''}
                            </span>
                          </p>
                        </div>
                        <div className="text-right font-mono tabular-nums shrink-0">
                          <span className="block text-xs font-semibold text-slate-900">
                            {formatCurrencyExact(b.lineTotal)}
                          </span>
                          {b.gstAmount > 0 && (
                            <span className="block text-[10px] text-slate-500">
                              Tax {formatCurrencyExact(b.gstAmount)}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  <div className="px-3 py-2.5 bg-slate-50 space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-slate-600">
                      <span>Trade Value (Subtotal)</span>
                      <span className="font-mono tabular-nums text-slate-900">
                        {formatCurrencyExact(orderSummary.tradeSubtotal)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-600">
                      <span>GST (Separate)</span>
                      <span className="font-mono tabular-nums text-slate-900">
                        + {formatCurrencyExact(orderSummary.totalGst)}
                      </span>
                    </div>
                    {orderSummary.discountAmount > 0 && (
                      <>
                        <div className="flex items-center justify-between pt-1 border-t border-slate-200 text-[11px] font-medium text-slate-800">
                          <span>Total (Trade + GST)</span>
                          <span className="font-mono tabular-nums">
                            {formatCurrencyExact(orderSummary.grossTotal)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-emerald-700">
                          <span>
                            Discount
                            {orderSummary.discountType === 'percent' &&
                            orderSummary.discountPercent > 0
                              ? ` (${orderSummary.discountPercent}%)`
                              : ''}
                          </span>
                          <span className="font-mono tabular-nums">
                            − {formatCurrencyExact(orderSummary.discountAmount)}
                          </span>
                        </div>
                      </>
                    )}
                    <div className="flex items-center justify-between pt-1 border-t border-slate-200 text-xs font-semibold text-slate-900">
                      <span>
                        {orderSummary.discountAmount > 0
                          ? 'Net Payable Total'
                          : 'Grand Total'}
                      </span>
                      <span className="font-mono tabular-nums">
                        {formatCurrencyExact(orderSummary.grandTotal)}
                      </span>
                    </div>
                  </div>
                </div>
                {orderWhatsAppHref && (
                  <a
                    href={orderWhatsAppHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-700 bg-white border border-emerald-200 rounded-md hover:bg-emerald-50 hover:border-emerald-300 transition-colors whitespace-nowrap"
                  >
                    <svg
                      className="w-3.5 h-3.5 shrink-0"
                      viewBox="0 0 24 24"
                      fill="currentColor"
                      aria-hidden="true"
                    >
                      <path d="M20.52 3.48A11.86 11.86 0 0 0 12.06 0C5.49 0 .14 5.35.14 11.92c0 2.1.55 4.15 1.6 5.96L0 24l6.29-1.65a11.88 11.88 0 0 0 5.77 1.47h.01c6.57 0 11.92-5.35 11.92-11.92 0-3.18-1.24-6.17-3.47-8.42ZM12.07 21.8h-.01a9.87 9.87 0 0 1-5.04-1.38l-.36-.21-3.73.98 1-3.64-.24-.37a9.86 9.86 0 0 1-1.52-5.26c0-5.46 4.44-9.9 9.91-9.9 2.65 0 5.13 1.03 7 2.9a9.83 9.83 0 0 1 2.9 7c0 5.46-4.45 9.88-9.91 9.88Z" />
                    </svg>
                    <span>Send Order on WhatsApp</span>
                  </a>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-xs text-slate-500">
                  {visit.orderValue > 0
                    ? `Manual order total of ${formatCurrency(visit.orderValue)} recorded (no itemized products).`
                    : 'No product order recorded for this visit yet.'}
                </p>
                {orderWhatsAppHref && (
                  <a
                    href={orderWhatsAppHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-700 bg-white border border-emerald-200 rounded-md hover:bg-emerald-50 hover:border-emerald-300 transition-colors whitespace-nowrap"
                  >
                    <span>Send Order on WhatsApp</span>
                  </a>
                )}
              </div>
            )}
          </div>

          {dealer && (
            <div className="pb-6 border-b border-slate-200 space-y-1 text-xs">
              <div className="flex items-center justify-between gap-2">
                <p className="font-medium text-slate-500">Route &amp; Location</p>
                {onOpenOnMap && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenOnMap(visit);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-slate-900 underline underline-offset-2"
                  >
                    <MapPin className="w-3 h-3" aria-hidden="true" />
                    <span>View on Map</span>
                  </button>
                )}
              </div>
              <p className="text-slate-900 font-medium">
                {dealer.routeName} · {dealer.hqName}
              </p>
              <p className="text-slate-600">
                {dealer.address ? `${dealer.address}, ${dealer.city}` : dealer.city}
              </p>
              <p className="text-slate-500 font-mono tabular-nums">
                {dealer.code}
                {dealer.phone ? ` · ${dealer.phone}` : ''}
              </p>
              {dealer.phone && (
                <div className="pt-1.5">
                  <DealerContactActions
                    dealerName={dealer.name}
                    phone={dealer.phone}
                    variant="button"
                  />
                </div>
              )}
            </div>
          )}

          {visit.outcome && (
            <div className="pb-6 border-b border-slate-200 space-y-1 text-xs">
              <p className="font-medium text-slate-500">Outcome</p>
              <p className="text-sm text-slate-900">{visit.outcome}</p>
            </div>
          )}

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label
                htmlFor="drawer-visit-notes"
                className="text-xs font-medium text-slate-500"
              >
                Field Notes
              </label>
              {notesSaved && !notesChanged && (
                <span className="text-xs text-emerald-700">Saved</span>
              )}
              {!canEditNotes && (
                <span className="text-xs text-slate-400">Locked</span>
              )}
            </div>
            <textarea
              id="drawer-visit-notes"
              rows={4}
              value={notesDraft}
              readOnly={!canEditNotes}
              onChange={(e) => {
                setNotesDraft(e.target.value);
                setNotesSaved(false);
              }}
              placeholder="Add notes from this visit..."
              className={`w-full px-3 py-2 text-sm text-slate-900 border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none resize-none ${
                canEditNotes ? 'bg-white' : 'bg-slate-50 text-slate-600'
              }`}
            />
            {canEditNotes && notesChanged && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleSaveNotes}
                  className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors"
                >
                  Save Notes
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="px-6 py-4 border-t border-slate-200 flex items-center justify-between gap-3 bg-slate-50/70">
          {canDelete ? (
            <button
              type="button"
              onClick={() => onDeleteVisit(visit.id)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-red-600 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Delete</span>
            </button>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2">
            {visit.status === 'Scheduled' && (
              <>
                <button
                  type="button"
                  onClick={() => onCancelVisit(visit.id)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 bg-white rounded-md"
                >
                  Cancel Visit
                </button>
                <button
                  type="button"
                  onClick={() => onCheckIn(visit.id)}
                  className="px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800"
                >
                  Check In
                </button>
              </>
            )}

            {visit.status === 'In Progress' && (
              <button
                type="button"
                onClick={() => onStartComplete(visit)}
                className="px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800"
              >
                Complete &amp; Take Order
              </button>
            )}

            {isTerminal && isAdmin && (
              <button
                type="button"
                onClick={() => onReopenVisit(visit.id)}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 bg-white rounded-md hover:bg-slate-50"
              >
                Reopen as Scheduled
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
