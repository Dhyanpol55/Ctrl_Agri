import { getCropProfile } from '../../shared/cropRegistry.ts';
import type {
  ImagePixelMetrics,
  PlantSpeciesIdentificationResult,
  SpeciesAlternativeMatch,
} from '../../shared/detectionTypes.ts';
import { getTaxonomicLineage, lookupTaxon } from '../../shared/speciesTaxonomy.ts';
import { formatPhenologyStageLabel } from '../../shared/ipmEngine.ts';
import { getGemma4EndpointConfig, identifyCropWithGemma4Local } from '../gemma4Local.ts';
import { hasGeminiApiKey, identifyPlantSpeciesWithGemini } from '../gemini.ts';
import { predictPlantDocFromBuffer } from '../plantdocModel.ts';
import { hasPlantNetApiKey, identifyWithPlantNet, mapPlantNetOrganToBloomGuardPart } from '../plantnetService.ts';

function formatConfidenceLabel(conf: number | null, status: PlantSpeciesIdentificationResult['status']): string {
  if (status === 'not_a_plant') return 'Not a plant';
  if (status === 'inconclusive' || conf === null) return 'Inconclusive';
  const pct = Math.round(conf * 100);
  if (pct >= 80) return `High (${pct}%)`;
  if (pct >= 55) return `Moderate (${pct}%)`;
  return `Low / Uncertain (${pct}%)`;
}

/**
 * Evaluates pixel/texture structure to prevent naive "every green pixel = plant" errors.
 * Rejects flat green painted walls, clothing, plain green UI screenshots, blank/black frames, and skin/wood indoor shots.
 */
export function assessLocalBotanicalPresence(metrics: ImagePixelMetrics): {
  isLikelyBotanical: boolean;
  isFlatNonBotanicalGreen: boolean;
  reason: string | null;
} {
  if (metrics.meanBrightness < 0.08 || metrics.meanBrightness > 0.96) {
    return {
      isLikelyBotanical: false,
      isFlatNonBotanicalGreen: false,
      reason:
        metrics.meanBrightness < 0.08
          ? 'Frame is nearly black or severely underexposed; no living plant detected.'
          : 'Frame is blank white or severely overexposed; no living plant detected.',
    };
  }

  const totalBotanicalSignal =
    metrics.greenFoliagePct +
    metrics.floralPetalPct +
    metrics.palePetalPct * 0.45 +
    metrics.diseasedFoliagePct * 0.7;

  const hasPaleTexturedBlossom =
    metrics.palePetalPct >= 0.16 && metrics.edgeDensity >= 0.02 && metrics.colorClusterCount >= 8;

  if (
    metrics.greenFoliagePct < 0.04 &&
    metrics.floralPetalPct < 0.05 &&
    metrics.diseasedFoliagePct < 0.08 &&
    !hasPaleTexturedBlossom
  ) {
    return {
      isLikelyBotanical: false,
      isFlatNonBotanicalGreen: false,
      reason:
        metrics.blueSkyWaterPct > 0.25 && metrics.palePetalPct < 0.12
          ? 'Scene shows mostly blue sky, water, or screen tones with no clear plant structure.'
          : metrics.skinWoodPct > 0.30
            ? 'Scene shows skin, wood, or indoor background rather than living foliage or flowers.'
            : 'No recognizable foliage, stem structure, or floral petals detected in frame.',
    };
  }

  if (
    metrics.skinWoodPct > 0.35 &&
    metrics.greenFoliagePct < 0.06 &&
    metrics.floralPetalPct < 0.12 &&
    !hasPaleTexturedBlossom
  ) {
    return {
      isLikelyBotanical: false,
      isFlatNonBotanicalGreen: false,
      reason: 'Scene shows skin, wood, or indoor background rather than living foliage or flowers.',
    };
  }

  if (
    (metrics.grayNeutralPct > 0.72 || metrics.axisAlignedRatio > 0.42) &&
    metrics.greenFoliagePct < 0.08 &&
    metrics.floralPetalPct < 0.08 &&
    !hasPaleTexturedBlossom
  ) {
    return {
      isLikelyBotanical: false,
      isFlatNonBotanicalGreen: false,
      reason: 'Geometric screen, architectural surface, or grid detected rather than organic plant tissue.',
    };
  }

  // Flat uniform green surface (e.g., green wall, green fabric, solid color card) has almost no organic texture/venation
  const isFlatGreenSurface =
    metrics.greenFoliagePct > 0.35 &&
    metrics.edgeDensity < 0.015 &&
    metrics.colorClusterCount <= 5 &&
    metrics.blurVariance < 16;

  if (isFlatGreenSurface) {
    return {
      isLikelyBotanical: false,
      isFlatNonBotanicalGreen: true,
      reason: 'Uniform green surface lacks leaf venation, petal edges, or stem texture — does not resemble a real plant.',
    };
  }

  if (totalBotanicalSignal < 0.075) {
    return {
      isLikelyBotanical: false,
      isFlatNonBotanicalGreen: false,
      reason: 'Botanical coverage in frame is too sparse or ambiguous to confirm a plant.',
    };
  }

  return { isLikelyBotanical: true, isFlatNonBotanicalGreen: false, reason: null };
}

