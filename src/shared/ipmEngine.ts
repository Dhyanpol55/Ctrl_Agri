export interface DifferentialDiagnosisItem {
  conditionName: string;
  category: string;
  probabilityPct: number;
  distinguishingFeature: string;
}

export interface ChemicalControlGuardrails {
  activeIngredientClass: string;
  preHarvestInterval: string;
  dilutionPerLiterRule: string;
  safetyNote: string;
}

export interface ScanWeatherAdvisory {
  available: boolean;
  sprayWindowStatus: 'favorable' | 'avoid_wind' | 'avoid_rain' | 'caution_heat' | 'unavailable';
  sprayWindowMessage: string;
  heatBlossomDrop48hRisk: boolean;
  heatBlossomDropMessage: string;
  highHumidityFungalRisk: boolean;
  currentWindKmh: number | null;
  next48hMaxTempC: number | null;
  next48hMaxWindKmh: number | null;
  next48hRainMm: number | null;
  warnings: string[];
}

export interface SafeNextStepsResult {
  immediateInspectionEn: string[];
  immediateInspectionKn: string[];
  culturalOrganicEn: string[];
  culturalOrganicKn: string[];
  chemicalControlGuardrails: ChemicalControlGuardrails;
  economicThresholdEn: string;
  economicThresholdKn: string;
  monitoringEn: string[];
  monitoringKn: string[];
  expertConsultationEn: string[];
  expertConsultationKn: string[];
  safetyDisclaimerEn: string;
  safetyDisclaimerKn: string;
  source: string;
  publicationDate: string;
}

export function evaluateScanWeatherAdvisory(params: {
  crop: string;
  growthStage: string;
  weather: {
    current?: {
      temperatureC?: number | null;
      relativeHumidity?: number | null;
      rainfallMm?: number | null;
      windSpeedKmh?: number | null;
    };
    forecastSummary?: {
      next24hMinTempC?: number | null;
      next24hMaxTempC?: number | null;
      next24hMaxRh?: number | null;
      next48hMaxTempC?: number | null;
      next48hMaxWindKmh?: number | null;
      next48hRainMm?: number | null;
      next48hMaxRh?: number | null;
    };
  } | null;
}): ScanWeatherAdvisory {
  const { crop, growthStage, weather } = params;
  if (!weather || !weather.current) {
    return {
      available: false,
      sprayWindowStatus: 'unavailable',
      sprayWindowMessage: 'Live regional wind and 48-hour forecast unavailable; check local wind and rain before any foliar treatment.',
      heatBlossomDrop48hRisk: false,
      heatBlossomDropMessage: '',
      highHumidityFungalRisk: false,
      currentWindKmh: null,
      next48hMaxTempC: null,
      next48hMaxWindKmh: null,
      next48hRainMm: null,
      warnings: [],
    };
  }

  const curTemp = weather.current.temperatureC ?? null;
  const curRh = weather.current.relativeHumidity ?? null;
  const curWind = weather.current.windSpeedKmh ?? null;
  const fs = weather.forecastSummary || {};
  const max48Temp = fs.next48hMaxTempC ?? fs.next24hMaxTempC ?? curTemp;
  const max48Wind = fs.next48hMaxWindKmh ?? curWind;
  const rain48 = fs.next48hRainMm ?? weather.current.rainfallMm ?? 0;
  const maxRh = fs.next48hMaxRh ?? fs.next24hMaxRh ?? curRh;

  const warnings: string[] = [];
  let sprayWindowStatus: ScanWeatherAdvisory['sprayWindowStatus'] = 'favorable';
  let sprayWindowMessage = 'Calm wind and dry short-term window for morning or late-evening field care.';

  const windForAlert = curWind ?? max48Wind;
  if (typeof windForAlert === 'number' && windForAlert >= 15) {
    sprayWindowStatus = 'avoid_wind';
    sprayWindowMessage = `Do not spray during high wind (${Math.round(windForAlert)} km/h current / up to ${Math.round(max48Wind ?? windForAlert)} km/h forecast) — drift wastes product and harms neighbouring rows.`;
    warnings.push(sprayWindowMessage);
  } else if (typeof rain48 === 'number' && rain48 >= 3) {
    sprayWindowStatus = 'avoid_rain';
    sprayWindowMessage = `Rain expected over the next 48h (~${rain48.toFixed(1)} mm) — wait for a dry 4–6 hour window so treatments are not washed off.`;
    warnings.push(sprayWindowMessage);
  } else if (typeof max48Temp === 'number' && max48Temp >= 35) {
    sprayWindowStatus = 'caution_heat';
    sprayWindowMessage = 'High midday heat forecast — restrict any organic or protectant foliar application to cool early morning hours only.';
  }

  const heatBlossomDrop48hRisk = typeof max48Temp === 'number' && max48Temp > 35;
  let heatBlossomDropMessage = '';
  if (heatBlossomDrop48hRisk && max48Temp !== null) {
    const stageText = growthStage === 'flowering' || growthStage === 'bud_initiation' ? 'open blossoms & buds' : `${crop} canopy`;
    heatBlossomDropMessage = `48h Heat Blossom Drop Alert: Regional temperatures are forecast to reach ${max48Temp.toFixed(1)}°C (> 35°C), increasing pollen sterility and premature flower drop on ${stageText}. Maintain early-morning root-zone moisture.`;
    warnings.push(heatBlossomDropMessage);
  }

  const highHumidityFungalRisk = typeof maxRh === 'number' && maxRh >= 85;
  if (highHumidityFungalRisk && maxRh !== null) {
    warnings.push(
      `High Humidity Fungal Alert: Peak humidity reaches ${Math.round(maxRh)}% RH, accelerating spore spread. Avoid overhead watering and increase airflow.`
    );
  }

  return {
    available: true,
    sprayWindowStatus,
    sprayWindowMessage,
    heatBlossomDrop48hRisk,
    heatBlossomDropMessage,
    highHumidityFungalRisk,
    currentWindKmh: curWind,
    next48hMaxTempC: max48Temp,
    next48hMaxWindKmh: max48Wind,
    next48hRainMm: typeof rain48 === 'number' ? Number(rain48.toFixed(1)) : null,
    warnings,
  };
}

