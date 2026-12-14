import { FormEvent, useEffect, useState } from 'react';
import { Check, LocateFixed, MapPin, Package, Pencil, PhoneCall, Plus, X } from 'lucide-react';
import { FollowUp, Product, Route, Visit } from '../types';
import {
  DealerWithStats,
  PRODUCT_LIMITS,
  formatCurrency,
  formatCurrencyExact,
  formatGpsCoords,
  formatShortDate,
  hasValidGpsCoords,
  isFollowUpOverdue,
  parseGpsCoordinatePair,
  resolveDealerProducts,
  resolveProductOrderRate,
} from '../utils/visitLogic';
import { StatusText } from './StatusText';
import { DealerContactActions } from './DealerContactActions';

interface DealerDetailDrawerProps {
  dealer: DealerWithStats | null;
  routes: Route[];
  products: Product[];
  todayIso: string;
  visits: Visit[];
  followUps: FollowUp[];
  onClose: () => void;
  onEditDealer?: (dealer: DealerWithStats) => void;
  onScheduleVisit: (dealerId: string) => void;
  onTelephonicOrder?: (dealerId: string) => void;
  onSelectVisit: (visit: Visit) => void;
  onOpenOnMap?: (dealerId: string) => void;
  onUpdateDealerLocation?: (
    dealer: DealerWithStats,
    latitude: number | null,
    longitude: number | null
  ) => Promise<void> | void;
  onUpdateDealerProducts?: (
    dealer: DealerWithStats,
    productIds: string[]
  ) => Promise<void> | void;
}

