export interface SafeNextStepsResult {
  immediateInspectionEn: string[];
  immediateInspectionKn: string[];
  monitoringEn: string[];
  monitoringKn: string[];
  expertConsultationEn: string[];
  expertConsultationKn: string[];
  safetyDisclaimerEn: string;
  safetyDisclaimerKn: string;
  source: string;
  publicationDate: string;
}

export function buildSafeNextSteps(params: {
  crop: string;
  supportLevel?: string;
  visualCondition: string;
  growthStage: string;
  imageQualityOk: boolean;
  detectedProblemName?: string;
  realWorldRemedies?: string[];
}): SafeNextStepsResult {
  const { crop, visualCondition, imageQualityOk, detectedProblemName, realWorldRemedies } = params;

  const baseDisclaimerEn =
    'BloomGuard AI provides field-grade crop health detection and safe IPM guidance, and never prescribes chemical dosages. For targeted chemical sprays, consult a qualified KVK / Agriculture Officer and follow official label recommendations.';
  const baseDisclaimerKn =
    'BloomGuard AI ಬೆಳೆ ಸಮಸ್ಯೆ ಪತ್ತೆ ಮತ್ತು ಸುರಕ್ಷಿತ ಐಪಿಎಂ ಮಾರ್ಗದರ್ಶನ ನೀಡುತ್ತದೆ, ಆದರೆ ರಾಸಾಯನಿಕ ಪ್ರಮಾಣವನ್ನು ಶಿಫಾರಸು ಮಾಡುವುದಿಲ್ಲ. ರಾಸಾಯನಿಕ ಸಿಂಪಡಣೆಗೆ ಕೆವಿಕೆ ಅಥವಾ ಕೃಷಿ ಅಧಿಕಾರಿಗಳನ್ನು ಸಂಪರ್ಕಿಸಿ.';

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
  const customActions =
    Array.isArray(realWorldRemedies) && realWorldRemedies.length > 0
      ? realWorldRemedies.slice(0, 4)
      : null;

  if (visualCondition === 'healthy') {
    return {
      immediateInspectionEn: customActions || [
        `Continue routine weekly visual checks across representative ${crop} plants in this plot.`,
        'Maintain uniform soil moisture and balanced field hygiene to prevent stress.',
      ],
      immediateInspectionKn: [
        'ಈ ಪ್ಲಾಟ್‌ನಲ್ಲಿ ವಾರಕ್ಕೊಮ್ಮೆ ಸಾಮಾನ್ಯ ತಪಾಸಣೆ ಮುಂದುವರಿಸಿ.',
        'ಸಮನಾದ ತೇವಾಂಶ ಮತ್ತು ಹೊಲದ ಸ್ವಚ್ಛತೆ ಕಾಪಾಡಿಕೊಳ್ಳಿ.',
      ],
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
    return {
      immediateInspectionEn: customActions || [
        `${problemPrefix}Inspect 5–10 neighbouring ${crop} plants to see how widely spots, wilting, or mosaic symptoms have spread.`,
        'Avoid late-afternoon overhead irrigation so foliage and blossoms dry before nightfall.',
        'Remove and dispose of severely infected leaves/fallen debris away from healthy rows where locally advised.',
      ],
      immediateInspectionKn: [
        'ಅದೇ ಪ್ಲಾಟ್‌ನ 5–10 ಸುತ್ತಮುತ್ತಲಿನ ಗಿಡಗಳನ್ನು ಪರಿಶೀಲಿಸಿ ಎಷ್ಟು ಗಿಡಗಳಲ್ಲಿ ಈ ಲಕ್ಷಣವಿದೆ ಎಂದು ದಾಖಲಿಸಿ.',
        'ಸಂಜೆ ವೇಳೆ ಮೇಲಿಂದ ನೀರು ಸಿಂಪಡಿಸುವುದನ್ನು ತಪ್ಪಿಸಿ ಎಲೆಗಳು ಒದ್ದೆಯಾಗಿರದಂತೆ ನೋಡಿಕೊಳ್ಳಿ.',
        'ತೀವ್ರವಾಗಿ ಬಾಧಿತ ಎಲೆ/ಕಾಯಿಗಳನ್ನು ಸ್ವಚ್ಛವಾಗಿ ಬೇರ್ಪಡಿಸಿ ಹೊಲದ ಸ್ವಚ್ಛತೆ ಕಾಪಾಡಿ.',
      ],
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
    return {
      immediateInspectionEn: customActions || [
        `${problemPrefix}Check leaf undersides, tight buds, and tender shoots (or tap over white paper) for thrips, mites, aphids, whiteflies, or larvae.`,
        'Install sticky traps (yellow for whiteflies/aphids, blue for thrips) or pheromone traps as advised for your crop.',
      ],
      immediateInspectionKn: [
        'ಎಲೆಗಳ ಕೆಳಭಾಗ ಮತ್ತು ಕುಡಿಗಳನ್ನು ಪರಿಶೀಲಿಸಿ ನುಸಿ, ಥ್ರಿಪ್ಸ್, ಬಿಳಿ ನೊಣ ಅಥವಾ ಹುಳುಗಳಿವೆಯೇ ಎಂದು ನೋಡಿ.',
        'ಬೆಳೆಗೆ ಸೂಕ್ತವಾದ ಅಂಟು ಬಲೆಗಳು ಅಥವಾ ಮೋಹಕ ಬಲೆಗಳನ್ನು ಬಳಸಿ.',
      ],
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
    return {
      immediateInspectionEn: customActions || [
        `${problemPrefix}Check soil moisture depth, drainage, and recent temperature extremes (frost or >35°C heat).`,
        'Compare older lower leaves versus young upper leaves to distinguish mobile vs. immobile nutrient symptoms.',
      ],
      immediateInspectionKn: [
        'ಮಣ್ಣಿನ ತೇವಾಂಶ, ಬಸಿದುಹೋಗುವಿಕೆ ಮತ್ತು ಇತ್ತೀಚಿನ ತಾಪಮಾನ ಏರಿಳಿತವನ್ನು ಪರಿಶೀಲಿಸಿ.',
        'ಹಳೆಯ ಕೆಳಗಿನ ಎಲೆಗಳು ಮತ್ತು ಹೊಸ ಮೇಲಿನ ಎಲೆಗಳ ಬಣ್ಣದ ವ್ಯತ್ಯಾಸವನ್ನು ಗಮನಿಸಿ.',
      ],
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
    immediateInspectionEn: customActions || [
      `Take one clear wide photo and one close-up of the affected ${crop} area alongside a healthy plant part.`,
      'Check irrigation uniformity, insect presence on leaf undersides, and recent weather stress.',
    ],
    immediateInspectionKn: [
      'ಅದೇ ಗಿಡದ ಆರೋಗ್ಯಕರ ಭಾಗದೊಂದಿಗೆ ಬಾಧಿತ ಭಾಗದ ಸ್ಪಷ್ಟ ಫೋಟೋ ತೆಗೆಯಿರಿ.',
      'ನೀರಾವರಿ, ಕೀಟಗಳು ಮತ್ತು ಹವಾಮಾನದ ಪರಿಣಾಮವನ್ನು ಪರಿಶೀಲಿಸಿ.',
    ],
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