function enrichTaxonomyFromCsv(
  commonName: string,
  scientificName: string | null,
  family: string | null
): { commonName: string; scientificName: string | null; family: string | null; category: string | null; matchedRegistryCrop: string | null } {
  const cleanCommon = String(commonName || '').trim();
  const cleanSci = scientificName && scientificName.trim().length > 1 ? scientificName.trim() : null;
  const cleanFam = family && family.trim().length > 1 ? family.trim() : null;

  const lineage =
    (cleanSci ? getTaxonomicLineage(cleanSci) : null) ||
    (cleanCommon && !/inconclusive|unknown|non[-_\s]?plant/i.test(cleanCommon)
      ? getTaxonomicLineage(cleanCommon)
      : null);

  const matchedTaxon =
    (cleanSci ? lookupTaxon(cleanSci) : null) ||
    (cleanCommon && !/inconclusive|unknown|non[-_\s]?plant/i.test(cleanCommon)
      ? lookupTaxon(cleanCommon)
      : null);

  const registryProfile =
    cleanCommon && !/inconclusive|unknown|non[-_\s]?plant/i.test(cleanCommon)
      ? getCropProfile(cleanCommon)
      : null;
  const isRealRegistryMatch = Boolean(registryProfile && registryProfile.id !== 'field_crop');

  const resolvedSci =
    cleanSci ||
    (matchedTaxon?.taxonRank === 'species' ? matchedTaxon.scientificName : null) ||
    null;

  const resolvedFam =
    cleanFam ||
    lineage?.family?.scientificName ||
    null;

  return {
    commonName: cleanCommon || matchedTaxon?.vernacularName || 'Species identification inconclusive',
    scientificName: resolvedSci,
    family: resolvedFam,
    category: isRealRegistryMatch ? registryProfile!.category : null,
    matchedRegistryCrop: isRealRegistryMatch ? registryProfile!.nameEn : null,
  };
}

