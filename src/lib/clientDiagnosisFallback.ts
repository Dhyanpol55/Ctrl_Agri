import { evaluateEnvironmentalContext, getCropProfile } from '../shared/cropRegistry.ts';
import type { InputGateSummary } from '../shared/detectionTypes.ts';
import { buildSafeNextSteps, evaluateScanWeatherAdvisory, formatPhenologyStageLabel } from '../shared/ipmEngine.ts';

interface PixelStats {
  greenPct: number;
  yellowPct: number;
  darkSpotPct: number;
  whitePowderyPct: number;
  rustOrangePct: number;
  avgBrightness: number;
  edgeTexture: number;
}

async function analyzeCanvasPixels(dataUrl: string): Promise<PixelStats> {
  if (typeof document === 'undefined' || !dataUrl) {
    return {
      greenPct: 35,
      yellowPct: 10,
      darkSpotPct: 8,
      whitePowderyPct: 4,
      rustOrangePct: 3,
      avgBrightness: 120,
      edgeTexture: 28,
    };
  }

  return await new Promise<PixelStats>((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const size = 96;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({
            greenPct: 35,
            yellowPct: 10,
            darkSpotPct: 8,
            whitePowderyPct: 4,
            rustOrangePct: 3,
            avgBrightness: 120,
            edgeTexture: 28,
          });
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const pixels = ctx.getImageData(0, 0, size, size).data;
        const total = size * size;
        let green = 0;
        let yellow = 0;
        let darkSpot = 0;
        let whitePowdery = 0;
        let rustOrange = 0;
        let brightSum = 0;
        const gray = new Float32Array(total);

        for (let i = 0; i < total; i++) {
          const r = pixels[i * 4];
          const g = pixels[i * 4 + 1];
          const b = pixels[i * 4 + 2];
          const luma = 0.299 * r + 0.587 * g + 0.114 * b;
          gray[i] = luma;
          brightSum += luma;

          if (g > r + 12 && g > b + 12 && g > 55) {
            green += 1;
          } else if (r > 155 && g > 145 && b < 110 && Math.abs(r - g) < 50) {
            yellow += 1;
          } else if (r > 135 && g > 65 && g < 135 && b < 70 && r > g + 25) {
            rustOrange += 1;
          } else if (luma < 68 && Math.abs(r - g) < 28 && Math.abs(g - b) < 28) {
            darkSpot += 1;
          } else if (r > 205 && g > 205 && b > 200 && Math.max(r, g, b) - Math.min(r, g, b) < 22) {
            whitePowdery += 1;
          }
        }

        let lapSq = 0;
        let n = 0;
        for (let y = 1; y < size - 1; y++) {
          for (let x = 1; x < size - 1; x++) {
            const idx = y * size + x;
            const lap = gray[idx - size] + gray[idx + size] + gray[idx - 1] + gray[idx + 1] - 4 * gray[idx];
            lapSq += lap * lap;
            n += 1;
          }
        }

        resolve({
          greenPct: Math.round((green / total) * 100),
          yellowPct: Math.round((yellow / total) * 100),
          darkSpotPct: Math.round((darkSpot / total) * 100),
          whitePowderyPct: Math.round((whitePowdery / total) * 100),
          rustOrangePct: Math.round((rustOrange / total) * 100),
          avgBrightness: Math.round(brightSum / total),
          edgeTexture: Math.round(Math.sqrt(lapSq / Math.max(1, n))),
        });
      } catch {
        resolve({
          greenPct: 35,
          yellowPct: 10,
          darkSpotPct: 8,
          whitePowderyPct: 4,
          rustOrangePct: 3,
          avgBrightness: 120,
          edgeTexture: 28,
        });
      }
    };
    img.onerror = () =>
      resolve({
        greenPct: 35,
        yellowPct: 10,
        darkSpotPct: 8,
        whitePowderyPct: 4,
        rustOrangePct: 3,
        avgBrightness: 120,
        edgeTexture: 28,
      });
    img.src = dataUrl;
  });
}

