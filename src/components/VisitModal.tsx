import { FormEvent, useEffect, useMemo, useState } from 'react';
import { PhoneCall, Search, X } from 'lucide-react';
import {
  Dealer,
  OrderDiscountInput,
  Product,
  Route,
  UserProfile,
  Visit,
  VisitFormInput,
  VisitOrderItem,
  VisitPurpose,
  VisitStatus,
} from '../types';
import {
  formatCurrencyExact,
  getCurrentTimeHHMM,
  getDealersForSelectedPersonAndRoute,
  getDealersForTelephonicOrder,
  getDefaultDispatchDateForDealer,
  getRoutesAssignedToPerson,
  validateVisitInput,
} from '../utils/visitLogic';
import {
  DEFAULT_ORDER_DISCOUNT,
  calculateOrderSummary,
} from '../utils/orderBilling';
import { formatRoleBadge } from '../utils/roleHierarchy';
import { VisitOrderEditor } from './VisitOrderEditor';

export type VisitModalMode = 'visit' | 'telephonic';

interface VisitModalProps {
  open: boolean;
  mode?: VisitModalMode;
  todayIso: string;
  dealers: Dealer[];
  routes?: Route[];
  visits?: Visit[];
  products: Product[];
  dailyRoute?: Route | null;
  initialDealerId?: string;
  currentUserId?: string;
  schedulableUsers?: UserProfile[];
  onClose: () => void;
  onSubmit: (input: VisitFormInput) => void;
}

const PURPOSES: VisitPurpose[] = [
  'Order Collection',
  'Telephonic Order',
  'Quarterly Review',
  'Stock Audit',
  'New Lineup Pitch',
  'Display Inspection',
  'Payment Follow-up',
];

