import { useCallback, useEffect, useRef, useState } from 'react';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import { MapPin } from 'lucide-react';
import {
  ParsedPlaceAddress,
  dispatchQuotaExceeded,
  isQuotaError,
  parseAddressComponents,
} from '../utils/mapsHelpers';

export interface ResolvedAddressSelection extends ParsedPlaceAddress {
  formattedAddress: string;
}

interface AddressAutocompleteInputProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  onAddressSelect?: (resolved: ResolvedAddressSelection) => void;
  placeholder?: string;
  className?: string;
}

const HAS_MAPS_KEY = Boolean(import.meta.env.VITE_GOOGLE_MAPS_API_KEY);

function PlacesAutocompleteField({
  id,
  value,
  onChange,
  onAddressSelect,
  placeholder,
  className,
}: AddressAutocompleteInputProps) {
  const placesLib = useMapsLibrary('places');

  const [suggestions, setSuggestions] = useState<
    google.maps.places.AutocompleteSuggestion[]
  >([]);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);

  const sessionTokenRef =
    useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const userTypedRef = useRef(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const onAddressSelectRef = useRef(onAddressSelect);

  useEffect(() => {
    onAddressSelectRef.current = onAddressSelect;
  });

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const trimmed = value.trim();

  useEffect(() => {
    if (!placesLib || !userTypedRef.current) return;

    if (trimmed.length < 3) {
      lastFetchedKeyRef.current = null;
      setSuggestions((prev) => (prev.length > 0 ? [] : prev));
      setFetchError(null);
      setIsLoading(false);
      return;
    }

    const requestKey = `${trimmed}::${retryNonce}`;
    if (lastFetchedKeyRef.current === requestKey) return;

    let cancelled = false;
    let completed = false;

    const timerId = window.setTimeout(() => {
      if (cancelled) return;
      lastFetchedKeyRef.current = requestKey;

      const { AutocompleteSessionToken, AutocompleteSuggestion } = placesLib;
      if (!sessionTokenRef.current) {
        sessionTokenRef.current = new AutocompleteSessionToken();
      }

      setIsLoading(true);
      setFetchError(null);

      // Uses Places API (New) AutocompleteSuggestion with session token
      // https://developers.google.com/maps/documentation/javascript/place-autocomplete-data?utm_campaign=gmp_mcp_codeassist_v1_aistudio
      AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: trimmed,
        sessionToken: sessionTokenRef.current,
      })
        .then((res) => {
          if (cancelled) return;
          completed = true;
          const next = res.suggestions ?? [];
          setSuggestions(next);
          setDropdownOpen(next.length > 0);
          setIsLoading(false);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          completed = true;
          setSuggestions([]);
          setIsLoading(false);
          if (isQuotaError(err)) {
            dispatchQuotaExceeded();
            setFetchError('Google Maps quota reached. Enter address manually.');
          } else {
            setFetchError('Address lookup unavailable. You can enter it manually.');
          }
        });
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
      if (!completed) {
        if (lastFetchedKeyRef.current === requestKey) {
          lastFetchedKeyRef.current = null;
        }
        setIsLoading(false);
      }
    };
  }, [placesLib, trimmed, retryNonce]);

  const resetSession = useCallback(() => {
    sessionTokenRef.current = null;
    lastFetchedKeyRef.current = null;
    setSuggestions([]);
    setDropdownOpen(false);
    setFetchError(null);
    setIsLoading(false);
  }, []);

  const handleSelectSuggestion = useCallback(
    async (suggestion: google.maps.places.AutocompleteSuggestion) => {
      const pred = suggestion.placePrediction;
      if (!pred) return;

      userTypedRef.current = false;
      setDropdownOpen(false);

      const place = pred.toPlace();
      try {
        await place.fetchFields({
          fields: ['formattedAddress', 'addressComponents', 'location'],
        });

        const formatted = place.formattedAddress ?? pred.text.text;
        const parsed = parseAddressComponents(
          place.addressComponents,
          formatted
        );
        const nextStreet = parsed.streetAddress || formatted;
        onChange(nextStreet);
        onAddressSelectRef.current?.({
          ...parsed,
          streetAddress: nextStreet,
          formattedAddress: formatted,
        });
        resetSession();
      } catch (err: unknown) {
        if (isQuotaError(err)) {
          dispatchQuotaExceeded();
        }
        // Fallback to prediction text so user input is preserved
        onChange(pred.text.text);
        resetSession();
      }
    },
    [onChange, resetSession]
  );

  return (
    <div ref={containerRef} className="relative">
      <div className="relative">
        <input
          id={id}
          type="text"
          value={value}
          onChange={(e) => {
            userTypedRef.current = true;
            onChange(e.target.value);
          }}
          onFocus={() => {
            if (suggestions.length > 0) setDropdownOpen(true);
          }}
          autoComplete="off"
          placeholder={placeholder}
          className={className}
        />
        {isLoading && (
          <span
            aria-live="polite"
            className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-slate-400 pointer-events-none"
          >
            Searching...
          </span>
        )}
      </div>

      {dropdownOpen && suggestions.length > 0 && (
        <ul
          role="listbox"
          aria-label="Address suggestions"
          className="absolute left-0 right-0 z-30 mt-1 max-h-52 overflow-y-auto bg-white border border-slate-200 rounded-lg shadow-lg divide-y divide-slate-100"
        >
          {suggestions.map((suggestion) => {
            const pred = suggestion.placePrediction;
            if (!pred) return null;
            return (
              <li key={pred.placeId || pred.text.text} role="option" aria-selected={false}>
                <button
                  type="button"
                  onClick={() => void handleSelectSuggestion(suggestion)}
                  className="w-full px-3 py-2 text-left text-xs text-slate-800 hover:bg-slate-50 flex items-start gap-2 transition-colors"
                >
                  <MapPin
                    className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span className="min-w-0 truncate">{pred.text.text}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {fetchError && (
        <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-slate-500">
          <span>{fetchError}</span>
          <button
            type="button"
            onClick={() => {
              lastFetchedKeyRef.current = null;
              setFetchError(null);
              setRetryNonce((n) => n + 1);
            }}
            className="underline text-slate-700 hover:text-slate-900 shrink-0"
          >
            Retry
          </button>
        </div>
      )}
    </div>
  );
}

export function AddressAutocompleteInput(props: AddressAutocompleteInputProps) {
  if (!HAS_MAPS_KEY) {
    return (
      <input
        id={props.id}
        type="text"
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
        placeholder={props.placeholder}
        className={props.className}
      />
    );
  }

  return <PlacesAutocompleteField {...props} />;
}