async function fetchDirectPublicWeather(lat?: number, lng?: number) {
  if (typeof lat !== 'number' || typeof lng !== 'number') return null;
  try {
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lng)}` +
      `&current=temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m` +
      `&daily=temperature_2m_max,temperature_2m_min,precipitation_sum` +
      `&forecast_days=3&timezone=auto`;
    const resp = await fetch(url, { signal: AbortSignal.timeout(2500) });
    if (!resp.ok) return null;
    const data: any = await resp.json();
    const cur = data?.current || {};
    const dMax: number[] = data?.daily?.temperature_2m_max || [];
    const dMin: number[] = data?.daily?.temperature_2m_min || [];
    const dRain: number[] = data?.daily?.precipitation_sum || [];
    return {
      current: {
        temperatureC: typeof cur.temperature_2m === 'number' ? cur.temperature_2m : null,
        relativeHumidity: typeof cur.relative_humidity_2m === 'number' ? cur.relative_humidity_2m : null,
        rainfallMm: typeof cur.precipitation === 'number' ? cur.precipitation : 0,
        windSpeedKmh: typeof cur.wind_speed_10m === 'number' ? cur.wind_speed_10m : null,
        estimatedLeafWetnessHours: typeof cur.relative_humidity_2m === 'number' && cur.relative_humidity_2m >= 85 ? 8 : 2,
      },
      forecastSummary: {
        next24hMinTempC: typeof dMin[0] === 'number' ? dMin[0] : null,
        next24hMaxTempC: typeof dMax[0] === 'number' ? dMax[0] : null,
        next48hMaxTempC:
          typeof dMax[0] === 'number' || typeof dMax[1] === 'number'
            ? Math.max(dMax[0] ?? -99, dMax[1] ?? -99)
            : null,
        next48hRainMm: Number(((dRain[0] ?? 0) + (dRain[1] ?? 0)).toFixed(1)),
      },
    };
  } catch {
    return null;
  }
}

export async function runClientSideFallbackDiagnosis(payload: {
  clientUuid: string;
  plotId: number | null;
  crop: string;
  growthStage: string;
  language: string;
  imageDataUrl: string;
  notes: string;
  consentForCommunity: boolean;
  lightingCondition: string;
  cameraType: string;
  latitude?: number;
  longitude?: number;
  clientQualityScore?: number;
  clientQualityIssues?: string[];
  clientQualityRejected?: boolean;
}) {
  const rawCrop = String(payload.crop || '').trim();
  const isAutoCrop = !rawCrop || rawCrop.toLowerCase() === 'auto';
  const cropProfile = getCropProfile(isAutoCrop ? 'Field Crop' : rawCrop);
  const resolvedCropName = isAutoCrop ? 'Species identification inconclusive' : cropProfile.nameEn;
  const [stats, weather] = await Promise.all([
    analyzeCanvasPixels(payload.imageDataUrl),
    fetchDirectPublicWeather(payload.latitude, payload.longitude),
  ]);
  const resolvedStage =
    !payload.growthStage || payload.growthStage.toLowerCase() === 'auto'
      ? stats.yellowPct + stats.rustOrangePct > stats.greenPct
        ? 'flowering'
        : 'vegetative'
      : payload.growthStage;

  const qualityRejected =
    Boolean(payload.clientQualityRejected) ||
    stats.avgBrightness < 20 ||
    stats.avgBrightness > 246 ||
    stats.edgeTexture < 8;
  const hasBotanicalSignal = stats.greenPct >= 4 || stats.yellowPct >= 8 || stats.rustOrangePct >= 6;
  let visualCondition = 'healthy';
  let detectedProblemName = 'No obvious visual disease symptoms';
  let problemCategory = 'healthy';
  let severityLevel: 'none' | 'low' | 'moderate' | 'critical' = 'none';
  let confidence = 0.62;
  let symptoms = '';

  if (qualityRejected) {
    visualCondition = 'uncertain';
    detectedProblemName = 'Unable to assess reliably';
    problemCategory = 'uncertain';
    severityLevel = 'none';
    confidence = 0;
    symptoms = `Photo clarity check flagged issues (${(payload.clientQualityIssues || []).join(', ') || 'blurry, dark, or low contrast'}).`;
  } else if (!hasBotanicalSignal) {
    visualCondition = 'uncertain';
    detectedProblemName = 'No plant tissue confirmed';
    problemCategory = 'uncertain';
    severityLevel = 'none';
    confidence = 0;
    symptoms = 'Offline color screening found very little green foliage or floral structure in this frame.';
  } else if (stats.darkSpotPct >= 14) {
    visualCondition = 'suspected_fungal';
    detectedProblemName = `Possible ${cropProfile.commonRealWorldProblems[0] || 'Leaf Spot / Blight Lesions'}`;
    problemCategory = 'fungal_disease';
    severityLevel = stats.darkSpotPct >= 26 ? 'critical' : 'moderate';
    confidence = 0.61;
    symptoms = `Detected ~${stats.darkSpotPct}% dark necrotic spots/lesion contrast across foliage/petals.`;
  } else if (stats.whitePowderyPct >= 18 && stats.greenPct >= 10) {
    visualCondition = 'suspected_fungal';
    detectedProblemName = 'Suspected Powdery Mildew';
    problemCategory = 'fungal_disease';
    severityLevel = 'moderate';
    confidence = 0.59;
    symptoms = `Detected ~${stats.whitePowderyPct}% pale whitish surface patches alongside green tissue.`;
  } else if (resolvedStage !== 'flowering' && stats.rustOrangePct >= 10) {
    visualCondition = 'suspected_fungal';
    detectedProblemName = 'Suspected Rust / Orange Pustules';
    problemCategory = 'fungal_disease';
    severityLevel = 'moderate';
    confidence = 0.57;
    symptoms = `Detected ~${stats.rustOrangePct}% orange-brown rust-like discoloration.`;
  } else if (resolvedStage !== 'flowering' && stats.yellowPct >= 18) {
    visualCondition = 'nutrient_stress';
    detectedProblemName = 'Possible Leaf Chlorosis / Nutrient Stress';
    problemCategory = 'nutrient_stress';
    severityLevel = stats.yellowPct >= 32 ? 'moderate' : 'low';
    confidence = 0.56;
    symptoms = `Detected ~${stats.yellowPct}% yellowing/chlorotic tissue across sample frame.`;
  } else {
    visualCondition = 'healthy';
    detectedProblemName = 'No obvious visual disease symptoms';
    problemCategory = 'healthy';
    severityLevel = 'none';
    confidence = stats.greenPct >= 25 ? 0.68 : 0.54;
    symptoms = `Balanced foliage/petal tone (~${stats.greenPct}% green signal, low necrotic spotting ${stats.darkSpotPct}%).`;
  }

  const envContext = evaluateEnvironmentalContext(cropProfile.nameEn, resolvedStage, weather?.current || null);
  const weatherAdvisory = evaluateScanWeatherAdvisory({
    crop: cropProfile.nameEn,
    growthStage: resolvedStage,
    weather,
  });

  const offlinePlantPart = resolvedStage === 'flowering' ? 'open_blossom' : 'leaf';
  const heatDrynessStress = Boolean(
    weatherAdvisory?.heatBlossomDrop48hRisk ||
      (weather?.current?.temperatureC != null &&
        weather.current.temperatureC >= 34 &&
        (weather.current.relativeHumidity == null || weather.current.relativeHumidity < 45))
  );

  const safeNextSteps = buildSafeNextSteps({
    crop: cropProfile.nameEn,
    supportLevel: 'supported',
    visualCondition,
    growthStage: resolvedStage,
    imageQualityOk: !qualityRejected,
    detectedProblemName,
    plantPart: offlinePlantPart,
    heatDrynessStress,
  });

  const phenologyStageLabel = formatPhenologyStageLabel(resolvedStage);
  const offlineFlowerDropRiskLevel: 'none' | 'low' | 'moderate' | 'high' =
    qualityRejected || !hasBotanicalSignal
      ? 'none'
      : visualCondition === 'healthy' && !heatDrynessStress
        ? 'none'
        : resolvedStage === 'flowering' || resolvedStage === 'bud_initiation' || heatDrynessStress
          ? severityLevel === 'critical'
            ? 'high'
            : 'moderate'
          : 'none';
  const offlineDiagnosisCategory = qualityRejected
    ? 'Image Quality Retake Needed'
    : !hasBotanicalSignal
      ? 'Not a Plant / Unclear Subject'
      : visualCondition === 'healthy'
        ? 'Healthy / Normal'
        : offlineFlowerDropRiskLevel === 'high' || offlineFlowerDropRiskLevel === 'moderate'
          ? 'Flower Drop Risk (Moderate / High)'
          : visualCondition === 'nutrient_stress'
            ? 'Nutrient Deficiency'
            : 'Fungal / Bacterial Stress';

  const offlineInputGate: InputGateSummary = qualityRejected
    ? {
        subjectType: 'unclear',
        subjectLabel: 'Blurry, Dark, or Distant Photo',
        isFlowerTarget: false,
        qualityPassed: false,
        retakePrompt: 'Hold 15–20 cm away in daylight so petals and stigma/base are clear, then tap to focus.',
        routeSuggestion: 'retake_photo',
      }
    : !hasBotanicalSignal
      ? {
          subjectType: 'non_plant',
          subjectLabel: 'Not a Plant / Unclear Subject',
          isFlowerTarget: false,
          qualityPassed: true,
          retakePrompt: 'No crop plant detected. Hold 15–20 cm from a flower, bud, or leaf in daylight and retake.',
          routeSuggestion: 'retake_photo',
        }
      : offlinePlantPart === 'leaf'
        ? {
            subjectType: 'leaf',
            subjectLabel: 'Leaves & Stems Detected (No Open Blossom)',
            isFlowerTarget: false,
            qualityPassed: true,
            retakePrompt: null,
            routeSuggestion: 'foliar_scan',
          }
        : {
            subjectType: 'flower',
            subjectLabel: 'Flower / Blossom',
            isFlowerTarget: true,
            qualityPassed: true,
            retakePrompt: null,
            routeSuggestion: 'flower_scan',
          };

  const isValidPlant = !qualityRejected && hasBotanicalSignal;
  const nowIso = new Date().toISOString();
  const plainEn = !isValidPlant
    ? 'No plant, flower, bud, or leaf was detected in this image. Frame a living plant part 15–20 cm away in daylight and retake.'
    : `${detectedProblemName}${confidence > 0 ? ` (${Math.round(confidence * 100)}% visual screen)` : ''}. ${symptoms}`;

  const offlineStructuredScan = !isValidPlant
    ? {
        isValidPlant: false,
        subjectType: qualityRejected ? ('unreadable' as const) : ('non_plant' as const),
        isFlower: false,
        qualityNote:
          'No plant, flower, bud, or leaf was detected in this image. Frame a living plant part 15–20 cm away in daylight and retake.',
        retakeGuidance:
          'No plant, flower, bud, or leaf was detected in this image. Frame a living plant part 15–20 cm away in daylight and retake.',
        displayNameWithBotanical: '',
        speciesCommon: '',
        speciesScientific: '',
        confidencePercent: 0,
        statusCategory: 'Unclear / Retake' as const,
        healthStatus: 'unknown' as const,
        primaryIssueCategory: 'unknown' as const,
        riskScore: null,
        observations: [],
        plantDoctorExplanation: { visibleSymptoms: '', rootCausePlain: '' },
        differentialDiagnoses: [],
        treatmentPlan: {
          immediateActions: [],
          organicRemedies: [],
          targetedChemicalInputs: [],
          careAdjustments: {
            watering: '',
            sunlight: '',
            soilAndNutrition: '',
            flowerDropPrevention: '',
          },
        },
        recoveryTimeline: {
          improvementSigns: '',
          expectedRecoveryDays: '',
          beforeAfterScanGuidance: '',
          consultKvkUrgent: false,
          kvkAdviceNote: '',
        },
        fertilizerAdvice: {
          summary: '',
          nutrientsToFavor: [],
          avoidOrCaution: [],
          timingAndKvkNote: '',
        },
        pestAndDiseaseGuidance: {
          identifiedIssues: [],
          immediateSteps: [],
          controlOptions: [],
          safetyNote: '',
        },
        pesticideLinks: [],
      }
    : null;

  const observation = {
    id: !isValidPlant ? -Date.now() : Date.now(),
    isValidPlant,
    isEphemeralInvalid: !isValidPlant,
    clientUuid: payload.clientUuid,
    plotId: payload.plotId,
    crop: !isValidPlant ? '' : resolvedCropName,
    supportLevel: isAutoCrop ? 'experimental' : 'supported',
    growthStage: resolvedStage,
    plantPart: !isValidPlant ? (qualityRejected ? 'unreadable' : 'non_plant') : resolvedStage === 'flowering' ? 'open_blossom' : 'leaf',
    visualCondition: !isValidPlant ? 'uncertain' : visualCondition,
    confidence: !isValidPlant ? 0 : confidence,
    uncertaintyReason: !isValidPlant
      ? 'No living plant detected.'
      : 'On-device offline visual screening active; reconnect for detailed species identification and field pathology checks.',
    imageQualityScore: payload.clientQualityScore ?? 0.85,
    imageQualityIssues: payload.clientQualityIssues ?? [],
    boundingRegion: null,
    imageDataUrl: payload.imageDataUrl,
    extraImageUrls: [],
    notes: payload.notes,
    environmentalContext: envContext,
    fusionBreakdown: {
      structuredScan: offlineStructuredScan,
      inputGate: offlineInputGate,
      stage1Quality: {
        ok: !qualityRejected,
        score: payload.clientQualityScore ?? 0.85,
        issues: payload.clientQualityIssues ?? [],
        retakeInstructions: !isValidPlant ? 'Hold 15–20 cm away in daylight so petals and leaves are clear, then tap to focus.' : '',
        isBlurryOrUnclear: qualityRejected,
      },
      stage2PlantPart: !isValidPlant ? 'non_plant' : offlinePlantPart,
      detectedCropDetails: !isValidPlant
        ? {
            crop: '',
            botanicalName: '',
            displayNameWithBotanical: '',
            autoDetected: true,
            detectedBy: 'ondevice-offline-screening',
            confidence: 0,
            plantPart: 'non_plant',
            phenologyStageLabel: 'Not applicable',
            visualCue: '',
            alternatives: [],
          }
        : {
            crop: resolvedCropName,
            botanicalName: isAutoCrop ? '' : cropProfile.botanicalName,
            autoDetected: isAutoCrop,
            detectedBy: 'ondevice-offline-screening',
            confidence: isAutoCrop ? null : confidence,
            plantPart: offlinePlantPart,
            phenologyStageLabel,
            visualCue: isAutoCrop ? 'Offline mode cannot confirm open-world plant species; reconnect for field service identification.' : '',
            alternatives: [],
          },
      stage3VisualAssessment: !isValidPlant
        ? {
            visualCondition: 'uncertain',
            detectedProblemName: 'Invalid Plant',
            issueName: 'Invalid Plant',
            problemCategory: 'uncertain',
            diagnosisCategory: 'Invalid Plant',
            flowerDropRiskLevel: 'none',
            phenologyStage: resolvedStage,
            phenologyStageLabel: 'Not applicable',
            severityLevel: 'none',
            affectedAreaEstimate: '',
            economicThreshold: '',
            calibratedConfidence: 0,
            visualSymptomsSeen: '',
            immediateAction: '',
            organicOption: '',
            chemicalOption: '',
            undersideShotNeeded: false,
            isBlurryOrUnclear: qualityRejected,
            lowConfidenceFallback: true,
            differentialDiagnoses: [],
            uncertaintyReason: 'No living plant, flower, bud, or leaf was detected.',
            evidenceObservations: [],
            realWorldRemedies: [],
            culturalOrganicActions: [],
            chemicalControlGuardrails: null,
            nutrientFertilizerGuidance: null,
            pesticideLinks: [],
          }
        : {
            visualCondition,
            detectedProblemName,
            issueName: detectedProblemName,
            problemCategory,
            diagnosisCategory: offlineDiagnosisCategory,
            flowerDropRiskLevel: offlineFlowerDropRiskLevel,
            phenologyStage: resolvedStage,
            phenologyStageLabel,
            severityLevel,
            affectedAreaEstimate: `${Math.min(90, stats.darkSpotPct + stats.yellowPct + stats.rustOrangePct)}% visual stress signal`,
            economicThreshold: safeNextSteps.economicThresholdEn,
            calibratedConfidence: confidence,
            visualSymptomsSeen: symptoms,
            immediateAction: safeNextSteps.immediateInspectionEn[0] || '',
            organicOption: safeNextSteps.culturalOrganicEn[0] || '',
            chemicalOption: '',
            undersideShotNeeded: visualCondition !== 'healthy',
            isBlurryOrUnclear: qualityRejected,
            lowConfidenceFallback: isAutoCrop,
            differentialDiagnoses: confidence > 0 ? [
              {
                conditionName: detectedProblemName,
                category: problemCategory,
                probabilityPct: Math.round(confidence * 100),
                distinguishingFeature: symptoms,
              },
            ] : [],
            uncertaintyReason: 'On-device preliminary visual screen; verify online or with an agronomist.',
            evidenceObservations: [symptoms],
            realWorldRemedies: safeNextSteps.culturalOrganicEn,
            culturalOrganicActions: safeNextSteps.culturalOrganicEn,
            chemicalControlGuardrails: safeNextSteps.chemicalControlGuardrails,
            nutrientFertilizerGuidance: safeNextSteps.nutrientFertilizerGuidance,
          },
      stage4EnvironmentalContext: envContext,
      weatherAdvisory,
      stage5LongitudinalContext: 'Instant on-device field screening.',
      plainExplanationEn: plainEn,
      plainExplanationKn: !isValidPlant ? plainEn : `${resolvedCropName}: ${detectedProblemName}.`,
      plainExplanationLocal: plainEn,
      aiWarning: null,
      weatherSnapshot: weather?.current || null,
      detectionReport: {
        mode: 'complete_analysis',
        isValidPlant,
        structuredScan: offlineStructuredScan,
        inputGate: offlineInputGate,
        timestamp: nowIso,
        totalDurationMs: 0,
        processingSteps: [],
        validation: {
          valid: !qualityRejected,
          errorCode: qualityRejected ? 'IMAGE_BLURRY' : undefined,
          reason: qualityRejected ? symptoms : undefined,
          format: 'jpeg',
          byteSize: 0,
          width: 0,
          height: 0,
          aspectRatio: 1,
          meanBrightness: stats.avgBrightness,
          blurVariance: stats.edgeTexture,
          issues: payload.clientQualityIssues ?? [],
          warnings: [],
          retakeGuidance: qualityRejected ? 'Move 15 cm closer in bright daylight and tap to focus.' : '',
        },
        preprocessing: null,
        plantIdentification: {
          status: !hasBotanicalSignal ? 'not_a_plant' : isAutoCrop ? 'inconclusive' : 'probable',
          isPlant: isValidPlant,
          inconclusive: isAutoCrop || !isValidPlant,
          commonName: !isValidPlant ? 'No plant detected' : resolvedCropName,
          scientificName: !isValidPlant || isAutoCrop ? null : cropProfile.botanicalName || null,
          plantFamily: null,
          plantCategory: !isValidPlant || isAutoCrop ? null : cropProfile.category,
          plantPart: !isValidPlant ? 'non_plant' : resolvedStage === 'flowering' ? 'open_blossom' : 'leaf',
          suggestedGrowthStage: resolvedStage,
          confidence: !isValidPlant ? 0 : null,
          confidenceLabel: !isValidPlant ? 'Invalid Plant' : isAutoCrop ? 'Inconclusive (offline)' : 'User selected crop',
          alternativeMatches: [],
          identificationExplanation: !isValidPlant
            ? plainEn
            : isAutoCrop
              ? 'Species identification inconclusive while offline. Connect to the field service for full species identification.'
              : `Pre-selected crop: ${cropProfile.nameEn}.`,
          visualTraitsObserved: !isValidPlant ? [] : [symptoms],
          modelUsed: 'bloomguard-ondevice-screen-v1.0',
          plantnetUsed: false,
          plantnetBestMatch: null,
          matchedRegistryCrop: !isValidPlant || isAutoCrop ? null : cropProfile.nameEn,
          durationMs: 0,
        },
        flowerIdentification: null,
        diseaseAssessment: {
          status: qualityRejected
            ? 'unable_to_assess'
            : !hasBotanicalSignal
              ? 'not_a_plant'
              : visualCondition === 'healthy'
                ? 'healthy'
                : 'suspected_disease',
          unableToAssess: !isValidPlant,
          plantName: !isValidPlant ? '' : resolvedCropName,
          plantPart: !isValidPlant ? 'non_plant' : resolvedStage === 'flowering' ? 'open_blossom' : 'leaf',
          visualCondition: !isValidPlant ? 'uncertain' : visualCondition,
          healthStatusLabel: !isValidPlant
            ? 'Invalid Plant'
            : visualCondition === 'healthy'
              ? 'No obvious visual disease symptoms'
              : 'Possible disease / stress symptoms',
          suspectedCondition: !isValidPlant ? 'Invalid Plant' : detectedProblemName,
          problemCategory: !isValidPlant ? 'uncertain' : problemCategory,
          severityLevel: !isValidPlant ? 'none' : severityLevel,
          symptomsDetected: !isValidPlant ? [] : [symptoms],
          affectedAreaEstimate: '',
          confidence: !isValidPlant ? 0 : confidence > 0 ? confidence : null,
          confidenceLabel: !isValidPlant ? 'Invalid Plant' : confidence > 0 ? `${Math.round(confidence * 100)}% (preliminary screen)` : 'Unable to assess',
          uncertaintyNote: !isValidPlant ? plainEn : 'Preliminary on-device check only; online vision verification recommended.',
          possibleCauses: [],
          differentialDiagnoses: [],
          furtherInspectionRequired: !isValidPlant || visualCondition !== 'healthy',
          undersideShotNeeded: isValidPlant && visualCondition !== 'healthy',
          retakeInstructions: !isValidPlant ? 'Hold 15–20 cm away in daylight so petals and leaves are clear.' : '',
          boundingRegion: null,
          diagnosisCategory: offlineDiagnosisCategory,
          flowerDropRiskLevel: offlineFlowerDropRiskLevel,
          phenologyStage: resolvedStage,
          phenologyStageLabel,
          nutrientFertilizerGuidance: !isValidPlant ? null : safeNextSteps.nutrientFertilizerGuidance,
          modelUsed: 'bloomguard-ondevice-screen-v1.0',
          durationMs: 0,
        },
        recommendedActions: {
          immediateActions: !isValidPlant ? [] : safeNextSteps.immediateInspectionEn,
          culturalOrganicCare: !isValidPlant ? [] : safeNextSteps.culturalOrganicEn,
          preventionSuggestions: !isValidPlant
            ? []
            : [
                'Water early in the morning at root level so leaves dry before evening.',
                'Inspect leaf undersides every 48 hours.',
              ],
          chemicalControlNote: !isValidPlant ? '' : safeNextSteps.safetyDisclaimerEn,
          nutrientFertilizerGuidance: !isValidPlant ? null : safeNextSteps.nutrientFertilizerGuidance,
        },
        modelsUsed: ['bloomguard-ondevice-screen-v1.0'],
        warnings: ['Offline color screening active — reconnect for full visual plant checks.'],
      },
    },
    safeNextSteps,
    modelVersion: 'bloomguard-ondevice-screen-v1.0',
    syncStatus: 'completed',
    expertStatus: 'none',
    consentForCommunity: payload.consentForCommunity,
    lightingCondition: payload.lightingCondition,
    cameraType: payload.cameraType,
    capturedAt: nowIso,
    createdAt: nowIso,
  };

  return { observation };
}
