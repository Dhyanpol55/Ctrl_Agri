// Free public API integrations requiring zero paid or private API keys:
// - OpenStreetMap Nominatim (reverse geocoding & agricultural center search)
// - BigDataCloud free reverse-geocode backup
// - Wikipedia public search API (horticulture & plant pathology knowledge backup)

export interface ReverseGeocodeResult {
  displayName: string;
  locality: string;
  district: string;
  state: string;
  country: string;
  source: string;
}

export interface ExtensionPlace {
  title: string;
  uri: string;
  address?: string;
  distanceKm?: number;
  snippets?: string[];
}

const geocodeCache = new Map<string, { expiresAt: number; data: ReverseGeocodeResult }>();
const wikiCache = new Map<string, { expiresAt: number; data: { summary: string; sources: Array<{ title: string; uri: string }> } }>();

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return Number((R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))).toFixed(1));
}

export async function reverseGeocodeFree(lat: number, lng: number): Promise<ReverseGeocodeResult | null> {
  const key = `${lat.toFixed(2)},${lng.toFixed(2)}`;
  const cached = geocodeCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  try {
    const osmUrl = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}&zoom=12&accept-language=en`;
    const resp = await fetch(osmUrl, {
      headers: {
        'User-Agent': 'BloomGuardAI/1.0 (agricultural-field-app)',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(2200),
    });
    if (resp.ok) {
      const json = (await resp.json()) as any;
      const addr = json.address || {};
      const locality = addr.village || addr.town || addr.city || addr.suburb || addr.county || '';
      const district = addr.state_district || addr.county || '';
      const state = addr.state || '';
      const country = addr.country || '';
      const parts = [locality, district !== locality ? district : '', state].filter(Boolean);
      const result: ReverseGeocodeResult = {
        displayName: parts.join(', ') || json.display_name || `${lat.toFixed(3)}, ${lng.toFixed(3)}`,
        locality,
        district,
        state,
        country,
        source: 'OpenStreetMap Nominatim (Public)',
      };
      geocodeCache.set(key, { expiresAt: Date.now() + 24 * 3600_000, data: result });
      return result;
    }
  } catch {
    // Fall through to BigDataCloud free public client API
  }

  try {
    const bdcUrl = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lng)}&localityLanguage=en`;
    const resp = await fetch(bdcUrl, { signal: AbortSignal.timeout(2000) });
    if (resp.ok) {
      const json = (await resp.json()) as any;
      const locality = json.locality || json.city || '';
      const state = json.principalSubdivision || '';
      const country = json.countryName || '';
      const parts = [locality, state].filter(Boolean);
      const result: ReverseGeocodeResult = {
        displayName: parts.join(', ') || `${lat.toFixed(3)}, ${lng.toFixed(3)}`,
        locality,
        district: json.localityInfo?.administrative?.[2]?.name || '',
        state,
        country,
        source: 'BigDataCloud Free Geocode API',
      };
      geocodeCache.set(key, { expiresAt: Date.now() + 24 * 3600_000, data: result });
      return result;
    }
  } catch {
    // Ignore public reverse-geocode outage
  }

  return null;
}

const KNOWN_INDIAN_KVK_CENTERS = [
  {
    name: 'ICAR-KVK Belagavi (Tukkanatti / Gokak)',
    lat: 16.1691,
    lng: 74.8239,
    address: 'Tukkanatti, Gokak Taluk, Belagavi District, Karnataka',
    phone: 'ICAR Extension Directory',
  },
  {
    name: 'University of Agricultural Sciences (UAS) Dharwad — Main Campus',
    lat: 15.4912,
    lng: 74.9852,
    address: 'Krishi Nagar, Dharwad, Karnataka 580005',
    phone: 'State Agricultural University',
  },
  {
    name: 'ICAR-IIHR (Indian Institute of Horticultural Research), Bengaluru',
    lat: 13.1369,
    lng: 77.4981,
    address: 'Hesaraghatta Lake Post, Bengaluru, Karnataka 560089',
    phone: 'National Horticulture Helpline',
  },
  {
    name: 'University of Horticultural Sciences (UHS), Bagalkot',
    lat: 16.1695,
    lng: 75.6562,
    address: 'Udyanagiri, Navanagar, Bagalkot, Karnataka 587104',
    phone: 'State Horticulture University',
  },
  {
    name: 'ICAR-KVK Kolhapur (Kaneri Math)',
    lat: 16.6122,
    lng: 74.2654,
    address: 'Kaneri, Karveer Taluk, Kolhapur, Maharashtra',
    phone: 'ICAR Extension Center',
  },
  {
    name: 'ICAR-National Research Centre for Grapes & Horticulture, Pune',
    lat: 18.5018,
    lng: 73.9885,
    address: 'Manjri Farm Post, Pune, Maharashtra 412307',
    phone: 'ICAR Research Center',
  },
  {
    name: 'Tamil Nadu Agricultural University (TNAU), Coimbatore',
    lat: 11.0122,
    lng: 76.9355,
    address: 'Marudhamalai Main Rd, Coimbatore, Tamil Nadu 641003',
    phone: 'State Agricultural University',
  },
  {
    name: 'ICAR-IARI (Pusa Institute), New Delhi',
    lat: 28.6377,
    lng: 77.1571,
    address: 'Pusa Campus, New Delhi 110012',
    phone: 'National Agricultural Extension',
  },
];

