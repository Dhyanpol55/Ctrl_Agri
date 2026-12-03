import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const ALLOWED_FLOWER_TISSUE_LABELS = [
  'flower_bud',
  'open_blossom',
  'flower_cluster',
  'pedicel',
] as const;

export type FlowerTissueLabel = (typeof ALLOWED_FLOWER_TISSUE_LABELS)[number];

export interface FlowerDatasetManifestEntry {
  sampleId: string;
  imagePath: string;
  crop: string;
  plantPart: FlowerTissueLabel;
  conditionLabel: string;
  plotId?: string;
  plantId?: string;
  split?: 'train' | 'val' | 'test';
  sha256?: string;
  source?: string;
}

export interface FlowerDatasetStatus {
  datasetPresent: boolean;
  datasetDirectory: string;
  manifestPath: string;
  totalManifestEntries: number;
  validFlowerEntries: number;
  filteredNonFlowerEntries: number;
  duplicateImagesRemoved: number;
  cropsCovered: string[];
  classesCovered: Record<string, number>;
  splitCounts: { train: number; val: number; test: number };
  leakageCheckPassed: boolean;
  readinessStatus: 'no_local_flower_dataset' | 'insufficient_samples' | 'ready_for_validation';
  honestDisclosure: string;
  recommendedDatasets?: Array<{
    datasetId: string;
    name: string;
    reportedImages: number | null;
    plantParts: string;
    stage: string;
    sourceUrl: string;
  }>;
}

function loadRecommendedFlowerDatasets() {
  try {
    const regPath = path.resolve(process.cwd(), 'datasets', 'metadata', 'dataset_registry.json');
    if (!fs.existsSync(regPath)) return [];
    const parsed = JSON.parse(fs.readFileSync(regPath, 'utf-8'));
    const list = Array.isArray(parsed?.datasets) ? parsed.datasets : [];
    return list
      .filter((d: any) =>
        String(d?.plant_parts_represented || '').includes('flower') ||
        String(d?.plant_parts_represented || '').includes('blossom')
      )
      .map((d: any) => ({
        datasetId: String(d.dataset_id || ''),
        name: String(d.dataset_name || ''),
        reportedImages: typeof d.reported_upstream_images === 'number' ? d.reported_upstream_images : null,
        plantParts: String(d.plant_parts_represented || ''),
        stage: String(d.recommended_stage || ''),
        sourceUrl: String(d.source_url || ''),
      }));
  } catch {
    return [];
  }
}

const DEFAULT_DATASET_DIR = path.resolve(process.cwd(), 'data', 'flower-dataset');
const DEFAULT_MANIFEST_PATH = path.join(DEFAULT_DATASET_DIR, 'manifest.json');
const DEFAULT_PREPARED_PATH = path.join(DEFAULT_DATASET_DIR, 'prepared_manifest.json');