function buildDefaultEconomicThreshold(
  visualCondition: string,
  crop: string,
  detectedProblemName = ''
): { en: string; kn: string } {
  const p = detectedProblemName.toLowerCase();
  if (visualCondition === 'healthy') {
    return {
      en: '0% action threshold reached — continue weekly 5-plant scouting without curative sprays.',
      kn: 'ಯಾವುದೇ ಚಿಕಿತ್ಸಾ ಮಿತಿ ತಲುಪಿಲ್ಲ — ವಾರಕ್ಕೊಮ್ಮೆ 5 ಗಿಡಗಳ ತಪಾಸಣೆ ಮುಂದುವರಿಸಿ.',
    };
  }
  if (p.includes('late blight') || p.includes('downy mildew') || p.includes('phytophthora')) {
    return {
      en: `Urgent threshold: Act at the very first water-soaked ${crop} lesion (>=1% plants) when humidity exceeds 85% RH.`,
      kn: `ತುರ್ತು ಮಿತಿ: 85% ತೇವಾಂಶದಲ್ಲಿ ಮೊದಲ ನೀರು-ನೆನೆದ ಮಚ್ಚೆ ಕಂಡ ತಕ್ಷಣ ಕ್ರಮ ಕೈಗೊಳ್ಳಿ.`,
    };
  }
  if (p.includes('powdery mildew')) {
    return {
      en: `Action threshold: Intervene when chalky white patches cover >5–10% of young ${crop} leaves or flower buds.`,
      kn: `ಕ್ರಿಯಾ ಮಿತಿ: ಎಲೆ ಅಥವಾ ಮೊಗ್ಗುಗಳಲ್ಲಿ 5–10% ಕ್ಕಿಂತ ಹೆಚ್ಚು ಬಿಳಿ ಬೂದಿ ಕಂಡರೆ ಕ್ರಮ ಕೈಗೊಳ್ಳಿ.`,
    };
  }
  if (visualCondition === 'suspected_viral' || p.includes('virus') || p.includes('mosaic') || p.includes('leaf curl')) {
    return {
      en: `Vector threshold: Act at 2–3 whiteflies/aphids per ${crop} leaf and isolate symptomatic plants immediately.`,
      kn: `ರೋಗವಾಹಕ ಮಿತಿ: ಪ್ರತಿ ಎಲೆಯಲ್ಲಿ 2–3 ಬಿಳಿ ನೊಣ ಅಥವಾ ಹೇನು ಕಂಡುಬಂದ ತಕ್ಷಣ ಕ್ರಮ ಕೈಗೊಳ್ಳಿ.`,
    };
  }
  if (p.includes('borer') || p.includes('moth') || p.includes('budworm')) {
    return {
      en: `Action threshold: Intervene when >5% of ${crop} buds, shoots, or fruits show fresh borer entry holes.`,
      kn: `ಕ್ರಿಯಾ ಮಿತಿ: 5% ಕ್ಕಿಂತ ಹೆಚ್ಚು ಮೊಗ್ಗು ಅಥವಾ ಕಾಯಿಗಳಲ್ಲಿ ರಂಧ್ರ ಕಂಡರೆ ಕ್ರಮ ಕೈಗೊಳ್ಳಿ.`,
    };
  }
  if (visualCondition === 'suspected_fungal' || visualCondition === 'suspected_bacterial') {
    return {
      en: `Action threshold: Intervene when >10% of ${crop} buds, blossoms, or lower leaves show active spots across 5 scouted plants.`,
      kn: `ಕ್ರಿಯಾ ಮಿತಿ: ತಪಾಸಣೆ ಮಾಡಿದ 5 ಗಿಡಗಳಲ್ಲಿ 10% ಕ್ಕಿಂತ ಹೆಚ್ಚು ಮೊಗ್ಗು ಅಥವಾ ಎಲೆಗಳಲ್ಲಿ ಮಚ್ಚೆ ಕಂಡರೆ ತಕ್ಷಣ ಕ್ರಮ ಕೈಗೊಳ್ಳಿ.`,
    };
  }
  if (visualCondition === 'insect_damage') {
    return {
      en: `Action threshold: Intervene if >5–10 insects per leaf/bud or >10% damaged shoots appear on ${crop} plants.`,
      kn: `ಕ್ರಿಯಾ ಮಿತಿ: ಪ್ರತಿ ಎಲೆ/ಮೊಗ್ಗಿನಲ್ಲಿ 5–10 ಕೀಟಗಳು ಅಥವಾ 10% ಕ್ಕಿಂತ ಹೆಚ್ಚು ಹಾನಿ ಕಂಡರೆ ಕ್ರಮ ಕೈಗೊಳ್ಳಿ.`,
    };
  }
  return {
    en: `Action threshold: Escalate if >10–15% of ${crop} plants in the block show worsening symptoms over 48 hours.`,
    kn: `ಕ್ರಿಯಾ ಮಿತಿ: 48 ಗಂಟೆಗಳಲ್ಲಿ 10–15% ಕ್ಕಿಂತ ಹೆಚ್ಚು ಗಿಡಗಳಲ್ಲಿ ಲಕ್ಷಣ ಹೆಚ್ಚಾದರೆ ತಜ್ಞರ ಸಲಹೆ ಪಡೆಯಿರಿ.`,
  };
}