export async function searchPublicExtensionCenters(lat: number, lng: number, query: string): Promise<{
  modelUsed: string;
  markdown: string;
  places: ExtensionPlace[];
}> {
  const geo = await reverseGeocodeFree(lat, lng).catch(() => null);
  const regionHint = geo?.district || geo?.state || geo?.locality || '';
  const searchTerms = [
    regionHint ? `Krishi Vigyan Kendra ${regionHint}` : 'Krishi Vigyan Kendra',
    regionHint ? `Agriculture office ${regionHint}` : 'Horticulture department',
  ];

  const osmPlaces: ExtensionPlace[] = [];
  for (const term of searchTerms) {
    if (osmPlaces.length >= 4) break;
    try {
      const box = `${(lng - 1.2).toFixed(3)},${(lat + 1.2).toFixed(3)},${(lng + 1.2).toFixed(3)},${(lat - 1.2).toFixed(3)}`;
      const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(term)}&viewbox=${box}&limit=4`;
      const resp = await fetch(url, {
        headers: {
          'User-Agent': 'BloomGuardAI/1.0 (agricultural-field-app)',
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(2500),
      });
      if (resp.ok) {
        const items = (await resp.json()) as any[];
        for (const item of items) {
          const pLat = Number(item.lat);
          const pLng = Number(item.lon);
          const dist = Number.isFinite(pLat) && Number.isFinite(pLng) ? haversineKm(lat, lng, pLat, pLng) : undefined;
          const title = String(item.name || item.display_name?.split(',')[0] || 'Agricultural Office');
          if (!osmPlaces.some((p) => p.title === title)) {
            osmPlaces.push({
              title: dist !== undefined ? `${title} (~${dist} km)` : title,
              uri: `https://www.openstreetmap.org/?mlat=${pLat}&mlon=${pLng}#map=14/${pLat}/${pLng}`,
              address: item.display_name,
              distanceKm: dist,
              snippets: [item.type ? `Category: ${item.type}` : 'OpenStreetMap Public Directory'],
            });
          }
        }
      }
    } catch {
      // Ignore Nominatim timeout and rely on KVK directory
    }
  }

  const nearestKvks: ExtensionPlace[] = KNOWN_INDIAN_KVK_CENTERS.map((k) => {
    const dist = haversineKm(lat, lng, k.lat, k.lng);
    return {
      title: `${k.name} (~${dist} km)`,
      uri: `https://www.openstreetmap.org/?mlat=${k.lat}&mlon=${k.lng}#map=14/${k.lat}/${k.lng}`,
      address: k.address,
      distanceKm: dist,
      snippets: [k.phone],
    };
  })
    .sort((a, b) => (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999))
    .slice(0, 4);

  const combined = [...osmPlaces, ...nearestKvks].slice(0, 6);
  const locationLine = geo?.displayName ? ` near ${geo.displayName}` : ` near (${lat.toFixed(3)}, ${lng.toFixed(3)})`;
  const lines = combined.map((p, idx) => `${idx + 1}. ${p.title}${p.address ? ` — ${p.address}` : ''}`);
  const markdown = [
    `Public Agricultural & KVK Extension Directory${locationLine} (query: "${query || 'KVK & Horticulture Centers'}"):`,
    ...lines,
    '',
    'National Toll-Free Farmer Helpline (India): Kisan Call Centre 1800-180-1551 (6 AM – 10 PM).',
  ].join('\n');

  return {
    modelUsed: 'openstreetmap-nominatim-and-icar-kvk-directory',
    markdown,
    places: combined,
  };
}

export async function searchWikipediaAgriKnowledge(query: string): Promise<{
  summary: string;
  sources: Array<{ title: string; uri: string }>;
}> {
  const normalized = query.trim().toLowerCase();
  const cached = wikiCache.get(normalized);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  try {
    const url =
      `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}` +
      `&srlimit=3&utf8=1&format=json`;
    const resp = await fetch(url, {
      headers: { 'User-Agent': 'BloomGuardAI/1.0 (agricultural-field-app)' },
      signal: AbortSignal.timeout(2500),
    });
    if (!resp.ok) {
      return { summary: '', sources: [] };
    }
    const json = (await resp.json()) as any;
    const hits: any[] = json?.query?.search || [];
    if (hits.length === 0) {
      return { summary: '', sources: [] };
    }
    const sources = hits.map((h) => ({
      title: `Wikipedia: ${h.title}`,
      uri: `https://en.wikipedia.org/wiki/${encodeURIComponent(String(h.title || '').replace(/\s+/g, '_'))}`,
    }));
    const cleanSnippets = hits
      .map((h) => {
        const clean = String(h.snippet || '').replace(/<[^>]+>/g, '').trim();
        return `• ${h.title}: ${clean}...`;
      })
      .join('\n');

    const result = { summary: cleanSnippets, sources };
    wikiCache.set(normalized, { expiresAt: Date.now() + 60 * 60_000, data: result });
    return result;
  } catch {
    return { summary: '', sources: [] };
  }
}