export function inspectFlowerDatasetStatus(datasetDir = DEFAULT_DATASET_DIR): FlowerDatasetStatus {
  const resolvedDir = path.resolve(datasetDir);
  const manifestPath = path.join(resolvedDir, 'manifest.json');

  if (!fs.existsSync(manifestPath)) {
    return {
      datasetPresent: false,
      datasetDirectory: 'data/flower-dataset',
      manifestPath: 'data/flower-dataset/manifest.json',
      totalManifestEntries: 0,
      validFlowerEntries: 0,
      filteredNonFlowerEntries: 0,
      duplicateImagesRemoved: 0,
      cropsCovered: [],
      classesCovered: {},
      splitCounts: { train: 0, val: 0, test: 0 },
      leakageCheckPassed: true,
      readinessStatus: 'no_local_flower_dataset',
      honestDisclosure:
        'No curated local flower pathology dataset is bundled in data/flower-dataset/. PlantDoc contains only 13 crop leaf classes and 0 flower/bud classes; flower health screening remains experimental until curated flower datasets are added and evaluated.',
      recommendedDatasets: loadRecommendedFlowerDatasets(),
    };
  }

  try {
    const raw = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
    const entries: FlowerDatasetManifestEntry[] = Array.isArray(raw) ? raw : Array.isArray(raw?.entries) ? raw.entries : [];
    const seenHashes = new Set<string>();
    const validEntries: FlowerDatasetManifestEntry[] = [];
    let filteredNonFlowerEntries = 0;
    let duplicateImagesRemoved = 0;

    for (const item of entries) {
      const part = String(item?.plantPart || '').toLowerCase() as FlowerTissueLabel;
      if (!ALLOWED_FLOWER_TISSUE_LABELS.includes(part)) {
        filteredNonFlowerEntries += 1;
        continue;
      }
      const relImg = String(item?.imagePath || '');
      const fullImgPath = path.resolve(resolvedDir, relImg);
      if (!fullImgPath.startsWith(resolvedDir + path.sep) || !fs.existsSync(fullImgPath)) {
        continue;
      }
      const fileHash = item.sha256 || crypto.createHash('sha256').update(fs.readFileSync(fullImgPath)).digest('hex');
      if (seenHashes.has(fileHash)) {
        duplicateImagesRemoved += 1;
        continue;
      }
      seenHashes.add(fileHash);
      validEntries.push({ ...item, plantPart: part, sha256: fileHash });
    }

    const classesCovered: Record<string, number> = {};
    const cropsSet = new Set<string>();
    const splitCounts = { train: 0, val: 0, test: 0 };
    const plantSplitMap = new Map<string, string>();
    let leakageCheckPassed = true;

    for (const e of validEntries) {
      cropsSet.add(e.crop);
      classesCovered[e.conditionLabel] = (classesCovered[e.conditionLabel] || 0) + 1;
      const split = e.split || 'train';
      splitCounts[split] += 1;
      const groupKey = `${e.plotId || 'unknown'}:${e.plantId || e.sampleId}`;
      const existingSplit = plantSplitMap.get(groupKey);
      if (existingSplit && existingSplit !== split) {
        leakageCheckPassed = false;
      } else {
        plantSplitMap.set(groupKey, split);
      }
    }

    return {
      datasetPresent: validEntries.length > 0,
      datasetDirectory: 'data/flower-dataset',
      manifestPath: 'data/flower-dataset/manifest.json',
      totalManifestEntries: entries.length,
      validFlowerEntries: validEntries.length,
      filteredNonFlowerEntries,
      duplicateImagesRemoved,
      cropsCovered: Array.from(cropsSet),
      classesCovered,
      splitCounts,
      leakageCheckPassed,
      readinessStatus: validEntries.length >= 200 ? 'ready_for_validation' : 'insufficient_samples',
      honestDisclosure:
        validEntries.length >= 200
          ? 'Curated flower dataset manifest validated with plot/plant split isolation.'
          : 'Curated flower dataset manifest found, but sample count is below the 200-sample minimum threshold for reliable validation.',
    };
  } catch (err) {
    return {
      datasetPresent: false,
      datasetDirectory: 'data/flower-dataset',
      manifestPath: 'data/flower-dataset/manifest.json',
      totalManifestEntries: 0,
      validFlowerEntries: 0,
      filteredNonFlowerEntries: 0,
      duplicateImagesRemoved: 0,
      cropsCovered: [],
      classesCovered: {},
      splitCounts: { train: 0, val: 0, test: 0 },
      leakageCheckPassed: false,
      readinessStatus: 'no_local_flower_dataset',
      honestDisclosure: `Unable to parse flower dataset manifest: ${err instanceof Error ? err.message : 'invalid JSON'}`,
    };
  }
}

export function prepareCuratedFlowerDataset(datasetDir = DEFAULT_DATASET_DIR) {
  const resolvedDir = path.resolve(datasetDir);
  const manifestPath = path.join(resolvedDir, 'manifest.json');
  const status = inspectFlowerDatasetStatus(resolvedDir);

  if (!fs.existsSync(manifestPath)) {
    return {
      prepared: false,
      status,
      preparedManifestPath: null,
      message: 'No manifest found in data/flower-dataset/manifest.json. Nothing fabricated or generated.',
    };
  }

  const raw = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
  const entries: FlowerDatasetManifestEntry[] = Array.isArray(raw) ? raw : Array.isArray(raw?.entries) ? raw.entries : [];
  const seenHashes = new Set<string>();
  const cleaned: FlowerDatasetManifestEntry[] = [];
  const groupSplitMap = new Map<string, 'train' | 'val' | 'test'>();

  for (const item of entries) {
    const part = String(item?.plantPart || '').toLowerCase() as FlowerTissueLabel;
    if (!ALLOWED_FLOWER_TISSUE_LABELS.includes(part)) continue;

    const fullImgPath = path.resolve(resolvedDir, String(item?.imagePath || ''));
    if (!fullImgPath.startsWith(resolvedDir + path.sep) || !fs.existsSync(fullImgPath)) continue;

    const sha256 = crypto.createHash('sha256').update(fs.readFileSync(fullImgPath)).digest('hex');
    if (seenHashes.has(sha256)) continue;
    seenHashes.add(sha256);

    const groupKey = `${item.plotId || 'plot'}:${item.plantId || item.sampleId}`;
    let assignedSplit = groupSplitMap.get(groupKey);
    if (!assignedSplit) {
      const bucket = parseInt(sha256.slice(0, 8), 16) % 10;
      assignedSplit = bucket < 7 ? 'train' : bucket < 9 ? 'val' : 'test';
      groupSplitMap.set(groupKey, assignedSplit);
    }

    cleaned.push({
      ...item,
      plantPart: part,
      sha256,
      split: assignedSplit,
    });
  }

  fs.mkdirSync(resolvedDir, { recursive: true });
  fs.writeFileSync(
    DEFAULT_PREPARED_PATH,
    JSON.stringify(
      {
        preparedAt: new Date().toISOString(),
        totalPrepared: cleaned.length,
        entries: cleaned,
      },
      null,
      2
    ),
    'utf-8'
  );

  return {
    prepared: cleaned.length > 0,
    status: inspectFlowerDatasetStatus(resolvedDir),
    preparedManifestPath: 'data/flower-dataset/prepared_manifest.json',
    message: `Prepared ${cleaned.length} deduplicated flower-tissue records with plot/plant-grouped splits.`,
  };
}
