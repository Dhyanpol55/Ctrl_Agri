export type PestAlertSeverity = 'pre_critical' | 'elevated' | 'proactive_watch';

export interface ProactivePestAlert {
  id: string;
  severity: PestAlertSeverity;
  crop: string;
  plotId: number | null;
  plotName: string;
  pestCategory: string;
  title: string;
  message: string;
  trendDirection: 'rising' | 'persistent' | 'weather_amplified';
  recent7dCount: number;
  prior14dCount: number;
  recent7dIncidencePct: number;
  prior14dIncidencePct: number;
  trendDeltaPct: number;
  affectedPlantCount: number;
  matchingObservationCount: number;
  estimatedEscalationWindow: string;
  weatherAmplifierNote: string | null;
  recommendedActions: string[];
  contributingObservationIds: Array<number | string>;
  latestObservedAt: string;
}

export interface PestTrendAnalysisSummary {
  totalObservationsAnalyzed: number;
  activeAlertCount: number;
  preCriticalCount: number;
  elevatedCount: number;
  watchCount: number;
  trendWindowDays: number;
  evaluatedAt: string;
}

export interface PestTrendEvaluationResult {
  alerts: ProactivePestAlert[];
  summary: PestTrendAnalysisSummary;
}

const PEST_OR_VECTOR_CONDITIONS = new Set([
  'insect_damage',
  'suspected_viral',
  'suspected_fungal',
  'suspected_bacterial',
]);

function classifyPestSignature(obsList: any[]): {
  category: string;
  actions: string[];
  favoredBy: 'warm_dry' | 'humid' | 'any';
} {
  const textBlob = obsList
    .map((o) => {
      const s3 = o?.fusionBreakdown?.stage3VisualAssessment;
      return `${o.visualCondition || ''} ${s3?.detectedProblemName || ''} ${o.notes || ''} ${(s3?.evidenceObservations || []).join(' ')}`;
    })
    .join(' ')
    .toLowerCase();

  if (/thrips|mite|whitefly|aphid|jassid|hopper|mosaic|curl|virus|vector/.test(textBlob)) {
    return {
      category: 'Sap-Sucking Pests & Virus Vectors (Thrips / Mites / Whiteflies)',
      favoredBy: 'warm_dry',
      actions: [
        'Place yellow and blue sticky traps at canopy height to monitor vector pressure.',
        'Inspect undersides of young shoots with a hand lens across 5–6 tagged plants.',
        'Prune heavily curled terminal shoots cleanly and keep irrigation uniform.',
        'Schedule a 48-hour follow-up scan to check whether spread has stabilized.',
      ],
    };
  }

  if (/borer|armyworm|bollworm|caterpillar|budworm|midge|miner|weevil|beetle|insect_damage/.test(textBlob)) {
    return {
      category: 'Chewing Larvae, Borers & Fruit/Bud Pests',
      favoredBy: 'any',
      actions: [
        'Inspect buds, fruit calyxes, and central leaf whorls early morning for entry holes or frass.',
        'Hand-collect and safely destroy visibly bored buds or egg masses before pupation.',
        'Install crop-appropriate pheromone lure traps (4–5 per acre) to track moth activity.',
        'Schedule a 48-hour scouting walk across field edges and damp patches.',
      ],
    };
  }

  if (/blight|mildew|rust|rot|anthracnose|spot|fungal|bacterial/.test(textBlob)) {
    return {
      category: 'Early Fungal / Bacterial Outbreak Pressure',
      favoredBy: 'humid',
      actions: [
        'Remove lower infected leaves and fallen debris away from the field margin.',
        'Switch from overhead watering to morning root-zone drip to reduce leaf wetness.',
        'Pause heavy nitrogen/urea top-dressing while active foliar lesions are spreading.',
        'Consult KVK/Agronomist via Expert Desk if incidence spreads to new plants within 48 hours.',
      ],
    };
  }

  return {
    category: 'Recurring Crop Stress & Pest Pressure',
    favoredBy: 'any',
    actions: [
      'Capture 5–6 multi-zone leaf and bud photos across edges and center rows.',
      'Check leaf undersides and soil moisture before making input decisions.',
      'Set a 48-hour follow-up reminder to confirm whether symptoms are progressing.',
    ],
  };
}