function buildDefaultChemicalGuardrails(params: {
  visualCondition: string;
  imageQualityOk: boolean;
  detectedProblemName?: string;
  custom?: Partial<ChemicalControlGuardrails> | null;
}): ChemicalControlGuardrails {
  const { visualCondition, imageQualityOk, detectedProblemName = '', custom } = params;
  const p = detectedProblemName.toLowerCase();

  if (!imageQualityOk) {
    return {
      activeIngredientClass: 'No treatment advised until a clear retake confirms symptoms.',
      preHarvestInterval: 'Not applicable prior to confirmed diagnosis.',
      dilutionPerLiterRule: 'Retake clear photo before preparing any solution.',
      safetyNote: 'Never apply chemical inputs blindly on an unreadable photograph.',
    };
  }

  if (visualCondition === 'healthy') {
    return {
      activeIngredientClass: 'None required — crop shows healthy tissue.',
      preHarvestInterval: 'No harvest restriction.',
      dilutionPerLiterRule: 'Do not mix preventive chemical sprays while crop remains symptom-free.',
      safetyNote: 'Reserve targeted interventions only if field scouting detects active spread.',
    };
  }

  if (custom?.activeIngredientClass) {
    return {
      activeIngredientClass: String(custom.activeIngredientClass),
      preHarvestInterval:
        String(custom.preHarvestInterval || 'Observe registered Pre-Harvest Interval (PHI) before picking.'),
      dilutionPerLiterRule:
        'Verify exact registered rate per liter on the product label with a local KVK / Agriculture Officer (BloomGuard AI never prescribes chemical dosages).',
      safetyNote:
        String(custom.safetyNote || 'Wear gloves and mask, avoid windy hours (>= 15 km/h), and avoid spraying open blossoms during bee activity.'),
    };
  }

  if (p.includes('powdery mildew')) {
    return {
      activeIngredientClass:
        'Elemental Wettable Sulfur class (FRAC M02) or Potassium Bicarbonate / bio-fungicide Ampelomyces quisqualis (verify locally with KVK).',
      preHarvestInterval: 'Observe label PHI (typically 1–3 days for Sulfur/Bicarbonate).',
      dilutionPerLiterRule:
        'Verify exact registered rate per liter on the label or with your local KVK / Agriculture Officer (never apply sulfur above 32°C).',
      safetyNote: 'Avoid sulfur application during hot afternoon hours (>32°C) to prevent leaf/petal scorching.',
    };
  }

  if (p.includes('rust')) {
    return {
      activeIngredientClass:
        'Wettable Sulfur protectant class (FRAC M02) or bio-fungicide Bacillus amyloliquefaciens (verify crop registration with KVK).',
      preHarvestInterval: 'Observe registered Pre-Harvest Interval (PHI) on label (typically 3–7 days).',
      dilutionPerLiterRule: 'Verify exact registered rate on the printed label or with your local KVK / Agriculture Officer.',
      safetyNote: 'Coat leaf undersides evenly in calm morning air; rotate FRAC groups to prevent resistance.',
    };
  }

  if (p.includes('late blight') || p.includes('downy mildew') || p.includes('phytophthora')) {
    return {
      activeIngredientClass:
        'Copper Hydroxide/Oxychloride oomycete protectant (FRAC M01) or bio-antagonist Pseudomonas fluorescens / Trichoderma viride (confirm with KVK).',
      preHarvestInterval: 'Observe registered Pre-Harvest Interval (PHI) on label (typically 5–7 days before harvest).',
      dilutionPerLiterRule: 'Verify exact registered rate per liter on the label with a local KVK / Agriculture Officer.',
      safetyNote: 'Ensure at least 4–6 dry hours after application; destroy heavily blighted tissue away from rows.',
    };
  }

  if (visualCondition === 'suspected_viral' || p.includes('virus') || p.includes('mosaic') || p.includes('leaf curl')) {
    return {
      activeIngredientClass:
        'No fungicide or bactericide is effective against plant viruses — target insect vectors (whiteflies/aphids/thrips) via sticky traps and Azadirachtin / Beauveria bassiana.',
      preHarvestInterval: 'Botanical neem sprays typically carry a 0–3 day PHI; verify label.',
      dilutionPerLiterRule: 'Follow label/KVK vector-management rate only after confirming whitefly or thrips presence.',
      safetyNote: 'Rogue severely stunted mosaic plants and wash hands/tools before touching healthy seedlings.',
    };
  }

  if (visualCondition === 'suspected_fungal') {
    return {
      activeIngredientClass:
        'Bio-fungicide Bacillus subtilis (FRAC BM02) / Trichoderma harzianum rotated with Copper-based protectant class (FRAC M01) — verify locally with KVK.',
      preHarvestInterval: 'Observe registered Pre-Harvest Interval (PHI) on label (typically 3–7 days before harvest).',
      dilutionPerLiterRule: 'Verify exact registered dose per liter on the printed label or with your local KVK / Agriculture Officer before mixing.',
      safetyNote: 'Wear protective gloves and mask; rotate biological and protectant FRAC groups and avoid windy hours (>= 15 km/h).',
    };
  }

  if (visualCondition === 'suspected_bacterial' || p.includes('bacterial') || p.includes('telya') || p.includes('canker')) {
    return {
      activeIngredientClass:
        'Fixed Copper bactericide protectant class (FRAC M01) or antagonistic Pseudomonas fluorescens / Bacillus bio-formulation verified by KVK.',
      preHarvestInterval: 'Observe registered Pre-Harvest Interval (PHI) on label (typically 5–7 days before harvest).',
      dilutionPerLiterRule: 'Verify exact registered dose per liter on the printed label or with your local KVK / Agriculture Officer before mixing.',
      safetyNote: 'Sanitize pruning tools with 70% alcohol between plants; avoid overhead spraying when foliage is wet.',
    };
  }

  if (p.includes('mite') || p.includes('spider mite')) {
    return {
      activeIngredientClass:
        'Botanical Azadirachtin + Wettable Sulfur or Verticillium lecanii bio-acaricide targeting leaf undersides (confirm KVK option).',
      preHarvestInterval: 'Observe label PHI (typically 1–5 days before picking).',
      dilutionPerLiterRule: 'Follow exact label or KVK Officer instructions; target underside foliage.',
      safetyNote: 'Avoid broad-spectrum pyrethroids that wipe out predatory mites and trigger flare-ups.',
    };
  }

  if (p.includes('borer') || p.includes('moth') || p.includes('budworm') || p.includes('larv')) {
    return {
      activeIngredientClass:
        'Bacillus thuringiensis (Bt var. kurstaki) biological larvicide or Neem Kernel Extract (Azadirachtin class) paired with pheromone traps.',
      preHarvestInterval: 'Biological Bt sprays typically allow 0–1 day PHI; verify product label.',
      dilutionPerLiterRule: 'Verify exact registered label rate with local KVK / Agriculture Officer.',
      safetyNote: 'Apply Bt in late evening so UV sunlight does not degrade spores before caterpillars feed.',
    };
  }

  if (visualCondition === 'insect_damage') {
    return {
      activeIngredientClass:
        'Botanical Azadirachtin (neem-based) or Lecanicillium lecanii bio-insecticide first; if threshold exceeded, consult KVK for selective pest control class.',
      preHarvestInterval: 'Observe registered Pre-Harvest Interval (PHI) on label before picking.',
      dilutionPerLiterRule: 'Follow the exact manufacturer label dilution or KVK / Agriculture Officer instruction (no preset numeric dosages supplied here).',
      safetyNote: 'Spray early morning or dusk to protect honeybees and natural predators; avoid high winds.',
    };
  }

  return {
    activeIngredientClass: 'No synthetic pesticide indicated; verify abiotic/nutrient cause before applying foliar inputs.',
    preHarvestInterval: 'Follow label Pre-Harvest Interval (PHI) for any foliar nutrient applied.',
    dilutionPerLiterRule: 'Use only rates recommended by a soil-testing lab or local KVK Agriculture Officer.',
    safetyNote: 'Confirm soil moisture and drainage before foliar feeding.',
  };
}

