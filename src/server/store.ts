import fs from 'node:fs';
import path from 'node:path';
import { db } from '../db/index.ts';
import * as schema from '../db/schema.ts';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { loadPlantDocModel } from './plantdocModel.ts';

export interface StoreUser {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  role: 'farmer' | 'agronomist' | 'admin';
  preferredLanguage: string;
  lowDataMode: boolean;
  communityConsent: boolean;
}

export interface PersistedState {
  nextId: number;
  users: StoreUser[];
  farms: any[];
  plots: any[];
  plants: any[];
  observations: any[];
  investigations: any[];
  followUps: any[];
  scoutingSessions: any[];
  expertCases: any[];
  activeLearningQueue: any[];
  modelRegistry: any[];
  sensorReadings: any[];
  knowledgeArticles: any[];
  auditLogs: any[];
  pilotMetrics: any[];
}

const ADMIN_EMAILS = new Set(['dhyanpol99@gmail.com']);
const DATA_DIR = path.resolve(process.cwd(), '.data');
const DATA_FILE = path.join(DATA_DIR, 'bloomguard-store.json');

const SEED_KNOWLEDGE_ARTICLES = [
  {
    id: 1,
    title: 'Tomato Blossom Drop: Temperature, Moisture & Pollination Factors',
    crop: 'Tomato',
    topic: 'Physiological flower drop',
    description:
      'Day temperatures exceeding 35°C or night temperatures above 24°C impair pollen germination and tube growth in tomato flowers. Uniform drip moisture and morning scouting help separate heat-induced shedding from fungal petal blight.',
    sourceUrl: 'https://iihr.res.in/',
    institution: 'ICAR-Indian Institute of Horticultural Research (IIHR), Bengaluru',
    publicationDate: '2023-06-15',
    lastVerifiedDate: '2026-01-10',
    regionApplicability: 'Karnataka & Semi-Arid Tropics',
    language: 'en',
    reviewStatus: 'reviewed',
  },
  {
    id: 2,
    title: 'Marigold Petal Blight & Field Sanitation Guidelines',
    crop: 'Marigold',
    topic: 'Fungal symptom references',
    description:
      'Prolonged petal wetness after rainfall (>15 mm) can trigger Alternaria flower blight symptoms (dark water-soaked spots on ray florets). Remove severely decayed blossoms during dry hours and avoid evening overhead watering.',
    sourceUrl: 'https://dfr.icar.gov.in/',
    institution: 'ICAR-Directorate of Floricultural Research (DFR)',
    publicationDate: '2023-09-01',
    lastVerifiedDate: '2026-01-12',
    regionApplicability: 'Karnataka Floriculture Belt',
    language: 'en',
    reviewStatus: 'reviewed',
  },
  {
    id: 3,
    title: 'ಚೆಂಡು ಹೂವು ಮತ್ತು ಮೆಣಸಿನಕಾಯಿ ಹೂವು ಉದುರುವಿಕೆ: ಕ್ಷೇತ್ರ ತಪಾಸಣೆ ಕ್ರಮಗಳು',
    crop: 'Chilli',
    topic: 'Integrated pest management',
    description:
      'ಮೆಣಸಿನಕಾಯಿ ಹೂವು ಉದುರುವಿಕೆಗೆ ಹವಾಮಾನದ ಬಿಸಿಲು, ನೀರಿನ ಏರಿಳಿತ ಅಥವಾ ಥ್ರಿಪ್ಸ್ ಕೀಟಗಳು ಕಾರಣವಾಗಬಹುದು. ಬಿಳಿ ಕಾಗದದ ಪರೀಕ್ಷೆ ಮತ್ತು 5 ಗಿಡಗಳ ನಿಯಮಿತ ತಪಾಸಣೆಯ ನಂತರವೇ ಸ್ಥಳೀಯ ಕೆವಿಕೆ ಸಲಹೆ ಪಡೆಯಿರಿ.',
    sourceUrl: 'https://uasd.edu/',
    institution: 'University of Agricultural Sciences (UAS), Dharwad',
    publicationDate: '2024-01-20',
    lastVerifiedDate: '2026-01-15',
    regionApplicability: 'Belagavi & North Karnataka',
    language: 'kn',
    reviewStatus: 'reviewed',
  },
  {
    id: 4,
    title: 'Jasmine Budworm & Corolla Borer Visual Inspection',
    crop: 'Jasmine',
    topic: 'Insect-related flower damage',
    description:
      'Inspect tight jasmine buds in morning daylight for pin-sized bore holes and silk webbing at the corolla base. Separate mechanical wind bruising from active larval feeding before taking IPM action.',
    sourceUrl: 'https://agritech.tnau.ac.in/',
    institution: 'Tamil Nadu Agricultural University (TNAU) Agritech Portal',
    publicationDate: '2023-11-20',
    lastVerifiedDate: '2026-01-14',
    regionApplicability: 'South India',
    language: 'en',
    reviewStatus: 'reviewed',
  },
  {
    id: 5,
    title: 'Five-Plant Pilot Field Scouting Protocol (Configurable Baseline)',
    crop: 'All Supported Crops',
    topic: 'Field scouting methods',
    description:
      'Inspect 5 representative plants across a diagonal walk per plot and examine 3–5 flower clusters per plant. This pilot workflow helps standardize farmer notes even without internet connectivity; it is not a universal scientific sampling standard.',
    sourceUrl: 'https://kvk.icar.gov.in/',
    institution: 'BloomGuard Belagavi Field Pilot Draft (Pending KVK Field Review)',
    publicationDate: '2026-02-01',
    lastVerifiedDate: '2026-02-01',
    regionApplicability: 'Belagavi District Pilot',
    language: 'en',
    reviewStatus: 'unreviewed_draft',
  },
  {
    id: 6,
    title: 'Common Fungal & Bacterial Infections at Flower & Blossom Stages',
    crop: 'All Supported Crops',
    topic: 'Fungal & bacterial blossom diseases',
    description:
      'Key blossom-stage pathogens include Botrytis cinerea (Gray Mold on tomato, rose, gerbera, strawberry), Alternaria petal blight (marigold, tomato, chilli), Colletotrichum anthracnose / blossom blight (mango, chilli, pomegranate), Powdery Mildew on panicles/buds (mango, rose, okra), and Bacterial Blight / Spot (Xanthomonas spp. on pomegranate, tomato, chilli, and Pseudomonas blossom blast under cool wet spells).',
    sourceUrl: 'https://iihr.res.in/',
    institution: 'ICAR-IIHR / ICAR-DFR Horticultural Pathology Reference',
    publicationDate: '2024-06-01',
    lastVerifiedDate: '2026-02-15',
    regionApplicability: 'Horticultural & Floricultural Belts',
    language: 'en',
    reviewStatus: 'reviewed',
  },
  {
    id: 7,
    title: 'Earliest Pre-Drop Visual Indicators on Flowers, Buds & Pedicels',
    crop: 'All Supported Crops',
    topic: 'Early pre-drop visual detection',
    description:
      'Before abscission occurs, look for: (1) translucent water-soaked pinpoints on petal tips or sepals; (2) faint pale-yellow halos or browning along the pedicel joint (abscission zone); (3) fine white/gray velvety sporulation or dusty coating on unopened buds; (4) tiny dark bacterial ooze specks on calyxes; and (5) dull, slightly wilted petals that lose turgor in morning daylight despite moist soil.',
    sourceUrl: 'https://uasd.edu/',
    institution: 'UAS Dharwad / KVK Diagnostic Field Guide',
    publicationDate: '2024-07-10',
    lastVerifiedDate: '2026-02-15',
    regionApplicability: 'All Horticultural Crops',
    language: 'en',
    reviewStatus: 'reviewed',
  },
  {
    id: 8,
    title: 'How Humidity, Rainfall & Temperature Shape Blossom Infection Risk & Visibility',
    crop: 'All Supported Crops',
    topic: 'Environmental & weather dynamics',
    description:
      'Sustained relative humidity >= 85% and >= 6–8 hours of continuous dew/leaf wetness enable fungal spore germination (Botrytis, Alternaria, Anthracnose) and bacterial entry via floral nectaries. Splashing rain disperses bacterial and anthracnose inoculum between blossoms while washing away surface spores temporarily—masking symptoms until warm drying periods reveal rapid necrotic collapse. Cool nights (12–18°C) with dew favor gray mold/blight, whereas hot dry afternoons (>35°C) trigger physiological pollen sterility and mask mild early lesions as sun-scorch.',
    sourceUrl: 'https://kvk.icar.gov.in/',
    institution: 'ICAR Agromet & Plant Pathology Advisory',
    publicationDate: '2024-08-05',
    lastVerifiedDate: '2026-02-15',
    regionApplicability: 'All Agricultural Zones',
    language: 'en',
    reviewStatus: 'reviewed',
  },
  {
    id: 9,
    title: 'Integrating Early Detection into Existing Farmer Scouting, Extension & Crop Protection',
    crop: 'All Supported Crops',
    topic: 'Workflow integration',
    description:
      'Early detection augments existing workflows without replacing agronomists: (1) Keep routine visual field walks, using phone camera scans on 5–6 tagged plants per plot to document subtle pre-drop spots; (2) Pair weather alerts (frost/high RH) with scan trends to time preventative sanitation or dry-hour picking; (3) Escalate uncertain or rising cases directly to KVK/extension specialists with attached GPS, weather context, and multi-date photos before selecting targeted fungicides or bactericides.',
    sourceUrl: 'https://agritech.tnau.ac.in/',
    institution: 'BloomGuard Integrated Crop Monitoring & Extension Framework',
    publicationDate: '2025-01-20',
    lastVerifiedDate: '2026-02-15',
    regionApplicability: 'Farmer & Extension Networks',
    language: 'en',
    reviewStatus: 'reviewed',
  },
];

