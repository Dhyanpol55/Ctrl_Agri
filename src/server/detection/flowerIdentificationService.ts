import type {
  FlowerIdentificationResult,
  FlowerSubjectClassification,
  ImagePixelMetrics,
} from '../../shared/detectionTypes.ts';
import { getTaxonomicLineage, lookupTaxon } from '../../shared/speciesTaxonomy.ts';
import { getGemma4EndpointConfig, identifyCropWithGemma4Local } from '../gemma4Local.ts';
import { hasGeminiApiKey, identifyFlowerWithGemini } from '../gemini.ts';
import { hasPlantNetApiKey, identifyWithPlantNet } from '../plantnetService.ts';
import { assessLocalBotanicalPresence } from './plantSpeciesIdentificationService.ts';

const SUBJECT_CLASSIFICATION_LABELS: Record<FlowerSubjectClassification, string> = {
  individual_flower: 'Individual Flower',
  multiple_flowers: 'Multiple Flowers / Cluster',
  flowering_plant: 'Flowering Plant (Blossom + Foliage)',
  flower_bud: 'Flower Bud',
  leaves_and_stems: 'Leaves & Stems (Foliage Only)',
  fruit_pod: 'Fruit / Pod (Not a Flower)',
  non_flowering_plant: 'Vegetative Plant (No Blossom)',
  non_plant: 'Not a Plant / Unclear Subject',
};

function normalizeSubjectClassification(raw: unknown): FlowerSubjectClassification {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'individual_flower') return 'individual_flower';
  if (s === 'multiple_flowers' || s === 'flower_cluster') return 'multiple_flowers';
  if (s === 'flowering_plant') return 'flowering_plant';
  if (s === 'flower_bud' || s === 'bud') return 'flower_bud';
  if (s === 'fruit_pod' || s === 'fruit' || s === 'pod') return 'fruit_pod';
  if (s === 'leaves_and_stems' || s === 'leaf' || s === 'stem') return 'leaves_and_stems';
  if (s === 'non_flowering_plant') return 'non_flowering_plant';
  if (s === 'non_plant' || s === 'non_flower') return 'non_plant';
  return 'flowering_plant';
}

function inferStructuralFlowerPresence(metrics: ImagePixelMetrics): {
  classification: FlowerSubjectClassification;
  isFlowering: boolean;
  broadColorCue: string | null;
} {
  const presence = assessLocalBotanicalPresence(metrics);
  if (!presence.isLikelyBotanical) {
    return {
      classification: 'non_plant',
      isFlowering: false,
      broadColorCue: null,
    };
  }

  const totalFloral = metrics.floralPetalPct + metrics.palePetalPct * 0.5;
  if (metrics.floralPetalPct >= 0.22 && metrics.greenFoliagePct < 0.14) {
    return {
      classification: 'individual_flower',
      isFlowering: true,
      broadColorCue: 'Close-up vibrant floral petals without wide foliage canopy',
    };
  }
  if (metrics.floralPetalPct >= 0.10 || (metrics.palePetalPct >= 0.14 && metrics.greenFoliagePct >= 0.06)) {
    return {
      classification: metrics.floralPetalPct >= 0.14 ? 'flowering_plant' : 'flower_bud',
      isFlowering: true,
      broadColorCue:
        metrics.palePetalPct > metrics.floralPetalPct
          ? 'Pale white or blush-pink petal cluster surrounded by green foliage'
          : 'Colored floral petals alongside green foliage',
    };
  }
  if (totalFloral >= 0.08 && metrics.centerBotanicalPct >= 0.2) {
    return {
      classification: 'flower_bud',
      isFlowering: true,
      broadColorCue: 'Possible emerging bud or small floral cluster in center frame',
    };
  }
  return {
    classification: 'leaves_and_stems',
    isFlowering: false,
    broadColorCue: 'Green leaves and/or stems detected without clear open petals',
  };
}