export function evaluateProactivePestAlerts(params: {
  observations: any[];
  plots?: any[];
  weather?: { temperatureC?: number | null; relativeHumidity?: number | null; rainfallMm?: number | null } | null;
  referenceDate?: Date;
  windowDays?: number;
}): PestTrendEvaluationResult {
  const refDate = params.referenceDate ? new Date(params.referenceDate) : new Date();
  const windowDays = params.windowDays ?? 21;
  const recentCutoff = refDate.getTime() - 7 * 86400 * 1000;
  const windowCutoff = refDate.getTime() - windowDays * 86400 * 1000;
  const plotMap = new Map<number, any>();
  for (const p of params.plots || []) {
    plotMap.set(Number(p.id), p);
  }

  // Filter observations within the historical trend window
  const scopedObs = (params.observations || []).filter((obs) => {
    const ts = Date.parse(String(obs.capturedAt || obs.createdAt || ''));
    return Number.isNaN(ts) || ts >= windowCutoff;
  });

  // Group by plotId when available, otherwise by normalized crop name
  const groups = new Map<string, { plotId: number | null; plotName: string; crop: string; items: any[] }>();
  for (const obs of scopedObs) {
    const plotId = typeof obs.plotId === 'number' ? obs.plotId : null;
    const crop = String(obs.crop || 'Field Crop');
    const key = plotId ? `plot:${plotId}` : `crop:${crop.toLowerCase()}`;
    const plot = plotId ? plotMap.get(plotId) : null;
    const plotName = plot ? plot.name : `${crop} (Unassigned Scans)`;

    if (!groups.has(key)) {
      groups.set(key, { plotId, plotName, crop, items: [] });
    }
    groups.get(key)!.items.push(obs);
  }

  const alerts: ProactivePestAlert[] = [];
  const tempC = params.weather?.temperatureC ?? null;
  const rhPct = params.weather?.relativeHumidity ?? null;

  for (const [, group] of groups) {
    const sorted = [...group.items].sort((a, b) =>
      String(b.capturedAt || b.createdAt || '').localeCompare(String(a.capturedAt || a.createdAt || ''))
    );

    const recent7dAll: any[] = [];
    const prior14dAll: any[] = [];
    for (const obs of sorted) {
      const ts = Date.parse(String(obs.capturedAt || obs.createdAt || ''));
      if (Number.isNaN(ts) || ts >= recentCutoff) {
        recent7dAll.push(obs);
      } else {
        prior14dAll.push(obs);
      }
    }

    const recent7dFlagged = recent7dAll.filter((o) => PEST_OR_VECTOR_CONDITIONS.has(String(o.visualCondition || '')));
    const prior14dFlagged = prior14dAll.filter((o) => PEST_OR_VECTOR_CONDITIONS.has(String(o.visualCondition || '')));
    const allFlagged = [...recent7dFlagged, ...prior14dFlagged];

    if (allFlagged.length === 0) continue;

    const recent7dIncidencePct =
      recent7dAll.length > 0 ? Math.round((recent7dFlagged.length / recent7dAll.length) * 100) : 0;
    const prior14dIncidencePct =
      prior14dAll.length > 0 ? Math.round((prior14dFlagged.length / prior14dAll.length) * 100) : 0;
    const trendDeltaPct = recent7dIncidencePct - prior14dIncidencePct;

    const distinctPlants = new Set(allFlagged.map((o) => o.plantId ?? o.id));
    const distinctDates = new Set(allFlagged.map((o) => String(o.capturedAt || o.createdAt || '').slice(0, 10)));
    const signature = classifyPestSignature(allFlagged);

    let weatherAmplifierNote: string | null = null;
    let weatherBoost = false;
    if (signature.favoredBy === 'warm_dry' && typeof tempC === 'number' && tempC >= 29 && (rhPct === null || rhPct <= 65)) {
      weatherBoost = true;
      weatherAmplifierNote = `Current warm/dry weather (${tempC}°C${rhPct !== null ? `, ${rhPct}% RH` : ''}) accelerates thrips, mite, and whitefly reproduction cycles.`;
    } else if (signature.favoredBy === 'humid' && typeof rhPct === 'number' && rhPct >= 82) {
      weatherBoost = true;
      weatherAmplifierNote = `High relative humidity (${rhPct}% RH) increases rapid secondary spore spread across neighbouring plants.`;
    }

    // Trigger threshold BEFORE infestation becomes critical:
    // - pre_critical: >= 3 flagged scans across >= 2 plants OR >= 2 recent scans with rising trend >= +25%
    // - elevated: >= 2 flagged scans across distinct dates/plants OR 1+ flagged scan amplified by weather
    // - proactive_watch: 1 early pest/vector scan logged -> monitor closely before spread
    let severity: PestAlertSeverity;
    let trendDirection: ProactivePestAlert['trendDirection'] = 'persistent';
    let estimatedEscalationWindow = '5–7 days if unmonitored';

    if (
      (allFlagged.length >= 3 && distinctPlants.size >= 2) ||
      (recent7dFlagged.length >= 2 && (trendDeltaPct >= 25 || weatherBoost))
    ) {
      severity = 'pre_critical';
      trendDirection = trendDeltaPct > 0 ? 'rising' : weatherBoost ? 'weather_amplified' : 'persistent';
      estimatedEscalationWindow = weatherBoost ? '2–4 days before critical outbreak' : '3–5 days before threshold escalation';
    } else if (allFlagged.length >= 2 || (recent7dFlagged.length >= 1 && weatherBoost)) {
      severity = 'elevated';
      trendDirection = weatherBoost ? 'weather_amplified' : trendDeltaPct > 0 ? 'rising' : 'persistent';
      estimatedEscalationWindow = '4–6 days to check neighboring plants';
    } else {
      severity = 'proactive_watch';
      trendDirection = 'persistent';
      estimatedEscalationWindow = 'Early single-spot sighting · re-check in 48h';
    }

    const latestObservedAt = String(allFlagged[0]?.capturedAt || allFlagged[0]?.createdAt || refDate.toISOString());
    const id = `pest_${group.plotId ?? group.crop.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${severity}`;

    const title =
      severity === 'pre_critical'
        ? `Pre-Critical Pest Trend: ${group.crop} (${group.plotName})`
        : severity === 'elevated'
          ? `Rising Pest Activity Watch: ${group.crop} (${group.plotName})`
          : `Early Pest Signal Logged: ${group.crop} (${group.plotName})`;

    const message =
      recent7dFlagged.length > 0 && prior14dAll.length > 0
        ? `${signature.category}: ${recent7dFlagged.length}/${recent7dAll.length} recent 7d scans (${recent7dIncidencePct}%) vs ${prior14dIncidencePct}% prior 14d across ${distinctPlants.size} plant(s).`
        : `${signature.category}: ${allFlagged.length} observation(s) flagged across ${distinctPlants.size} plant(s) and ${distinctDates.size} day(s) in the past ${windowDays} days.`;

    alerts.push({
      id,
      severity,
      crop: group.crop,
      plotId: group.plotId,
      plotName: group.plotName,
      pestCategory: signature.category,
      title,
      message,
      trendDirection,
      recent7dCount: recent7dFlagged.length,
      prior14dCount: prior14dFlagged.length,
      recent7dIncidencePct,
      prior14dIncidencePct,
      trendDeltaPct,
      affectedPlantCount: distinctPlants.size,
      matchingObservationCount: allFlagged.length,
      estimatedEscalationWindow,
      weatherAmplifierNote,
      recommendedActions: signature.actions,
      contributingObservationIds: allFlagged.map((o) => o.id),
      latestObservedAt,
    });
  }

  const severityRank: Record<PestAlertSeverity, number> = {
    pre_critical: 3,
    elevated: 2,
    proactive_watch: 1,
  };
  alerts.sort((a, b) => severityRank[b.severity] - severityRank[a.severity] || b.matchingObservationCount - a.matchingObservationCount);

  return {
    alerts,
    summary: {
      totalObservationsAnalyzed: scopedObs.length,
      activeAlertCount: alerts.length,
      preCriticalCount: alerts.filter((a) => a.severity === 'pre_critical').length,
      elevatedCount: alerts.filter((a) => a.severity === 'elevated').length,
      watchCount: alerts.filter((a) => a.severity === 'proactive_watch').length,
      trendWindowDays: windowDays,
      evaluatedAt: refDate.toISOString(),
    },
  };
}
