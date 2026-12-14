import { FormEvent, useEffect, useRef, useState } from 'react';
import { AlertCircle, Check, LocateFixed, Search, X } from 'lucide-react';
import {
  CreditStatus,
  Dealer,
  DealerFormInput,
  DealerTier,
  Product,
  Route,
} from '../types';
import {
  PRODUCT_LIMITS,
  formatCurrencyExact,
  resolveProductOrderRate,
  hasValidGpsCoords,
  validateDealerInput,
} from '../utils/visitLogic';
import { AddressAutocompleteInput } from './AddressAutocompleteInput';

interface DealerModalProps {
  open: boolean;
  dealer?: Dealer | null;
  routes: Route[];
  products: Product[];
  profileHqName?: string;
  currentUserUid?: string;
  isAdmin?: boolean;
  isSupervisorOrAdmin?: boolean;
  onClose: () => void;
  onSubmit: (input: DealerFormInput, editingDealer: Dealer | null) => Promise<void> | void;
}

function buildInitialDealerForm(
  dealer: Dealer | null | undefined,
  routes: Route[]
): DealerFormInput {
  if (dealer) {
    const hasGps = hasValidGpsCoords(dealer.latitude, dealer.longitude);
    return {
      name: dealer.name,
      contactName: dealer.contactName,
      phone: dealer.phone,
      email: dealer.email,
      city: dealer.city,
      address: dealer.address,
      latitude: hasGps ? (dealer.latitude as number).toFixed(6) : '',
      longitude: hasGps ? (dealer.longitude as number).toFixed(6) : '',
      routeId: dealer.routeId,
      tier: dealer.tier,
      creditStatus: dealer.creditStatus,
      visitCadenceDays: String(dealer.visitCadenceDays),
      productIds: [...(dealer.productIds ?? [])],
      notes: dealer.notes,
    };
  }
  return {
    name: '',
    contactName: '',
    phone: '',
    email: '',
    city: '',
    address: '',
    latitude: '',
    longitude: '',
    routeId: routes[0]?.id ?? '',
    tier: 'Standard',
    creditStatus: 'Good',
    visitCadenceDays: '14',
    productIds: [],
    notes: '',
  };
}