export function buildSafeNextSteps(params: {
  crop: string;
  supportLevel?: string;
  visualCondition: string;
  growthStage: string;
  imageQualityOk: boolean;
  detectedProblemName?: string;
  realWorldRemedies?: string[];
  culturalOrganicActions?: string[];
  chemicalControlGuardrails?: Partial<ChemicalControlGuardrails> | null;
  economicThreshold?: string;
}): SafeNextStepsResult {
  const {
    crop,
    visualCondition,
    imageQualityOk,
    detectedProblemName,
    realWorldRemedies,
    culturalOrganicActions,
    chemicalControlGuardrails,
    economicThreshold,
  } = params;

  const baseDisclaimerEn =
    'BloomGuard AI provides field-grade crop health detection and safe IPM guidance, and never prescribes chemical dosages. For targeted chemical sprays, consult a qualified KVK / Agriculture Officer and follow official label recommendations.';
  const baseDisclaimerKn =
    'BloomGuard AI ಬೆಳೆ ಸಮಸ್ಯೆ ಪತ್ತೆ ಮತ್ತು ಸುರಕ್ಷಿತ ಐಪಿಎಂ ಮಾರ್ಗದರ್ಶನ ನೀಡುತ್ತದೆ, ಆದರೆ ರಾಸಾಯನಿಕ ಪ್ರಮಾಣವನ್ನು ಶಿಫಾರಸು ಮಾಡುವುದಿಲ್ಲ. ರಾಸಾಯನಿಕ ಸಿಂಪಡಣೆಗೆ ಕೆವಿಕೆ ಅಥವಾ ಕೃಷಿ ಅಧಿಕಾರಿಗಳನ್ನು ಸಂಪರ್ಕಿಸಿ.';

  const resolvedGuardrails = buildDefaultChemicalGuardrails({
    visualCondition,
    imageQualityOk,
    detectedProblemName,
    custom: chemicalControlGuardrails,
  });
  const defaultThreshold = buildDefaultEconomicThreshold(visualCondition, crop, detectedProblemName);
  const economicThresholdEn = economicThreshold?.trim() || defaultThreshold.en;
  const economicThresholdKn = defaultThreshold.kn;

  if (!imageQualityOk) {
    return {
      immediateInspectionEn: [
        'Retake the photo in diffused morning or evening daylight without harsh shadows or backlighting.',
        `Hold the phone 15–25 cm away and tap the affected ${crop} leaf, stem, flower, or fruit to lock focus before capturing.`,
      ],
      immediateInspectionKn: [
        'ಮಧ್ಯಾಹ್ನದ ಕಠಿಣ ಬಿಸಿಲು ಅಥವಾ ಹಿಂಬದಿ ಬೆಳಕು ಇಲ್ಲದ ಸಮಯದಲ್ಲಿ ಸ್ಪಷ್ಟ ಫೋಟೋ ತೆಗೆಯಿರಿ.',
        'ಬಾಧಿತ ಭಾಗದಿಂದ 15–25 ಸೆಂ.ಮೀ. ದೂರದಲ್ಲಿ ಫೋನ್ ಸ್ಥಿರವಾಗಿ ಹಿಡಿದು ಫೋಕಸ್ ಆದ ನಂತರ ಫೋಟೋ ಕ್ಲಿಕ್ಕಿಸಿ.',
      ],
      culturalOrganicEn: ['Inspect the plant visually in daylight before removing any leaves or flowers.'],
      culturalOrganicKn: ['ಯಾವುದೇ ಕ್ರಮ ಕೈಗೊಳ್ಳುವ ಮೊದಲು ಹಗಲಿನ ಬೆಳಕಿನಲ್ಲಿ ಗಿಡವನ್ನು ಪರಿಶೀಲಿಸಿ.'],
      chemicalControlGuardrails: resolvedGuardrails,
      economicThresholdEn: 'Retake clear photo before assessing economic threshold.',
      economicThresholdKn: 'ಆರ್ಥಿಕ ಹಾನಿ ಮಿತಿ ಅಳೆಯುವ ಮೊದಲು ಸ್ಪಷ್ಟ ಫೋಟೋ ತೆಗೆಯಿರಿ.',
      monitoringEn: ['Compare the affected plant part alongside a healthy part from the same plant.'],
      monitoringKn: ['ಅದೇ ಗಿಡದ ಆರೋಗ್ಯಕರ ಭಾಗದೊಂದಿಗೆ ಬಾಧಿತ ಭಾಗವನ್ನು ಹೋಲಿಸಿ ನೋಡಿ.'],
      expertConsultationEn: ['Save the clear retake and submit for expert review if symptoms persist.'],
      expertConsultationKn: ['ಸ್ಪಷ್ಟ ಫೋಟೋ ಉಳಿಸಿ ಮತ್ತು ಲಕ್ಷಣ ಮುಂದುವರಿದರೆ ತಜ್ಞರ ಪರಿಶೀಲನೆಗೆ ಕಳುಹಿಸಿ.'],
      safetyDisclaimerEn: baseDisclaimerEn,
      safetyDisclaimerKn: baseDisclaimerKn,
      source: 'BloomGuard Field Image Collection Protocol',
      publicationDate: '2026-01-15',
    };
  }

  const problemPrefix = detectedProblemName ? `${detectedProblemName}: ` : '';
  const customCultural =
    Array.isArray(culturalOrganicActions) && culturalOrganicActions.length > 0
      ? culturalOrganicActions.slice(0, 4)
      : Array.isArray(realWorldRemedies) && realWorldRemedies.length > 0
        ? realWorldRemedies.slice(0, 4)
        : null;

  if (visualCondition === 'healthy') {
    return {
      immediateInspectionEn: customCultural || [
        `Continue routine weekly visual checks across representative ${crop} plants in this plot.`,
        'Maintain uniform soil moisture and balanced field hygiene to prevent stress.',
      ],
      immediateInspectionKn: [
        'ಈ ಪ್ಲಾಟ್‌ನಲ್ಲಿ ವಾರಕ್ಕೊಮ್ಮೆ ಸಾಮಾನ್ಯ ತಪಾಸಣೆ ಮುಂದುವರಿಸಿ.',
        'ಸಮನಾದ ತೇವಾಂಶ ಮತ್ತು ಹೊಲದ ಸ್ವಚ್ಛತೆ ಕಾಪಾಡಿಕೊಳ್ಳಿ.',
      ],
      culturalOrganicEn: customCultural || [
        'Maintain clean row spacing for morning air circulation.',
        'Use morning root-zone drip irrigation and remove senescent lower leaves cleanly.',
      ],
      culturalOrganicKn: [
        'ಸಾಲುಗಳ ನಡುವೆ ಗಾಳಿಯಾಡುವಿಕೆ ಮತ್ತು ಬೆಳಗಿನ ಬೇರು-ವಲಯ ನೀರಾವರಿ ಕಾಪಾಡಿ.',
      ],
      chemicalControlGuardrails: resolvedGuardrails,
      economicThresholdEn,
      economicThresholdKn,
      monitoringEn: [
        'Schedule a follow-up check if heavy rain, frost (<=4°C), high humidity (>=85% RH), or extreme heat (>35°C) occurs.',
      ],
      monitoringKn: [
        'ಹೆಚ್ಚು ಮಳೆ, ಚಳಿ, ಹೆಚ್ಚು ತೇವಾಂಶ ಅಥವಾ 35°C ಕ್ಕಿಂತ ಹೆಚ್ಚು ಬಿಸಿಲು ಬಂದರೆ ಮುಂದಿನ ತಪಾಸಣೆಯನ್ನು ನಿಗದಿಪಡಿಸಿ.',
      ],
      expertConsultationEn: ['No expert escalation needed while foliage, blossoms, and fruits remain healthy.'],
      expertConsultationKn: ['ಬೆಳೆ ಆರೋಗ್ಯಕರವಾಗಿರುವುದರಿಂದ ಸದ್ಯಕ್ಕೆ ತಜ್ಞರ ಸಂಪರ್ಕ ಅಗತ್ಯವಿಲ್ಲ.'],
      safetyDisclaimerEn: baseDisclaimerEn,
      safetyDisclaimerKn: baseDisclaimerKn,
      source: 'ICAR Good Agricultural Practices (GAP)',
      publicationDate: '2024-02-10',
    };
  }

  if (visualCondition === 'suspected_fungal' || visualCondition === 'suspected_bacterial' || visualCondition === 'suspected_viral') {
    const defaultCultural = [
      `${problemPrefix}Prune and bag heavily spotted lower leaves or blighted blossoms cleanly away from healthy rows.`,
      'Switch to early-morning root-zone drip irrigation so foliage and blossoms dry quickly before nightfall.',
      'Space dense canopy shoots to improve airflow and lower leaf-surface wetness.',
    ];
    return {
      immediateInspectionEn: customCultural || defaultCultural,
      immediateInspectionKn: [
        'ಅದೇ ಪ್ಲಾಟ್‌ನ 5–10 ಸುತ್ತಮುತ್ತಲಿನ ಗಿಡಗಳನ್ನು ಪರಿಶೀಲಿಸಿ ಎಷ್ಟು ಗಿಡಗಳಲ್ಲಿ ಈ ಲಕ್ಷಣವಿದೆ ಎಂದು ದಾಖಲಿಸಿ.',
        'ಸಂಜೆ ವೇಳೆ ಮೇಲಿಂದ ನೀರು ಸಿಂಪಡಿಸುವುದನ್ನು ತಪ್ಪಿಸಿ ಎಲೆಗಳು ಒದ್ದೆಯಾಗಿರದಂತೆ ನೋಡಿಕೊಳ್ಳಿ.',
        'ತೀವ್ರವಾಗಿ ಬಾಧಿತ ಎಲೆ/ಕಾಯಿಗಳನ್ನು ಸ್ವಚ್ಛವಾಗಿ ಬೇರ್ಪಡಿಸಿ ಹೊಲದ ಸ್ವಚ್ಛತೆ ಕಾಪಾಡಿ.',
      ],
      culturalOrganicEn: customCultural || defaultCultural,
      culturalOrganicKn: [
        'ತೀವ್ರ ಬಾಧಿತ ಕೆಳಗಿನ ಎಲೆಗಳನ್ನು ಕತ್ತರಿಸಿ ಹೊಲದಿಂದ ಹೊರಗೆ ಸುರಕ್ಷಿತವಾಗಿ ವಿಲೇವಾರಿ ಮಾಡಿ.',
        'ಬೆಳಗಿನ ಬೇರು ನೀರಾವರಿ ನೀಡಿ, ಎಲೆಗಳ ಮೇಲೆ ನೀರು ಬೀಳದಂತೆ ನೋಡಿಕೊಳ್ಳಿ.',
      ],
      chemicalControlGuardrails: resolvedGuardrails,
      economicThresholdEn,
      economicThresholdKn,
      monitoringEn: [
        'Tag this plant and capture a follow-up photo after 48–72 hours under similar morning light to track spread.',
        'Check weather alerts for sustained >= 85% humidity that can accelerate pathogen spread.',
      ],
      monitoringKn: [
        'ಈ ಗಿಡವನ್ನು ಗುರುತಿಸಿ 48–72 ಗಂಟೆಗಳ ನಂತರ ಮತ್ತೊಂದು ಫೋಟೋ ತೆಗೆದು ಪ್ರಗತಿಯನ್ನು ಗಮನಿಸಿ.',
        '85% ಕ್ಕಿಂತ ಹೆಚ್ಚಿನ ತೇವಾಂಶದ ಹವಾಮಾನ ಎಚ್ಚರಿಕೆಗಳನ್ನು ಗಮನಿಸಿ.',
      ],
      expertConsultationEn: [
        `Share this ${detectedProblemName || 'symptom'} observation with your local KVK or agronomist for verified regional management.`,
      ],
      expertConsultationKn: [
        'ಸ್ಥಳೀಯ ಕೆವಿಕೆ ಅಥವಾ ಕೃಷಿ ತಜ್ಞರೊಂದಿಗೆ ಈ ವೀಕ್ಷಣೆಯನ್ನು ಹಂಚಿಕೊಂಡು ನಿಖರ ಸಲಹೆ ಪಡೆಯಿರಿ.',
      ],
      safetyDisclaimerEn: baseDisclaimerEn,
      safetyDisclaimerKn: baseDisclaimerKn,
      source: 'ICAR Integrated Pest Management (IPM) Advisory',
      publicationDate: '2024-02-10',
    };
  }

  if (visualCondition === 'insect_damage') {
    const defaultCultural = [
      `${problemPrefix}Check leaf undersides, tight buds, and tender shoots for thrips, mites, aphids, whiteflies, or larvae.`,
      'Install yellow sticky traps (whiteflies/aphids) or blue sticky traps (thrips) at canopy height and wash down light aphid colonies with water spray.',
    ];
    return {
      immediateInspectionEn: customCultural || defaultCultural,
      immediateInspectionKn: [
        'ಎಲೆಗಳ ಕೆಳಭಾಗ ಮತ್ತು ಕುಡಿಗಳನ್ನು ಪರಿಶೀಲಿಸಿ ನುಸಿ, ಥ್ರಿಪ್ಸ್, ಬಿಳಿ ನೊಣ ಅಥವಾ ಹುಳುಗಳಿವೆಯೇ ಎಂದು ನೋಡಿ.',
        'ಬೆಳೆಗೆ ಸೂಕ್ತವಾದ ಅಂಟು ಬಲೆಗಳು ಅಥವಾ ಮೋಹಕ ಬಲೆಗಳನ್ನು ಬಳಸಿ.',
      ],
      culturalOrganicEn: customCultural || defaultCultural,
      culturalOrganicKn: [
        'ಹಳದಿ/ನೀಲಿ ಅಂಟು ಬಲೆಗಳನ್ನು ಅಳವಡಿಸಿ ಮತ್ತು ಆರಂಭಿಕ ಕೀಟ ಹಾವಳಿಗೆ ಬೇವಿನ ಎಣ್ಣೆ ಆಧಾರಿತ ಜೈವಿಕ ಕ್ರಮ ಪರಿಗಣಿಸಿ.',
      ],
      chemicalControlGuardrails: resolvedGuardrails,
      economicThresholdEn,
      economicThresholdKn,
      monitoringEn: ['Monitor pest count across 5 plants after 48 hours and note whether new shoots recover.'],
      monitoringKn: ['48 ಗಂಟೆಗಳ ನಂತರ 5 ಗಿಡಗಳಲ್ಲಿ ಕೀಟದ ಪ್ರಮಾಣವನ್ನು ಮತ್ತೆ ಪರಿಶೀಲಿಸಿ ದಾಖಲಿಸಿ.'],
      expertConsultationEn: [
        'Follow locally verified biological/IPM thresholds with an agriculture officer if pest density exceeds economic limits.',
      ],
      expertConsultationKn: ['ಕೀಟ ಹಾವಳಿ ಹೆಚ್ಚಾದರೆ ಕೃಷಿ ಅಧಿಕಾರಿಗಳ ಸಲಹೆಯಂತೆ ಐಪಿಎಂ ಕ್ರಮ ಅನುಸರಿಸಿ.'],
      safetyDisclaimerEn: baseDisclaimerEn,
      safetyDisclaimerKn: baseDisclaimerKn,
      source: 'ICAR-NCIPM Integrated Pest Management Guidelines',
      publicationDate: '2023-11-20',
    };
  }

  if (visualCondition === 'nutrient_stress' || visualCondition === 'abiotic_stress') {
    const defaultCultural = [
      `${problemPrefix}Check soil moisture depth, drainage, and recent temperature extremes (frost or >35°C heat).`,
      'Mulch root zones cleanly to buffer heat stress and irrigate early morning.',
    ];
    return {
      immediateInspectionEn: customCultural || defaultCultural,
      immediateInspectionKn: [
        'ಮಣ್ಣಿನ ತೇವಾಂಶ, ಬಸಿದುಹೋಗುವಿಕೆ ಮತ್ತು ಇತ್ತೀಚಿನ ತಾಪಮಾನ ಏರಿಳಿತವನ್ನು ಪರಿಶೀಲಿಸಿ.',
        'ಹಳೆಯ ಕೆಳಗಿನ ಎಲೆಗಳು ಮತ್ತು ಹೊಸ ಮೇಲಿನ ಎಲೆಗಳ ಬಣ್ಣದ ವ್ಯತ್ಯಾಸವನ್ನು ಗಮನಿಸಿ.',
      ],
      culturalOrganicEn: customCultural || defaultCultural,
      culturalOrganicKn: ['ಮಣ್ಣಿಗೆ ಹಸಿರೆಲೆ ಹೊದಿಕೆ (ಮಲ್ಚಿಂಗ್) ನೀಡಿ ಬೆಳಗಿನ ನೀರಾವರಿ ಕೊಡಿ.'],
      chemicalControlGuardrails: resolvedGuardrails,
      economicThresholdEn,
      economicThresholdKn,
      monitoringEn: ['Consider a soil/water test at your local KVK before applying corrective micronutrients or fertilizers.'],
      monitoringKn: ['ಪೋಷಕಾಂಶ ನೀಡುವ ಮೊದಲು ಸಮೀಪದ ಕೆವಿಕೆಯಲ್ಲಿ ಮಣ್ಣು ಪರೀಕ್ಷೆ ಮಾಡಿಸುವುದು ಉತ್ತಮ.'],
      expertConsultationEn: ['Share soil drainage and irrigation timing details with an agronomist if symptoms persist.'],
      expertConsultationKn: ['ಲಕ್ಷಣ ಮುಂದುವರಿದರೆ ನೀರಾವರಿ ಮತ್ತು ಮಣ್ಣಿನ ವಿವರಗಳನ್ನು ಕೃಷಿ ತಜ್ಞರಿಗೆ ತಿಳಿಸಿ.'],
      safetyDisclaimerEn: baseDisclaimerEn,
      safetyDisclaimerKn: baseDisclaimerKn,
      source: 'ICAR Soil & Abiotic Stress Management Standard',
      publicationDate: '2024-03-10',
    };
  }

  return {
    immediateInspectionEn: customCultural || [
      `Take one clear wide photo and one close-up of the affected ${crop} area alongside a healthy plant part.`,
      'Check irrigation uniformity, insect presence on leaf undersides, and recent weather stress.',
    ],
    immediateInspectionKn: [
      'ಅದೇ ಗಿಡದ ಆರೋಗ್ಯಕರ ಭಾಗದೊಂದಿಗೆ ಬಾಧಿತ ಭಾಗದ ಸ್ಪಷ್ಟ ಫೋಟೋ ತೆಗೆಯಿರಿ.',
      'ನೀರಾವರಿ, ಕೀಟಗಳು ಮತ್ತು ಹವಾಮಾನದ ಪರಿಣಾಮವನ್ನು ಪರಿಶೀಲಿಸಿ.',
    ],
    culturalOrganicEn: customCultural || [
      'Inspect leaf undersides and adjust morning irrigation while monitoring symptoms over 48 hours.',
    ],
    culturalOrganicKn: ['ಎಲೆಗಳ ಕೆಳಭಾಗ ಪರಿಶೀಲಿಸಿ ಮತ್ತು 48 ಗಂಟೆಗಳ ಕಾಲ ಗಮನಿಸಿ.'],
    chemicalControlGuardrails: resolvedGuardrails,
    economicThresholdEn,
    economicThresholdKn,
    monitoringEn: ['Re-observe after 48 hours and log whether symptoms expand or stabilize.'],
    monitoringKn: ['48 ಗಂಟೆಗಳ ನಂತರ ಮತ್ತೆ ಗಮನಿಸಿ ಬದಲಾವಣೆಗಳನ್ನು ದಾಖಲಿಸಿ.'],
    expertConsultationEn: ['If symptoms spread across multiple plants, submit photos to the Expert Desk.'],
    expertConsultationKn: ['ಹಲವು ಗಿಡಗಳಲ್ಲಿ ಲಕ್ಷಣ ಕಂಡುಬಂದರೆ ತಜ್ಞರ ಪರಿಶೀಲನೆಗೆ ಕಳುಹಿಸಿ.'],
    safetyDisclaimerEn: baseDisclaimerEn,
    safetyDisclaimerKn: baseDisclaimerKn,
    source: 'BloomGuard Real-World Crop Health Standard',
    publicationDate: '2026-01-15',
  };
}