function buildPlantDocRegistryEntry() {
  const artifact = loadPlantDocModel();
  return {
    id: 3,
    version: artifact?.modelVersion || 'bloomguard-plantdoc-v1.0',
    datasetVersion: artifact
      ? `${artifact.datasetName} (${artifact.trainSampleCount} train / ${artifact.testSampleCount} test images, ${artifact.classes.length} classes)`
      : 'PlantDoc-Dataset (28 leaf/disease classes — run training script to populate)',
    trainingConfig: {
      pipeline: artifact?.trainingMethod || '336-dim-species-classification-mlp-and-cosine-prototypes',
      architectureVersion: artifact?.architectureVersion || 'species-classification-mlp-v3.0',
      featureDim: artifact?.featureDim || 336,
      hiddenDim: artifact?.hiddenDim || 256,
      classesCount: artifact?.classes.length || 28,
      datasetSource: 'https://github.com/pratikkayal/PlantDoc-Dataset.git',
    },
    evaluationReport: artifact
      ? {
          note: `Trained on ${artifact.trainSampleCount} PlantDoc train images; strictly evaluated on ${artifact.testSampleCount} unseen test images (Top-1 ${(artifact.evaluation.top1Accuracy * 100).toFixed(1)}%, Top-3 ${(artifact.evaluation.top3Accuracy * 100).toFixed(1)}%, Condition ${(artifact.evaluation.conditionAccuracy * 100).toFixed(1)}%, Macro-F1 ${((artifact.evaluation.macroF1 || 0) * 100).toFixed(1)}%).`,
          evaluatedSamples: artifact.testSampleCount,
          top1Accuracy: artifact.evaluation.top1Accuracy,
          top3Accuracy: artifact.evaluation.top3Accuracy,
          top5Accuracy: artifact.evaluation.top5Accuracy,
          cropAccuracy: artifact.evaluation.cropAccuracy,
          conditionAccuracy: artifact.evaluation.conditionAccuracy,
          macroPrecision: artifact.evaluation.macroPrecision,
          macroRecall: artifact.evaluation.macroRecall,
          macroF1: artifact.evaluation.macroF1,
          trainedAt: artifact.trainedAt,
        }
      : {
          note: 'PlantDoc artifact not found on disk.',
          evaluatedSamples: 0,
        },
    calibrationInfo:
      'Local 336-dim SpeciesClassification LeakyReLU MLP + taxonomic KL-smoothing + 5-view multi-crop TTA classifier providing visual priors alongside multimodal inspection.',
    isActive: false,
    isAvailable: Boolean(artifact),
    deployedAt: artifact?.trainedAt || '2026-11-28T00:00:00.000Z',
  };
}

const SEED_MODELS = [
  {
    id: 1,
    version: 'bloomguard-multimodal-gemini-4-hydrogen-v1.0',
    datasetVersion: 'bg-flower-pilot-v1.0 (PlantDoc + general multimodal foundation + crop support gate)',
    trainingConfig: {
      pipeline: '7-stage-modular-vision-and-rule-fusion',
      primaryVisionModel: 'gemini-4-hydrogen',
      deepInvestigationModel: 'gemini-4-hydrogen (ThinkingLevel.LOW)',
      supportedCrops: ['tomato', 'marigold', 'chilli', 'jasmine'],
      experimentalCrops: ['pomegranate', 'rose', 'chrysanthemum'],
    },
    evaluationReport: {
      note: 'No fabricated field accuracy claimed. Pre-deployment benchmark pending Belagavi expert-verified dataset completion.',
      evaluatedSamples: 0,
      expertAgreementRate: null,
      calibrationStatus: 'Conservative uncertainty thresholds enforced; unsupported crops rejected.',
    },
    calibrationInfo: 'Zero-forced-diagnosis gate + explicit quality rejection + crop support boundary.',
    isActive: true,
    isAvailable: true,
    deployedAt: '2026-11-01T00:00:00.000Z',
  },
  {
    id: 2,
    version: 'bloomguard-fast-gemini-3.1-flash-lite-v1.0',
    datasetVersion: 'bg-flower-pilot-v1.0',
    trainingConfig: {
      pipeline: '7-stage-fast-field-screening',
      primaryVisionModel: 'gemini-3.1-flash-lite',
      supportedCrops: ['tomato', 'marigold', 'chilli', 'jasmine'],
    },
    evaluationReport: {
      note: 'Fast free-tier field inference profile; requires expert confirmation for suspicious cases.',
      evaluatedSamples: 0,
      expertAgreementRate: null,
    },
    calibrationInfo: 'General free-tier profile; same crop-support and image-quality gates.',
    isActive: false,
    isAvailable: true,
    deployedAt: '2026-10-15T00:00:00.000Z',
  },
  buildPlantDocRegistryEntry(),
];

function createEmptyState(): PersistedState {
  return {
    nextId: 100,
    users: [],
    farms: [],
    plots: [],
    plants: [],
    observations: [],
    investigations: [],
    followUps: [],
    scoutingSessions: [],
    expertCases: [],
    activeLearningQueue: [],
    modelRegistry: SEED_MODELS,
    sensorReadings: [],
    knowledgeArticles: SEED_KNOWLEDGE_ARTICLES,
    auditLogs: [],
    pilotMetrics: [],
  };
}

class ResilientStore {
  private pgAvailable: boolean | null =
    process.env.DATABASE_URL?.trim() || process.env.SQL_HOST?.trim() ? null : false;
  private cache: PersistedState | null = null;

