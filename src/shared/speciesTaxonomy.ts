import fs from 'node:fs';
import path from 'node:path';

export interface TaxonEntry {
  taxonID: string;
  scientificName: string;
  parentNameUsageID: string;
  taxonRank: string;
  vernacularName: string;
  wikipediaUrl: string;
}

export interface TaxonomicLineage {
  taxon: TaxonEntry;
  genus: TaxonEntry | null;
  family: TaxonEntry | null;
  kingdom: TaxonEntry | null;
  ancestors: TaxonEntry[];
}

let cachedEntries: TaxonEntry[] | null = null;
let cachedById: Map<string, TaxonEntry> | null = null;
let cachedByScientific: Map<string, TaxonEntry> | null = null;
let cachedByCommon: Map<string, TaxonEntry> | null = null;

function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function ensureTaxonomyLoaded(): void {
  if (cachedEntries) return;
  const csvPath = path.resolve(process.cwd(), 'datasets', 'metadata', 'species_taxonomy.csv');
  const entries: TaxonEntry[] = [];
  const byId = new Map<string, TaxonEntry>();
  const byScientific = new Map<string, TaxonEntry>();
  const byCommon = new Map<string, TaxonEntry>();

  if (fs.existsSync(csvPath)) {
    const raw = fs.readFileSync(csvPath, 'utf-8');
    const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
    for (let i = 1; i < lines.length; i++) {
      const cols = parseCsvLine(lines[i]);
      if (cols.length < 5) continue;
      const entry: TaxonEntry = {
        taxonID: cols[0],
        scientificName: cols[1],
        parentNameUsageID: cols[2] || '',
        taxonRank: cols[3] || 'species',
        vernacularName: cols[4] || cols[1],
        wikipediaUrl: cols[5] || '',
      };
      entries.push(entry);
      byId.set(entry.taxonID, entry);
      byScientific.set(entry.scientificName.toLowerCase(), entry);
      byCommon.set(entry.vernacularName.toLowerCase(), entry);

      // Register slash-separated aliases (e.g., "Cucumber / Gourds" -> "cucumber", "gourds")
      for (const part of entry.vernacularName.split(/[\/()]/)) {
        const cleaned = part.trim().toLowerCase();
        if (cleaned.length >= 3 && !byCommon.has(cleaned)) {
          byCommon.set(cleaned, entry);
        }
      }
    }
  }

  cachedEntries = entries;
  cachedById = byId;
  cachedByScientific = byScientific;
  cachedByCommon = byCommon;
}

export function listTaxonomyEntries(): TaxonEntry[] {
  ensureTaxonomyLoaded();
  return cachedEntries || [];
}

export function lookupTaxon(query: string): TaxonEntry | null {
  ensureTaxonomyLoaded();
  const q = String(query || '').trim().toLowerCase();
  if (!q) return null;

  const normalized = q.replace(/\s+spp\.?$/i, '').trim();
  const direct =
    cachedByScientific?.get(q) ||
    cachedByScientific?.get(normalized) ||
    cachedByCommon?.get(q) ||
    cachedByCommon?.get(normalized);
  if (direct) return direct;

  for (const entry of cachedEntries || []) {
    if (
      entry.scientificName.toLowerCase().includes(normalized) ||
      entry.vernacularName.toLowerCase().includes(normalized)
    ) {
      return entry;
    }
  }
  return null;
}

/**
 * Port of do_latin_to_common() from microsoft/SpeciesClassification/classify_images.py
 */
export function latinToCommon(scientificName: string): string {
  ensureTaxonomyLoaded();
  const raw = String(scientificName || '').trim();
  if (!raw) return 'unknown';
  const match =
    cachedByScientific?.get(raw.toLowerCase()) ||
    cachedByScientific?.get(raw.replace(/\s+spp\.?$/i, '').trim().toLowerCase());
  return match?.vernacularName || raw;
}

export function commonToLatin(commonName: string): string {
  const match = lookupTaxon(commonName);
  return match?.scientificName || commonName;
}

export function getTaxonomicLineage(query: string): TaxonomicLineage | null {
  ensureTaxonomyLoaded();
  const taxon = lookupTaxon(query);
  if (!taxon || !cachedById) return null;

  const ancestors: TaxonEntry[] = [];
  let cursor: TaxonEntry | undefined = taxon;
  const visited = new Set<string>([taxon.taxonID]);
  while (cursor && cursor.parentNameUsageID) {
    const parent = cachedById.get(cursor.parentNameUsageID);
    if (!parent || visited.has(parent.taxonID)) break;
    visited.add(parent.taxonID);
    ancestors.push(parent);
    cursor = parent;
  }

  return {
    taxon,
    genus: ancestors.find((a) => a.taxonRank === 'genus') || (taxon.taxonRank === 'genus' ? taxon : null),
    family: ancestors.find((a) => a.taxonRank === 'family') || (taxon.taxonRank === 'family' ? taxon : null),
    kingdom: ancestors.find((a) => a.taxonRank === 'kingdom') || (taxon.taxonRank === 'kingdom' ? taxon : null),
    ancestors,
  };
}

/**
 * Computes taxonomic similarity (0..1) and smooth label distribution across classes,
 * matching microsoft/SpeciesClassification's taxonomic label smoothing in PyTorchClassification.
 */
export function buildTaxonomicSmoothedTarget(
  targetIndex: number,
  classQueries: string[],
  labelSmoothing = 0.1
): number[] {
  const n = classQueries.length;
  if (n === 0) return [];
  const eps = Math.max(0, Math.min(0.5, labelSmoothing));
  if (eps === 0 || targetIndex < 0 || targetIndex >= n) {
    return classQueries.map((_, idx) => (idx === targetIndex ? 1 : 0));
  }

  const targetLineage = getTaxonomicLineage(classQueries[targetIndex]);
  const weights: number[] = classQueries.map((q, idx) => {
    if (idx === targetIndex) return 0;
    const candLineage = getTaxonomicLineage(q);
    if (targetLineage && candLineage) {
      if (targetLineage.genus && candLineage.genus?.taxonID === targetLineage.genus.taxonID) {
        return 4.0;
      }
      if (targetLineage.family && candLineage.family?.taxonID === targetLineage.family.taxonID) {
        return 2.0;
      }
    }
    return 1.0;
  });

  const weightSum = weights.reduce((a, b) => a + b, 0) || 1;
  return weights.map((w, idx) =>
    idx === targetIndex ? Number((1 - eps).toFixed(6)) : Number(((eps * w) / weightSum).toFixed(6))
  );
}