export async function identifyPlantSpecies(params: {
  visionBuffer: Buffer;
  visionBase64: string;
  visionMimeType: string;
  metrics: ImagePixelMetrics;
  language?: string;
  organHint?: string | null;
  cropHint?: string | null;
}): Promise<PlantSpeciesIdentificationResult> {
  const startedAt = Date.now();
  const language = params.language || 'en';
  const localPresence = assessLocalBotanicalPresence(params.metrics);

  // Query Pl@ntNet v2 (if configured) in parallel with local presence evaluation
  const plantnetRes = hasPlantNetApiKey()
    ? await identifyWithPlantNet({
        imageBuffer: params.visionBuffer,
        organ: params.organHint || 'auto',
        language,
        topK: 5,
      }).catch(() => null)
    : null;

  const topPn = plantnetRes?.isPlant && plantnetRes.results.length > 0 ? plantnetRes.results[0] : null;
  const pnOrganPart = mapPlantNetOrganToBloomGuardPart(plantnetRes?.predictedOrgans?.[0]?.organ);

  const plantnetHintText = topPn
    ? `Pl@ntNet top match: ${topPn.scientificNameWithoutAuthor} (common: ${topPn.commonNames[0] || 'n/a'}, family: ${topPn.family || 'n/a'}, score ${Math.round(topPn.score * 100)}%)`
    : undefined;

  // Try Gemini Vision (Open-world botanical classifier)
  let geminiResult: { modelUsed: string; result: any } | null = null;
  if (hasGeminiApiKey()) {
    try {
      geminiResult = await identifyPlantSpeciesWithGemini({
        imageBase64: params.visionBase64,
        mimeType: params.visionMimeType,
        language,
        plantnetHint: plantnetHintText,
      });
    } catch {
      geminiResult = null;
    }
  }

  // Try Gemma 4 local if Gemini unavailable
  let gemmaResult: { modelUsed: string; result: any } | null = null;
  if (!geminiResult && getGemma4EndpointConfig()) {
    try {
      gemmaResult = await identifyCropWithGemma4Local({
        imageBase64: params.visionBase64,
        mimeType: params.visionMimeType,
        availableCrops: [],
        plantdocPriors: plantnetHintText,
        language,
      });
    } catch {
      gemmaResult = null;
    }
  }

  // Path 1: Gemini Open-World Botanical Vision succeeded
  if (geminiResult?.result) {
    const r = geminiResult.result;
    if (r.isPlant === false && !(topPn && topPn.score >= 0.55)) {
      return {
        status: 'not_a_plant',
        isPlant: false,
        inconclusive: false,
        commonName: 'No plant detected',
        scientificName: null,
        plantFamily: null,
        plantCategory: 'Non-plant',
        plantPart: 'non_plant',
        suggestedGrowthStage: 'vegetative',
        phenologyStageLabel: 'Not applicable',
        confidence: 0,
        confidenceLabel: 'Not a plant',
        alternativeMatches: [],
        identificationExplanation:
          String(r.identificationExplanation || '').trim() ||
          'No living plant, leaf, flower, or stem structure was detected in this image.',
        visualTraitsObserved: Array.isArray(r.visualTraitsObserved) ? r.visualTraitsObserved.map(String) : [],
        modelUsed: geminiResult.modelUsed,
        plantnetUsed: Boolean(plantnetRes?.used),
        plantnetBestMatch: topPn?.scientificNameWithoutAuthor || null,
        matchedRegistryCrop: null,
        durationMs: Date.now() - startedAt,
      };
    }

    const rawConf = typeof r.confidence === 'number' ? Math.max(0, Math.min(1, r.confidence)) : 0;
    const rawCommonStr = String(r.commonName || '').trim();
    const isInconclusive =
      Boolean(r.inconclusive) ||
      /inconclusive|uncertain|unknown/i.test(rawCommonStr) ||
      /^(plant|flower|leaf|crop|specimen|unidentified|none|n\/a)$/i.test(rawCommonStr) ||
      rawConf < 0.35;

    if (isInconclusive && !(topPn && topPn.score >= 0.45)) {
      const alts: SpeciesAlternativeMatch[] = Array.isArray(r.alternativeMatches)
        ? r.alternativeMatches.slice(0, 3).map((a: any) => ({
            commonName: String(a.commonName || ''),
            scientificName: a.scientificName ? String(a.scientificName) : null,
            family: a.family ? String(a.family) : null,
            confidence: typeof a.confidence === 'number' ? Number(a.confidence.toFixed(2)) : null,
            reason: a.reason ? String(a.reason) : undefined,
          }))
        : [];
      return {
        status: 'inconclusive',
        isPlant: true,
        inconclusive: true,
        commonName: 'Species identification inconclusive',
        scientificName: null,
        plantFamily: r.plantFamily ? String(r.plantFamily) : null,
        plantCategory: r.plantCategory ? String(r.plantCategory) : 'Plant (species unconfirmed)',
        plantPart: String(r.plantPart || pnOrganPart || 'whole_plant'),
        suggestedGrowthStage: String(r.suggestedGrowthStage || 'vegetative'),
        phenologyStageLabel: formatPhenologyStageLabel(String(r.suggestedGrowthStage || 'vegetative')),
        confidence: rawConf > 0 ? Number(rawConf.toFixed(2)) : null,
        confidenceLabel: 'Inconclusive',
        alternativeMatches: alts,
        identificationExplanation:
          String(r.identificationExplanation || '').trim() ||
          'Visible plant traits are insufficient to confirm a specific species reliably.',
        visualTraitsObserved: Array.isArray(r.visualTraitsObserved) ? r.visualTraitsObserved.map(String) : [],
        modelUsed: geminiResult.modelUsed,
        plantnetUsed: Boolean(plantnetRes?.used),
        plantnetBestMatch: topPn?.scientificNameWithoutAuthor || null,
        matchedRegistryCrop: null,
        durationMs: Date.now() - startedAt,
      };
    }

    const chosenCommon =
      isInconclusive && topPn ? topPn.commonNames[0] || topPn.scientificNameWithoutAuthor : String(r.commonName || '');
    const chosenSci =
      (r.scientificName && String(r.scientificName).trim()) ||
      (topPn && topPn.score >= 0.35 ? topPn.scientificNameWithoutAuthor : null);
    const chosenFam =
      (r.plantFamily && String(r.plantFamily).trim()) ||
      (topPn && topPn.score >= 0.35 ? topPn.family : null);

    const enriched = enrichTaxonomyFromCsv(chosenCommon, chosenSci, chosenFam);
    const mergedConf = Number(Math.max(rawConf, topPn?.score || 0).toFixed(2));
    const status: PlantSpeciesIdentificationResult['status'] = mergedConf >= 0.65 ? 'identified' : 'probable';

    const alts: SpeciesAlternativeMatch[] = [];
    if (Array.isArray(r.alternativeMatches)) {
      for (const a of r.alternativeMatches.slice(0, 3)) {
        if (!a?.commonName) continue;
        alts.push({
          commonName: String(a.commonName),
          scientificName: a.scientificName ? String(a.scientificName) : null,
          family: a.family ? String(a.family) : null,
          confidence: typeof a.confidence === 'number' ? Number(a.confidence.toFixed(2)) : null,
          reason: a.reason ? String(a.reason) : undefined,
        });
      }
    }
    if (alts.length === 0 && plantnetRes?.results) {
      for (const m of plantnetRes.results.slice(1, 4)) {
        alts.push({
          commonName: m.commonNames[0] || m.scientificNameWithoutAuthor,
          scientificName: m.scientificNameWithoutAuthor,
          family: m.family,
          confidence: Number(m.score.toFixed(2)),
        });
      }
    }

    return {
      status,
      isPlant: true,
      inconclusive: false,
      commonName: enriched.commonName,
      scientificName: enriched.scientificName,
      plantFamily: enriched.family,
      plantCategory: String(r.plantCategory || enriched.category || 'Plant'),
      plantPart: String(r.plantPart || pnOrganPart || 'whole_plant'),
      suggestedGrowthStage: String(r.suggestedGrowthStage || 'vegetative'),
      phenologyStageLabel: formatPhenologyStageLabel(String(r.suggestedGrowthStage || 'vegetative')),
      confidence: mergedConf,
      confidenceLabel: formatConfidenceLabel(mergedConf, status),
      alternativeMatches: alts,
      identificationExplanation: String(r.identificationExplanation || '').trim(),
      visualTraitsObserved: Array.isArray(r.visualTraitsObserved) ? r.visualTraitsObserved.map(String) : [],
      modelUsed: topPn ? `${geminiResult.modelUsed} + ${plantnetRes?.modelVersion || 'plantnet-v2'}` : geminiResult.modelUsed,
      plantnetUsed: Boolean(plantnetRes?.used),
      plantnetBestMatch: topPn?.scientificNameWithoutAuthor || null,
      matchedRegistryCrop: enriched.matchedRegistryCrop,
      durationMs: Date.now() - startedAt,
    };
  }

  // Path 2: Gemma 4 Local Vision succeeded
  if (gemmaResult?.result) {
    const r = gemmaResult.result;
    if (r.isPlant === false && !(topPn && topPn.score >= 0.55)) {
      return {
        status: 'not_a_plant',
        isPlant: false,
        inconclusive: false,
        commonName: 'No plant detected',
        scientificName: null,
        plantFamily: null,
        plantCategory: 'Non-plant',
        plantPart: 'non_plant',
        suggestedGrowthStage: 'vegetative',
        phenologyStageLabel: 'Not applicable',
        confidence: 0,
        confidenceLabel: 'Not a plant',
        alternativeMatches: [],
        identificationExplanation: String(r.visualCue || 'No living plant detected in image.'),
        visualTraitsObserved: [],
        modelUsed: gemmaResult.modelUsed,
        plantnetUsed: Boolean(plantnetRes?.used),
        plantnetBestMatch: topPn?.scientificNameWithoutAuthor || null,
        matchedRegistryCrop: null,
        durationMs: Date.now() - startedAt,
      };
    }

    const gemmaConf = typeof r.confidence === 'number' ? Math.max(0, Math.min(1, r.confidence)) : null;
    const isGemmaInconclusive = gemmaConf !== null && gemmaConf < 0.35;
    const usePlantNetOverride = isGemmaInconclusive && Boolean(topPn && topPn.score >= 0.45);
    const chosenCommon = usePlantNetOverride
      ? topPn!.commonNames[0] || topPn!.scientificNameWithoutAuthor
      : String(r.suggestedCrop || topPn?.commonNames[0] || '');
    const chosenSci = usePlantNetOverride
      ? topPn!.scientificNameWithoutAuthor
      : r.botanicalName
        ? String(r.botanicalName)
        : topPn?.scientificNameWithoutAuthor || null;
    const enriched = enrichTaxonomyFromCsv(chosenCommon, chosenSci, topPn?.family || null);

    const mergedConfValue =
      gemmaConf !== null || topPn
        ? Number(Math.max(gemmaConf ?? 0, topPn?.score ?? 0).toFixed(2))
        : null;
    const inconclusive = mergedConfValue !== null && mergedConfValue < 0.35;
    const status: PlantSpeciesIdentificationResult['status'] = inconclusive
      ? 'inconclusive'
      : mergedConfValue && mergedConfValue >= 0.65
        ? 'identified'
        : 'probable';

    const gemmaAlts: SpeciesAlternativeMatch[] = Array.isArray(r.alternatives)
      ? r.alternatives.slice(0, 3).map((a: any) => ({
          commonName: String(a.crop || a.commonName || ''),
          scientificName: a.scientificName ? String(a.scientificName) : null,
          family: a.family ? String(a.family) : null,
          confidence: typeof a.confidence === 'number' ? Number(a.confidence.toFixed(2)) : null,
        }))
      : [];
    const altMatches =
      gemmaAlts.length > 0
        ? gemmaAlts
        : (plantnetRes?.results || []).slice(1, 4).map((m) => ({
            commonName: m.commonNames[0] || m.scientificNameWithoutAuthor,
            scientificName: m.scientificNameWithoutAuthor,
            family: m.family,
            confidence: Number(m.score.toFixed(2)),
          }));

    return {
      status,
      isPlant: true,
      inconclusive,
      commonName: inconclusive ? 'Species identification inconclusive' : enriched.commonName,
      scientificName: inconclusive ? null : enriched.scientificName,
      plantFamily: enriched.family,
      plantCategory: enriched.category || 'Plant',
      plantPart: String(r.plantPart || pnOrganPart || 'whole_plant'),
      suggestedGrowthStage: String(r.suggestedGrowthStage || 'vegetative'),
      phenologyStageLabel: formatPhenologyStageLabel(String(r.suggestedGrowthStage || 'vegetative')),
      confidence: mergedConfValue,
      confidenceLabel: formatConfidenceLabel(mergedConfValue, status),
      alternativeMatches: altMatches,
      identificationExplanation: String(r.visualCue || 'Identified using Gemma 4 botanical vision.'),
      visualTraitsObserved: r.visualCue ? [String(r.visualCue)] : [],
      modelUsed: topPn ? `${gemmaResult.modelUsed} + ${plantnetRes?.modelVersion || 'plantnet-v2'}` : gemmaResult.modelUsed,
      plantnetUsed: Boolean(plantnetRes?.used),
      plantnetBestMatch: topPn?.scientificNameWithoutAuthor || null,
      matchedRegistryCrop: enriched.matchedRegistryCrop,
      durationMs: Date.now() - startedAt,
    };
  }

  // Path 3: Pl@ntNet v2 Botanical Vision succeeded without LLM
  if (topPn && topPn.score >= 0.12) {
    const enriched = enrichTaxonomyFromCsv(
      topPn.commonNames[0] || topPn.scientificNameWithoutAuthor,
      topPn.scientificNameWithoutAuthor,
      topPn.family
    );
    const inconclusive = topPn.score < 0.25;
    const status: PlantSpeciesIdentificationResult['status'] = inconclusive
      ? 'inconclusive'
      : topPn.score >= 0.55
        ? 'identified'
        : 'probable';
    const conf = Number(topPn.score.toFixed(2));

    return {
      status,
      isPlant: true,
      inconclusive,
      commonName: inconclusive ? 'Species identification inconclusive' : enriched.commonName,
      scientificName: inconclusive ? null : enriched.scientificName,
      plantFamily: enriched.family,
      plantCategory: enriched.category || 'Botanical specimen',
      plantPart: pnOrganPart || (params.metrics.floralPetalPct > 0.1 ? 'open_blossom' : 'leaf'),
      suggestedGrowthStage: pnOrganPart === 'open_blossom' ? 'flowering' : 'vegetative',
      phenologyStageLabel: formatPhenologyStageLabel(pnOrganPart === 'open_blossom' ? 'flowering' : 'vegetative'),
      confidence: conf,
      confidenceLabel: formatConfidenceLabel(conf, status),
      alternativeMatches: (plantnetRes?.results || []).slice(1, 4).map((m) => ({
        commonName: m.commonNames[0] || m.scientificNameWithoutAuthor,
        scientificName: m.scientificNameWithoutAuthor,
        family: m.family,
        confidence: Number(m.score.toFixed(2)),
      })),
      identificationExplanation: inconclusive
        ? `Pl@ntNet returned low visual similarity (${Math.round(conf * 100)}%) for top candidate ${enriched.scientificName || enriched.commonName}. Capture a closer view of leaf or flower structure.`
        : `Identified via Pl@ntNet botanical recognition: ${enriched.commonName} (${enriched.scientificName || 'taxon matched'}${enriched.family ? `, family ${enriched.family}` : ''}).`,
      visualTraitsObserved: [
        `Pl@ntNet predicted primary organ: ${plantnetRes?.predictedOrgans?.[0]?.organ || 'plant specimen'}`,
      ],
      modelUsed: plantnetRes?.modelVersion || 'plantnet-v2',
      plantnetUsed: true,
      plantnetBestMatch: topPn.scientificNameWithoutAuthor,
      matchedRegistryCrop: enriched.matchedRegistryCrop,
      durationMs: Date.now() - startedAt,
    };
  }

  // Path 4: Local pixel/PlantDoc check ONLY (no cloud botanical vision configured)
  if (!localPresence.isLikelyBotanical) {
    return {
      status: 'not_a_plant',
      isPlant: false,
      inconclusive: false,
      commonName: 'No plant detected',
      scientificName: null,
      plantFamily: null,
      plantCategory: 'Non-plant',
      plantPart: 'non_plant',
      suggestedGrowthStage: 'vegetative',
      phenologyStageLabel: 'Not applicable',
      confidence: 0,
      confidenceLabel: 'Not a plant',
      alternativeMatches: [],
      identificationExplanation:
        localPresence.reason ||
        'No plant foliage, stems, or floral petals were detected in this image.',
      visualTraitsObserved: [
        `Green foliage coverage: ${Math.round(params.metrics.greenFoliagePct * 100)}%`,
        `Floral petal coverage: ${Math.round(params.metrics.floralPetalPct * 100)}%`,
        `Edge density: ${params.metrics.edgeDensity}`,
      ],
      modelUsed: 'bloomguard-botanical-gate-v2',
      plantnetUsed: Boolean(plantnetRes?.used),
      plantnetBestMatch: null,
      matchedRegistryCrop: null,
      durationMs: Date.now() - startedAt,
    };
  }

  // Real plant pixels ARE present, but cloud open-world species recognition is not configured.
  // CRITICAL FIX: Never fabricate a scientific name or force "Tomato" from 13-crop leaf classifier!
  // Only provide unconfirmed PlantDoc leaf-crop hints if user didn't supply a crop and leaf texture is present.
  let leafHints: SpeciesAlternativeMatch[] = [];
  if (params.metrics.floralPetalPct < 0.10 && params.metrics.greenFoliagePct >= 0.12) {
    const pd = await predictPlantDocFromBuffer({ imageBuffer: params.visionBuffer }).catch(() => null);
    if (pd?.topMatches) {
      const seen = new Set<string>();
      for (const m of pd.topMatches) {
        if (seen.has(m.crop)) continue;
        seen.add(m.crop);
        const prof = getCropProfile(m.crop);
        leafHints.push({
          commonName: `${prof.nameEn} (unconfirmed PlantDoc leaf similarity)`,
          scientificName: null,
          family: null,
          confidence: null,
        });
        if (leafHints.length >= 3) break;
      }
    }
  }

  const userCropProfile =
    params.cropHint && !['auto', 'auto_detect', 'unknown', 'field crop', 'unspecified'].includes(params.cropHint.trim().toLowerCase())
      ? getCropProfile(params.cropHint)
      : null;

  return {
    status: 'inconclusive',
    isPlant: true,
    inconclusive: true,
    commonName: 'Species identification inconclusive',
    scientificName: null,
    plantFamily: null,
    plantCategory: params.metrics.floralPetalPct >= 0.12 ? 'Flowering plant (species unconfirmed)' : 'Green foliage (species unconfirmed)',
    plantPart: params.metrics.floralPetalPct >= 0.12 ? 'open_blossom' : 'leaf',
    suggestedGrowthStage: params.metrics.floralPetalPct >= 0.12 ? 'flowering' : 'vegetative',
    phenologyStageLabel: formatPhenologyStageLabel(params.metrics.floralPetalPct >= 0.12 ? 'flowering' : 'vegetative'),
    confidence: null,
    confidenceLabel: 'Inconclusive — cloud botanical vision unavailable',
    alternativeMatches: leafHints,
    identificationExplanation: userCropProfile && userCropProfile.id !== 'field_crop'
      ? `Living plant tissue detected (user selected ${userCropProfile.nameEn}), but cloud botanical species verification (GEMINI_API_KEY or PLANTNET_API_KEY) is not configured to independently confirm species.`
      : 'Living plant foliage/tissue is present, but open-world species identification requires GEMINI_API_KEY or PLANTNET_API_KEY. Local 13-crop leaf screening alone cannot reliably name arbitrary plant species without guessing.',
    visualTraitsObserved: [
      `Green foliage signal: ${Math.round(params.metrics.greenFoliagePct * 100)}%`,
      `Floral petal signal: ${Math.round(params.metrics.floralPetalPct * 100)}%`,
      `Center botanical density: ${Math.round(params.metrics.centerBotanicalPct * 100)}%`,
    ],
    modelUsed: 'bloomguard-botanical-gate-v2',
    plantnetUsed: Boolean(plantnetRes?.used),
    plantnetBestMatch: null,
    matchedRegistryCrop: userCropProfile && userCropProfile.id !== 'field_crop' ? userCropProfile.nameEn : null,
    durationMs: Date.now() - startedAt,
  };
}
