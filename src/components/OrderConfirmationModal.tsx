import { useMemo, useState } from 'react';
import { Check, CheckCircle2, Copy, X } from 'lucide-react';
import { COMPANY_PROFILE } from '../data/companyProfile';
import { formatCurrencyExact, formatShortDate } from '../utils/visitLogic';
import {
  OrderConfirmationData,
  buildOrderWhatsAppHref,
  calculateOrderLineBreakdown,
  calculateOrderSummary,
  formatOrderWhatsAppMessage,
} from '../utils/orderBilling';

interface OrderConfirmationModalProps {
  order: OrderConfirmationData | null;
  todayIso: string;
  onClose: () => void;
}

export function OrderConfirmationModal({
  order,
  todayIso,
  onClose,
}: OrderConfirmationModalProps) {
  const [copied, setCopied] = useState(false);

  const summary = useMemo(
    () =>
      order
        ? calculateOrderSummary(
            order.orderItems,
            order.orderValue,
            order.discountAmount || order.discountPercent
              ? {
                  discountType: order.discountType ?? 'percent',
                  discountPercent: order.discountPercent ?? 0,
                  discountAmount: order.discountAmount ?? 0,
                }
              : undefined
          )
        : null,
    [order]
  );

  const whatsAppHref = useMemo(
    () =>
      order
        ? buildOrderWhatsAppHref(
            order,
            COMPANY_PROFILE.name,
            COMPANY_PROFILE.address
          )
        : null,
    [order]
  );

  const plainMessage = useMemo(
    () =>
      order
        ? formatOrderWhatsAppMessage(
            order,
            COMPANY_PROFILE.name,
            COMPANY_PROFILE.address
          )
        : '',
    [order]
  );

  if (!order || !summary) return null;

  const handleCopyMessage = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(plainMessage);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2500);
      }
    } catch {
      // Clipboard API unavailable in restricted contexts
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="order-confirm-title"
    >
      <div
        className="fixed inset-0 bg-slate-900/35 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-2xl bg-white border border-slate-200 rounded-xl shadow-xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between px-6 py-5 border-b border-slate-200">
          <div className="flex items-start gap-3 min-w-0 pr-4">
            <CheckCircle2
              className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <h2
                id="order-confirm-title"
                className="text-base font-semibold text-slate-900"
              >
                {order.purpose === 'Telephonic Order'
                  ? 'Telephonic Order Confirmed & Saved'
                  : 'Order Confirmed & Saved'}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                <span className="font-medium text-slate-800">{order.dealerName}</span>
                {order.dealerCode ? ` (${order.dealerCode})` : ''}
                {order.purpose === 'Telephonic Order' && (
                  <>
                    <span aria-hidden="true"> · </span>
                    <span className="font-medium text-emerald-700">Telephonic Order</span>
                  </>
                )}
                <span aria-hidden="true"> · </span>
                <span className="font-mono tabular-nums">
                  {formatShortDate(order.date, todayIso)}
                </span>
                {order.dispatchDate && /^\d{4}-\d{2}-\d{2}$/.test(order.dispatchDate) && (
                  <>
                    <span aria-hidden="true"> · </span>
                    <span className="font-medium text-slate-700 font-mono tabular-nums">
                      Dispatch: {formatShortDate(order.dispatchDate, todayIso)}
                    </span>
                  </>
                )}
                {order.salespersonName ? ` · ${order.salespersonName}` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close order confirmation dialog"
            className="p-1.5 text-slate-400 hover:text-slate-900 rounded-md"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {order.orderItems.length > 0 ? (
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[520px]">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-500">
                      <th className="py-2.5 pl-3.5 pr-2 font-medium">Product</th>
                      <th className="py-2.5 px-2 font-medium text-right">Qty</th>
                      <th className="py-2.5 px-2 font-medium text-right">Free</th>
                      <th className="py-2.5 px-2 font-medium text-right">Trade Price</th>
                      <th className="py-2.5 px-2 font-medium text-right">Trade Value</th>
                      <th className="py-2.5 px-2 font-medium text-right">GST</th>
                      <th className="py-2.5 pl-2 pr-3.5 font-medium text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {order.orderItems.map((item) => {
                      const b = calculateOrderLineBreakdown({
                        quantity: item.quantity,
                        freeQuantity: item.freeQuantity ?? 0,
                        unitPrice: item.unitPrice,
                        gstPercent: item.gstPercent ?? 0,
                      });
                      return (
                        <tr key={item.productId}>
                          <td className="py-2.5 pl-3.5 pr-2">
                            <p className="font-medium text-slate-900">{item.productName}</p>
                            <p className="text-[11px] text-slate-500 font-mono">
                              {item.productCode}
                              {item.packSize ? ` · ${item.packSize}` : ''}
                            </p>
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-900">
                            {b.quantity}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums text-emerald-700">
                            {b.freeQuantity > 0 ? `+${b.freeQuantity}` : '—'}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-700">
                            {formatCurrencyExact(b.unitPrice)}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-900">
                            {formatCurrencyExact(b.taxableAmount)}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-600">
                            {b.gstPercent > 0
                              ? `${b.gstPercent}% (${formatCurrencyExact(b.gstAmount)})`
                              : '—'}
                          </td>
                          <td className="py-2.5 pl-2 pr-3.5 text-right font-mono font-semibold tabular-nums text-slate-900">
                            {formatCurrencyExact(b.lineTotal)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row sm:items-end justify-between gap-3 text-xs">
                <div className="text-slate-600 space-y-0.5">
                  <p className="font-mono tabular-nums">
                    {summary.totalPaidQty} Paid
                    {summary.totalFreeQty > 0 ? ` + ${summary.totalFreeQty} Free` : ''} ·{' '}
                    {summary.itemCount} item{summary.itemCount === 1 ? '' : 's'}
                  </p>
                  {summary.gstSlabs.length > 0 && (
                    <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                      GST slabs:{' '}
                      {summary.gstSlabs
                        .map(
                          (s) =>
                            `${s.gstPercent}% (${formatCurrencyExact(s.gstAmount)})`
                        )
                        .join(' · ')}
                    </p>
                  )}
                </div>

                <div className="sm:min-w-[250px] space-y-1">
                  <div className="flex items-center justify-between gap-4 text-slate-600">
                    <span>Trade Value (Subtotal)</span>
                    <span className="font-mono tabular-nums text-slate-900">
                      {formatCurrencyExact(summary.tradeSubtotal)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-4 text-slate-600">
                    <span>GST (Separate)</span>
                    <span className="font-mono tabular-nums text-slate-900">
                      + {formatCurrencyExact(summary.totalGst)}
                    </span>
                  </div>
                  {summary.discountAmount > 0 && (
                    <>
                      <div className="flex items-center justify-between gap-4 pt-1 border-t border-slate-200 text-slate-800 font-medium">
                        <span>Total (Trade + GST)</span>
                        <span className="font-mono tabular-nums">
                          {formatCurrencyExact(summary.grossTotal)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-4 text-emerald-700">
                        <span>
                          Discount
                          {summary.discountType === 'percent' &&
                          summary.discountPercent > 0
                            ? ` (${summary.discountPercent}%)`
                            : ''}
                        </span>
                        <span className="font-mono tabular-nums">
                          − {formatCurrencyExact(summary.discountAmount)}
                        </span>
                      </div>
                    </>
                  )}
                  <div className="flex items-center justify-between gap-4 pt-1.5 border-t border-slate-200 text-sm font-semibold text-slate-900">
                    <span>
                      {summary.discountAmount > 0
                        ? 'Net Payable Total'
                        : 'Grand Total'}
                    </span>
                    <span className="font-mono tabular-nums">
                      {formatCurrencyExact(summary.grandTotal)}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="p-4 border border-slate-200 rounded-lg bg-slate-50 flex items-center justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-slate-600">Recorded Order Value</p>
                <p className="text-xs text-slate-500 mt-0.5">{order.purpose}</p>
              </div>
              <p className="font-mono text-lg font-semibold text-slate-900 tabular-nums">
                {formatCurrencyExact(summary.grandTotal)}
              </p>
            </div>
          )}

          {!whatsAppHref && (
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-2.5">
              No valid WhatsApp mobile number is saved for{' '}
              <span className="font-semibold">{order.dealerName}</span>. You can copy the
              order details below or add their phone number in Dealers.
            </p>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => void handleCopyMessage()}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 hover:border-slate-400 transition-colors whitespace-nowrap"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                  <span>Copied Order Summary</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Copy Order Summary</span>
                </>
              )}
            </button>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-lg whitespace-nowrap"
              >
                Done
              </button>
              {whatsAppHref && (
                <a
                  href={whatsAppHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0"
                >
                  <svg
                    className="w-4 h-4 shrink-0"
                    viewBox="0 0 24 24"
                    fill="currentColor"
                    aria-hidden="true"
                  >
                    <path d="M20.52 3.48A11.86 11.86 0 0 0 12.06 0C5.49 0 .14 5.35.14 11.92c0 2.1.55 4.15 1.6 5.96L0 24l6.29-1.65a11.88 11.88 0 0 0 5.77 1.47h.01c6.57 0 11.92-5.35 11.92-11.92 0-3.18-1.24-6.17-3.47-8.42ZM12.07 21.8h-.01a9.87 9.87 0 0 1-5.04-1.38l-.36-.21-3.73.98 1-3.64-.24-.37a9.86 9.86 0 0 1-1.52-5.26c0-5.46 4.44-9.9 9.91-9.9 2.65 0 5.13 1.03 7 2.9a9.83 9.83 0 0 1 2.9 7c0 5.46-4.45 9.88-9.91 9.88Zm5.43-7.41c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.07-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.8.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.22 3.08c.15.2 2.1 3.21 5.09 4.5.71.31 1.27.49 1.7.63.72.23 1.37.2 1.88.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.41-.07-.12-.27-.2-.57-.35Z" />
                  </svg>
                  <span>Send Order on WhatsApp</span>
                </a>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
