import { useEffect, useMemo, useRef, useState } from 'react';
import { MapContainer, TileLayer, CircleMarker, Popup } from 'react-leaflet';

const AQI_BANDS = [
  { max: 20, label: 'Good', badge: 'Clean air', color: '#35d07f', advice: 'Great time for outdoor plans. Keep the momentum and check again later if weather changes.' },
  { max: 40, label: 'Fair', badge: 'Minor impact', color: '#8be15d', advice: 'Most people are fine. Sensitive groups may want to keep a light eye on symptoms.' },
  { max: 60, label: 'Moderate', badge: 'Noticeable', color: '#f7c948', advice: 'Reduce long outdoor sessions if you are sensitive to pollution or respiratory issues.' },
  { max: 80, label: 'Poor', badge: 'Unhealthy for sensitive groups', color: '#ff9f43', advice: 'Shorten outdoor activity and consider masks or filtered indoor time for sensitive groups.' },
  { max: 120, label: 'Very poor', badge: 'Health caution', color: '#ff6b6b', advice: 'Avoid prolonged outdoor exercise. Keep windows closed and limit pollutant exposure.' },
  { max: Infinity, label: 'Hazardous', badge: 'High alert', color: '#d94dff', advice: 'Avoid outdoor exposure if possible. Use filtration indoors and monitor updates closely.' }
];

const INITIAL_LIST = [
  'Wear a mask if you plan a long outdoor trip and the AQI is elevated.',
  'Keep windows closed when the air turns unhealthy.',
  'Check again before exercise, school pickup, or travel.'
];

const FAVORITES_STORAGE_KEY = 'air-maping-favorites';
const HISTORY_STORAGE_KEY = 'air-maping-history';
const AUTO_REFRESH_STORAGE_KEY = 'air-maping-auto-refresh';

function readStoredList(storageKey) {
  if (typeof window === 'undefined') {
    return [];
  }

  try {
    const raw = window.localStorage.getItem(storageKey);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeStoredList(storageKey, value) {
  if (typeof window === 'undefined') {
    return;
  }

  window.localStorage.setItem(storageKey, JSON.stringify(value));
}

function aggregateDailyTrend(timeSeries = [], valueSeries = []) {
  const buckets = new Map();

  timeSeries.forEach((time, index) => {
    const value = Number(valueSeries[index]);
    if (Number.isNaN(value)) {
      return;
    }

    const dayKey = time.slice(0, 10);
    const bucket = buckets.get(dayKey) || { total: 0, count: 0 };
    bucket.total += value;
    bucket.count += 1;
    buckets.set(dayKey, bucket);
  });

  return Array.from(buckets.entries())
    .map(([day, bucket]) => ({
      day,
      value: bucket.count ? bucket.total / bucket.count : 0
    }))
    .filter((entry) => entry.day <= new Date().toISOString().slice(0, 10))
    .slice(-30);
}

function buildTrendPath(points, width, height, padding) {
  if (!points.length) {
    return '';
  }

  const values = points.map((point) => point.value);
  const min = Math.min(...values, 0);
  const max = Math.max(...values, 100);
  const range = Math.max(max - min, 1);

  return points
    .map((point, index) => {
      const x = padding + (index * (width - padding * 2)) / Math.max(points.length - 1, 1);
      const y = height - padding - ((point.value - min) / range) * (height - padding * 2);
      return `${index === 0 ? 'M' : 'L'} ${x} ${y}`;
    })
    .join(' ');
}

function formatNumber(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return '--';
  }

  const rounded = Math.round(Number(value));
  return Number.isFinite(rounded) ? String(rounded) : '--';
}

function formatDecimal(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return '--';
  }

  return Number(value).toFixed(1);
}

function pickAqiBand(aqi) {
  const value = Number(aqi);
  return AQI_BANDS.find((band) => value <= band.max) || AQI_BANDS[AQI_BANDS.length - 1];
}

function isDangerousBand(label) {
  return label === 'Poor' || label === 'Very poor' || label === 'Hazardous';
}