export async function identifyFlower(params: {
  visionBuffer: Buffer;
  visionBase64: string;
  visionMimeType: string;
  metrics: ImagePixelMetrics;
  language?: string;
}): Promise<FlowerIdentificationResult> {
  const startedAt = Date.now();
  const language = params.language || 'en';
  const structural = inferStructuralFlowerPresence(params.metrics);

  // Run Pl@ntNet flower organ check if configured
  const plantnetRes = hasPlantNetApiKey()
    ? await identifyWithPlantNet({
        imageBuffer: params.visionBuffer,
        organ: 'flower',
        language,
        topK: 5,
      }).catch(() => null)
    : null;
  const topPn = plantnetRes?.isPlant && plantnetRes.results.length > 0 ? plantnetRes.results[0] : null;
  const plantnetHint = topPn
    ? `Pl@ntNet flower organ match: ${topPn.commonNames[0] || topPn.scientificNameWithoutAuthor} (${topPn.scientificNameWithoutAuthor}, family ${topPn.family || 'n/a'}, score ${Math.round(topPn.score * 100)}%)`
    : undefined;

  let geminiFlower: { modelUsed: string; result: any } | null = null;
  if (hasGeminiApiKey()) {
    try {
      geminiFlower = await identifyFlowerWithGemini({
        imageBase64: params.visionBase64,
        mimeType: params.visionMimeType,
        language,
        plantnetHint,
      });
    } catch {
      geminiFlower = null;
    }
  }

  // Fallback to Gemma4 if Gemini unavailable
  let gemmaFlower: { modelUsed: string; result: any } | null = null;
  if (!geminiFlower && getGemma4EndpointConfig()) {
    try {
      gemmaFlower = await identifyCropWithGemma4Local({
        imageBase64: params.visionBase64,
        mimeType: params.visionMimeType,
        availableCrops: [],
        plantdocPriors: plantnetHint,
        language,
      });
    } catch {
      gemmaFlower = null;
    }
  }

  if (geminiFlower?.result) {
    const r = geminiFlower.result;
    const subjClass = normalizeSubjectClassification(r.subjectClassification);
    const isNonPlant = subjClass === 'non_plant';
    const isNonFlowering =
      subjClass === 'leaves_and_stems' || subjClass === 'non_flowering_plant' || subjClass === 'fruit_pod';

    if (isNonPlant) {
      return {
        status: 'not_a_plant',
        subjectClassification: 'non_plant',
        subjectClassificationLabel: SUBJECT_CLASSIFICATION_LABELS.non_plant,
        isFloweringSubject: false,
        estimatedFlowerCount: 0,
        flowerName: 'No flower or plant detected',
        broadFlowerCategory: null,
        scientificName: null,
        family: null,
        confidence: 0,
        confidenceLabel: 'Not a plant',
        inconclusive: false,
        visibleCharacteristics: Array.isArray(r.visibleCharacteristics) ? r.visibleCharacteristics.map(String) : [],
        alternativeMatches: [],
        explanation:
          String(r.explanation || '').trim() ||
          'This photograph does not depict a flower or plant.',
        modelUsed: geminiFlower.modelUsed,
        durationMs: Date.now() - startedAt,
      };
    }

    if (isNonFlowering) {
      const isFruit = subjClass === 'fruit_pod';
      return {
        status: 'inconclusive',
        subjectClassification: subjClass,
        subjectClassificationLabel: SUBJECT_CLASSIFICATION_LABELS[subjClass],
        isFloweringSubject: false,
        estimatedFlowerCount: 0,
        flowerName: isFruit
          ? 'Fruit / pod detected (no blossom)'
          : 'No flower visible (foliage / stems only)',
        broadFlowerCategory: isFruit ? 'Developing fruit / pod' : 'Vegetative foliage / non-flowering tissue',
        scientificName: null,
        family: null,
        confidence: null,
        confidenceLabel: isFruit ? 'Fruit / pod in frame' : 'No blossom in frame',
        inconclusive: true,
        visibleCharacteristics: Array.isArray(r.visibleCharacteristics) ? r.visibleCharacteristics.map(String) : [],
        alternativeMatches: [],
        explanation:
          String(r.explanation || '').trim() ||
          (isFruit
            ? 'The photo shows a developing fruit or pod rather than an open flower or bud.'
            : 'The photo shows leaves and stems without open flowers or flower buds, so flower species cannot be classified from floral traits.'),
        modelUsed: geminiFlower.modelUsed,
        durationMs: Date.now() - startedAt,
      };
    }

    const rawConf = typeof r.confidence === 'number' ? Math.max(0, Math.min(1, r.confidence)) : 0;
    const inconclusive =
      Boolean(r.inconclusive) ||
      /inconclusive|uncertain|unknown/i.test(String(r.flowerName || '')) ||
      rawConf < 0.35;

    const rawName = String(r.flowerName || topPn?.commonNames[0] || '').trim();
    const rawSci = (r.scientificName && String(r.scientificName).trim()) || (topPn && topPn.score >= 0.35 ? topPn.scientificNameWithoutAuthor : null);
    const taxon = (rawSci ? lookupTaxon(rawSci) : null) || (rawName && !inconclusive ? lookupTaxon(rawName) : null);
    const lineage = taxon ? getTaxonomicLineage(taxon.scientificName) : null;

    const resolvedName = inconclusive
      ? String(r.broadFlowerCategory || '').trim() || 'Flower identification inconclusive'
      : rawName || taxon?.vernacularName || 'Flower identification inconclusive';
    const resolvedSci = inconclusive ? null : rawSci || (taxon?.taxonRank === 'species' ? taxon.scientificName : null);
    const resolvedFam = (r.family && String(r.family).trim()) || lineage?.family?.scientificName || topPn?.family || null;

    const status: FlowerIdentificationResult['status'] = inconclusive
      ? 'inconclusive'
      : rawConf >= 0.65
        ? 'identified'
        : 'probable';

    return {
      status,
      subjectClassification: subjClass,
      subjectClassificationLabel: SUBJECT_CLASSIFICATION_LABELS[subjClass],
      isFloweringSubject: true,
      estimatedFlowerCount: typeof r.estimatedFlowerCount === 'number' ? r.estimatedFlowerCount : null,
      flowerName: resolvedName,
      broadFlowerCategory: r.broadFlowerCategory ? String(r.broadFlowerCategory) : null,
      scientificName: resolvedSci,
      family: resolvedFam,
      confidence: rawConf > 0 ? Number(rawConf.toFixed(2)) : null,
      confidenceLabel:
        status === 'inconclusive'
          ? 'Inconclusive / broad category only'
          : `${status === 'identified' ? 'High' : 'Moderate'} (${Math.round(rawConf * 100)}%)`,
      inconclusive,
      visibleCharacteristics: Array.isArray(r.visibleCharacteristics) ? r.visibleCharacteristics.map(String) : [],
      alternativeMatches: Array.isArray(r.alternativeMatches)
        ? r.alternativeMatches.slice(0, 4).map((a: any) => ({
            flowerName: String(a.flowerName || ''),
            scientificName: a.scientificName ? String(a.scientificName) : null,
            family: a.family ? String(a.family) : null,
            confidence: typeof a.confidence === 'number' ? Number(a.confidence.toFixed(2)) : null,
          }))
        : [],
      explanation: String(r.explanation || '').trim(),
      modelUsed: topPn ? `${geminiFlower.modelUsed} + ${plantnetRes?.modelVersion || 'plantnet-v2'}` : geminiFlower.modelUsed,
      durationMs: Date.now() - startedAt,
    };
  }

  if (gemmaFlower?.result) {
    const r = gemmaFlower.result;
    const isFlowerPart = ['open_blossom', 'flower_bud'].includes(String(r.plantPart || ''));
    const subjClass: FlowerSubjectClassification =
      r.isPlant === false
        ? 'non_plant'
        : r.plantPart === 'flower_bud'
          ? 'flower_bud'
          : isFlowerPart
            ? 'individual_flower'
            : 'leaves_and_stems';
    const conf = typeof r.confidence === 'number' ? Number(Math.max(0, Math.min(1, r.confidence)).toFixed(2)) : null;

    if (subjClass === 'non_plant') {
      return {
        status: 'not_a_plant',
        subjectClassification: 'non_plant',
        subjectClassificationLabel: SUBJECT_CLASSIFICATION_LABELS.non_plant,
        isFloweringSubject: false,
        estimatedFlowerCount: 0,
        flowerName: 'No flower or plant detected',
        broadFlowerCategory: null,
        scientificName: null,
        family: null,
        confidence: 0,
        confidenceLabel: 'Not a plant',
        inconclusive: false,
        visibleCharacteristics: [],
        alternativeMatches: [],
        explanation: String(r.visualCue || 'No flower detected.'),
        modelUsed: gemmaFlower.modelUsed,
        durationMs: Date.now() - startedAt,
      };
    }

    const gemmaConf = typeof r.confidence === 'number' ? Math.max(0, Math.min(1, r.confidence)) : null;
    const mergedConf =
      gemmaConf !== null || topPn
        ? Number(Math.max(gemmaConf ?? 0, topPn?.score ?? 0).toFixed(2))
        : null;
    const inconclusive = !isFlowerPart || (mergedConf !== null && mergedConf < 0.4);
    const flowerLabel = isFlowerPart
      ? String(r.suggestedCrop || topPn?.commonNames[0] || 'Flower identification inconclusive')
      : 'No flower visible (foliage / stems only)';
    const sciName = isFlowerPart
      ? (r.botanicalName ? String(r.botanicalName) : topPn?.scientificNameWithoutAuthor || null)
      : null;
    const taxon = (sciName ? lookupTaxon(sciName) : null) || (!inconclusive ? lookupTaxon(flowerLabel) : null);
    const lineage = taxon ? getTaxonomicLineage(taxon.scientificName) : null;
    const resolvedFam = lineage?.family?.scientificName || topPn?.family || null;

    return {
      status: inconclusive ? 'inconclusive' : mergedConf && mergedConf >= 0.65 ? 'identified' : 'probable',
      subjectClassification: subjClass,
      subjectClassificationLabel: SUBJECT_CLASSIFICATION_LABELS[subjClass],
      isFloweringSubject: isFlowerPart,
      estimatedFlowerCount: isFlowerPart ? 1 : 0,
      flowerName: flowerLabel,
      broadFlowerCategory: isFlowerPart ? String(r.suggestedCrop || 'Flowering plant') : 'Vegetative foliage',
      scientificName: sciName,
      family: resolvedFam,
      confidence: isFlowerPart ? mergedConf : null,
      confidenceLabel: inconclusive ? 'Inconclusive' : `${Math.round((mergedConf || 0.5) * 100)}%`,
      inconclusive,
      visibleCharacteristics: r.visualCue ? [String(r.visualCue)] : [],
      alternativeMatches: [],
      explanation: String(r.visualCue || ''),
      modelUsed: gemmaFlower.modelUsed,
      durationMs: Date.now() - startedAt,
    };
  }

  // Pl@ntNet floral identification without Gemini
  if (topPn && topPn.score >= 0.15) {
    const common = topPn.commonNames[0] || topPn.scientificNameWithoutAuthor;
    const inconclusive = topPn.score < 0.30;
    const subjClass: FlowerSubjectClassification = structural.isFlowering
      ? structural.classification
      : 'flowering_plant';

    return {
      status: inconclusive ? 'inconclusive' : topPn.score >= 0.55 ? 'identified' : 'probable',
      subjectClassification: subjClass,
      subjectClassificationLabel: SUBJECT_CLASSIFICATION_LABELS[subjClass],
      isFloweringSubject: true,
      estimatedFlowerCount: null,
      flowerName: inconclusive ? 'Flower identification inconclusive' : common,
      broadFlowerCategory: topPn.family ? `${topPn.family} flower` : 'Ornamental / botanical blossom',
      scientificName: inconclusive ? null : topPn.scientificNameWithoutAuthor,
      family: topPn.family,
      confidence: Number(topPn.score.toFixed(2)),
      confidenceLabel: inconclusive
        ? 'Low confidence / Inconclusive'
        : `${Math.round(topPn.score * 100)}% (Pl@ntNet)`,
      inconclusive,
      visibleCharacteristics: [
        `Floral petal coverage: ${Math.round((params.metrics.floralPetalPct + params.metrics.palePetalPct) * 100)}%`,
      ],
      alternativeMatches: (plantnetRes?.results || []).slice(1, 4).map((m) => ({
        flowerName: m.commonNames[0] || m.scientificNameWithoutAuthor,
        scientificName: m.scientificNameWithoutAuthor,
        family: m.family,
        confidence: Number(m.score.toFixed(2)),
      })),
      explanation: inconclusive
        ? `Pl@ntNet floral similarity was too low (${Math.round(topPn.score * 100)}%) to confirm an exact flower variety.`
        : `Identified via Pl@ntNet flower organ matching: ${common} (${topPn.scientificNameWithoutAuthor}).`,
      modelUsed: plantnetRes?.modelVersion || 'plantnet-v2',
      durationMs: Date.now() - startedAt,
    };
  }

  // Local fallback ONLY when cloud models unavailable:
  // CRITICAL FIX: NEVER guess Marigold / Rose / Jasmine from color pixels alone!
  if (structural.classification === 'non_plant') {
    return {
      status: 'not_a_plant',
      subjectClassification: 'non_plant',
      subjectClassificationLabel: SUBJECT_CLASSIFICATION_LABELS.non_plant,
      isFloweringSubject: false,
      estimatedFlowerCount: 0,
      flowerName: 'No flower or plant detected',
      broadFlowerCategory: null,
      scientificName: null,
      family: null,
      confidence: 0,
      confidenceLabel: 'Not a plant',
      inconclusive: false,
      visibleCharacteristics: [
        `Floral petal coverage: ${Math.round(params.metrics.floralPetalPct * 100)}%`,
        `Foliage coverage: ${Math.round(params.metrics.greenFoliagePct * 100)}%`,
      ],
      alternativeMatches: [],
      explanation: 'No floral petals, buds, or botanical foliage were detected in this image.',
      modelUsed: 'bloomguard-flower-structure-gate-v2',
      durationMs: Date.now() - startedAt,
    };
  }

  if (!structural.isFlowering) {
    return {
      status: 'inconclusive',
      subjectClassification: structural.classification,
      subjectClassificationLabel: SUBJECT_CLASSIFICATION_LABELS[structural.classification],
      isFloweringSubject: false,
      estimatedFlowerCount: 0,
      flowerName: 'No flower detected (leaves & stems visible)',
      broadFlowerCategory: 'Vegetative leaves & stems',
      scientificName: null,
      family: null,
      confidence: null,
      confidenceLabel: 'No blossom in frame',
      inconclusive: true,
      visibleCharacteristics: [
        structural.broadColorCue || 'Foliage and stem structures present without open blossom petals.',
      ],
      alternativeMatches: [],
      explanation:
        'Image appears to contain leaves and stems rather than an open flower or flower bud. Upload a close-up of the blossom to identify the flower type.',
      modelUsed: 'bloomguard-flower-structure-gate-v2',
      durationMs: Date.now() - startedAt,
    };
  }

  return {
    status: 'inconclusive',
    subjectClassification: structural.classification,
    subjectClassificationLabel: SUBJECT_CLASSIFICATION_LABELS[structural.classification],
    isFloweringSubject: true,
    estimatedFlowerCount: null,
    flowerName: 'Flower identification inconclusive',
    broadFlowerCategory: structural.broadColorCue || 'Flowering plant specimen',
    scientificName: null,
    family: null,
    confidence: null,
    confidenceLabel: 'Inconclusive — cloud floral vision required',
    inconclusive: true,
    visibleCharacteristics: [
      structural.broadColorCue || 'Floral petal colors detected alongside foliage.',
      `Petal coverage ~${Math.round((params.metrics.floralPetalPct + params.metrics.palePetalPct * 0.5) * 100)}%, foliage ~${Math.round(params.metrics.greenFoliagePct * 100)}%`,
    ],
    alternativeMatches: [],
    explanation:
      'Floral structure is visible, but BloomGuard will not guess an exact flower variety (such as Rose vs Hibiscus vs Lotus) from color pixels alone. Enable GEMINI_API_KEY or PLANTNET_API_KEY for accurate floral species classification.',
    modelUsed: 'bloomguard-flower-structure-gate-v2',
    durationMs: Date.now() - startedAt,
  };
}