export function DealerDetailDrawer({
  dealer,
  routes,
  products,
  todayIso,
  visits,
  followUps,
  onClose,
  onEditDealer,
  onScheduleVisit,
  onTelephonicOrder,
  onSelectVisit,
  onOpenOnMap,
  onUpdateDealerLocation,
  onUpdateDealerProducts,
}: DealerDetailDrawerProps) {
  const [editingGps, setEditingGps] = useState(false);
  const [latInput, setLatInput] = useState('');
  const [lngInput, setLngInput] = useState('');
  const [gpsFieldErrors, setGpsFieldErrors] = useState<Record<string, string>>({});
  const [geoStatusError, setGeoStatusError] = useState<string | null>(null);
  const [capturingGps, setCapturingGps] = useState(false);
  const [savingGps, setSavingGps] = useState(false);
  const [editingProducts, setEditingProducts] = useState(false);
  const [draftProductIds, setDraftProductIds] = useState<string[]>([]);
  const [savingProducts, setSavingProducts] = useState(false);

  useEffect(() => {
    setEditingGps(false);
    setGpsFieldErrors({});
    setGeoStatusError(null);
    setCapturingGps(false);
    setSavingGps(false);
    setEditingProducts(false);
    setSavingProducts(false);
    setDraftProductIds([...(dealer?.productIds ?? [])]);
    if (dealer && hasValidGpsCoords(dealer.latitude, dealer.longitude)) {
      setLatInput((dealer.latitude as number).toFixed(6));
      setLngInput((dealer.longitude as number).toFixed(6));
    } else {
      setLatInput('');
      setLngInput('');
    }
  }, [dealer?.id, dealer?.latitude, dealer?.longitude]);

  if (!dealer) return null;

  const productsById = new Map(products.map((p) => [p.id, p]));
  const mappedProducts = resolveDealerProducts(dealer, productsById);

  const handleSaveProducts = async () => {
    if (!onUpdateDealerProducts) return;
    setSavingProducts(true);
    try {
      await onUpdateDealerProducts(dealer, draftProductIds);
      setEditingProducts(false);
    } finally {
      setSavingProducts(false);
    }
  };

  const formattedGps = formatGpsCoords(dealer.latitude, dealer.longitude);

  const handleOpenGpsEditor = () => {
    setLatInput(
      hasValidGpsCoords(dealer.latitude, dealer.longitude)
        ? (dealer.latitude as number).toFixed(6)
        : ''
    );
    setLngInput(
      hasValidGpsCoords(dealer.latitude, dealer.longitude)
        ? (dealer.longitude as number).toFixed(6)
        : ''
    );
    setGpsFieldErrors({});
    setGeoStatusError(null);
    setEditingGps(true);
  };

  const handleCaptureDeviceGps = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoStatusError('Device geolocation is unavailable in this browser.');
      return;
    }
    setCapturingGps(true);
    setGeoStatusError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatInput(pos.coords.latitude.toFixed(6));
        setLngInput(pos.coords.longitude.toFixed(6));
        setGpsFieldErrors({});
        setCapturingGps(false);
      },
      (err) => {
        setCapturingGps(false);
        setGeoStatusError(
          err.code === 1
            ? 'Location permission was declined.'
            : 'Unable to determine current GPS position.'
        );
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleSaveGps = async (e: FormEvent) => {
    e.preventDefault();
    if (!onUpdateDealerLocation) return;
    const parsed = parseGpsCoordinatePair(latInput, lngInput);
    if (Object.keys(parsed.errors).length > 0) {
      setGpsFieldErrors(parsed.errors);
      return;
    }
    setSavingGps(true);
    try {
      await onUpdateDealerLocation(dealer, parsed.latitude, parsed.longitude);
      setEditingGps(false);
    } finally {
      setSavingGps(false);
    }
  };

  const handleClearGps = async () => {
    if (!onUpdateDealerLocation) return;
    setSavingGps(true);
    try {
      await onUpdateDealerLocation(dealer, null, null);
      setLatInput('');
      setLngInput('');
      setGpsFieldErrors({});
      setGeoStatusError(null);
      setEditingGps(false);
    } finally {
      setSavingGps(false);
    }
  };

  const dealerVisits = visits
    .filter((v) => v.dealerId === dealer.id)
    .sort((a, b) => b.date.localeCompare(a.date));

  const openFollowUps = followUps.filter(
    (f) => f.dealerId === dealer.id && !f.completed
  );

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="dealer-drawer-title"
    >
      <div
        className="fixed inset-0 bg-slate-900/20 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-md bg-white border-l border-slate-200 h-full flex flex-col shadow-xl">
        <div className="flex items-start justify-between px-6 py-5 border-b border-slate-200">
          <div className="min-w-0 pr-4">
            <h2
              id="dealer-drawer-title"
              className="text-base font-semibold text-slate-900 truncate"
            >
              {dealer.name}
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              <span className="font-mono">{dealer.code}</span>
              <span aria-hidden="true"> · </span>
              <span>{dealer.routeName || 'Unassigned Route'}</span>
              <span aria-hidden="true"> · </span>
              <span>{dealer.tier}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dealer profile"
            className="p-1.5 text-slate-400 hover:text-slate-900 rounded-md"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-6 space-y-6">
          <dl className="grid grid-cols-2 gap-y-4 gap-x-6 pb-6 border-b border-slate-200 text-xs">
            <div>
              <dt className="text-slate-500">Primary Contact</dt>
              <dd className="mt-1 font-medium text-slate-900">{dealer.contactName}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Total Orders</dt>
              <dd className="mt-1 font-mono font-medium text-slate-900 tabular-nums">
                {formatCurrency(dealer.totalOrderValue)}
              </dd>
            </div>
            <div className="col-span-2">
              <dt className="text-slate-500">Assigned Route</dt>
              <dd className="mt-1 font-medium text-slate-900">
                {(() => {
                  const assignedRoute = routes.find((r) => r.id === dealer.routeId);
                  return assignedRoute
                    ? `${assignedRoute.code} — ${assignedRoute.name}`
                    : dealer.routeName || 'Unassigned Route';
                })()}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Headquarters (HQ)</dt>
              <dd className="mt-1 text-slate-900">
                {dealer.hqName || 'Unassigned HQ'}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Credit Status</dt>
              <dd className="mt-1 font-medium text-slate-900">
                {dealer.creditStatus}
              </dd>
            </div>
            <div className="col-span-2 flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <dt className="text-slate-500">Phone</dt>
                <dd className="mt-1 font-mono text-slate-900 tabular-nums">
                  {dealer.phone || '—'}
                </dd>
              </div>
              {dealer.phone && (
                <DealerContactActions
                  dealerName={dealer.name}
                  phone={dealer.phone}
                  variant="button"
                />
              )}
            </div>
            <div className="col-span-2">
              <dt className="text-slate-500">Email</dt>
              <dd className="mt-1 text-slate-900 truncate">
                {dealer.email || '—'}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Visit Cadence</dt>
              <dd className="mt-1 font-mono text-slate-900 tabular-nums">
                Every {dealer.visitCadenceDays} days
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Account Tier</dt>
              <dd className="mt-1 font-medium text-slate-900">{dealer.tier}</dd>
            </div>
            <div className="col-span-2">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500">Address</dt>
                {onOpenOnMap && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenOnMap(dealer.id);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-slate-900 underline underline-offset-2"
                  >
                    <MapPin className="w-3 h-3" aria-hidden="true" />
                    <span>View on Map</span>
                  </button>
                )}
              </div>
              <dd className="mt-1 text-slate-900">
                {dealer.address ? `${dealer.address}, ${dealer.city}` : dealer.city}
              </dd>
            </div>

            <div className="col-span-2 pt-3 border-t border-slate-100">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500">GPS Location</dt>
                {onUpdateDealerLocation && !editingGps && (
                  <button
                    type="button"
                    onClick={handleOpenGpsEditor}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-slate-900 underline underline-offset-2"
                  >
                    <LocateFixed className="w-3 h-3" aria-hidden="true" />
                    <span>{formattedGps ? 'Edit GPS' : 'Add GPS'}</span>
                  </button>
                )}
              </div>

              {!editingGps ? (
                <dd className="mt-1">
                  {formattedGps ? (
                    <span className="font-mono text-slate-900 tabular-nums">
                      {formattedGps}
                    </span>
                  ) : (
                    <span className="text-slate-400">Not recorded</span>
                  )}
                </dd>
              ) : (
                <dd className="mt-2">
                  <form
                    onSubmit={(e) => void handleSaveGps(e)}
                    noValidate
                    className="p-3 rounded-lg border border-slate-200 bg-slate-50/70 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={handleCaptureDeviceGps}
                        disabled={capturingGps || savingGps}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 hover:border-slate-400 disabled:opacity-50 transition-colors"
                      >
                        <LocateFixed className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>
                          {capturingGps ? 'Capturing...' : 'Use Current GPS'}
                        </span>
                      </button>

                      {formattedGps && (
                        <button
                          type="button"
                          onClick={() => void handleClearGps()}
                          disabled={savingGps}
                          className="text-xs font-medium text-red-600 hover:text-red-700 disabled:opacity-50"
                        >
                          Remove GPS
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label
                          htmlFor="drawer-dealer-lat"
                          className="block text-[11px] font-medium text-slate-600 mb-1"
                        >
                          Latitude
                        </label>
                        <input
                          id="drawer-dealer-lat"
                          type="text"
                          inputMode="decimal"
                          value={latInput}
                          onChange={(e) => {
                            setLatInput(e.target.value);
                            if (gpsFieldErrors.latitude) {
                              setGpsFieldErrors((prev) => ({ ...prev, latitude: '' }));
                            }
                          }}
                          placeholder="25.280900"
                          className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-900 bg-white border border-slate-200 rounded-md focus:border-slate-500 focus:outline-none"
                        />
                        {gpsFieldErrors.latitude && (
                          <p className="mt-1 text-[11px] text-red-600">
                            {gpsFieldErrors.latitude}
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor="drawer-dealer-lng"
                          className="block text-[11px] font-medium text-slate-600 mb-1"
                        >
                          Longitude
                        </label>
                        <input
                          id="drawer-dealer-lng"
                          type="text"
                          inputMode="decimal"
                          value={lngInput}
                          onChange={(e) => {
                            setLngInput(e.target.value);
                            if (gpsFieldErrors.longitude) {
                              setGpsFieldErrors((prev) => ({ ...prev, longitude: '' }));
                            }
                          }}
                          placeholder="82.999400"
                          className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-900 bg-white border border-slate-200 rounded-md focus:border-slate-500 focus:outline-none"
                        />
                        {gpsFieldErrors.longitude && (
                          <p className="mt-1 text-[11px] text-red-600">
                            {gpsFieldErrors.longitude}
                          </p>
                        )}
                      </div>
                    </div>

                    {geoStatusError && (
                      <p className="text-[11px] text-amber-800">{geoStatusError}</p>
                    )}

                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setEditingGps(false)}
                        disabled={savingGps}
                        className="px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={savingGps}
                        className="px-3 py-1 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50 transition-colors"
                      >
                        {savingGps ? 'Saving...' : 'Save GPS'}
                      </button>
                    </div>
                  </form>
                </dd>
              )}
            </div>
          </dl>

          <div className="pb-6 border-b border-slate-200 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
                <Package className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                <span>Products Used ({mappedProducts.length})</span>
              </p>
              {onUpdateDealerProducts && products.length > 0 && !editingProducts && (
                <button
                  type="button"
                  onClick={() => {
                    setDraftProductIds([...(dealer.productIds ?? [])]);
                    setEditingProducts(true);
                  }}
                  className="text-xs font-medium text-slate-700 hover:text-slate-900 underline underline-offset-2"
                >
                  {mappedProducts.length > 0 ? 'Edit Products' : 'Map Products'}
                </button>
              )}
            </div>

            {!editingProducts ? (
              mappedProducts.length === 0 ? (
                <p className="text-xs text-slate-400">
                  No products mapped to this dealer yet.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {mappedProducts.map((product) => (
                    <li
                      key={product.id}
                      className="py-2 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-slate-900 truncate">
                          {product.name}
                        </p>
                        <p className="text-slate-500 mt-0.5 truncate">
                          <span className="font-mono">{product.code}</span>
                          <span aria-hidden="true"> · </span>
                          <span>{product.category}</span>
                          {product.packSize && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span>{product.packSize}</span>
                            </>
                          )}
                        </p>
                      </div>
                      <div className="text-right font-mono tabular-nums shrink-0">
                        {(() => {
                          const tradeRate =
                            (product.tradePriceWithTax ?? 0) > 0
                              ? product.tradePriceWithTax!
                              : (product.tradePrice ?? 0) > 0
                                ? resolveProductOrderRate(product)
                                : 0;
                          if (tradeRate > 0) {
                            return (
                              <>
                                <div className="text-slate-900 font-medium">
                                  {formatCurrencyExact(tradeRate)}
                                </div>
                                {product.mrp > 0 && (
                                  <div className="text-[10px] text-slate-400">
                                    MRP {formatCurrencyExact(product.mrp)}
                                  </div>
                                )}
                              </>
                            );
                          }
                          return (
                            <span className="text-slate-700">
                              {product.mrp > 0 ? formatCurrencyExact(product.mrp) : '—'}
                            </span>
                          );
                        })()}
                      </div>
                    </li>
                  ))}
                </ul>
              )
            ) : (
              <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/70 space-y-2.5">
                <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 rounded-md border border-slate-200 bg-white">
                  {[...products]
                    .filter(
                      (p) =>
                        p.status === 'Active' || draftProductIds.includes(p.id)
                    )
                    .sort((a, b) => a.name.localeCompare(b.name))
                    .map((product) => {
                      const checked = draftProductIds.includes(product.id);
                      const atMax =
                        !checked &&
                        draftProductIds.length >= PRODUCT_LIMITS.maxPerDealer;
                      return (
                        <button
                          key={product.id}
                          type="button"
                          role="checkbox"
                          aria-checked={checked}
                          disabled={savingProducts || atMax}
                          onClick={() => {
                            setDraftProductIds((prev) =>
                              prev.includes(product.id)
                                ? prev.filter((id) => id !== product.id)
                                : [...prev, product.id]
                            );
                          }}
                          className="w-full px-3 py-2 text-left flex items-center justify-between gap-2 hover:bg-slate-50 disabled:opacity-40 transition-colors"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-slate-900 truncate">
                              {product.name}
                            </p>
                            <p className="text-[11px] text-slate-500 truncate">
                              <span className="font-mono">{product.code}</span>
                              {product.packSize ? ` · ${product.packSize}` : ''}
                            </p>
                          </div>
                          <span
                            aria-hidden="true"
                            className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border ${
                              checked
                                ? 'bg-slate-900 border-slate-900 text-white'
                                : 'bg-white border-slate-300'
                            }`}
                          >
                            {checked && <Check className="w-3 h-3" />}
                          </span>
                        </button>
                      );
                    })}
                </div>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={savingProducts}
                    onClick={() => setEditingProducts(false)}
                    className="px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={savingProducts}
                    onClick={() => void handleSaveProducts()}
                    className="px-3 py-1 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50 transition-colors"
                  >
                    {savingProducts ? 'Saving...' : 'Save Products'}
                  </button>
                </div>
              </div>
            )}
          </div>

          {dealer.notes && (
            <div className="pb-6 border-b border-slate-200 space-y-1">
              <p className="text-xs font-medium text-slate-500">Account Notes</p>
              <p className="text-sm text-slate-700 leading-relaxed">{dealer.notes}</p>
            </div>
          )}

          {openFollowUps.length > 0 && (
            <div className="pb-6 border-b border-slate-200 space-y-2.5">
              <p className="text-xs font-medium text-slate-500">
                Open Follow-ups ({openFollowUps.length})
              </p>
              <ul className="space-y-2">
                {openFollowUps.map((f) => {
                  const overdue = isFollowUpOverdue(f, todayIso);
                  return (
                    <li key={f.id} className="text-xs">
                      <p className="text-slate-900 font-medium">{f.title}</p>
                      <p
                        className={`font-mono tabular-nums mt-0.5 ${
                          overdue ? 'text-red-600' : 'text-slate-500'
                        }`}
                      >
                        {overdue ? 'Overdue · ' : 'Due '}
                        {formatShortDate(f.dueDate, todayIso)}
                      </p>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          <div className="space-y-3">
            <p className="text-xs font-medium text-slate-500">
              Visit History ({dealerVisits.length})
            </p>
            {dealerVisits.length === 0 ? (
              <p className="text-xs text-slate-400">No visits logged for this dealer yet.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {dealerVisits.map((v) => (
                  <li key={v.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onSelectVisit(v);
                        }}
                        className="text-left text-xs font-medium text-slate-900 hover:underline block truncate"
                      >
                        {v.purpose}
                      </button>
                      <div className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500">
                        <span className="font-mono tabular-nums">
                          {formatShortDate(v.date, todayIso)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <StatusText status={v.status} />
                      </div>
                    </div>
                    <span className="font-mono text-xs text-slate-700 tabular-nums shrink-0">
                      {v.orderValue > 0 ? formatCurrency(v.orderValue) : '—'}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
          {onEditDealer ? (
            <button
              type="button"
              onClick={() => {
                onClose();
                onEditDealer(dealer);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 hover:border-slate-400 transition-colors whitespace-nowrap"
            >
              <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Edit</span>
            </button>
          ) : (
            <span />
          )}
          <div className="flex items-center gap-2 ml-auto">
            {onTelephonicOrder && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onTelephonicOrder(dealer.id);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-emerald-800 bg-white border border-emerald-300 rounded-lg hover:bg-emerald-50 hover:border-emerald-400 transition-colors whitespace-nowrap"
              >
                <PhoneCall className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Telephonic Order</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onClose();
                onScheduleVisit(dealer.id);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Schedule Visit</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