export function DealerModal({
  open,
  dealer = null,
  routes,
  products,
  profileHqName,
  currentUserUid,
  isAdmin = false,
  isSupervisorOrAdmin = false,
  onClose,
  onSubmit,
}: DealerModalProps) {
  const isEditing = Boolean(dealer);
  const [form, setForm] = useState<DealerFormInput>(() =>
    buildInitialDealerForm(dealer, routes)
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [capturingGps, setCapturingGps] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [productSearch, setProductSearch] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const prevOpenRef = useRef(false);
  const prevDealerIdRef = useRef<string | null>(null);

  useEffect(() => {
    const currentDealerId = dealer?.id ?? null;
    if (open && (!prevOpenRef.current || prevDealerIdRef.current !== currentDealerId)) {
      setForm(buildInitialDealerForm(dealer, routes));
      setErrors({});
      setCapturingGps(false);
      setGpsError(null);
      setProductSearch('');
      setSubmitting(false);
      setSubmitError(null);
    }
    prevOpenRef.current = open;
    prevDealerIdRef.current = currentDealerId;
  }, [open, dealer, routes]);

  if (!open) return null;

  const updateField = <K extends keyof DealerFormInput>(
    key: K,
    value: DealerFormInput[K]
  ) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (errors[key]) setErrors((prev) => ({ ...prev, [key]: '' }));
  };

  const handleCaptureCurrentGps = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsError('Device geolocation is unavailable in this browser.');
      return;
    }
    setCapturingGps(true);
    setGpsError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setForm((prev) => ({
          ...prev,
          latitude: pos.coords.latitude.toFixed(6),
          longitude: pos.coords.longitude.toFixed(6),
        }));
        setErrors((prev) => ({ ...prev, latitude: '', longitude: '' }));
        setCapturingGps(false);
      },
      (err) => {
        setCapturingGps(false);
        setGpsError(
          err.code === 1
            ? 'Location permission was declined.'
            : 'Unable to read current GPS coordinates.'
        );
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const selectedRoute = routes.find((r) => r.id === form.routeId);
  const hasUnknownCurrentRoute = Boolean(
    isEditing && form.routeId && !selectedRoute
  );

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const nextErrors = validateDealerInput(form, {
      requireRoute: !isEditing && routes.length > 0,
    });
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      await onSubmit(form, dealer);
    } catch (err) {
      let friendly = 'Could not save dealer. Please check the fields and try again.';
      if (err instanceof Error) {
        try {
          const parsed = JSON.parse(err.message) as { error?: string };
          if (parsed?.error) friendly = parsed.error;
          else if (err.message) friendly = err.message;
        } catch {
          if (err.message) friendly = err.message;
        }
      }
      setSubmitError(friendly);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="dealer-modal-title"
    >
      <div
        className="fixed inset-0 bg-slate-900/30 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <h2 id="dealer-modal-title" className="text-base font-semibold text-slate-900">
              {isEditing ? 'Edit Dealer Account' : 'Add Dealer Account'}
            </h2>
            {dealer && (
              <p className="mt-0.5 text-xs font-mono text-slate-500">{dealer.code}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isEditing ? 'Close edit dealer dialog' : 'Close add dealer dialog'}
            className="p-1.5 text-slate-400 hover:text-slate-900 rounded-md"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} noValidate className="p-6 space-y-4">
          {submitError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800"
            >
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{submitError}</span>
            </div>
          )}
          <div>
            <label
              htmlFor="dealer-name"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Dealer Name
            </label>
            <input
              id="dealer-name"
              type="text"
              value={form.name}
              onChange={(e) => updateField('name', e.target.value)}
              placeholder="e.g., Kashi Medical Distributors"
              className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
            />
            {errors.name && <p className="mt-1 text-xs text-red-600">{errors.name}</p>}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="dealer-contact"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Primary Contact
              </label>
              <input
                id="dealer-contact"
                type="text"
                value={form.contactName}
                onChange={(e) => updateField('contactName', e.target.value)}
                placeholder="Full name"
                className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
              />
              {errors.contactName && (
                <p className="mt-1 text-xs text-red-600">{errors.contactName}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="dealer-city"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                City
              </label>
              <input
                id="dealer-city"
                type="text"
                value={form.city}
                onChange={(e) => updateField('city', e.target.value)}
                placeholder="e.g., Varanasi"
                className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
              />
              {errors.city && <p className="mt-1 text-xs text-red-600">{errors.city}</p>}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="dealer-phone"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Phone
              </label>
              <input
                id="dealer-phone"
                type="tel"
                value={form.phone}
                onChange={(e) => updateField('phone', e.target.value)}
                placeholder="+91 98390 12345"
                className="w-full px-3 py-2 text-sm font-mono text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="dealer-email"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Email
              </label>
              <input
                id="dealer-email"
                type="email"
                value={form.email}
                onChange={(e) => updateField('email', e.target.value)}
                placeholder="contact@dealer.in"
                className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
              />
              {errors.email && (
                <p className="mt-1 text-xs text-red-600">{errors.email}</p>
              )}
            </div>
          </div>

          <div>
            <label
              htmlFor="dealer-address"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Street Address
            </label>
            <AddressAutocompleteInput
              id="dealer-address"
              value={form.address}
              onChange={(val) => updateField('address', val)}
              onAddressSelect={(resolved) => {
                updateField('address', resolved.streetAddress);
                if (resolved.city) {
                  updateField('city', resolved.city);
                }
              }}
              placeholder="Search street address or enter manually"
              className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
            />
          </div>

          <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/60 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-medium text-slate-800">
                  GPS Coordinates (Optional)
                </p>
                <p className="text-[11px] text-slate-500">
                  Capture on-site GPS or enter coordinates for exact map pins.
                </p>
              </div>
              <div className="flex items-center gap-2">
                {(form.latitude || form.longitude) && (
                  <button
                    type="button"
                    onClick={() => {
                      updateField('latitude', '');
                      updateField('longitude', '');
                      setGpsError(null);
                    }}
                    className="text-xs font-medium text-slate-500 hover:text-slate-900"
                  >
                    Clear
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleCaptureCurrentGps}
                  disabled={capturingGps}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 hover:border-slate-400 disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  <LocateFixed className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{capturingGps ? 'Capturing...' : 'Capture Current GPS'}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="dealer-latitude"
                  className="block text-[11px] font-medium text-slate-600 mb-1"
                >
                  Latitude
                </label>
                <input
                  id="dealer-latitude"
                  type="text"
                  inputMode="decimal"
                  value={form.latitude ?? ''}
                  onChange={(e) => updateField('latitude', e.target.value)}
                  placeholder="e.g., 25.280900"
                  className="w-full px-3 py-1.5 text-xs font-mono tabular-nums text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
                />
                {errors.latitude && (
                  <p className="mt-1 text-xs text-red-600">{errors.latitude}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="dealer-longitude"
                  className="block text-[11px] font-medium text-slate-600 mb-1"
                >
                  Longitude
                </label>
                <input
                  id="dealer-longitude"
                  type="text"
                  inputMode="decimal"
                  value={form.longitude ?? ''}
                  onChange={(e) => updateField('longitude', e.target.value)}
                  placeholder="e.g., 82.999400"
                  className="w-full px-3 py-1.5 text-xs font-mono tabular-nums text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
                />
                {errors.longitude && (
                  <p className="mt-1 text-xs text-red-600">{errors.longitude}</p>
                )}
              </div>
            </div>

            {gpsError && <p className="text-xs text-amber-800">{gpsError}</p>}
          </div>

          <div>
            <label
              htmlFor="dealer-route"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Assigned Route
            </label>
            {routes.length > 0 ? (
              <>
                <select
                  id="dealer-route"
                  value={form.routeId}
                  onChange={(e) => updateField('routeId', e.target.value)}
                  className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
                >
                  <option value="">
                    {isEditing ? 'Unassigned Route' : 'Select a route...'}
                  </option>
                  {hasUnknownCurrentRoute && dealer && (
                    <option value={dealer.routeId}>
                      {dealer.routeName || dealer.routeId} (Current)
                    </option>
                  )}
                  {(() => {
                    const formatRouteOption = (route: Route) => {
                      const parts = [`${route.code} · ${route.name}`];
                      if (route.assignedUserName) {
                        parts.push(`— ${route.assignedUserName}`);
                      }
                      const meta: string[] = [];
                      if (route.hqName) meta.push(route.hqName);
                      if (route.visitDay) meta.push(route.visitDay);
                      if (route.status === 'Paused') meta.push('Paused');
                      return `${parts.join(' ')}${meta.length > 0 ? ` (${meta.join(' · ')})` : ''}`;
                    };

                    if (!isAdmin && isSupervisorOrAdmin && currentUserUid) {
                      const ownRoutes = routes.filter(
                        (r) =>
                          r.assignedUserId === currentUserUid ||
                          r.ownerId === currentUserUid
                      );
                      const subRoutes = routes.filter(
                        (r) =>
                          r.assignedUserId !== currentUserUid &&
                          r.ownerId !== currentUserUid
                      );
                      if (ownRoutes.length > 0 && subRoutes.length > 0) {
                        return (
                          <>
                            <optgroup label="My Routes">
                              {ownRoutes.map((route) => (
                                <option key={route.id} value={route.id}>
                                  {formatRouteOption(route)}
                                </option>
                              ))}
                            </optgroup>
                            <optgroup label="Subordinate Routes">
                              {subRoutes.map((route) => (
                                <option key={route.id} value={route.id}>
                                  {formatRouteOption(route)}
                                </option>
                              ))}
                            </optgroup>
                          </>
                        );
                      }
                    }

                    return routes.map((route) => (
                      <option key={route.id} value={route.id}>
                        {formatRouteOption(route)}
                      </option>
                    ));
                  })()}
                </select>
                {selectedRoute && (
                  <p className="mt-1 text-xs text-slate-500">
                    Linked HQ: {selectedRoute.hqName || 'Unassigned HQ'}
                    {selectedRoute.assignedUserName
                      ? ` · Assigned to ${selectedRoute.assignedUserName}`
                      : ''}
                    {selectedRoute.visitDay ? ` · ${selectedRoute.visitDay}` : ''}
                  </p>
                )}
                {isSupervisorOrAdmin && (
                  <p className="mt-1 text-[11px] text-slate-500">
                    {isAdmin
                      ? 'All organization routes are available — no beat or day restriction.'
                      : 'All routes mapped to you and your subordinates are available — no beat or day restriction.'}
                  </p>
                )}
                {errors.routeId && (
                  <p className="mt-1 text-xs text-red-600">{errors.routeId}</p>
                )}
              </>
            ) : (
              <div className="px-3 py-2.5 text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg leading-relaxed">
                {profileHqName
                  ? `No field routes assigned yet. This dealer will be saved under ${profileHqName}, and can be mapped to a route once assigned.`
                  : 'No field routes assigned yet. This dealer will be saved to your directory, and can be mapped to a route once assigned.'}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label
                htmlFor="dealer-tier"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Account Tier
              </label>
              <select
                id="dealer-tier"
                value={form.tier}
                onChange={(e) => updateField('tier', e.target.value as DealerTier)}
                className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
              >
                <option value="Platinum">Platinum</option>
                <option value="Gold">Gold</option>
                <option value="Standard">Standard</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="dealer-credit"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Credit Status
              </label>
              <select
                id="dealer-credit"
                value={form.creditStatus ?? 'Good'}
                onChange={(e) =>
                  updateField('creditStatus', e.target.value as CreditStatus)
                }
                className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
              >
                <option value="Good">Good</option>
                <option value="Review">Review</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="dealer-cadence"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Visit Cadence (days)
              </label>
              <input
                id="dealer-cadence"
                type="number"
                min="1"
                max="180"
                value={form.visitCadenceDays}
                onChange={(e) => updateField('visitCadenceDays', e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
              />
              {errors.visitCadenceDays && (
                <p className="mt-1 text-xs text-red-600">{errors.visitCadenceDays}</p>
              )}
            </div>
          </div>

          <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/50 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-medium text-slate-800">
                  Products Used ({(form.productIds ?? []).length})
                </p>
                <p className="text-[11px] text-slate-500">
                  Select products stocked or ordered by this dealer.
                </p>
              </div>
              {(form.productIds ?? []).length > 0 && (
                <button
                  type="button"
                  onClick={() => updateField('productIds', [])}
                  className="text-xs font-medium text-slate-500 hover:text-slate-900"
                >
                  Clear
                </button>
              )}
            </div>

            {products.length === 0 ? (
              <p className="text-xs text-slate-500">
                No products in catalog yet. Add products from the Products page to map them here.
              </p>
            ) : (
              <>
                {products.length > 5 && (
                  <div className="relative">
                    <Search
                      className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={productSearch}
                      onChange={(e) => setProductSearch(e.target.value)}
                      aria-label="Search products to map"
                      placeholder="Filter products by name or code..."
                      className="w-full pl-8 pr-3 py-1.5 text-xs text-slate-900 bg-white border border-slate-200 rounded-md placeholder:text-slate-400 focus:border-slate-400 focus:outline-none"
                    />
                  </div>
                )}

                <div className="max-h-40 overflow-y-auto divide-y divide-slate-100 rounded-md border border-slate-200 bg-white">
                  {(() => {
                    const q = productSearch.trim().toLowerCase();
                    const selectedSet = new Set(form.productIds ?? []);
                    const filtered = [...products]
                      .filter((p) => {
                        if (p.status === 'Discontinued' && !selectedSet.has(p.id)) {
                          return false;
                        }
                        if (!q) return true;
                        return `${p.code} ${p.name} ${p.category} ${p.packSize}`
                          .toLowerCase()
                          .includes(q);
                      })
                      .sort((a, b) => a.name.localeCompare(b.name));

                    if (filtered.length === 0) {
                      return (
                        <p className="p-3 text-xs text-slate-400 text-center">
                          No matching products found.
                        </p>
                      );
                    }

                    return filtered.map((product) => {
                      const checked = selectedSet.has(product.id);
                      const atMax =
                        !checked &&
                        selectedSet.size >= PRODUCT_LIMITS.maxPerDealer;
                      return (
                        <button
                          key={product.id}
                          type="button"
                          role="checkbox"
                          aria-checked={checked}
                          disabled={atMax}
                          onClick={() => {
                            const next = new Set(form.productIds ?? []);
                            if (next.has(product.id)) {
                              next.delete(product.id);
                            } else if (next.size < PRODUCT_LIMITS.maxPerDealer) {
                              next.add(product.id);
                            }
                            updateField('productIds', Array.from(next));
                          }}
                          className="w-full px-3 py-2 text-left flex items-center justify-between gap-2 hover:bg-slate-50 disabled:opacity-40 transition-colors"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-slate-900 truncate">
                              {product.name}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">
                              <span className="font-mono">{product.code}</span>
                              {product.packSize && (
                                <>
                                  <span aria-hidden="true"> · </span>
                                  <span>{product.packSize}</span>
                                </>
                              )}
                              {(product.tradePriceWithTax ?? 0) > 0 || (product.tradePrice ?? 0) > 0 ? (
                                <>
                                  <span aria-hidden="true"> · </span>
                                  <span className="font-mono tabular-nums text-slate-700">
                                    Trade {formatCurrencyExact(resolveProductOrderRate(product))}
                                  </span>
                                  {product.mrp > 0 && (
                                    <>
                                      <span aria-hidden="true"> · </span>
                                      <span className="font-mono tabular-nums">
                                        MRP {formatCurrencyExact(product.mrp)}
                                      </span>
                                    </>
                                  )}
                                </>
                              ) : (
                                product.mrp > 0 && (
                                  <>
                                    <span aria-hidden="true"> · </span>
                                    <span className="font-mono tabular-nums">
                                      {formatCurrencyExact(product.mrp)}
                                    </span>
                                  </>
                                )
                              )}
                            </div>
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
                    });
                  })()}
                </div>
              </>
            )}
          </div>

          <div>
            <label
              htmlFor="dealer-notes"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Account Notes
            </label>
            <textarea
              id="dealer-notes"
              rows={2}
              value={form.notes}
              onChange={(e) => updateField('notes', e.target.value)}
              placeholder="Preferred visit hours, warehouse entry notes..."
              className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none resize-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors"
            >
              {submitting
                ? 'Saving...'
                : isEditing
                  ? 'Save Changes'
                  : 'Save Dealer'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
