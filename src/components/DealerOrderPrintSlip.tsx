import { COMPANY_PROFILE } from '../data/companyProfile';
import { DealerOrderCopy } from '../utils/ordersTab';
import { formatInrExact } from '../utils/orderBilling';

interface DealerOrderPrintSlipProps {
  copy: DealerOrderCopy;
  className?: string;
}

/**
 * Renders a single Dealer-Wise Order Copy sized for an A5 Landscape sheet
 * (210mm x 148mm, printable area ~198mm x 136mm with 6mm page margins).
 */
export function DealerOrderPrintSlip({
  copy,
  className = '',
}: DealerOrderPrintSlipProps) {
  const addrLine = [copy.dealerAddress, copy.dealerCity].filter(Boolean).join(', ');
  const contactLine = [
    copy.dealerContactName ? `Attn: ${copy.dealerContactName}` : '',
    copy.dealerPhone ? `Ph: ${copy.dealerPhone}` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <article
      className={`a5-order-slip bg-white text-slate-900 border border-slate-300 flex flex-col justify-between p-4 ${className}`}
    >
      <div className="space-y-2.5">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 pb-2 border-b-[1.5px] border-slate-900">
          <div className="min-w-0">
            <h2 className="font-display text-sm font-bold tracking-tight text-slate-900 leading-tight">
              {COMPANY_PROFILE.name}
            </h2>
            <p className="text-[10px] text-slate-600 mt-0.5 leading-tight">
              {COMPANY_PROFILE.address}
            </p>
          </div>
          <div className="text-right shrink-0">
            <p className="font-display text-xs font-bold tracking-wide text-slate-900 leading-tight">
              DEALER ORDER COPY
            </p>
            <p className="font-mono text-[10px] text-slate-600 mt-0.5 tabular-nums">
              {copy.dateBasis === 'dispatch' ? 'Dispatch: ' : ''}
              {copy.dateLabel} · Ref: {copy.slipRef}
            </p>
          </div>
        </div>

        {/* Party & Dispatch Meta */}
        <div className="grid grid-cols-12 border border-slate-300 rounded-md bg-slate-50/70 text-[10px] overflow-hidden">
          <div className="col-span-7 p-2 border-r border-slate-300 min-w-0">
            <p className="text-[8.5px] font-semibold tracking-wide text-slate-500 uppercase">
              Party / Dealer
            </p>
            <p className="text-xs font-semibold text-slate-900 mt-0.5 truncate">
              {copy.dealerName}
              {copy.dealerCode ? (
                <span className="font-mono font-normal text-[10px] text-slate-600 ml-1">
                  ({copy.dealerCode})
                </span>
              ) : null}
            </p>
            {contactLine && (
              <p className="text-slate-700 mt-0.5 truncate">{contactLine}</p>
            )}
            {addrLine && (
              <p className="text-slate-600 mt-0.5 truncate">{addrLine}</p>
            )}
          </div>
          <div className="col-span-5 p-2 min-w-0 space-y-0.5">
            <p className="text-[8.5px] font-semibold tracking-wide text-slate-500 uppercase">
              Dispatch &amp; Order Info
            </p>
            <p className="text-slate-900 truncate">
              <span className="text-slate-500">Route:</span> {copy.routeName}
              <span className="text-slate-400"> · </span>
              <span className="text-slate-500">HQ:</span> {copy.hqName}
            </p>
            {copy.dateBasis === 'dispatch' ? (
              <p className="text-slate-900 font-semibold font-mono tabular-nums truncate">
                <span className="font-sans font-normal text-slate-500">Order Date:</span>{' '}
                {copy.orderDateLabel || copy.dateLabel}
              </p>
            ) : (
              copy.dispatchDateLabel && (
                <p className="text-slate-900 font-semibold font-mono tabular-nums truncate">
                  <span className="font-sans font-normal text-slate-500">Dispatch:</span>{' '}
                  {copy.dispatchDateLabel}
                </p>
              )
            )}
            <p className="text-slate-900 truncate">
              <span className="text-slate-500">By:</span>{' '}
              {copy.salespersonNames.join(', ')}
            </p>
            <p className="text-slate-600 truncate">
              {copy.purposes.join(', ')}
              {copy.orderCount > 1 ? ` · ${copy.orderCount} orders merged` : ''}
            </p>
            <p className="text-slate-900 truncate">
              <span className="text-slate-500">Dispatch Status:</span>{' '}
              <span className="font-semibold">
                {copy.hasMixedDispatchStatus
                  ? `Mixed (${copy.dispatchStatuses.join(', ')})`
                  : copy.dispatchStatus}
              </span>
            </p>
          </div>
        </div>

        {/* Itemized Table */}
        <table className="w-full border-collapse text-[10px] leading-tight">
          <thead>
            <tr className="bg-slate-900 text-white">
              <th className="py-1.5 px-1.5 text-center font-semibold border border-slate-900 w-7">
                #
              </th>
              <th className="py-1.5 px-2 text-left font-semibold border border-slate-900">
                Product Description
              </th>
              <th className="py-1.5 px-1.5 text-right font-semibold border border-slate-900 w-10">
                Qty
              </th>
              <th className="py-1.5 px-1.5 text-right font-semibold border border-slate-900 w-10">
                Free
              </th>
              <th className="py-1.5 px-1.5 text-right font-semibold border border-slate-900 w-16">
                Rate
              </th>
              <th className="py-1.5 px-1.5 text-right font-semibold border border-slate-900 w-18">
                Taxable
              </th>
              <th className="py-1.5 px-1.5 text-right font-semibold border border-slate-900 w-11">
                GST%
              </th>
              <th className="py-1.5 px-1.5 text-right font-semibold border border-slate-900 w-16">
                GST Amt
              </th>
              <th className="py-1.5 px-2 text-right font-semibold border border-slate-900 w-20">
                Total
              </th>
            </tr>
          </thead>
          <tbody>
            {copy.items.map((item, idx) => (
              <tr
                key={`${item.productId || item.productCode}-${idx}`}
                className={idx % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'}
              >
                <td className="py-1 px-1.5 text-center border border-slate-200 font-mono tabular-nums text-slate-500">
                  {idx + 1}
                </td>
                <td className="py-1 px-2 border border-slate-200 text-slate-900 font-medium">
                  {item.productName}
                  {item.packSize && item.packSize !== '—' ? (
                    <span className="font-normal text-slate-500 ml-1">
                      ({item.packSize})
                    </span>
                  ) : null}
                </td>
                <td className="py-1 px-1.5 text-right border border-slate-200 font-mono tabular-nums">
                  {item.quantity}
                </td>
                <td className="py-1 px-1.5 text-right border border-slate-200 font-mono tabular-nums text-slate-600">
                  {item.freeQuantity > 0 ? item.freeQuantity : '-'}
                </td>
                <td className="py-1 px-1.5 text-right border border-slate-200 font-mono tabular-nums">
                  {item.unitPrice.toFixed(2)}
                </td>
                <td className="py-1 px-1.5 text-right border border-slate-200 font-mono tabular-nums">
                  {item.taxableAmount.toFixed(2)}
                </td>
                <td className="py-1 px-1.5 text-right border border-slate-200 font-mono tabular-nums text-slate-600">
                  {item.gstPercent > 0 ? `${item.gstPercent}%` : '0%'}
                </td>
                <td className="py-1 px-1.5 text-right border border-slate-200 font-mono tabular-nums text-slate-600">
                  {item.gstAmount.toFixed(2)}
                </td>
                <td className="py-1 px-2 text-right border border-slate-200 font-mono tabular-nums font-semibold text-slate-900">
                  {item.lineTotal.toFixed(2)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Bottom Summary & Signature Strip */}
      <div className="mt-3 pt-2 space-y-4">
        <div className="grid grid-cols-12 gap-3 items-start text-[10px]">
          <div className="col-span-7 space-y-1">
            <p className="font-semibold text-slate-900 tabular-nums">
              {copy.totalFreeQty > 0
                ? `Total Qty: ${copy.totalPaidQty} Paid + ${copy.totalFreeQty} Free (${copy.totalPaidQty + copy.totalFreeQty} Units)`
                : `Total Qty: ${copy.totalPaidQty} Paid Unit${copy.totalPaidQty === 1 ? '' : 's'}`}
            </p>
            {copy.gstSlabs.length > 0 && (
              <p className="text-[9.5px] text-slate-600 font-mono tabular-nums leading-snug">
                {copy.gstSlabs
                  .map(
                    (s) =>
                      `GST ${s.gstPercent}%: Taxable ${formatInrExact(s.taxableAmount)} · Tax ${formatInrExact(s.gstAmount)}`
                  )
                  .join('  |  ')}
              </p>
            )}
            {copy.notes.length > 0 && (
              <p className="text-[9.5px] text-slate-600 italic leading-snug">
                Remarks: {copy.notes.join(' · ')}
              </p>
            )}
          </div>

          <div className="col-span-5 border border-slate-300 rounded-md bg-slate-50/70 p-2 space-y-1">
            <div className="flex items-center justify-between text-slate-600">
              <span>Trade Subtotal</span>
              <span className="font-mono tabular-nums">
                {formatInrExact(copy.tradeSubtotal)}
              </span>
            </div>
            <div className="flex items-center justify-between text-slate-600">
              <span>Total GST</span>
              <span className="font-mono tabular-nums">
                {formatInrExact(copy.totalGst)}
              </span>
            </div>
            {copy.discountAmount > 0 && (
              <div className="flex items-center justify-between text-slate-600">
                <span>Discount</span>
                <span className="font-mono tabular-nums">
                  -{formatInrExact(copy.discountAmount)}
                </span>
              </div>
            )}
            <div className="flex items-center justify-between pt-1 border-t border-slate-300 text-xs font-bold text-slate-900">
              <span>Net Payable</span>
              <span className="font-mono tabular-nums">
                {formatInrExact(copy.netTotal)}
              </span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-6 pt-3 text-[9.5px] text-slate-600">
          <div className="border-t border-slate-400 pt-1">Dealer Signature</div>
          <div className="border-t border-slate-400 pt-1 text-center">
            Sales Representative
          </div>
          <div className="border-t border-slate-400 pt-1 text-right">
            For {COMPANY_PROFILE.shortName}
          </div>
        </div>
      </div>
    </article>
  );
}