  private loadDisk(): PersistedState {
    if (this.cache) return this.cache;
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      if (fs.existsSync(DATA_FILE)) {
        const raw = fs.readFileSync(DATA_FILE, 'utf8');
        this.cache = JSON.parse(raw) as PersistedState;
        if (!this.cache.modelRegistry?.length) {
          this.cache.modelRegistry = SEED_MODELS;
        } else {
          const hasLegacyPaidModels = this.cache.modelRegistry.some((m: any) =>
            /neon|carbon|omni/i.test(String(m?.version || '') + String(m?.trainingConfig?.primaryVisionModel || ''))
          );
          if (hasLegacyPaidModels) {
            this.cache.modelRegistry = [SEED_MODELS[0], SEED_MODELS[1], buildPlantDocRegistryEntry()];
            this.saveDisk();
          } else {
            const plantdocEntry = buildPlantDocRegistryEntry();
            const existingIdx = this.cache.modelRegistry.findIndex((m: any) => m.version === plantdocEntry.version);
            if (existingIdx === -1) {
              this.cache.modelRegistry.push(plantdocEntry);
            } else {
              this.cache.modelRegistry[existingIdx] = {
                ...this.cache.modelRegistry[existingIdx],
                datasetVersion: plantdocEntry.datasetVersion,
                trainingConfig: plantdocEntry.trainingConfig,
                evaluationReport: plantdocEntry.evaluationReport,
              };
            }
          }
        }
        if (!this.cache.knowledgeArticles?.length) {
          this.cache.knowledgeArticles = SEED_KNOWLEDGE_ARTICLES;
        } else {
          const existingIds = new Set(this.cache.knowledgeArticles.map((a: any) => a.id));
          for (const seed of SEED_KNOWLEDGE_ARTICLES) {
            if (!existingIds.has(seed.id)) {
              this.cache.knowledgeArticles.push(seed);
            }
          }
        }
        return this.cache;
      }
    } catch (e) {
      console.warn('Could not read local fallback store:', e);
    }
    this.cache = createEmptyState();
    this.saveDisk();
    return this.cache;
  }

  private saveDisk() {
    if (!this.cache) return;
    try {
      if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.writeFileSync(DATA_FILE, JSON.stringify(this.cache, null, 2), 'utf8');
    } catch (e) {
      console.error('Failed to persist store file:', e);
    }
  }

  private nextLocalId(): number {
    const state = this.loadDisk();
    state.nextId += 1;
    return state.nextId;
  }

  private async tryPg<T>(pgFn: () => Promise<T>, fallbackFn: () => T | Promise<T>): Promise<T> {
    if (this.pgAvailable === false) {
      return await fallbackFn();
    }
    try {
      const res = await pgFn();
      this.pgAvailable = true;
      return res;
    } catch (err: any) {
      const msg = [
        err?.message,
        err?.code,
        err?.cause?.message,
        err?.cause?.code,
      ]
        .filter(Boolean)
        .join(' ');
      if (
        msg.includes('ENOENT') ||
        msg.includes('ECONNREFUSED') ||
        msg.includes('Connection terminated') ||
        msg.includes('does not exist') ||
        msg.includes('42P01') ||
        msg.includes('28P01') ||
        msg.includes('ENOTFOUND')
      ) {
        this.pgAvailable = false;
        return await fallbackFn();
      }
      throw err;
    }
  }

  async getOrCreateUser(uid: string, email: string, displayName?: string): Promise<StoreUser> {
    const normalizedEmail = email.toLowerCase();
    const defaultRole: StoreUser['role'] = ADMIN_EMAILS.has(normalizedEmail) ? 'admin' : 'farmer';

    return this.tryPg(
      async () => {
        const rows = await db
          .insert(schema.users)
          .values({
            uid,
            email: normalizedEmail,
            displayName: displayName || normalizedEmail.split('@')[0],
            role: defaultRole,
          })
          .onConflictDoUpdate({
            target: schema.users.uid,
            set: {
              email: normalizedEmail,
              ...(displayName ? { displayName } : {}),
              updatedAt: new Date(),
            },
          })
          .returning();
        const u = rows[0];
        return {
          id: u.id,
          uid: u.uid,
          email: u.email,
          displayName: u.displayName || '',
          role: u.role as StoreUser['role'],
          preferredLanguage: u.preferredLanguage || 'en',
          lowDataMode: u.lowDataMode,
          communityConsent: u.communityConsent,
        };
      },
      () => {
        const state = this.loadDisk();
        let u = state.users.find((x) => x.uid === uid);
        if (!u) {
          u = {
            id: this.nextLocalId(),
            uid,
            email: normalizedEmail,
            displayName: displayName || normalizedEmail.split('@')[0],
            role: defaultRole,
            preferredLanguage: 'en',
            lowDataMode: false,
            communityConsent: false,
          };
          state.users.push(u);
        } else {
          u.email = normalizedEmail;
          if (displayName) u.displayName = displayName;
          if (ADMIN_EMAILS.has(normalizedEmail)) u.role = 'admin';
        }
        this.saveDisk();
        return u;
      }
    );
  }

  async updateUserPreferences(
    userId: number,
    updates: Partial<Pick<StoreUser, 'preferredLanguage' | 'lowDataMode' | 'communityConsent'>>
  ): Promise<StoreUser | null> {
    return this.tryPg(
      async () => {
        const rows = await db
          .update(schema.users)
          .set({ ...updates, updatedAt: new Date() })
          .where(eq(schema.users.id, userId))
          .returning();
        const u = rows[0];
        if (!u) return null;
        return {
          id: u.id,
          uid: u.uid,
          email: u.email,
          displayName: u.displayName || '',
          role: u.role as StoreUser['role'],
          preferredLanguage: u.preferredLanguage || 'en',
          lowDataMode: u.lowDataMode,
          communityConsent: u.communityConsent,
        };
      },
      () => {
        const state = this.loadDisk();
        const u = state.users.find((x) => x.id === userId);
        if (!u) return null;
        Object.assign(u, updates);
        this.saveDisk();
        return u;
      }
    );
  }

  async createFarm(userId: number, input: any) {
    return this.tryPg(
      async () => {
        const rows = await db.insert(schema.farms).values({ userId, ...input }).returning();
        return rows[0];
      },
      () => {
        const state = this.loadDisk();
        const row = { id: this.nextLocalId(), userId, ...input, createdAt: new Date().toISOString() };
        state.farms.unshift(row);
        this.saveDisk();
        return row;
      }
    );
  }

  async listFarms(userId: number) {
    return this.tryPg(
      async () => db.select().from(schema.farms).where(eq(schema.farms.userId, userId)).orderBy(desc(schema.farms.createdAt)),
      () => this.loadDisk().farms.filter((f) => f.userId === userId)
    );
  }

  async createPlot(userId: number, input: any) {
    return this.tryPg(
      async () => {
        const rows = await db.insert(schema.plots).values({ userId, ...input }).returning();
        return rows[0];
      },
      () => {
        const state = this.loadDisk();
        const row = { id: this.nextLocalId(), userId, ...input, createdAt: new Date().toISOString() };
        state.plots.unshift(row);
        this.saveDisk();
        return row;
      }
    );
  }

  async getPlot(plotId: number, userId: number) {
    return this.tryPg(
      async () => {
        const rows = await db.select().from(schema.plots).where(eq(schema.plots.id, plotId)).limit(1);
        const p = rows[0];
        return p && p.userId === userId ? p : null;
      },
      () => this.loadDisk().plots.find((p) => p.id === plotId && p.userId === userId) || null
    );
  }

  async listPlots(userId: number) {
    return this.tryPg(
      async () => db.select().from(schema.plots).where(eq(schema.plots.userId, userId)).orderBy(desc(schema.plots.createdAt)),
      () => this.loadDisk().plots.filter((p) => p.userId === userId)
    );
  }

  async updatePlot(plotId: number, userId: number, patch: Record<string, any>) {
    return this.tryPg(
      async () => {
        const rows = await db
          .update(schema.plots)
          .set(patch)
          .where(and(eq(schema.plots.id, plotId), eq(schema.plots.userId, userId)))
          .returning();
        return rows[0] || null;
      },
      () => {
        const state = this.loadDisk();
        const plot = state.plots.find((p) => p.id === plotId && p.userId === userId);
        if (!plot) return null;
        Object.assign(plot, patch);
        this.saveDisk();
        return plot;
      }
    );
  }

  async createOrGetPlant(userId: number, plotId: number, plantCode: string, clusterCode: string, notes = '') {
    return this.tryPg(
      async () => {
        const existing = await db.select().from(schema.plants).where(eq(schema.plants.plotId, plotId));
        const match = existing.find((x) => x.plantCode === plantCode && x.clusterCode === clusterCode);
        if (match) return match;
        const rows = await db.insert(schema.plants).values({ userId, plotId, plantCode, clusterCode, notes }).returning();
        return rows[0];
      },
      () => {
        const state = this.loadDisk();
        const match = state.plants.find(
          (x) => x.userId === userId && x.plotId === plotId && x.plantCode === plantCode && x.clusterCode === clusterCode
        );
        if (match) return match;
        const row = {
          id: this.nextLocalId(),
          userId,
          plotId,
          plantCode,
          clusterCode,
          notes,
          createdAt: new Date().toISOString(),
        };
        state.plants.unshift(row);
        this.saveDisk();
        return row;
      }
    );
  }

  async listPlants(userId: number, plotId?: number) {
    return this.tryPg(
      async () => {
        const rows = await db.select().from(schema.plants).where(eq(schema.plants.userId, userId));
        return plotId ? rows.filter((p) => p.plotId === plotId) : rows;
      },
      () => {
        const rows = this.loadDisk().plants.filter((p) => p.userId === userId);
        return plotId ? rows.filter((p) => p.plotId === plotId) : rows;
      }
    );
  }

  async deletePlant(id: number, userId: number): Promise<boolean> {
    return this.tryPg(
      async () => {
        const existing = await db
          .select()
          .from(schema.plants)
          .where(and(eq(schema.plants.id, id), eq(schema.plants.userId, userId)))
          .limit(1);
        if (!existing[0]) return false;
        await db
          .update(schema.observations)
          .set({ plantId: null })
          .where(and(eq(schema.observations.plantId, id), eq(schema.observations.userId, userId)));
        await db.delete(schema.plants).where(and(eq(schema.plants.id, id), eq(schema.plants.userId, userId)));
        return true;
      },
      () => {
        const state = this.loadDisk();
        const idx = state.plants.findIndex((p) => p.id === id && p.userId === userId);
        if (idx === -1) return false;
        state.plants.splice(idx, 1);
        state.observations = state.observations.map((o) =>
          o.plantId === id && o.userId === userId ? { ...o, plantId: null } : o
        );
        this.saveDisk();
        return true;
      }
    );
  }

  async deletePlot(id: number, userId: number): Promise<boolean> {
    return this.tryPg(
      async () => {
        const existing = await db
          .select()
          .from(schema.plots)
          .where(and(eq(schema.plots.id, id), eq(schema.plots.userId, userId)))
          .limit(1);
        if (!existing[0]) return false;
        await db
          .update(schema.observations)
          .set({ plotId: null, plantId: null })
          .where(and(eq(schema.observations.plotId, id), eq(schema.observations.userId, userId)));
        await db
          .update(schema.followUps)
          .set({ plotId: null })
          .where(and(eq(schema.followUps.plotId, id), eq(schema.followUps.userId, userId)));
        await db
          .update(schema.investigations)
          .set({ plotId: null })
          .where(and(eq(schema.investigations.plotId, id), eq(schema.investigations.userId, userId)));
        await db
          .update(schema.scoutingSessions)
          .set({ plotId: null })
          .where(and(eq(schema.scoutingSessions.plotId, id), eq(schema.scoutingSessions.userId, userId)));
        await db
          .update(schema.sensorReadings)
          .set({ plotId: null })
          .where(and(eq(schema.sensorReadings.plotId, id), eq(schema.sensorReadings.userId, userId)));
        await db
          .update(schema.expertCases)
          .set({ plotId: null })
          .where(and(eq(schema.expertCases.plotId, id), eq(schema.expertCases.farmerUserId, userId)));
        await db.delete(schema.plants).where(and(eq(schema.plants.plotId, id), eq(schema.plants.userId, userId)));
        await db.delete(schema.plots).where(and(eq(schema.plots.id, id), eq(schema.plots.userId, userId)));
        return true;
      },
      () => {
        const state = this.loadDisk();
        const idx = state.plots.findIndex((p) => p.id === id && p.userId === userId);
        if (idx === -1) return false;
        const removedPlantIds = new Set(
          state.plants.filter((pl) => pl.plotId === id && pl.userId === userId).map((pl) => pl.id)
        );
        state.plots.splice(idx, 1);
        state.plants = state.plants.filter((pl) => !(pl.plotId === id && pl.userId === userId));
        state.observations = state.observations.map((o) =>
          o.userId === userId && (o.plotId === id || removedPlantIds.has(o.plantId))
            ? { ...o, plotId: o.plotId === id ? null : o.plotId, plantId: removedPlantIds.has(o.plantId) ? null : o.plantId }
            : o
        );
        state.followUps = state.followUps.map((f) => (f.plotId === id && f.userId === userId ? { ...f, plotId: null } : f));
        state.investigations = state.investigations.map((i) =>
          i.plotId === id && i.userId === userId ? { ...i, plotId: null } : i
        );
        state.scoutingSessions = state.scoutingSessions.map((s) =>
          s.plotId === id && s.userId === userId ? { ...s, plotId: null } : s
        );
        state.sensorReadings = state.sensorReadings.map((r) =>
          r.plotId === id && r.userId === userId ? { ...r, plotId: null } : r
        );
        state.expertCases = state.expertCases.map((c) =>
          c.plotId === id && c.farmerUserId === userId ? { ...c, plotId: null } : c
        );
        this.saveDisk();
        return true;
      }
    );
  }

  async deleteFarm(id: number, userId: number): Promise<boolean> {
    return this.tryPg(
      async () => {
        const existing = await db
          .select()
          .from(schema.farms)
          .where(and(eq(schema.farms.id, id), eq(schema.farms.userId, userId)))
          .limit(1);
        if (!existing[0]) return false;
        const farmPlots = await db
          .select()
          .from(schema.plots)
          .where(and(eq(schema.plots.farmId, id), eq(schema.plots.userId, userId)));
        const plotIds = farmPlots.map((p) => p.id);
        if (plotIds.length > 0) {
          await db
            .update(schema.observations)
            .set({ plotId: null, plantId: null })
            .where(and(inArray(schema.observations.plotId, plotIds), eq(schema.observations.userId, userId)));
          await db
            .update(schema.followUps)
            .set({ plotId: null })
            .where(and(inArray(schema.followUps.plotId, plotIds), eq(schema.followUps.userId, userId)));
          await db
            .update(schema.investigations)
            .set({ plotId: null })
            .where(and(inArray(schema.investigations.plotId, plotIds), eq(schema.investigations.userId, userId)));
          await db
            .update(schema.scoutingSessions)
            .set({ plotId: null })
            .where(and(inArray(schema.scoutingSessions.plotId, plotIds), eq(schema.scoutingSessions.userId, userId)));
          await db
            .update(schema.sensorReadings)
            .set({ plotId: null })
            .where(and(inArray(schema.sensorReadings.plotId, plotIds), eq(schema.sensorReadings.userId, userId)));
          await db
            .update(schema.expertCases)
            .set({ plotId: null })
            .where(and(inArray(schema.expertCases.plotId, plotIds), eq(schema.expertCases.farmerUserId, userId)));
          await db.delete(schema.plants).where(and(inArray(schema.plants.plotId, plotIds), eq(schema.plants.userId, userId)));
          await db.delete(schema.plots).where(and(eq(schema.plots.farmId, id), eq(schema.plots.userId, userId)));
        }
        await db.delete(schema.farms).where(and(eq(schema.farms.id, id), eq(schema.farms.userId, userId)));
        return true;
      },
      () => {
        const state = this.loadDisk();
        const idx = state.farms.findIndex((f) => f.id === id && f.userId === userId);
        if (idx === -1) return false;
        const plotIds = new Set(state.plots.filter((p) => p.farmId === id && p.userId === userId).map((p) => p.id));
        const plantIds = new Set(state.plants.filter((pl) => plotIds.has(pl.plotId) && pl.userId === userId).map((pl) => pl.id));
        state.farms.splice(idx, 1);
        state.plots = state.plots.filter((p) => !(p.farmId === id && p.userId === userId));
        state.plants = state.plants.filter((pl) => !(plotIds.has(pl.plotId) && pl.userId === userId));
        state.observations = state.observations.map((o) =>
          o.userId === userId && (plotIds.has(o.plotId) || plantIds.has(o.plantId))
            ? { ...o, plotId: plotIds.has(o.plotId) ? null : o.plotId, plantId: plantIds.has(o.plantId) ? null : o.plantId }
            : o
        );
        state.followUps = state.followUps.map((f) => (plotIds.has(f.plotId) && f.userId === userId ? { ...f, plotId: null } : f));
        state.investigations = state.investigations.map((i) =>
          plotIds.has(i.plotId) && i.userId === userId ? { ...i, plotId: null } : i
        );
        state.scoutingSessions = state.scoutingSessions.map((s) =>
          plotIds.has(s.plotId) && s.userId === userId ? { ...s, plotId: null } : s
        );
        state.sensorReadings = state.sensorReadings.map((r) =>
          plotIds.has(r.plotId) && r.userId === userId ? { ...r, plotId: null } : r
        );
        state.expertCases = state.expertCases.map((c) =>
          plotIds.has(c.plotId) && c.farmerUserId === userId ? { ...c, plotId: null } : c
        );
        this.saveDisk();
        return true;
      }
    );
  }

  async createObservation(input: any) {
    const MAX_RECENT_OBSERVATIONS = 5;
    return this.tryPg(
      async () => {
        const existing = await db
          .select()
          .from(schema.observations)
          .where(eq(schema.observations.clientUuid, input.clientUuid))
          .limit(1);
        if (existing[0]) return { observation: existing[0], deduplicated: true };
        const rows = await db.insert(schema.observations).values(input).returning();
        const userRows = await db
          .select()
          .from(schema.observations)
          .where(eq(schema.observations.userId, input.userId))
          .orderBy(desc(schema.observations.createdAt), desc(schema.observations.id));
        for (const oldObs of userRows.slice(MAX_RECENT_OBSERVATIONS)) {
          await db.delete(schema.activeLearningQueue).where(eq(schema.activeLearningQueue.observationId, oldObs.id));
          await db
            .update(schema.expertCases)
            .set({ observationId: null })
            .where(eq(schema.expertCases.observationId, oldObs.id));
          await db
            .update(schema.investigations)
            .set({ observationId: null })
            .where(eq(schema.investigations.observationId, oldObs.id));
          await db
            .delete(schema.followUps)
            .where(and(eq(schema.followUps.observationId, oldObs.id), eq(schema.followUps.userId, input.userId)));
          await db
            .delete(schema.observations)
            .where(and(eq(schema.observations.id, oldObs.id), eq(schema.observations.userId, input.userId)));
        }
        return { observation: rows[0], deduplicated: false };
      },
      () => {
        const state = this.loadDisk();
        const existing = state.observations.find((o) => o.clientUuid === input.clientUuid);
        if (existing) return { observation: existing, deduplicated: true };
        const row = {
          id: this.nextLocalId(),
          ...input,
          capturedAt: input.capturedAt || new Date().toISOString(),
          createdAt: new Date().toISOString(),
        };
        state.observations.unshift(row);
        const userObs = state.observations.filter((o) => o.userId === input.userId);
        if (userObs.length > MAX_RECENT_OBSERVATIONS) {
          const pruneIds = new Set(userObs.slice(MAX_RECENT_OBSERVATIONS).map((o) => o.id));
          state.observations = state.observations.filter((o) => !pruneIds.has(o.id));
          state.activeLearningQueue = state.activeLearningQueue.filter((q) => !pruneIds.has(q.observationId));
          state.expertCases = state.expertCases.map((c) =>
            pruneIds.has(c.observationId) ? { ...c, observationId: null } : c
          );
          state.investigations = state.investigations.map((inv) =>
            pruneIds.has(inv.observationId) ? { ...inv, observationId: null } : inv
          );
          state.followUps = state.followUps.filter((f) => !(pruneIds.has(f.observationId) && f.userId === input.userId));
        }
        this.saveDisk();
        return { observation: row, deduplicated: false };
      }
    );
  }

  async getObservation(id: number) {
    return this.tryPg(
      async () => {
        const rows = await db.select().from(schema.observations).where(eq(schema.observations.id, id)).limit(1);
        return rows[0] || null;
      },
      () => this.loadDisk().observations.find((o) => o.id === id) || null
    );
  }

  async listObservations(userId: number) {
    return this.tryPg(
      async () =>
        db
          .select()
          .from(schema.observations)
          .where(eq(schema.observations.userId, userId))
          .orderBy(desc(schema.observations.createdAt), desc(schema.observations.id))
          .limit(5),
      () => this.loadDisk().observations.filter((o) => o.userId === userId).slice(0, 5)
    );
  }

  async deleteObservation(id: number, userId: number): Promise<boolean> {
    return this.tryPg(
      async () => {
        const existing = await db
          .select()
          .from(schema.observations)
          .where(and(eq(schema.observations.id, id), eq(schema.observations.userId, userId)))
          .limit(1);
        if (!existing[0]) return false;
        await db.delete(schema.activeLearningQueue).where(eq(schema.activeLearningQueue.observationId, id));
        await db
          .update(schema.expertCases)
          .set({ observationId: null })
          .where(eq(schema.expertCases.observationId, id));
        await db
          .update(schema.investigations)
          .set({ observationId: null })
          .where(eq(schema.investigations.observationId, id));
        await db.delete(schema.followUps).where(and(eq(schema.followUps.observationId, id), eq(schema.followUps.userId, userId)));
        await db.delete(schema.observations).where(and(eq(schema.observations.id, id), eq(schema.observations.userId, userId)));
        return true;
      },
      () => {
        const state = this.loadDisk();
        const idx = state.observations.findIndex((o) => o.id === id && o.userId === userId);
        if (idx === -1) return false;
        state.observations.splice(idx, 1);
        state.activeLearningQueue = state.activeLearningQueue.filter((q) => q.observationId !== id);
        state.expertCases = state.expertCases.map((c) => (c.observationId === id ? { ...c, observationId: null } : c));
        state.investigations = state.investigations.map((inv) =>
          inv.observationId === id ? { ...inv, observationId: null } : inv
        );
        state.followUps = state.followUps.filter((f) => !(f.observationId === id && f.userId === userId));
        this.saveDisk();
        return true;
      }
    );
  }

  async deleteAllObservations(userId: number): Promise<number> {
    return this.tryPg(
      async () => {
        const existing = await db.select().from(schema.observations).where(eq(schema.observations.userId, userId));
        if (!existing.length) return 0;
        const obsIds = existing.map((o) => o.id);
        await db.delete(schema.activeLearningQueue).where(inArray(schema.activeLearningQueue.observationId, obsIds));
        await db
          .update(schema.expertCases)
          .set({ observationId: null })
          .where(inArray(schema.expertCases.observationId, obsIds));
        await db
          .update(schema.investigations)
          .set({ observationId: null })
          .where(inArray(schema.investigations.observationId, obsIds));
        await db
          .update(schema.followUps)
          .set({ observationId: null })
          .where(and(inArray(schema.followUps.observationId, obsIds), eq(schema.followUps.userId, userId)));
        const deleted = await db.delete(schema.observations).where(eq(schema.observations.userId, userId)).returning();
        return deleted.length;
      },
      () => {
        const state = this.loadDisk();
        const obsIds = new Set(state.observations.filter((o) => o.userId === userId).map((o) => o.id));
        if (obsIds.size === 0) return 0;
        state.observations = state.observations.filter((o) => o.userId !== userId);
        state.activeLearningQueue = state.activeLearningQueue.filter((q) => !obsIds.has(q.observationId));
        state.expertCases = state.expertCases.map((c) => (obsIds.has(c.observationId) ? { ...c, observationId: null } : c));
        state.investigations = state.investigations.map((inv) =>
          obsIds.has(inv.observationId) ? { ...inv, observationId: null } : inv
        );
        state.followUps = state.followUps.map((f) =>
          obsIds.has(f.observationId) && f.userId === userId ? { ...f, observationId: null } : f
        );
        this.saveDisk();
        return obsIds.size;
      }
    );
  }

  async updateObservationFeedback(
    id: number,
    userId: number,
    rating: 'accurate' | 'partially_right' | 'wrong',
    comment = ''
  ) {
    const feedback = {
      rating,
      comment: comment.slice(0, 500),
      updatedAt: new Date().toISOString(),
    };
    return this.tryPg(
      async () => {
        const existing = await db
          .select()
          .from(schema.observations)
          .where(and(eq(schema.observations.id, id), eq(schema.observations.userId, userId)))
          .limit(1);
        const obs = existing[0];
        if (!obs) return null;
        const nextFusion = { ...(obs.fusionBreakdown || {}), farmerFeedback: feedback };
        const rows = await db
          .update(schema.observations)
          .set({ fusionBreakdown: nextFusion })
          .where(and(eq(schema.observations.id, id), eq(schema.observations.userId, userId)))
          .returning();
        if (rating === 'wrong') {
          const queued = await db
            .select()
            .from(schema.activeLearningQueue)
            .where(eq(schema.activeLearningQueue.observationId, id))
            .limit(1);
          if (!queued[0]) {
            await db.insert(schema.activeLearningQueue).values({
              observationId: id,
              priorityReason: 'farmer_reported_wrong_feedback',
              priorityScore: 0.92,
              crop: obs.crop,
              lightingCondition: obs.lightingCondition || 'natural_daylight',
              status: 'pending_expert_label',
            });
          }
        }
        return rows[0] || null;
      },
      () => {
        const state = this.loadDisk();
        const obs = state.observations.find((o) => o.id === id && o.userId === userId);
        if (!obs) return null;
        obs.fusionBreakdown = { ...(obs.fusionBreakdown || {}), farmerFeedback: feedback };
        if (rating === 'wrong' && !state.activeLearningQueue.some((q) => q.observationId === id)) {
          state.activeLearningQueue.unshift({
            id: this.nextLocalId(),
            observationId: id,
            priorityReason: 'farmer_reported_wrong_feedback',
            priorityScore: 0.92,
            crop: obs.crop,
            lightingCondition: obs.lightingCondition || 'natural_daylight',
            status: 'pending_expert_label',
            createdAt: new Date().toISOString(),
          });
        }
        this.saveDisk();
        return obs;
      }
    );
  }

  async updateObservationPlot(id: number, userId: number, plotId: number) {
    return this.tryPg(
      async () => {
        const plotRows = await db
          .select()
          .from(schema.plots)
          .where(and(eq(schema.plots.id, plotId), eq(schema.plots.userId, userId)))
          .limit(1);
        if (!plotRows[0]) return null;
        const rows = await db
          .update(schema.observations)
          .set({ plotId })
          .where(and(eq(schema.observations.id, id), eq(schema.observations.userId, userId)))
          .returning();
        return rows[0] || null;
      },
      () => {
        const state = this.loadDisk();
        const plot = state.plots.find((p) => p.id === plotId && p.userId === userId);
        if (!plot) return null;
        const obs = state.observations.find((o) => o.id === id && o.userId === userId);
        if (!obs) return null;
        obs.plotId = plotId;
        this.saveDisk();
        return obs;
      }
    );
  }

  async deleteAllUserData(userId: number) {
    return this.tryPg(
      async () => {
        const userObs = await db.select().from(schema.observations).where(eq(schema.observations.userId, userId));
        for (const o of userObs) {
          await db.delete(schema.activeLearningQueue).where(eq(schema.activeLearningQueue.observationId, o.id));
        }
        const delCases = await db.delete(schema.expertCases).where(eq(schema.expertCases.farmerUserId, userId)).returning();
        const delFollow = await db.delete(schema.followUps).where(eq(schema.followUps.userId, userId)).returning();
        const delInv = await db.delete(schema.investigations).where(eq(schema.investigations.userId, userId)).returning();
        const delScouts = await db.delete(schema.scoutingSessions).where(eq(schema.scoutingSessions.userId, userId)).returning();
        const delSensors = await db.delete(schema.sensorReadings).where(eq(schema.sensorReadings.userId, userId)).returning();
        const delObs = await db.delete(schema.observations).where(eq(schema.observations.userId, userId)).returning();
        const delPlants = await db.delete(schema.plants).where(eq(schema.plants.userId, userId)).returning();
        const delPlots = await db.delete(schema.plots).where(eq(schema.plots.userId, userId)).returning();
        const delFarms = await db.delete(schema.farms).where(eq(schema.farms.userId, userId)).returning();
        await db.delete(schema.pilotMetrics).where(eq(schema.pilotMetrics.userId, userId));
        return {
          deletedObservations: delObs.length,
          deletedPlots: delPlots.length,
          deletedFarms: delFarms.length,
          deletedInvestigations: delInv.length,
          deletedExpertCases: delCases.length,
          deletedFollowUps: delFollow.length,
          deletedScoutingSessions: delScouts.length,
          deletedPlants: delPlants.length,
          deletedSensors: delSensors.length,
        };
      },
      () => {
        const state = this.loadDisk();
        const obsIds = new Set(state.observations.filter((o) => o.userId === userId).map((o) => o.id));
        const counts = {
          deletedObservations: obsIds.size,
          deletedPlots: state.plots.filter((p) => p.userId === userId).length,
          deletedFarms: state.farms.filter((f) => f.userId === userId).length,
          deletedInvestigations: state.investigations.filter((i) => i.userId === userId).length,
          deletedExpertCases: state.expertCases.filter((c) => c.farmerUserId === userId).length,
          deletedFollowUps: state.followUps.filter((f) => f.userId === userId).length,
          deletedScoutingSessions: state.scoutingSessions.filter((s) => s.userId === userId).length,
          deletedPlants: state.plants.filter((p) => p.userId === userId).length,
          deletedSensors: state.sensorReadings.filter((r) => r.userId === userId).length,
        };
        state.activeLearningQueue = state.activeLearningQueue.filter((q) => !obsIds.has(q.observationId));
        state.expertCases = state.expertCases.filter((c) => c.farmerUserId !== userId);
        state.followUps = state.followUps.filter((f) => f.userId !== userId);
        state.investigations = state.investigations.filter((i) => i.userId !== userId);
        state.scoutingSessions = state.scoutingSessions.filter((s) => s.userId !== userId);
        state.sensorReadings = state.sensorReadings.filter((r) => r.userId !== userId);
        state.observations = state.observations.filter((o) => o.userId !== userId);
        state.plants = state.plants.filter((p) => p.userId !== userId);
        state.plots = state.plots.filter((p) => p.userId !== userId);
        state.farms = state.farms.filter((f) => f.userId !== userId);
        state.pilotMetrics = state.pilotMetrics.filter((m) => m.userId !== userId);
        this.saveDisk();
        return counts;
      }
    );
  }

  async listAllConsentCommunityObservations() {
    return this.tryPg(
      async () => db.select().from(schema.observations).where(eq(schema.observations.consentForCommunity, true)),
      () => this.loadDisk().observations.filter((o) => o.consentForCommunity === true)
    );
  }

  async listAllFarmsForCommunityAggregate() {
    return this.tryPg(
      async () => db.select().from(schema.farms),
      () => this.loadDisk().farms
    );
  }

  async listAllPlotsForCommunityAggregate() {
    return this.tryPg(
      async () => db.select().from(schema.plots),
      () => this.loadDisk().plots
    );
  }

  async createInvestigation(input: any) {
    return this.tryPg(
      async () => {
        const rows = await db.insert(schema.investigations).values(input).returning();
        return rows[0];
      },
      () => {
        const state = this.loadDisk();
        const row = { id: this.nextLocalId(), ...input, createdAt: new Date().toISOString() };
        state.investigations.unshift(row);
        this.saveDisk();
        return row;
      }
    );
  }

  async getInvestigation(id: number) {
    return this.tryPg(
      async () => {
        const rows = await db.select().from(schema.investigations).where(eq(schema.investigations.id, id)).limit(1);
        return rows[0] || null;
      },
      () => this.loadDisk().investigations.find((i) => i.id === id) || null
    );
  }

  async listInvestigations(userId: number) {
    return this.tryPg(
      async () =>
        db.select().from(schema.investigations).where(eq(schema.investigations.userId, userId)).orderBy(desc(schema.investigations.createdAt)),
      () => this.loadDisk().investigations.filter((i) => i.userId === userId)
    );
  }

  async deleteInvestigation(id: number, userId: number): Promise<boolean> {
    return this.tryPg(
      async () => {
        const deleted = await db
          .delete(schema.investigations)
          .where(and(eq(schema.investigations.id, id), eq(schema.investigations.userId, userId)))
          .returning();
        return deleted.length > 0;
      },
      () => {
        const state = this.loadDisk();
        const idx = state.investigations.findIndex((i) => i.id === id && i.userId === userId);
        if (idx === -1) return false;
        state.investigations.splice(idx, 1);
        this.saveDisk();
        return true;
      }
    );
  }

  async deleteAllInvestigations(userId: number): Promise<number> {
    return this.tryPg(
      async () => {
        const deleted = await db.delete(schema.investigations).where(eq(schema.investigations.userId, userId)).returning();
        return deleted.length;
      },
      () => {
        const state = this.loadDisk();
        const before = state.investigations.length;
        state.investigations = state.investigations.filter((i) => i.userId !== userId);
        this.saveDisk();
        return before - state.investigations.length;
      }
    );
  }

  async createFollowUp(input: any) {
    const MAX_RECENT_FOLLOWUPS = 5;
    return this.tryPg(
      async () => {
        const rows = await db.insert(schema.followUps).values(input).returning();
        const allUserRows = await db
          .select()
          .from(schema.followUps)
          .where(eq(schema.followUps.userId, input.userId))
          .orderBy(desc(schema.followUps.createdAt), desc(schema.followUps.id));
        for (const oldFu of allUserRows.slice(MAX_RECENT_FOLLOWUPS)) {
          await db
            .delete(schema.followUps)
            .where(and(eq(schema.followUps.id, oldFu.id), eq(schema.followUps.userId, input.userId)));
        }
        return rows[0];
      },
      () => {
        const state = this.loadDisk();
        const now = new Date().toISOString();
        const row = { id: this.nextLocalId(), ...input, createdAt: now, updatedAt: now };
        state.followUps.unshift(row);
        const userRows = state.followUps.filter((f) => f.userId === input.userId);
        if (userRows.length > MAX_RECENT_FOLLOWUPS) {
          const pruneIds = new Set(userRows.slice(MAX_RECENT_FOLLOWUPS).map((f) => f.id));
          state.followUps = state.followUps.filter((f) => !pruneIds.has(f.id));
        }
        this.saveDisk();
        return row;
      }
    );
  }

  async listFollowUps(userId: number) {
    return this.tryPg(
      async () =>
        db
          .select()
          .from(schema.followUps)
          .where(eq(schema.followUps.userId, userId))
          .orderBy(desc(schema.followUps.createdAt), desc(schema.followUps.id))
          .limit(5),
      () => this.loadDisk().followUps.filter((f) => f.userId === userId).slice(0, 5)
    );
  }

  async updateFollowUp(id: number, userId: number, updates: any) {
    return this.tryPg(
      async () => {
        const existing = await db.select().from(schema.followUps).where(eq(schema.followUps.id, id)).limit(1);
        if (!existing[0] || existing[0].userId !== userId) return null;
        const rows = await db
          .update(schema.followUps)
          .set({ ...updates, updatedAt: new Date() })
          .where(eq(schema.followUps.id, id))
          .returning();
        return rows[0] || null;
      },
      () => {
        const state = this.loadDisk();
        const row = state.followUps.find((f) => f.id === id && f.userId === userId);
        if (!row) return null;
        Object.assign(row, updates, { updatedAt: new Date().toISOString() });
        this.saveDisk();
        return row;
      }
    );
  }

  async deleteFollowUp(id: number, userId: number): Promise<boolean> {
    return this.tryPg(
      async () => {
        const existing = await db
          .select()
          .from(schema.followUps)
          .where(and(eq(schema.followUps.id, id), eq(schema.followUps.userId, userId)))
          .limit(1);
        if (!existing[0]) return false;
        await db.delete(schema.followUps).where(and(eq(schema.followUps.id, id), eq(schema.followUps.userId, userId)));
        return true;
      },
      () => {
        const state = this.loadDisk();
        const idx = state.followUps.findIndex((f) => f.id === id && f.userId === userId);
        if (idx === -1) return false;
        state.followUps.splice(idx, 1);
        this.saveDisk();
        return true;
      }
    );
  }

  async deleteAllFollowUps(userId: number): Promise<number> {
    return this.tryPg(
      async () => {
        const deleted = await db.delete(schema.followUps).where(eq(schema.followUps.userId, userId)).returning();
        return deleted.length;
      },
      () => {
        const state = this.loadDisk();
        const before = state.followUps.length;
        state.followUps = state.followUps.filter((f) => f.userId !== userId);
        this.saveDisk();
        return before - state.followUps.length;
      }
    );
  }

  async createScoutingSession(input: any) {
    return this.tryPg(
      async () => {
        const existing = await db
          .select()
          .from(schema.scoutingSessions)
          .where(eq(schema.scoutingSessions.clientUuid, input.clientUuid))
          .limit(1);
        if (existing[0]) return { session: existing[0], deduplicated: true };
        const rows = await db.insert(schema.scoutingSessions).values(input).returning();
        return { session: rows[0], deduplicated: false };
      },
      () => {
        const state = this.loadDisk();
        const existing = state.scoutingSessions.find((s) => s.clientUuid === input.clientUuid);
        if (existing) return { session: existing, deduplicated: true };
        const row = { id: this.nextLocalId(), ...input, createdAt: new Date().toISOString() };
        state.scoutingSessions.unshift(row);
        this.saveDisk();
        return { session: row, deduplicated: false };
      }
    );
  }

  async getScoutingSession(id: number) {
    return this.tryPg(
      async () => {
        const rows = await db.select().from(schema.scoutingSessions).where(eq(schema.scoutingSessions.id, id)).limit(1);
        return rows[0] || null;
      },
      () => this.loadDisk().scoutingSessions.find((s) => s.id === id) || null
    );
  }

  async listScoutingSessions(userId: number) {
    return this.tryPg(
      async () =>
        db.select().from(schema.scoutingSessions).where(eq(schema.scoutingSessions.userId, userId)).orderBy(desc(schema.scoutingSessions.createdAt)),
      () => this.loadDisk().scoutingSessions.filter((s) => s.userId === userId)
    );
  }

  async deleteScoutingSession(id: number, userId: number): Promise<boolean> {
    return this.tryPg(
      async () => {
        const deleted = await db
          .delete(schema.scoutingSessions)
          .where(and(eq(schema.scoutingSessions.id, id), eq(schema.scoutingSessions.userId, userId)))
          .returning();
        return deleted.length > 0;
      },
      () => {
        const state = this.loadDisk();
        const idx = state.scoutingSessions.findIndex((s) => s.id === id && s.userId === userId);
        if (idx === -1) return false;
        state.scoutingSessions.splice(idx, 1);
        this.saveDisk();
        return true;
      }
    );
  }

  async deleteAllScoutingSessions(userId: number): Promise<number> {
    return this.tryPg(
      async () => {
        const deleted = await db
          .delete(schema.scoutingSessions)
          .where(eq(schema.scoutingSessions.userId, userId))
          .returning();
        return deleted.length;
      },
      () => {
        const state = this.loadDisk();
        const before = state.scoutingSessions.length;
        state.scoutingSessions = state.scoutingSessions.filter((s) => s.userId !== userId);
        this.saveDisk();
        return before - state.scoutingSessions.length;
      }
    );
  }

  async createExpertCase(input: any) {
    return this.tryPg(
      async () => {
        const rows = await db.insert(schema.expertCases).values(input).returning();
        if (input.observationId) {
          await db
            .update(schema.observations)
            .set({ expertStatus: 'awaiting_review' })
            .where(and(eq(schema.observations.id, input.observationId), eq(schema.observations.userId, input.farmerUserId)));
        }
        return rows[0];
      },
      () => {
        const state = this.loadDisk();
        const now = new Date().toISOString();
        const row = { id: this.nextLocalId(), ...input, createdAt: now, updatedAt: now };
        state.expertCases.unshift(row);
        if (input.observationId) {
          const obs = state.observations.find((o) => o.id === input.observationId && o.userId === input.farmerUserId);
          if (obs) obs.expertStatus = 'awaiting_review';
        }
        this.saveDisk();
        return row;
      }
    );
  }

  async listExpertCases(user: StoreUser) {
    const isStaff = user.role === 'agronomist' || user.role === 'admin';
    return this.tryPg(
      async () => {
        if (isStaff) {
          return db.select().from(schema.expertCases).orderBy(desc(schema.expertCases.createdAt));
        }
        return db
          .select()
          .from(schema.expertCases)
          .where(eq(schema.expertCases.farmerUserId, user.id))
          .orderBy(desc(schema.expertCases.createdAt));
      },
      () => {
        const all = this.loadDisk().expertCases;
        return isStaff ? all : all.filter((c) => c.farmerUserId === user.id);
      }
    );
  }

  async updateExpertCase(id: number, updates: any) {
    return this.tryPg(
      async () => {
        const rows = await db
          .update(schema.expertCases)
          .set({ ...updates, updatedAt: new Date() })
          .where(eq(schema.expertCases.id, id))
          .returning();
        const updated = rows[0];
        if (updated?.observationId && updates.status) {
          await db
            .update(schema.observations)
            .set({ expertStatus: updates.status })
            .where(eq(schema.observations.id, updated.observationId));
        }
        return updated || null;
      },
      () => {
        const state = this.loadDisk();
        const row = state.expertCases.find((c) => c.id === id);
        if (!row) return null;
        Object.assign(row, updates, { updatedAt: new Date().toISOString() });
        if (row.observationId && updates.status) {
          const obs = state.observations.find((o) => o.id === row.observationId);
          if (obs) obs.expertStatus = updates.status;
        }
        this.saveDisk();
        return row;
      }
    );
  }

  async getExpertCase(id: number) {
    return this.tryPg(
      async () => {
        const rows = await db.select().from(schema.expertCases).where(eq(schema.expertCases.id, id)).limit(1);
        return rows[0] || null;
      },
      () => this.loadDisk().expertCases.find((c) => c.id === id) || null
    );
  }

  async deleteExpertCase(id: number, userId: number, isStaff = false): Promise<'deleted' | 'forbidden' | 'not_found'> {
    return this.tryPg(
      async () => {
        const rows = await db.select().from(schema.expertCases).where(eq(schema.expertCases.id, id)).limit(1);
        const existing = rows[0];
        if (!existing) return 'not_found';
        if (existing.farmerUserId !== userId && !isStaff) return 'forbidden';
        await db.delete(schema.expertCases).where(eq(schema.expertCases.id, id));
        if (existing.observationId) {
          await db
            .update(schema.observations)
            .set({ expertStatus: 'none' })
            .where(
              and(
                eq(schema.observations.id, existing.observationId),
                eq(schema.observations.expertStatus, 'awaiting_review')
              )
            );
        }
        return 'deleted';
      },
      () => {
        const state = this.loadDisk();
        const idx = state.expertCases.findIndex((c) => c.id === id);
        if (idx === -1) return 'not_found';
        const existing = state.expertCases[idx];
        if (existing.farmerUserId !== userId && !isStaff) return 'forbidden';
        state.expertCases.splice(idx, 1);
        if (existing.observationId) {
          const obs = state.observations.find(
            (o) => o.id === existing.observationId && o.expertStatus === 'awaiting_review'
          );
          if (obs) obs.expertStatus = 'none';
        }
        this.saveDisk();
        return 'deleted';
      }
    );
  }

  async enqueueActiveLearning(input: any) {
    return this.tryPg(
      async () => {
        const rows = await db.insert(schema.activeLearningQueue).values(input).returning();
        return rows[0];
      },
      () => {
        const state = this.loadDisk();
        const row = { id: this.nextLocalId(), ...input, createdAt: new Date().toISOString() };
        state.activeLearningQueue.unshift(row);
        this.saveDisk();
        return row;
      }
    );
  }

  async listActiveLearningQueue() {
    return this.tryPg(
      async () => db.select().from(schema.activeLearningQueue).orderBy(desc(schema.activeLearningQueue.priorityScore)),
      () => [...this.loadDisk().activeLearningQueue].sort((a, b) => b.priorityScore - a.priorityScore)
    );
  }

  async verifyActiveLearningItem(id: number, actorUid: string, verifiedLabel: string, annotationNotes: string) {
    return this.tryPg(
      async () => {
        const existing = await db
          .select()
          .from(schema.activeLearningQueue)
          .where(eq(schema.activeLearningQueue.id, id))
          .limit(1);
        if (!existing[0]) return null;
        const history = Array.isArray(existing[0].annotationHistory) ? existing[0].annotationHistory : [];
        history.push({ actorUid, label: verifiedLabel, note: annotationNotes, at: new Date().toISOString() });
        const rows = await db
          .update(schema.activeLearningQueue)
          .set({
            status: 'verified',
            reviewedByUid: actorUid,
            verifiedLabel,
            annotationNotes,
            annotationHistory: history,
            reviewedAt: new Date(),
          })
          .where(eq(schema.activeLearningQueue.id, id))
          .returning();
        return rows[0];
      },
      () => {
        const state = this.loadDisk();
        const item = state.activeLearningQueue.find((x) => x.id === id);
        if (!item) return null;
        item.annotationHistory = item.annotationHistory || [];
        item.annotationHistory.push({ actorUid, label: verifiedLabel, note: annotationNotes, at: new Date().toISOString() });
        item.status = 'verified';
        item.reviewedByUid = actorUid;
        item.verifiedLabel = verifiedLabel;
        item.annotationNotes = annotationNotes;
        item.reviewedAt = new Date().toISOString();
        this.saveDisk();
        return item;
      }
    );
  }

  async listModels() {
    return this.tryPg(
      async () => {
        const rows = await db.select().from(schema.modelRegistry);
        const seedPlantdoc = buildPlantDocRegistryEntry();
        if (!rows.length) {
          for (const m of SEED_MODELS) {
            await db.insert(schema.modelRegistry).values({
              version: m.version,
              datasetVersion: m.datasetVersion,
              trainingConfig: m.trainingConfig,
              evaluationReport: m.evaluationReport,
              calibrationInfo: m.calibrationInfo,
              isActive: m.isActive,
              isAvailable: m.isAvailable,
            }).onConflictDoNothing();
          }
          return db.select().from(schema.modelRegistry);
        }
        if (!rows.some((r) => r.version === seedPlantdoc.version)) {
          await db.insert(schema.modelRegistry).values({
            version: seedPlantdoc.version,
            datasetVersion: seedPlantdoc.datasetVersion,
            trainingConfig: seedPlantdoc.trainingConfig,
            evaluationReport: seedPlantdoc.evaluationReport,
            calibrationInfo: seedPlantdoc.calibrationInfo,
            isActive: seedPlantdoc.isActive,
            isAvailable: seedPlantdoc.isAvailable,
          }).onConflictDoNothing();
          return db.select().from(schema.modelRegistry);
        }
        return rows;
      },
      () => this.loadDisk().modelRegistry
    );
  }

  async updateModelAvailability(version: string, updates: { isActive?: boolean; isAvailable?: boolean }) {
    return this.tryPg(
      async () => {
        if (updates.isActive) {
          await db.update(schema.modelRegistry).set({ isActive: false });
        }
        const rows = await db
          .update(schema.modelRegistry)
          .set(updates)
          .where(eq(schema.modelRegistry.version, version))
          .returning();
        return rows[0] || null;
      },
      () => {
        const state = this.loadDisk();
        if (updates.isActive) {
          for (const m of state.modelRegistry) m.isActive = false;
        }
        const target = state.modelRegistry.find((m) => m.version === version);
        if (!target) return null;
        Object.assign(target, updates);
        this.saveDisk();
        return target;
      }
    );
  }

  async createSensorReading(input: any) {
    return this.tryPg(
      async () => {
        const rows = await db.insert(schema.sensorReadings).values(input).returning();
        return rows[0];
      },
      () => {
        const state = this.loadDisk();
        const row = { id: this.nextLocalId(), ...input, recordedAt: new Date().toISOString() };
        state.sensorReadings.unshift(row);
        this.saveDisk();
        return row;
      }
    );
  }

  async listSensorReadings(userId: number, plotId?: number) {
    return this.tryPg(
      async () => {
        const rows = await db
          .select()
          .from(schema.sensorReadings)
          .where(eq(schema.sensorReadings.userId, userId))
          .orderBy(desc(schema.sensorReadings.recordedAt));
        return plotId ? rows.filter((r) => r.plotId === plotId) : rows;
      },
      () => {
        const rows = this.loadDisk().sensorReadings.filter((r) => r.userId === userId);
        return plotId ? rows.filter((r) => r.plotId === plotId) : rows;
      }
    );
  }

  async listKnowledgeArticles() {
    return this.tryPg(
      async () => {
        const rows = await db.select().from(schema.knowledgeArticles);
        if (!rows.length) {
          for (const a of SEED_KNOWLEDGE_ARTICLES) {
            await db.insert(schema.knowledgeArticles).values({
              title: a.title,
              crop: a.crop,
              topic: a.topic,
              description: a.description,
              sourceUrl: a.sourceUrl,
              institution: a.institution,
              publicationDate: a.publicationDate,
              lastVerifiedDate: a.lastVerifiedDate,
              regionApplicability: a.regionApplicability,
              language: a.language,
              reviewStatus: a.reviewStatus,
            });
          }
          return db.select().from(schema.knowledgeArticles);
        }
        return rows;
      },
      () => this.loadDisk().knowledgeArticles
    );
  }

  async recordPilotMetric(input: any) {
    return this.tryPg(
      async () => {
        const rows = await db.insert(schema.pilotMetrics).values(input).returning();
        return rows[0];
      },
      () => {
        const state = this.loadDisk();
        const row = { id: this.nextLocalId(), ...input, createdAt: new Date().toISOString() };
        state.pilotMetrics.unshift(row);
        this.saveDisk();
        return row;
      }
    );
  }

  async listPilotMetrics() {
    return this.tryPg(
      async () => db.select().from(schema.pilotMetrics).orderBy(desc(schema.pilotMetrics.createdAt)),
      () => this.loadDisk().pilotMetrics
    );
  }

  async logAudit(userUid: string, action: string, resourceType: string, resourceId: string, details: Record<string, unknown> = {}) {
    return this.tryPg(
      async () => {
        await db.insert(schema.auditLogs).values({ userUid, action, resourceType, resourceId, details });
      },
      () => {
        const state = this.loadDisk();
        state.auditLogs.unshift({
          id: this.nextLocalId(),
          userUid,
          action,
          resourceType,
          resourceId,
          details,
          createdAt: new Date().toISOString(),
        });
        if (state.auditLogs.length > 500) state.auditLogs.length = 500;
        this.saveDisk();
      }
    );
  }
}

export const store = new ResilientStore();