function toPositiveNumber(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function normalizeSourceName(source) {
  return source === 'openaq' ? 'OpenAQ' : 'Open-Meteo';
}

function buildOpenAqLocationLabel(location) {
  return [location.name, location.city, location.country].filter(Boolean).join(', ') || 'OpenAQ location';
}

function buildNominatimLabel(result) {
  return result?.display_name || [result?.name, result?.address?.village, result?.address?.town, result?.address?.city, result?.address?.county, result?.address?.state, result?.address?.country].filter(Boolean).join(', ') || 'Nominatim location';
}

function buildSmallLocationVariants(locationQuery) {
  const base = locationQuery.trim();
  const variants = [
    base,
    `${base} village`,
    `${base} hamlet`,
    `${base} town`,
    `${base} locality`,
    `${base} settlement`
  ];

  return Array.from(new Set(variants.filter(Boolean)));
}

function makeLookupId({ source, label, latitude, longitude }) {
  return [source, label, latitude, longitude].filter((part) => part !== null && part !== undefined && part !== '').join('|');
}

function App() {
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState('Try a place like Kathmandu, Pokhara, or your current location.');
  const [locationLabel, setLocationLabel] = useState('Type a place name or share your position');
  const [updatedTime, setUpdatedTime] = useState('--');
  const [current, setCurrent] = useState(null);
  const [hourly, setHourly] = useState([]);
  const [locationPoint, setLocationPoint] = useState(null);
  const [trend, setTrend] = useState([]);
  const [adviceText, setAdviceText] = useState('Search a location to get personalized air-quality advice.');
  const [adviceList, setAdviceList] = useState(INITIAL_LIST);
  const [alertsEnabled, setAlertsEnabled] = useState(false);
  const [alertStatus, setAlertStatus] = useState('Alerts are off. Enable them to get a browser notification when AQI turns dangerous.');
  const [dataSource, setDataSource] = useState('Open-Meteo');
  const [theme, setTheme] = useState(() => {
    if (typeof window === 'undefined') {
      return 'dark';
    }

    return window.localStorage.getItem('air-maping-theme') || 'dark';
  });
  const [favorites, setFavorites] = useState(() => readStoredList(FAVORITES_STORAGE_KEY));
  const [history, setHistory] = useState(() => readStoredList(HISTORY_STORAGE_KEY));
  const [autoRefreshEnabled, setAutoRefreshEnabled] = useState(() => {
    if (typeof window === 'undefined') {
      return false;
    }

    return window.localStorage.getItem(AUTO_REFRESH_STORAGE_KEY) === 'true';
  });
  const [lastLookup, setLastLookup] = useState(null);
  const lastAlertRef = useRef('');

  const band = useMemo(() => pickAqiBand(current?.european_aqi ?? current?.us_aqi ?? 0), [current]);
  const currentLookupId = useMemo(() => {
    if (!locationPoint || !locationLabel) {
      return '';
    }

    return makeLookupId({
      source: dataSource,
      label: locationLabel,
      latitude: locationPoint.latitude,
      longitude: locationPoint.longitude
    });
  }, [dataSource, locationLabel, locationPoint]);
  const currentFavorite = useMemo(() => favorites.find((entry) => entry.id === currentLookupId) || null, [favorites, currentLookupId]);

  useEffect(() => {
    if ('Notification' in window && Notification.permission === 'granted') {
      setAlertsEnabled(true);
      setAlertStatus('Browser notifications are enabled.');
    }
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    window.localStorage.setItem('air-maping-theme', theme);
  }, [theme]);

  useEffect(() => {
    writeStoredList(FAVORITES_STORAGE_KEY, favorites);
  }, [favorites]);

  useEffect(() => {
    writeStoredList(HISTORY_STORAGE_KEY, history);
  }, [history]);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    window.localStorage.setItem(AUTO_REFRESH_STORAGE_KEY, String(autoRefreshEnabled));
  }, [autoRefreshEnabled]);

  useEffect(() => {
    if (!autoRefreshEnabled || !lastLookup) {
      return undefined;
    }

    const intervalId = window.setInterval(() => {
      if (lastLookup.source === 'OpenAQ') {
        fetchOpenAqLatest(lastLookup.latitude, lastLookup.longitude, lastLookup.label, {
          query: lastLookup.query,
          announce: false,
          saveLookup: false
        }).catch((error) => {
          console.error(error);
          pushToast(error.message || 'Auto-refresh failed');
        });
        return;
      }

      loadAirQuality({
        latitude: lastLookup.latitude,
        longitude: lastLookup.longitude,
        label: lastLookup.label,
        query: lastLookup.query,
        announce: false,
        saveLookup: false
      }).catch((error) => {
        console.error(error);
        pushToast(error.message || 'Auto-refresh failed');
      });
    }, 10 * 60 * 1000);

    return () => window.clearInterval(intervalId);
  }, [autoRefreshEnabled, lastLookup]);

  function pushToast(message) {
    setToast(message);
    window.clearTimeout(pushToast.timer);
    pushToast.timer = window.setTimeout(() => {
      setToast('');
    }, 2600);
  }

  function toggleTheme() {
    setTheme((currentTheme) => (currentTheme === 'dark' ? 'light' : 'dark'));
  }

  function captureLookup({ source, query: searchQuery, label, latitude, longitude }) {
    const nextLookup = {
      id: makeLookupId({ source, label, latitude, longitude }),
      source,
      query: searchQuery,
      label,
      latitude,
      longitude,
      updatedAt: new Date().toISOString()
    };

    setLastLookup(nextLookup);
    setHistory((currentHistory) => {
      const nextHistory = [
        nextLookup,
        ...currentHistory.filter((entry) => entry.id !== nextLookup.id)
      ].slice(0, 8);

      return nextHistory;
    });

    return nextLookup;
  }

  function addCurrentToFavorites() {
    if (!locationPoint || !locationLabel) {
      pushToast('Search a place first.');
      return;
    }

    const nextFavorite = {
      id: currentLookupId,
      source: dataSource,
      label: locationLabel,
      latitude: locationPoint.latitude,
      longitude: locationPoint.longitude,
      savedAt: new Date().toISOString()
    };

    setFavorites((currentFavorites) => {
      const exists = currentFavorites.some((entry) => entry.id === nextFavorite.id);
      if (exists) {
        pushToast('Already saved in favorites.');
        return currentFavorites;
      }

      pushToast('Saved to favorites.');
      return [nextFavorite, ...currentFavorites].slice(0, 8);
    });
  }

  function removeFavorite(favoriteId) {
    setFavorites((currentFavorites) => currentFavorites.filter((entry) => entry.id !== favoriteId));
    pushToast('Favorite removed.');
  }

  async function runSavedLookup(entry) {
    setQuery(entry.query || entry.label || '');
    setLoading(true);

    try {
      if (entry.source === 'OpenAQ') {
        await fetchOpenAqLatest(entry.latitude, entry.longitude, entry.label, {
          query: entry.query || entry.label,
          announce: true,
          saveLookup: true
        });
        return;
      }

      await loadAirQuality({
        latitude: entry.latitude,
        longitude: entry.longitude,
        label: entry.label,
        query: entry.query || entry.label,
        announce: true,
        saveLookup: true
      });
    } finally {
      setLoading(false);
    }
  }

  function toggleAutoRefresh() {
    setAutoRefreshEnabled((currentValue) => !currentValue);
  }

  function updateAdvice(nextBand) {
    setAdviceText(nextBand.advice);

    const suggestions = {
      Good: ['Plan outdoor movement freely.', 'Keep hydrating and check weather alongside AQI.', 'Recheck after a major weather shift.'],
      Fair: ['Most outdoor plans are fine.', 'Sensitive users should watch for symptoms.', 'Keep a backup indoor plan if the index climbs.'],
      Moderate: ['Limit long outdoor exposure if you are sensitive.', 'Use an air purifier or mask if needed.', 'Exercise indoors if breathing feels harder than usual.'],
      Poor: ['Trim outdoor time and avoid hard exertion.', 'Keep windows closed during peak pollution windows.', 'Check again before commuting or exercising.'],
      'Very poor': ['Avoid intense outdoor activity.', 'Use filtration indoors if you can.', 'Watch for symptoms in children, elders, and sensitive groups.'],
      Hazardous: ['Stay indoors when possible.', 'Use filtration and seal windows if conditions are severe.', 'Follow local public-health guidance if the reading stays elevated.']
    };

    setAdviceList(suggestions[nextBand.label] || suggestions.Good);
  }

  function emitDangerAlert({ locationText, aqiValue, nextBand }) {
    if (!isDangerousBand(nextBand.label)) {
      return;
    }

    const alertKey = `${locationText}-${nextBand.label}-${Math.round(aqiValue)}`;
    if (lastAlertRef.current === alertKey) {
      return;
    }

    lastAlertRef.current = alertKey;

    const message = `Dangerous AQI detected in ${locationText}: ${Math.round(aqiValue)} (${nextBand.label}). Stay indoors and reduce exposure.`;
    setAlertStatus(message);
    pushToast(message);

    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification('Air Mapping Dashboard alert', {
        body: message,
        tag: alertKey,
        silent: false
      });
      return;
    }

    if (typeof window.alert === 'function') {
      window.alert(message);
    }
  }

  async function enableAlerts() {
    if (!('Notification' in window)) {
      setAlertStatus('This browser does not support notifications.');
      pushToast('Notifications are not supported here.');
      return;
    }

    const permission = await Notification.requestPermission();
    if (permission === 'granted') {
      setAlertsEnabled(true);
      setAlertStatus('Browser notifications are enabled. Dangerous AQI updates will notify you.');
      pushToast('Danger alerts enabled.');
    } else {
      setAlertsEnabled(false);
      setAlertStatus('Notification permission was not granted.');
      pushToast('Enable notifications to receive dangerous AQI alerts.');
    }
  }

  function updateDashboard({ locationText, payload, query: searchQuery, latitude, longitude, source = 'Open-Meteo', saveLookup = true, announce = true }) {
    const nextCurrent = payload.current || null;
    const nextHourly = Array.isArray(payload.hourly?.european_aqi) ? payload.hourly.european_aqi.slice(0, 12) : [];
    const nextTrend = aggregateDailyTrend(payload.hourly?.time || [], payload.hourly?.european_aqi || []);
    const nextBand = pickAqiBand(nextCurrent?.european_aqi ?? nextCurrent?.us_aqi ?? 0);
    const nextAqiValue = nextCurrent?.european_aqi ?? nextCurrent?.us_aqi ?? 0;

    setCurrent(nextCurrent);
    setHourly(nextHourly);
    setTrend(nextTrend);
    setLocationLabel(locationText);
    setUpdatedTime(
      new Intl.DateTimeFormat('en-US', {
        dateStyle: 'medium',
        timeStyle: 'short'
      }).format(new Date())
    );
    updateAdvice(nextBand);
    if (saveLookup) {
      captureLookup({
        source,
        query: searchQuery || locationText,
        label: locationText,
        latitude,
        longitude
      });
    }

    if (announce) {
      pushToast(`Loaded air quality for ${locationText}`);
    }

    emitDangerAlert({ locationText, aqiValue: nextAqiValue, nextBand });
  }

  function updateOpenAqDashboard({ locationText, payload, latitude, longitude, query: searchQuery, saveLookup = true, announce = true }) {
    const measurements = payload?.results?.[0]?.measurements || [];
    const getMeasurement = (parameter) => measurements.find((entry) => entry.parameter === parameter)?.value;
    const pm25 = getMeasurement('pm25') ?? getMeasurement('pm2.5');
    const pm10 = getMeasurement('pm10');
    const o3 = getMeasurement('o3');
    const no2 = getMeasurement('no2');
    const so2 = getMeasurement('so2');
    const co = getMeasurement('co');
    const aqiLike = toPositiveNumber(pm25);
    const nextBand = pickAqiBand(aqiLike ?? 0);

    setCurrent({
      european_aqi: aqiLike ?? null,
      pm2_5: pm25 ?? null,
      pm10: pm10 ?? null,
      ozone: o3 ?? null,
      nitrogen_dioxide: no2 ?? null,
      sulphur_dioxide: so2 ?? null,
      carbon_monoxide: co ?? null
    });
    setHourly([]);
    setTrend([]);
    setLocationPoint(latitude && longitude ? { latitude, longitude } : null);
    setLocationLabel(locationText);
    setUpdatedTime(
      new Intl.DateTimeFormat('en-US', {
        dateStyle: 'medium',
        timeStyle: 'short'
      }).format(new Date())
    );
    setDataSource('OpenAQ');
    updateAdvice(nextBand);
    if (saveLookup) {
      captureLookup({
        source: 'OpenAQ',
        query: searchQuery || locationText,
        label: locationText,
        latitude,
        longitude
      });
    }

    if (announce) {
      pushToast(`Loaded OpenAQ data for ${locationText}`);
    }

    emitDangerAlert({ locationText, aqiValue: aqiLike ?? 0, nextBand });
  }

  async function fetchJSON(url) {
    const response = await fetch(url, { headers: { accept: 'application/json' } });
    if (!response.ok) {
      throw new Error(`Request failed with status ${response.status}`);
    }
    return response.json();
  }

  async function geocodeLocation(locationQuery) {
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(locationQuery)}&count=1&language=en&format=json`;
    const payload = await fetchJSON(url);
    const result = payload?.results?.[0];
    if (!result) {
      throw new Error('No matching location found.');
    }
    return result;
  }

  async function searchOpenAqLocation(locationQuery) {
    const variants = buildSmallLocationVariants(locationQuery);

    for (const variant of variants) {
      const url = new URL('https://api.openaq.org/v2/locations');
      url.searchParams.set('limit', '1');
      url.searchParams.set('page', '1');
      url.searchParams.set('sort', 'desc');
      url.searchParams.set('order_by', 'lastUpdated');
      url.searchParams.set('q', variant);

      const payload = await fetchJSON(url.toString());
      const location = payload?.results?.[0];
      if (location) {
        return location;
      }
    }

    throw new Error('No OpenAQ location found.');
  }

  async function searchNominatimLocation(locationQuery) {
    const variants = buildSmallLocationVariants(locationQuery);

    for (const variant of variants) {
      const url = new URL('https://nominatim.openstreetmap.org/search');
      url.searchParams.set('q', variant);
      url.searchParams.set('format', 'jsonv2');
      url.searchParams.set('limit', '1');
      url.searchParams.set('addressdetails', '1');
      url.searchParams.set('accept-language', 'en');

      const payload = await fetchJSON(url.toString());
      const result = Array.isArray(payload) ? payload[0] : null;
      if (result) {
        return result;
      }
    }

    throw new Error('No Nominatim location found.');
  }

  async function reverseGeocode(latitude, longitude) {
    const url = `https://geocoding-api.open-meteo.com/v1/reverse?latitude=${latitude}&longitude=${longitude}&language=en&format=json`;
    const payload = await fetchJSON(url);
    return payload?.results?.[0] || null;
  }

  async function fetchOpenAqLatest(latitude, longitude, label, options = {}) {
    const { query: searchQuery = label, announce = true, saveLookup = true } = options;
    const url = new URL('https://api.openaq.org/v2/latest');
    url.searchParams.set('limit', '1');
    url.searchParams.set('page', '1');
    url.searchParams.set('coordinates', `${latitude},${longitude}`);
    url.searchParams.set('radius', '100000');

    const payload = await fetchJSON(url.toString());
    updateOpenAqDashboard({ locationText: label, payload, latitude, longitude, query: searchQuery, saveLookup, announce });
  }

  async function loadAirQuality({ latitude, longitude, label, query: searchQuery = label, announce = true, saveLookup = true }) {
    const url = new URL('https://air-quality-api.open-meteo.com/v1/air-quality');
    url.searchParams.set('latitude', latitude);
    url.searchParams.set('longitude', longitude);
    url.searchParams.set('current', 'european_aqi,us_aqi,pm10,pm2_5,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone');
    url.searchParams.set('hourly', 'european_aqi');
    url.searchParams.set('past_days', '30');
    url.searchParams.set('timezone', 'auto');

    const payload = await fetchJSON(url.toString());
    updateDashboard({ locationText: label, payload, query: searchQuery, latitude, longitude, source: 'Open-Meteo', saveLookup, announce });
    setLocationPoint({ latitude, longitude });
    setDataSource('Open-Meteo');
  }

  async function loadFallbackOpenAq({ latitude, longitude, label }) {
    await fetchOpenAqLatest(latitude, longitude, label);
  }

  async function handleSearch(event) {
    event.preventDefault();

    const trimmed = query.trim();
    if (!trimmed) {
      pushToast('Type a city or village name first.');
      return;
    }

    try {
      setLoading(true);
      try {
        const place = await geocodeLocation(trimmed);
        const label = [place.name, place.admin1, place.country].filter(Boolean).join(', ');
        await loadAirQuality({ latitude: place.latitude, longitude: place.longitude, label, query: trimmed });
        return;
      } catch (meteoError) {
        console.error(meteoError);
      }

      try {
        const openAqLocation = await searchOpenAqLocation(trimmed);
        const label = buildOpenAqLocationLabel(openAqLocation);
        const latitude = toPositiveNumber(openAqLocation.coordinates?.latitude);
        const longitude = toPositiveNumber(openAqLocation.coordinates?.longitude);

        if (latitude !== null && longitude !== null) {
          await fetchOpenAqLatest(latitude, longitude, label, { query: trimmed });
          return;
        }
      } catch (openAqError) {
        console.error(openAqError);
      }

      try {
        const nominatimLocation = await searchNominatimLocation(trimmed);
        const latitude = toPositiveNumber(nominatimLocation.lat);
        const longitude = toPositiveNumber(nominatimLocation.lon);
        const label = buildNominatimLabel(nominatimLocation);

        if (latitude !== null && longitude !== null) {
          await fetchOpenAqLatest(latitude, longitude, label, { query: trimmed });
          return;
        }
      } catch (nominatimError) {
        console.error(nominatimError);
      }

      throw new Error('No air-quality data found for that small location yet. Try a nearby town or share your current position.');
    } finally {
      setLoading(false);
    }
  }

  function handleGeolocation() {
    if (!navigator.geolocation) {
      pushToast('Geolocation is not supported in this browser.');
      return;
    }

    setLoading(true);
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        try {
          const { latitude, longitude } = position.coords;
          const place = await reverseGeocode(latitude, longitude);
          const label = place ? [place.name, place.admin1, place.country].filter(Boolean).join(', ') : 'My location';
          await loadAirQuality({ latitude, longitude, label, query: 'Current location' });
        } catch (error) {
          console.error(error);
          pushToast(error.message || 'Unable to load your location');
          setTrend([]);
        } finally {
          setLoading(false);
        }
      },
      (error) => {
        console.error(error);
        setLoading(false);
        pushToast('Location access was denied or unavailable.');
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 300000 }
    );
  }

  const aqiValue = current?.european_aqi ?? current?.us_aqi;
  const trendValues = trend.map((point) => point.value);
  const trendWidth = 860;
  const trendHeight = 300;
  const trendPadding = 30;
  const trendPath = buildTrendPath(trend, trendWidth, trendHeight, trendPadding);
  const trendMin = trendValues.length ? Math.floor(Math.min(...trendValues)) : 0;
  const trendMax = trendValues.length ? Math.ceil(Math.max(...trendValues)) : 100;
  const trendAverage = trendValues.length ? trendValues.reduce((sum, value) => sum + value, 0) / trendValues.length : 0;
  const dashboardStatus = isDangerousBand(band.label) ? 'Alert' : 'Stable';

  return (
    <>
      <div className="orb orb-one" />
      <div className="orb orb-two" />
      <div className="noise" />
      <button className="theme-float" type="button" onClick={toggleTheme} aria-label="Toggle light and dark mode">
        {theme === 'dark' ? 'Light mode' : 'Dark mode'}
      </button>

      <main className="shell">
        <section className="hero glass">
          <div className="hero-copy">
            <div className="eyebrow">Air Mapping Dashboard</div>
            <h1>See the air you breathe before you step outside.</h1>
            <p className="lede">
              Search any city or village, or use your location to pull live AQI readings with a bold visual summary, pollutant breakdown, and short-term outlook.
            </p>

            <form className="search-bar" onSubmit={handleSearch} autoComplete="off">
              <label className="sr-only" htmlFor="location-input">
                Search location
              </label>
              <input
                id="location-input"
                type="text"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search village, hamlet, town, or city"
                aria-label="Search village, hamlet, town, or city"
              />
              <button className="primary-btn" type="submit" disabled={loading}>
                {loading ? 'Loading...' : 'Search'}
              </button>
              <button className="ghost-btn" type="button" onClick={handleGeolocation} disabled={loading}>
                {loading ? 'Locating...' : 'Use My Location'}
              </button>
            </form>

            <div className="hero-meta">
              <span className="pill pill-live">Live API</span>
              <span className="pill">European AQI</span>
              <span className="pill">No API key required</span>
              <span className="pill">Source: {normalizeSourceName(dataSource.toLowerCase())}</span>
              <button className="pill pill-action" type="button" onClick={enableAlerts} disabled={loading || alertsEnabled}>
                {alertsEnabled ? 'Alerts enabled' : 'Enable danger alerts'}
              </button>
            </div>

            <div className="quick-actions">
              <button className="action-chip" type="button" onClick={addCurrentToFavorites} disabled={!locationPoint}>
                {currentFavorite ? 'Saved in favorites' : 'Save favorite'}
              </button>
              <button className="action-chip" type="button" onClick={toggleAutoRefresh}>
                {autoRefreshEnabled ? 'Auto-refresh on' : 'Auto-refresh off'}
              </button>
            </div>

            <div className="signal-strip">
              <div className="signal-card signal-accent">
                <span className="signal-label">Current AQI</span>
                <strong>{formatNumber(aqiValue)}</strong>
                <small>{current ? band.label : 'Waiting for a location'}</small>
              </div>
              <div className="signal-card">
                <span className="signal-label">30-day average</span>
                <strong>{trendValues.length ? formatNumber(trendAverage) : '--'}</strong>
                <small>{trendValues.length ? `${trendMin} - ${trendMax}` : 'Search to populate history'}</small>
              </div>
              <div className="signal-card">
                <span className="signal-label">Alert state</span>
                <strong>{dashboardStatus}</strong>
                <small>{isDangerousBand(band.label) ? 'Dangerous air detected' : alertStatus}</small>
              </div>
            </div>
          </div>

          <div className="hero-panel glass-inner">
            <div className="panel-label">Current reading</div>
            <div className="aqi-wrap">
              <div className="aqi-number" style={{ color: band.color }}>
                {formatNumber(aqiValue)}
              </div>
              <div className="aqi-scale">
                <div className="aqi-status" style={{ color: band.color }}>
                  {current ? band.label : 'Waiting for a location'}
                </div>
                <div className="aqi-badge" style={{ borderColor: `${band.color}33`, background: `${band.color}14`, color: band.color }}>
                  {current ? band.badge : 'Search to begin'}
                </div>
              </div>
            </div>
            <div className="reading-row">
              <div>
                <div className="tiny-label">Location</div>
                <div className="reading-value">{locationLabel}</div>
              </div>
              <div>
                <div className="tiny-label">Updated</div>
                <div className="reading-value">{updatedTime}</div>
              </div>
            </div>
            <div className={`danger-banner ${isDangerousBand(band.label) ? 'danger-banner-on' : ''}`}>
              <strong>{isDangerousBand(band.label) ? 'Dangerous AQI detected' : 'Alert status'}</strong>
              <span>{isDangerousBand(band.label) ? `Current AQI is ${formatNumber(aqiValue)} (${band.label}). ${band.advice}` : `${alertStatus} Data source: ${normalizeSourceName(dataSource.toLowerCase())}.`}</span>
            </div>
          </div>
        </section>

        <section className="grid extras-grid">
          <article className="card glass extras-card">
            <div className="card-head">
              <h2>Favorites</h2>
              <span className="card-subtitle">Saved places</span>
            </div>
            <div className="stack-list">
              {favorites.length > 0 ? (
                favorites.map((favorite) => (
                  <div className="stack-item" key={favorite.id}>
                    <button className="stack-link" type="button" onClick={() => runSavedLookup(favorite)}>
                      <strong>{favorite.label}</strong>
                      <span>{normalizeSourceName(favorite.source.toLowerCase())}</span>
                    </button>
                    <button className="mini-action" type="button" onClick={() => removeFavorite(favorite.id)}>
                      Remove
                    </button>
                  </div>
                ))
              ) : (
                <div className="empty-state">Save your first village or city to keep it here.</div>
              )}
            </div>
          </article>

          <article className="card glass extras-card">
            <div className="card-head">
              <h2>Recent searches</h2>
              <span className="card-subtitle">Quick reopen</span>
            </div>
            <div className="stack-list">
              {history.length > 0 ? (
                history.map((entry) => (
                  <button className="history-item" key={entry.id} type="button" onClick={() => runSavedLookup(entry)}>
                    <strong>{entry.label}</strong>
                    <span>
                      {entry.query || entry.label} · {normalizeSourceName(entry.source.toLowerCase())}
                    </span>
                  </button>
                ))
              ) : (
                <div className="empty-state">Your last searches will appear here.</div>
              )}
            </div>
          </article>

          <article className="card glass extras-card">
            <div className="card-head">
              <h2>Live controls</h2>
              <span className="card-subtitle">Refresh & alerts</span>
            </div>
            <div className="control-panel">
              <div className="control-row">
                <div>
                  <strong>Auto-refresh</strong>
                  <p>Refresh the last location every 10 minutes.</p>
                </div>
                <button className="mini-action" type="button" onClick={toggleAutoRefresh}>
                  {autoRefreshEnabled ? 'On' : 'Off'}
                </button>
              </div>
              <div className="control-row">
                <div>
                  <strong>Danger alerts</strong>
                  <p>Notify when AQI becomes unsafe.</p>
                </div>
                <button className="mini-action" type="button" onClick={enableAlerts} disabled={alertsEnabled}>
                  {alertsEnabled ? 'Enabled' : 'Enable'}
                </button>
              </div>
            </div>
          </article>
        </section>

        <section className="grid two-up">
          <article className="card glass">
            <div className="card-head">
              <h2>Air quality snapshot</h2>
              <span className="card-subtitle">Real-time indicators from {normalizeSourceName(dataSource.toLowerCase())}</span>
            </div>

            <div className="metrics">
              <div className="metric metric-large">
                <span className="metric-name">PM2.5</span>
                <strong>{formatDecimal(current?.pm2_5)} ug/m3</strong>
                <small>Fine particles</small>
              </div>
              <div className="metric">
                <span className="metric-name">PM10</span>
                <strong>{formatDecimal(current?.pm10)} ug/m3</strong>
                <small>Coarse particles</small>
              </div>
              <div className="metric">
                <span className="metric-name">O3</span>
                <strong>{formatDecimal(current?.ozone)} ug/m3</strong>
                <small>Ozone</small>
              </div>
              <div className="metric">
                <span className="metric-name">NO2</span>
                <strong>{formatDecimal(current?.nitrogen_dioxide)} ug/m3</strong>
                <small>Nitrogen dioxide</small>
              </div>
              <div className="metric">
                <span className="metric-name">SO2</span>
                <strong>{formatDecimal(current?.sulphur_dioxide)} ug/m3</strong>
                <small>Sulfur dioxide</small>
              </div>
              <div className="metric">
                <span className="metric-name">CO</span>
                <strong>{formatDecimal(current?.carbon_monoxide)} mg/m3</strong>
                <small>Carbon monoxide</small>
              </div>
            </div>
          </article>

          <article className="card glass advice-card">
            <div className="card-head">
              <h2>What to do now</h2>
              <span className="card-subtitle">Simple guidance</span>
            </div>
            <p className="advice-text">{adviceText}</p>
            <ul className="advice-list">
              {adviceList.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </article>
        </section>

        <section className="grid map-trend-grid">
          <article className="card glass map-card">
            <div className="card-head">
              <h2>Map view</h2>
                <span className="card-subtitle">Selected location</span>
            </div>
            <div className="map-frame">
              {locationPoint ? (
                <MapContainer center={[locationPoint.latitude, locationPoint.longitude]} zoom={10} scrollWheelZoom={false} className="leaflet-map">
                  <TileLayer
                    attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                    url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                  />
                  <CircleMarker center={[locationPoint.latitude, locationPoint.longitude]} radius={12} pathOptions={{ color: band.color, fillColor: band.color, fillOpacity: 0.35 }}>
                    <Popup>
                      {locationLabel}
                    </Popup>
                  </CircleMarker>
                </MapContainer>
              ) : (
                <div className="map-empty">
                  Search a location or share your position to place the marker here.
                </div>
              )}
            </div>
          </article>

          <article className="card glass trend-card">
            <div className="card-head">
              <h2>30-day AQI trend</h2>
                <span className="card-subtitle">Daily average</span>
            </div>
            <div className="trend-summary">
              <div>
                <span className="trend-label">30-day average</span>
                <strong>{trendValues.length ? formatNumber(trendAverage) : '--'}</strong>
              </div>
              <div>
                <span className="trend-label">Range</span>
                <strong>{trendValues.length ? `${trendMin} - ${trendMax}` : '--'}</strong>
              </div>
            </div>
            <div className="trend-chart-wrap">
              {trend.length > 0 ? (
                <svg viewBox={`0 0 ${trendWidth} ${trendHeight}`} className="trend-chart" role="img" aria-label="30 day AQI trend chart">
                  <defs>
                    <linearGradient id="trendFill" x1="0" x2="0" y1="0" y2="1">
                      <stop offset="0%" stopColor={band.color} stopOpacity="0.35" />
                      <stop offset="100%" stopColor={band.color} stopOpacity="0.02" />
                    </linearGradient>
                  </defs>
                  {[0.25, 0.5, 0.75].map((step) => (
                    <line
                      key={step}
                      x1={trendPadding}
                      x2={trendWidth - trendPadding}
                      y1={trendPadding + step * (trendHeight - trendPadding * 2)}
                      y2={trendPadding + step * (trendHeight - trendPadding * 2)}
                      className="trend-grid-line"
                    />
                  ))}
                  <path
                    d={`${trendPath} L ${trendWidth - trendPadding} ${trendHeight - trendPadding} L ${trendPadding} ${trendHeight - trendPadding} Z`}
                    fill="url(#trendFill)"
                  />
                  <path d={trendPath} fill="none" stroke={band.color} strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" />
                  {trend.map((point, index) => {
                    const x = trendPadding + (index * (trendWidth - trendPadding * 2)) / Math.max(trend.length - 1, 1);
                    const values = trend.map((entry) => entry.value);
                    const min = Math.min(...values, 0);
                    const max = Math.max(...values, 100);
                    const range = Math.max(max - min, 1);
                    const y = trendHeight - trendPadding - ((point.value - min) / range) * (trendHeight - trendPadding * 2);

                    return <circle key={point.day} cx={x} cy={y} r="4.5" fill={band.color} />;
                  })}
                </svg>
              ) : (
                <div className="trend-empty">Search a location to populate the last 30 days.</div>
              )}
            </div>
            <div className="trend-axis">
              {trend.slice(-5).map((point) => (
                <span key={point.day}>{point.day.slice(5)}</span>
              ))}
            </div>
          </article>
        </section>

        <section className="card glass">
          <div className="card-head">
            <h2>Next 12 hours</h2>
            <span className="card-subtitle">Hourly European AQI</span>
          </div>
          <div className="forecast-strip">
            {hourly.length > 0 ? (
              hourly.map((entry, index) => {
                const nextBand = pickAqiBand(entry);
                const hour = new Intl.DateTimeFormat('en-US', { hour: 'numeric' }).format(new Date(Date.now() + index * 60 * 60 * 1000));

                return (
                  <div className="forecast-item" key={`${entry}-${index}`} style={{ borderColor: `${nextBand.color}26` }}>
                    <time>{hour}</time>
                    <div className="forecast-value" style={{ color: nextBand.color }}>
                      {formatNumber(entry)}
                    </div>
                    <div className="forecast-label">{nextBand.label}</div>
                  </div>
                );
              })
            ) : (
              <div className="forecast-empty">Search a place to see the next 12 hours.</div>
            )}
          </div>
        </section>

        <section className="footer-note">
          Built with public geocoding and air-quality APIs. Share your location only if you want the dashboard to auto-detect your current area.
        </section>
      </main>

      <div className={`toast ${toast ? 'show' : ''}`} aria-live="polite">
        {toast}
      </div>
    </>
  );
}

export default App;