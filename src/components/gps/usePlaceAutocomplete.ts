import { useState, useEffect, useRef, useCallback } from 'react';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import { LatLngPoint } from './gpsTypes';
import { notifyIfQuotaError } from './gpsMath';

export function usePlaceAutocomplete(inputText: string, mapCenter: LatLngPoint | null, enabled = true) {
  const placesLib = useMapsLibrary('places');
  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const centerRef = useRef(mapCenter);
  centerRef.current = mapCenter;

  const [suggestions, setSuggestions] = useState<google.maps.places.AutocompleteSuggestion[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const trimmed = inputText.trim();
  const biasKey = centerRef.current
    ? `${centerRef.current.lat.toFixed(2)},${centerRef.current.lng.toFixed(2)}`
    : '';

  useEffect(() => {
    if (!placesLib || !enabled) {
      if (!enabled) {
        setSuggestions([]);
        setIsLoading(false);
      }
      return;
    }
    if (trimmed.length < 2) {
      lastFetchedKeyRef.current = null;
      setSuggestions((prev) => (prev.length > 0 ? [] : prev));
      setError(null);
      setIsLoading(false);
      return;
    }

    const reqKey = `${trimmed}::${biasKey}`;
    if (lastFetchedKeyRef.current === reqKey) return;

    let cancelled = false;
    let settled = false;

    const timer = window.setTimeout(() => {
      if (cancelled) return;
      lastFetchedKeyRef.current = reqKey;

      const { AutocompleteSessionToken, AutocompleteSuggestion } = placesLib;
      if (!sessionTokenRef.current) {
        sessionTokenRef.current = new AutocompleteSessionToken();
      }

      const req: google.maps.places.AutocompleteRequest = {
        input: trimmed,
        sessionToken: sessionTokenRef.current,
        ...(centerRef.current
          ? {
              locationBias: {
                center: centerRef.current,
                radius: 30000,
              },
            }
          : {}),
      };

      setIsLoading(true);
      setError(null);

      AutocompleteSuggestion.fetchAutocompleteSuggestions(req)
        .then((res) => {
          if (cancelled) return;
          settled = true;
          setSuggestions(res.suggestions ?? []);
          setIsLoading(false);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          settled = true;
          notifyIfQuotaError(err);
          setSuggestions([]);
          setIsLoading(false);
          setError('Search suggestions unavailable right now.');
          console.error('Autocomplete request failed:', err);
        });
    }, 280);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      if (!settled && lastFetchedKeyRef.current === reqKey) {
        lastFetchedKeyRef.current = null;
        setIsLoading(false);
      }
    };
  }, [placesLib, trimmed, biasKey, enabled]);

  const resetSession = useCallback(() => {
    sessionTokenRef.current = null;
    lastFetchedKeyRef.current = null;
    setSuggestions([]);
    setError(null);
    setIsLoading(false);
  }, []);

  return { suggestions, isLoading, error, resetSession };
}