export function VisitModal({
  open,
  mode = 'visit',
  todayIso,
  dealers,
  routes = [],
  visits = [],
  products,
  dailyRoute = null,
  initialDealerId,
  currentUserId,
  schedulableUsers,
  onClose,
  onSubmit,
}: VisitModalProps) {
  const isTelephonicMode = mode === 'telephonic';
  const canAssignOthers = Boolean(schedulableUsers && schedulableUsers.length > 1);
  const [assignedOwnerId, setAssignedOwnerId] = useState(currentUserId ?? '');
  const [selectedRouteId, setSelectedRouteId] = useState<string>('all');
  const [dealerId, setDealerId] = useState(initialDealerId ?? '');
  const [dealerSearch, setDealerSearch] = useState('');
  const [unscheduledOnly, setUnscheduledOnly] = useState(true);
  const [date, setDate] = useState(todayIso);
  const [purpose, setPurpose] = useState<VisitPurpose>('Order Collection');
  const [status, setStatus] = useState<VisitStatus>('Scheduled');
  const [orderValue, setOrderValue] = useState('');
  const [orderItems, setOrderItems] = useState<VisitOrderItem[]>([]);
  const [orderDiscount, setOrderDiscount] = useState<OrderDiscountInput>(
    DEFAULT_ORDER_DISCOUNT
  );
  const [newlyMappedProductIds, setNewlyMappedProductIds] = useState<string[]>([]);
  const [dispatchDate, setDispatchDate] = useState('');
  const [dispatchDateTouched, setDispatchDateTouched] = useState(false);
  const [notes, setNotes] = useState('');
  const [followUpTitle, setFollowUpTitle] = useState('');
  const [followUpDueDate, setFollowUpDueDate] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const usersById = useMemo(
    () => new Map((schedulableUsers ?? []).map((u) => [u.uid, u])),
    [schedulableUsers]
  );

  useEffect(() => {
    if (open) {
      const initialDealer = initialDealerId
        ? dealers.find((d) => d.id === initialDealerId)
        : undefined;
      const schedulableIds = new Set((schedulableUsers ?? []).map((u) => u.uid));
      const dailyRouteOwnerUid = dailyRoute?.assignedUserId || dailyRoute?.ownerId || '';
      let defaultAssignee = currentUserId ?? schedulableUsers?.[0]?.uid ?? '';
      if (initialDealer && schedulableIds.has(initialDealer.ownerId)) {
        defaultAssignee = initialDealer.ownerId;
      } else if (isTelephonicMode && canAssignOthers) {
        defaultAssignee = 'all';
      } else if (
        !isTelephonicMode &&
        canAssignOthers &&
        dailyRouteOwnerUid &&
        schedulableIds.has(dailyRouteOwnerUid)
      ) {
        defaultAssignee = dailyRouteOwnerUid;
      } else if (
        canAssignOthers &&
        defaultAssignee &&
        !dealers.some((d) => d.ownerId === defaultAssignee) &&
        !routes.some(
          (r) => r.assignedUserId === defaultAssignee || r.ownerId === defaultAssignee
        )
      ) {
        defaultAssignee = 'all';
      }
      setAssignedOwnerId(defaultAssignee);

      const effectivePersonId = canAssignOthers ? defaultAssignee : currentUserId ?? '';
      const defaultPersonRoutes = getRoutesAssignedToPerson(
        routes,
        effectivePersonId,
        usersById.get(effectivePersonId)
      );
      const appliesDailyRoute = Boolean(
        !isTelephonicMode &&
          dailyRoute &&
          defaultPersonRoutes.some((r) => r.id === dailyRoute.id)
      );

      let defaultRouteFilter = 'all';
      if (!isTelephonicMode) {
        if (initialDealer?.routeId) {
          defaultRouteFilter = defaultPersonRoutes.some(
            (r) => r.id === initialDealer.routeId
          )
            ? initialDealer.routeId
            : 'all';
        } else if (appliesDailyRoute && dailyRoute) {
          defaultRouteFilter = dailyRoute.id;
        }
      }
      setSelectedRouteId(defaultRouteFilter);
      setDealerSearch('');
      setUnscheduledOnly(!initialDealerId);
      setDealerId(initialDealerId ?? '');
      setDate(todayIso);
      setPurpose(isTelephonicMode ? 'Telephonic Order' : 'Order Collection');
      setStatus(isTelephonicMode ? 'Completed' : 'Scheduled');
      setOrderValue('');
      setOrderItems([]);
      setOrderDiscount(DEFAULT_ORDER_DISCOUNT);
      setNewlyMappedProductIds([]);
      setDispatchDate(
        getDefaultDispatchDateForDealer(initialDealer, routes, todayIso).date
      );
      setDispatchDateTouched(false);
      setNotes('');
      setFollowUpTitle('');
      setFollowUpDueDate('');
      setErrors({});
    }
  }, [
    open,
    mode,
    isTelephonicMode,
    initialDealerId,
    todayIso,
    dailyRoute?.id,
    currentUserId,
    canAssignOthers,
  ]);

  const effectiveSelectedPersonId = canAssignOthers
    ? assignedOwnerId
    : currentUserId ?? '';

  const selectedPersonProfile =
    effectiveSelectedPersonId && effectiveSelectedPersonId !== 'all'
      ? usersById.get(effectiveSelectedPersonId)
      : undefined;

  const personAssignedRoutes = useMemo(
    () =>
      getRoutesAssignedToPerson(
        routes,
        effectiveSelectedPersonId,
        selectedPersonProfile
      ),
    [routes, effectiveSelectedPersonId, selectedPersonProfile]
  );

  const { personDealers: assigneeDealers, filteredDealers: routeFilteredDealers } =
    useMemo(
      () =>
        getDealersForSelectedPersonAndRoute({
          dealers,
          personRoutes: personAssignedRoutes,
          selectedPersonId: effectiveSelectedPersonId,
          selectedRouteId: isTelephonicMode ? 'all' : selectedRouteId,
          pinnedDealerId: initialDealerId,
        }),
      [
        dealers,
        personAssignedRoutes,
        effectiveSelectedPersonId,
        isTelephonicMode,
        selectedRouteId,
        initialDealerId,
      ]
    );

  const selectedDealer = useMemo(
    () => dealers.find((d) => d.id === dealerId),
    [dealers, dealerId]
  );

  const selectedDealerOwner = selectedDealer
    ? usersById.get(selectedDealer.ownerId)
    : undefined;

  const telephonicAllOptions = useMemo(
    () =>
      isTelephonicMode
        ? getDealersForTelephonicOrder(
            assigneeDealers,
            visits,
            date,
            dailyRoute?.id ?? null,
            { unscheduledOnly: false }
          )
        : [],
    [isTelephonicMode, assigneeDealers, visits, date, dailyRoute?.id]
  );

  const unscheduledDealerCount = useMemo(
    () => telephonicAllOptions.filter((o) => !o.isScheduledToday).length,
    [telephonicAllOptions]
  );

  const telephonicDisplayedOptions = useMemo(() => {
    if (!isTelephonicMode) return [];
    const effectiveUnscheduledOnly =
      unscheduledOnly && unscheduledDealerCount > 0 && !initialDealerId;
    const filtered = getDealersForTelephonicOrder(
      assigneeDealers,
      visits,
      date,
      dailyRoute?.id ?? null,
      {
        unscheduledOnly: effectiveUnscheduledOnly,
        search: dealerSearch,
      }
    );
    if (
      dealerId &&
      !filtered.some((opt) => opt.dealer.id === dealerId)
    ) {
      const selectedOpt = telephonicAllOptions.find(
        (opt) => opt.dealer.id === dealerId
      );
      if (selectedOpt) {
        return [selectedOpt, ...filtered];
      }
    }
    return filtered;
  }, [
    isTelephonicMode,
    unscheduledOnly,
    unscheduledDealerCount,
    initialDealerId,
    assigneeDealers,
    visits,
    date,
    dailyRoute?.id,
    dealerSearch,
    dealerId,
    telephonicAllOptions,
  ]);

  const hasOrderItems = orderItems.length > 0;
  const orderSummary = useMemo(
    () => calculateOrderSummary(orderItems, 0, orderDiscount),
    [orderItems, orderDiscount]
  );
  const autoOrderTotal = orderSummary.grandTotal;

  const defaultDispatchInfo = useMemo(
    () => getDefaultDispatchDateForDealer(selectedDealer, routes, date),
    [selectedDealer, routes, date]
  );

  // Keep dispatch date synced to the next visiting day of the route until manually changed
  useEffect(() => {
    if (open && !dispatchDateTouched) {
      setDispatchDate(defaultDispatchInfo.date);
    }
  }, [open, dispatchDateTouched, defaultDispatchInfo.date]);

  if (!open) return null;

  const selectedRouteObj =
    selectedRouteId !== 'all'
      ? personAssignedRoutes.find((r) => r.id === selectedRouteId) ?? null
      : null;

  const displayedDealers = isTelephonicMode
    ? telephonicDisplayedOptions.map((o) => o.dealer)
    : routeFilteredDealers;

  const selectedAssigneeProfile = selectedPersonProfile;

  const isTelephonicSubmission =
    isTelephonicMode || purpose === 'Telephonic Order';

  const numericOrderVal = hasOrderItems
    ? autoOrderTotal
    : Number(orderValue || 0);
  const hasAnyOrder = hasOrderItems || (Number.isFinite(numericOrderVal) && numericOrderVal > 0);
  const showDispatchField =
    isTelephonicSubmission || purpose === 'Order Collection' || hasAnyOrder;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const resolvedOrderValue = hasOrderItems ? String(autoOrderTotal) : orderValue;
    const resolvedDispatchDate =
      hasAnyOrder || (showDispatchField && hasAnyOrder)
        ? dispatchDate.trim() || defaultDispatchInfo.date
        : '';
    const input: VisitFormInput = {
      dealerId,
      assignedOwnerId:
        canAssignOthers && assignedOwnerId !== 'all' ? assignedOwnerId : undefined,
      date,
      scheduledTime: getCurrentTimeHHMM(),
      purpose: isTelephonicMode ? 'Telephonic Order' : purpose,
      status,
      orderValue: resolvedOrderValue,
      orderItems,
      discountType: hasOrderItems ? orderSummary.discountType : 'percent',
      discountPercent: hasOrderItems ? orderSummary.discountPercent : 0,
      discountAmount: hasOrderItems ? orderSummary.discountAmount : 0,
      dispatchDate: resolvedDispatchDate,
      newlyMappedProductIds,
      notes,
      followUpTitle,
      followUpDueDate,
    };
    const nextErrors = validateVisitInput(input, {
      requireOrder: isTelephonicSubmission,
    });
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }
    onSubmit(input);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="visit-modal-title"
    >
      <div
        className="fixed inset-0 bg-slate-900/30 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-3xl bg-white border border-slate-200 rounded-xl shadow-xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-slate-200">
          <div>
            <div className="flex items-center gap-2">
              {isTelephonicMode && (
                <PhoneCall
                  className="w-4 h-4 text-emerald-700 shrink-0"
                  aria-hidden="true"
                />
              )}
              <h2 id="visit-modal-title" className="text-base font-semibold text-slate-900">
                {isTelephonicMode ? 'Add Telephonic Order' : 'Log Dealer Visit'}
              </h2>
            </div>
            {isTelephonicMode && (
              <p className="mt-0.5 text-xs text-slate-500">
                Record a phone order for any unscheduled or off-route dealer. All routes are available below.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={
              isTelephonicMode
                ? 'Close telephonic order dialog'
                : 'Close log visit dialog'
            }
            className="p-1.5 text-slate-400 hover:text-slate-900 rounded-md"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="p-6 space-y-4">
          {canAssignOthers && schedulableUsers && (
            <div>
              <label
                htmlFor="visit-assignee"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                {isTelephonicMode
                  ? 'Record Order For (Self or Subordinate)'
                  : 'Assign Visit To (Self or Subordinate)'}
              </label>
              <select
                id="visit-assignee"
                value={assignedOwnerId}
                onChange={(e) => {
                  const nextOwner = e.target.value;
                  setAssignedOwnerId(nextOwner);
                  setDealerSearch('');
                  const nextPersonRoutes = getRoutesAssignedToPerson(
                    routes,
                    nextOwner,
                    usersById.get(nextOwner)
                  );
                  const nextRouteStillValid =
                    selectedRouteId !== 'all' &&
                    nextPersonRoutes.some((r) => r.id === selectedRouteId);
                  const nextRouteId = nextRouteStillValid ? selectedRouteId : 'all';
                  setSelectedRouteId(nextRouteId);

                  if (dealerId) {
                    const { filteredDealers: nextDealers } =
                      getDealersForSelectedPersonAndRoute({
                        dealers,
                        personRoutes: nextPersonRoutes,
                        selectedPersonId: nextOwner,
                        selectedRouteId: isTelephonicMode ? 'all' : nextRouteId,
                      });
                    if (!nextDealers.some((d) => d.id === dealerId)) {
                      setDealerId('');
                      setOrderItems([]);
                      setOrderDiscount(DEFAULT_ORDER_DISCOUNT);
                      setNewlyMappedProductIds([]);
                    }
                  }
                }}
                className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
              >
                <option value="all">
                  All Team — Self &amp; Subordinates ({dealers.length} dealer
                  {dealers.length === 1 ? '' : 's'})
                </option>
                {schedulableUsers.map((u) => {
                  const uRoutes = getRoutesAssignedToPerson(routes, u.uid, u);
                  const { personDealers: uDealers } = getDealersForSelectedPersonAndRoute({
                    dealers,
                    personRoutes: uRoutes,
                    selectedPersonId: u.uid,
                    selectedRouteId: 'all',
                  });
                  const selfTag = u.uid === currentUserId ? ' (You)' : '';
                  return (
                    <option key={u.uid} value={u.uid}>
                      [{formatRoleBadge(u.role)}] {u.displayName || u.email}
                      {selfTag} · {uRoutes.length} route{uRoutes.length === 1 ? '' : 's'} ·{' '}
                      {uDealers.length} dealer{uDealers.length === 1 ? '' : 's'}
                    </option>
                  );
                })}
              </select>
            </div>
          )}

          {!isTelephonicMode && (
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                <label
                  htmlFor="visit-route-filter"
                  className="block text-xs font-medium text-slate-700"
                >
                  {canAssignOthers
                    ? selectedAssigneeProfile
                      ? `Filter by Route (Assigned to ${selectedAssigneeProfile.displayName})`
                      : 'Filter by Route (All Team Routes)'
                    : 'Filter by Route (Your Assigned Routes)'}
                </label>
                <div className="flex items-center gap-2 text-[11px] text-slate-500">
                  <span className="tabular-nums">
                    {personAssignedRoutes.length} route
                    {personAssignedRoutes.length === 1 ? '' : 's'}
                  </span>
                  {selectedRouteId !== 'all' && (
                    <button
                      type="button"
                      onClick={() => setSelectedRouteId('all')}
                      className="font-medium text-slate-800 underline underline-offset-2 hover:text-slate-600 whitespace-nowrap"
                    >
                      All routes
                    </button>
                  )}
                </div>
              </div>

              <select
                id="visit-route-filter"
                data-testid="visit-route-filter"
                value={selectedRouteId}
                disabled={personAssignedRoutes.length === 0}
                onChange={(e) => {
                  const nextRouteId = e.target.value;
                  setSelectedRouteId(nextRouteId);
                  if (dealerId && nextRouteId !== 'all') {
                    const stillVisible = assigneeDealers.some(
                      (d) => d.id === dealerId && d.routeId === nextRouteId
                    );
                    if (!stillVisible) {
                      setDealerId('');
                      setOrderItems([]);
                      setOrderDiscount(DEFAULT_ORDER_DISCOUNT);
                      setNewlyMappedProductIds([]);
                    }
                  }
                }}
                className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none disabled:bg-slate-50 disabled:text-slate-400"
              >
                <option value="all">
                  {personAssignedRoutes.length > 0
                    ? `All Assigned Routes (${assigneeDealers.length} dealer${assigneeDealers.length === 1 ? '' : 's'})`
                    : 'No routes assigned to selected person'}
                </option>
                {personAssignedRoutes.map((route) => {
                  const count = assigneeDealers.filter(
                    (d) => d.routeId === route.id
                  ).length;
                  const isTodayBeat = Boolean(
                    dailyRoute?.id === route.id ||
                      (selectedAssigneeProfile?.dailyRouteDate === todayIso &&
                        selectedAssigneeProfile?.dailyRouteId === route.id)
                  );
                  const assigneeTag =
                    canAssignOthers &&
                    assignedOwnerId === 'all' &&
                    route.assignedUserName
                      ? ` [${route.assignedUserName}]`
                      : '';
                  return (
                    <option key={route.id} value={route.id}>
                      {route.code} · {route.name}
                      {route.visitDay ? ` (${route.visitDay})` : ''}
                      {isTodayBeat ? " · Today's Beat" : ''} — {count} dealer
                      {count === 1 ? '' : 's'}
                      {assigneeTag}
                    </option>
                  );
                })}
              </select>
            </div>
          )}

          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
              <label
                htmlFor="visit-dealer"
                className="block text-xs font-medium text-slate-700"
              >
                {isTelephonicMode ? 'Unscheduled / Off-Route Dealer' : 'Dealer'}
              </label>
              {isTelephonicMode ? (
                <div className="flex items-center gap-2 text-[11px] text-slate-500">
                  <span className="tabular-nums">
                    {unscheduledOnly && unscheduledDealerCount > 0 && !initialDealerId
                      ? `${unscheduledDealerCount} unscheduled on ${date}`
                      : `All dealers (${assigneeDealers.length})`}
                  </span>
                  {unscheduledDealerCount > 0 &&
                    unscheduledDealerCount < assigneeDealers.length && (
                      <button
                        type="button"
                        onClick={() => setUnscheduledOnly((prev) => !prev)}
                        className="font-medium text-slate-800 underline underline-offset-2 hover:text-slate-600 whitespace-nowrap"
                      >
                        {unscheduledOnly
                          ? `Show all (${assigneeDealers.length})`
                          : `Unscheduled only (${unscheduledDealerCount})`}
                      </button>
                    )}
                </div>
              ) : (
                <span className="text-[11px] text-slate-500 tabular-nums">
                  {selectedRouteObj
                    ? `${displayedDealers.length} dealer${displayedDealers.length === 1 ? '' : 's'} on ${selectedRouteObj.code}`
                    : `${displayedDealers.length} dealer${displayedDealers.length === 1 ? '' : 's'} available`}
                </span>
              )}
            </div>

            {isTelephonicMode && assigneeDealers.length > 5 && (
              <div className="relative mb-2">
                <Search
                  className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={dealerSearch}
                  onChange={(e) => setDealerSearch(e.target.value)}
                  placeholder="Search dealer by name, code, city, phone, or route..."
                  aria-label="Search dealer for telephonic order"
                  className="w-full pl-8 pr-3 py-1.5 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
                />
              </div>
            )}

            <select
              id="visit-dealer"
              value={dealerId}
              onChange={(e) => {
                const nextDealerId = e.target.value;
                setDealerId(nextDealerId);
                setOrderItems([]);
                setOrderDiscount(DEFAULT_ORDER_DISCOUNT);
                setNewlyMappedProductIds([]);
                const nextDealer = dealers.find((d) => d.id === nextDealerId);
                setDispatchDate(
                  getDefaultDispatchDateForDealer(nextDealer, routes, date).date
                );
                setDispatchDateTouched(false);
                if (errors.dealerId) setErrors((prev) => ({ ...prev, dealerId: '' }));
                if (errors.dispatchDate) setErrors((prev) => ({ ...prev, dispatchDate: '' }));
              }}
              className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
            >
              <option value="">
                {isTelephonicMode
                  ? displayedDealers.length > 0
                    ? 'Select an unscheduled dealer...'
                    : dealerSearch.trim()
                      ? 'No dealers match your search'
                      : 'No dealers available'
                  : selectedRouteObj
                    ? displayedDealers.length > 0
                      ? `Select a dealer on ${selectedRouteObj.code} · ${selectedRouteObj.name}...`
                      : `No dealers assigned to ${selectedRouteObj.code} · ${selectedRouteObj.name}`
                    : assigneeDealers.length > 0
                      ? 'Select a dealer...'
                      : 'No dealers assigned to selected person'}
              </option>
              {isTelephonicMode
                ? telephonicDisplayedOptions.map((opt) => {
                    const owner =
                      assignedOwnerId === 'all' && opt.dealer.ownerId !== currentUserId
                        ? usersById.get(opt.dealer.ownerId)
                        : undefined;
                    return (
                      <option key={opt.dealer.id} value={opt.dealer.id}>
                        {opt.dealer.name} ({opt.dealer.code}) —{' '}
                        {opt.dealer.routeName || 'Unassigned Route'}
                        {opt.dealer.city ? ` · ${opt.dealer.city}` : ''}
                        {owner
                          ? ` · ${owner.displayName} (${formatRoleBadge(owner.role)})`
                          : ''}
                        {opt.isScheduledToday ? ' [Scheduled]' : ' [Unscheduled]'}
                      </option>
                    );
                  })
                : displayedDealers.map((dealer) => {
                    const owner =
                      assignedOwnerId === 'all' && dealer.ownerId !== currentUserId
                        ? usersById.get(dealer.ownerId)
                        : undefined;
                    return (
                      <option key={dealer.id} value={dealer.id}>
                        {dealer.name} — {dealer.routeName || 'Unassigned Route'}
                        {owner
                          ? ` · ${owner.displayName} (${formatRoleBadge(owner.role)})`
                          : ''}
                      </option>
                    );
                  })}
            </select>
            {canAssignOthers &&
              selectedDealer &&
              selectedDealerOwner &&
              selectedDealer.ownerId !== currentUserId && (
                <p className="mt-1.5 text-xs text-slate-600">
                  Order &amp; visit will be recorded under{' '}
                  <span className="font-medium text-slate-900">
                    {selectedDealerOwner.displayName} ({formatRoleBadge(selectedDealerOwner.role)})
                  </span>
                  .
                </p>
              )}
            {canAssignOthers && assigneeDealers.length === 0 && (
              <p className="mt-1.5 text-xs text-amber-700">
                {selectedAssigneeProfile?.displayName || 'This selection'} has no mapped dealers
                yet. Select another team member above or assign routes &amp; dealers first.
              </p>
            )}
            {!isTelephonicMode &&
              selectedRouteObj &&
              assigneeDealers.length > 0 &&
              displayedDealers.length === 0 && (
                <p className="mt-1.5 text-xs text-amber-700">
                  No dealers are mapped to {selectedRouteObj.code} — {selectedRouteObj.name}{' '}
                  yet.{' '}
                  <button
                    type="button"
                    onClick={() => setSelectedRouteId('all')}
                    className="font-medium underline underline-offset-2 hover:text-amber-900"
                  >
                    Show all assigned routes
                  </button>
                </p>
              )}
            {errors.dealerId && (
              <p className="mt-1 text-xs text-red-600">{errors.dealerId}</p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label
                htmlFor="visit-date"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                {isTelephonicMode ? 'Order Date' : 'Date'}
              </label>
              <input
                id="visit-date"
                type="date"
                value={date}
                onChange={(e) => {
                  setDate(e.target.value);
                  if (errors.date) setErrors((prev) => ({ ...prev, date: '' }));
                }}
                className="w-full px-3 py-2 text-sm font-mono text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
              />
              {errors.date && <p className="mt-1 text-xs text-red-600">{errors.date}</p>}
            </div>

            <div>
              <label
                htmlFor="visit-purpose"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                {isTelephonicMode ? 'Order Channel' : 'Purpose'}
              </label>
              {isTelephonicMode ? (
                <div
                  id="visit-purpose"
                  className="w-full px-3 py-2 text-sm font-medium text-emerald-800 bg-emerald-50/70 border border-emerald-200 rounded-lg flex items-center gap-2"
                >
                  <PhoneCall className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Telephonic Order</span>
                </div>
              ) : (
                <select
                  id="visit-purpose"
                  value={purpose}
                  onChange={(e) => setPurpose(e.target.value as VisitPurpose)}
                  className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
                >
                  {PURPOSES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div>
              <label
                htmlFor="visit-status"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Status
              </label>
              <select
                id="visit-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as VisitStatus)}
                className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
              >
                <option value="Completed">Completed</option>
                <option value="Scheduled">Scheduled</option>
                <option value="In Progress">In Progress</option>
              </select>
            </div>
          </div>

          <VisitOrderEditor
            dealer={selectedDealer}
            products={products}
            orderItems={orderItems}
            newlyMappedProductIds={newlyMappedProductIds}
            discount={orderDiscount}
            onChangeOrderItems={(next) => {
              setOrderItems(next);
              if (next.length === 0) {
                setOrderDiscount(DEFAULT_ORDER_DISCOUNT);
              }
              if (errors.orderValue) setErrors((prev) => ({ ...prev, orderValue: '' }));
            }}
            onChangeNewlyMappedProductIds={setNewlyMappedProductIds}
            onChangeDiscount={setOrderDiscount}
          />

          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label
                htmlFor="visit-order"
                className="block text-xs font-medium text-slate-700"
              >
                Order Value (₹ INR){isTelephonicSubmission ? ' *' : ''}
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
                id="visit-order"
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
                  id="visit-order"
                  type="number"
                  min="0"
                  step="0.01"
                  value={orderValue}
                  onChange={(e) => {
                    setOrderValue(e.target.value);
                    if (errors.orderValue) setErrors((prev) => ({ ...prev, orderValue: '' }));
                  }}
                  placeholder={
                    isTelephonicSubmission
                      ? 'Add products above or enter telephonic order value'
                      : '0 (or enter product quantities above)'
                  }
                  className="w-full pl-7 pr-3 py-2 text-sm font-mono text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
                />
              </div>
            )}
            {errors.orderValue && (
              <p className="mt-1 text-xs text-red-600">{errors.orderValue}</p>
            )}
          </div>

          {showDispatchField && (
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                <label
                  htmlFor="visit-dispatch-date"
                  className="block text-xs font-medium text-slate-700"
                >
                  Date of Dispatch{hasAnyOrder ? ' *' : ''}
                </label>
                <div className="flex items-center gap-2 text-[11px] text-slate-500">
                  <span>
                    {defaultDispatchInfo.isRouteScheduled
                      ? `Default: next route day (${defaultDispatchInfo.visitDay})`
                      : 'Default: next day (flexible route)'}
                  </span>
                  {dispatchDateTouched && dispatchDate !== defaultDispatchInfo.date && (
                    <button
                      type="button"
                      onClick={() => {
                        setDispatchDate(defaultDispatchInfo.date);
                        setDispatchDateTouched(false);
                        if (errors.dispatchDate) {
                          setErrors((prev) => ({ ...prev, dispatchDate: '' }));
                        }
                      }}
                      className="font-medium text-slate-800 underline underline-offset-2 hover:text-slate-600 whitespace-nowrap"
                    >
                      Reset
                    </button>
                  )}
                </div>
              </div>
              <input
                id="visit-dispatch-date"
                data-testid="visit-dispatch-date"
                type="date"
                value={dispatchDate}
                onChange={(e) => {
                  setDispatchDate(e.target.value);
                  setDispatchDateTouched(true);
                  if (errors.dispatchDate) {
                    setErrors((prev) => ({ ...prev, dispatchDate: '' }));
                  }
                }}
                className="w-full sm:w-64 px-3 py-2 text-sm font-mono tabular-nums text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
              />
              {errors.dispatchDate && (
                <p className="mt-1 text-xs text-red-600">{errors.dispatchDate}</p>
              )}
            </div>
          )}

          <div>
            <label
              htmlFor="visit-notes"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              {isTelephonicMode ? 'Call & Delivery Notes' : 'Notes'}
            </label>
            <textarea
              id="visit-notes"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={
                isTelephonicMode
                  ? 'Caller name, dispatch instructions, transport preference, or payment terms...'
                  : 'Key discussion points, stock observations, or order details...'
              }
              className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none resize-none"
            />
          </div>

          <div className="pt-3 border-t border-slate-100 space-y-3">
            <p className="text-xs font-medium text-slate-500">
              Optional follow-up task
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label htmlFor="visit-fu-title" className="sr-only">
                  Follow-up action
                </label>
                <input
                  id="visit-fu-title"
                  type="text"
                  value={followUpTitle}
                  onChange={(e) => setFollowUpTitle(e.target.value)}
                  placeholder={
                    isTelephonicMode
                      ? 'e.g., Confirm dispatch or payment follow-up...'
                      : 'Next step after visit...'
                  }
                  className="w-full px-3 py-2 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="visit-fu-due" className="sr-only">
                  Follow-up due date
                </label>
                <input
                  id="visit-fu-due"
                  type="date"
                  value={followUpDueDate}
                  onChange={(e) => {
                    setFollowUpDueDate(e.target.value);
                    if (errors.followUpDueDate)
                      setErrors((prev) => ({ ...prev, followUpDueDate: '' }));
                  }}
                  className="w-full px-3 py-2 text-xs font-mono text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
                />
              </div>
            </div>
            {errors.followUpDueDate && (
              <p className="text-xs text-red-600">{errors.followUpDueDate}</p>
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
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors"
            >
              {isTelephonicMode && <PhoneCall className="w-3.5 h-3.5" aria-hidden="true" />}
              <span>
                {isTelephonicMode ? 'Save Telephonic Order' : 'Save Visit'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
