export type EarlyWarningStatus =
  | 'normal_monitoring'
  | 'increased_observation_recommended'
  | 'possible_developing_problem'
  | 'expert_inspection_recommended'
  | 'insufficient_evidence';

export interface PlotObservationInput {
  id: number | string;
  plantId?: number | null;
  crop: string;
  supportLevel?: string;
  growthStage: string;
  visualCondition: string;
  detectedProblemName?: string;
  confidence: number;
  expertStatus: string;
  capturedAt: string;
}

export interface EarlyWarningAlert {
  plotId: number;
  plotName: string;
  alertDate: string;
  status: EarlyWarningStatus;
  observationCount: number;
  suspiciousCount: number;
  affectedPlantCount: number;
  visualEvidenceSummary: string;
  environmentalRiskSummary: string;
  evidenceLimitations: string;
  recommendedAction: string;
  verificationStatus: string;
  contributingObservationIds: Array<number | string>;
}

const SUSPICIOUS_CONDITIONS = new Set([
  'suspected_fungal',
  'suspected_bacterial',
  'suspected_viral',
  'insect_damage',
  'nutrient_stress',
  'abiotic_stress',
]);

export function evaluatePlotEarlyWarning(params: {
  plotId: number;
  plotName: string;
  crop: string;
  observations: PlotObservationInput[];
  environmentalTriggeredCount: number;
}): EarlyWarningAlert {
  const { plotId, plotName, observations, environmentalTriggeredCount } = params;
  const nowIso = new Date().toISOString().slice(0, 10);

  if (observations.length < 2) {
    return {
      plotId,
      plotName,
      alertDate: nowIso,
      status: 'insufficient_evidence',
      observationCount: observations.length,
      suspiciousCount: observations.filter((o) => SUSPICIOUS_CONDITIONS.has(o.visualCondition)).length,
      affectedPlantCount: new Set(observations.map((o) => o.plantId ?? o.id)).size,
      visualEvidenceSummary:
        observations.length === 0
          ? 'No scans logged in this plot yet.'
          : 'Only 1 scan logged. Never classify an entire plot or farm from a single image.',
      environmentalRiskSummary:
        environmentalTriggeredCount > 0
          ? `${environmentalTriggeredCount} weather reference threshold(s) active.`
          : 'No active weather risk thresholds.',
      evidenceLimitations: 'At least 2 independent plant observations across time or plants are required before identifying a plot-level trend.',
      recommendedAction: 'Inspect 5 representative plants using Guided Field Scouting or capture a second plant observation.',
      verificationStatus: 'Unverified (insufficient sample)',
      contributingObservationIds: observations.map((o) => o.id),
    };
  }

  const suspicious = observations.filter((o) => SUSPICIOUS_CONDITIONS.has(o.visualCondition));
  const distinctPlants = new Set(suspicious.map((o) => o.plantId ?? o.id));
  const distinctDates = new Set(suspicious.map((o) => o.capturedAt.slice(0, 10)));
  const expertConfirmedCount = suspicious.filter((o) => o.expertStatus === 'expert_reviewed' || o.expertStatus === 'lab_confirmed').length;

  let status: EarlyWarningStatus = 'normal_monitoring';
  let recommendedAction = 'Continue routine weekly scouting and keep irrigation uniform.';

  if (suspicious.length >= 3 && distinctPlants.size >= 2) {
    status = expertConfirmedCount > 0 ? 'expert_inspection_recommended' : 'possible_developing_problem';
    recommendedAction =
      'Multiple plants in this plot show similar real-world crop stress or disease symptoms. Inspect nearby plants and consult your KVK/agronomist if spreading.';
  } else if (suspicious.length >= 2 && distinctDates.size >= 2) {
    status = 'possible_developing_problem';
    recommendedAction = 'Repeated suspicious observations across multiple days. Schedule a 48h follow-up and submit a clear photo for expert review.';
  } else if (suspicious.length >= 1 || environmentalTriggeredCount > 0) {
    status = 'increased_observation_recommended';
    recommendedAction = 'Monitor neighbouring plants over the next 48–72 hours; visual findings and weather context are evaluated separately.';
  }

  const verificationStatus =
    expertConfirmedCount > 0
      ? `Expert reviewed (${expertConfirmedCount} case${expertConfirmedCount > 1 ? 's' : ''})`
      : 'AI/Field observation only — pending expert verification';

  return {
    plotId,
    plotName,
    alertDate: nowIso,
    status,
    observationCount: observations.length,
    suspiciousCount: suspicious.length,
    affectedPlantCount: distinctPlants.size,
    visualEvidenceSummary:
      suspicious.length > 0
        ? `${suspicious.length} of ${observations.length} observations across ${distinctPlants.size} plant(s) show active crop symptoms.`
        : `All ${observations.length} recent observations appear healthy or non-infectious.`,
    environmentalRiskSummary:
      environmentalTriggeredCount > 0
        ? `${environmentalTriggeredCount} published weather risk factor(s) active (separate from visual inference).`
        : 'Observed weather parameters within normal bounds.',
    evidenceLimitations:
      'Visual field captures show surface symptoms; lab or KVK examination provides definitive confirmation for high-stakes pathogens.',
    recommendedAction,
    verificationStatus,
    contributingObservationIds: suspicious.length > 0 ? suspicious.map((o) => o.id) : observations.map((o) => o.id),
  };
}
