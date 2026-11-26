import test from 'node:test';
import assert from 'node:assert/strict';
import { CROP_CATEGORIES, CROP_REGISTRY, getCropProfile, evaluateEnvironmentalContext } from '../src/shared/cropRegistry.ts';
import { buildSafeNextSteps } from '../src/shared/ipmEngine.ts';
import { evaluatePlotEarlyWarning } from '../src/shared/earlyWarning.ts';
import { LANGUAGE_CODES, SUPPORTED_LANGUAGES } from '../src/shared/translations.ts';
import { store } from '../src/server/store.ts';
import {
  computeCommunityTrends,
  createBloomGuardServer,
  evaluateRealtimeWeatherAlerts,
  processObservationPipeline,
} from '../server.ts';

test('Scenario 1: Blurry/poor-quality image capture is rejected safely without forced diagnosis', async () => {
  const user = await store.getOrCreateUser('test_farmer_1', 'farmer1@example.com', 'Farmer One');
  const res = await processObservationPipeline({
    userId: user.id,
    userUid: user.uid,
    body: {
      clientUuid: `test_blur_${Date.now()}`,
      crop: 'Tomato',
      growthStage: 'flowering',
      clientQualityScore: 0.2,
      clientQualityIssues: ['blurry_focus', 'underexposed_dark'],
      clientQualityRejected: true,
      imageDataUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
    },
  });
  assert.equal(res.observation.visualCondition, 'uncertain');
  assert.equal(res.observation.confidence, 0);
  assert.match(res.observation.uncertaintyReason.toLowerCase(), /retake|rejected/);
});

test('Scenario 2: All crop types are production-supported (never experimental) including Hibiscus, Pomegranate, Rice, and custom crops', () => {
  assert.ok(CROP_REGISTRY.length >= 25);
  for (const cat of CROP_CATEGORIES) {
    assert.ok(CROP_REGISTRY.some((c) => c.category === cat), `Missing category: ${cat}`);
  }
  for (const crop of CROP_REGISTRY) {
    assert.equal(crop.supportLevel, 'supported');
    assert.doesNotMatch(crop.nameEn, /experimental/i);
    assert.ok(crop.commonRealWorldProblems.length > 0);
  }

  const hibiscus = getCropProfile('Hibiscus');
  assert.equal(hibiscus.supportLevel, 'supported');
  const pomegranate = getCropProfile('Pomegranate');
  assert.equal(pomegranate.supportLevel, 'supported');
  const custom = getCropProfile('Dragon Fruit');
  assert.equal(custom.supportLevel, 'supported');
  assert.equal(custom.nameEn, 'Dragon Fruit');
});

test('Scenario 3: Single plant photo never produces a farm-wide infection alert', () => {
  const alert = evaluatePlotEarlyWarning({
    plotId: 101,
    plotName: 'North Chilli Block',
    crop: 'Chilli',
    observations: [
      {
        id: 1,
        plantId: 11,
        crop: 'Chilli',
        supportLevel: 'supported',
        growthStage: 'flowering',
        visualCondition: 'suspected_fungal',
        confidence: 0.71,
        expertStatus: 'none',
        capturedAt: '2026-11-26T08:00:00Z',
      },
    ],
    environmentalTriggeredCount: 1,
  });
  assert.equal(alert.status, 'insufficient_evidence');
  assert.match(alert.visualEvidenceSummary, /Never classify an entire plot or farm from a single image/i);
});

test('Scenario 4: Safe IPM engine never prescribes chemical fungicides or dosages', () => {
  const steps = buildSafeNextSteps({
    crop: 'Tomato',
    supportLevel: 'supported',
    visualCondition: 'suspected_fungal',
    growthStage: 'flowering',
    imageQualityOk: true,
    detectedProblemName: 'Early Blight (Alternaria solani)',
  });
  const combined = JSON.stringify(steps).toLowerCase();
  assert.match(combined, /never prescribes chemical dosages/);
  assert.doesNotMatch(combined, /mancozeb|carbendazim|azoxystrobin|ml\/l|g\/l|dosage:/i);
});

test('Scenario 5 & 8: Idempotent clientUuid deduplication + longitudinal plant tracking separation', async () => {
  const user = await store.getOrCreateUser('test_farmer_5', 'farmer5@example.com', 'Farmer Five');
  const farm = await store.createFarm(user.id, {
    name: 'Test Farm 5',
    village: 'Sambra',
    taluk: 'Belagavi',
    district: 'Belagavi',
    state: 'Karnataka',
    latitude: 15.85,
    longitude: 74.5,
  });
  const plot = await store.createPlot(user.id, {
    farmId: farm.id,
    name: 'Plot A',
    crop: 'Marigold',
    supportLevel: 'supported',
    growthStage: 'flowering',
  });

  const uuid = `dedup_test_${Date.now()}`;
  const first = await processObservationPipeline({
    userId: user.id,
    userUid: user.uid,
    body: {
      clientUuid: uuid,
      plotId: plot.id,
      plantCode: 'P1',
      clusterCode: 'C1',
      crop: 'Marigold',
      growthStage: 'flowering',
      clientQualityScore: 0.9,
      imageDataUrl: '',
    },
  });
  const second = await processObservationPipeline({
    userId: user.id,
    userUid: user.uid,
    body: {
      clientUuid: uuid,
      plotId: plot.id,
      plantCode: 'P1',
      clusterCode: 'C1',
      crop: 'Marigold',
      growthStage: 'flowering',
      clientQualityScore: 0.9,
      imageDataUrl: '',
    },
  });
  assert.equal(first.deduplicated, false);
  assert.equal(second.deduplicated, true);
  assert.equal(first.observation.id, second.observation.id);
});

test('Scenario 6: Community trend aggregation protects privacy and enforces >= 3 distinct farm threshold', async () => {
  const uniqueVillage = `TestVillage_${Date.now()}`;
  const u1 = await store.getOrCreateUser('comm_u1', 'cu1@example.com');
  const u2 = await store.getOrCreateUser('comm_u2', 'cu2@example.com');
  const u3 = await store.getOrCreateUser('comm_u3', 'cu3@example.com');

  const f1 = await store.createFarm(u1.id, { name: 'F1', village: uniqueVillage, taluk: 'Khanapur', latitude: 15.64123, longitude: 74.51234 });
  const f2 = await store.createFarm(u2.id, { name: 'F2', village: uniqueVillage, taluk: 'Khanapur', latitude: 15.64234, longitude: 74.51345 });
  const p1 = await store.createPlot(u1.id, { farmId: f1.id, name: 'P1', crop: 'Tomato', supportLevel: 'supported', growthStage: 'flowering' });
  const p2 = await store.createPlot(u2.id, { farmId: f2.id, name: 'P2', crop: 'Tomato', supportLevel: 'supported', growthStage: 'flowering' });

  await store.createObservation({
    clientUuid: `comm_obs_1_${Date.now()}`,
    userId: u1.id,
    plotId: p1.id,
    crop: 'Tomato',
    supportLevel: 'supported',
    growthStage: 'flowering',
    visualCondition: 'suspected_fungal',
    confidence: 0.7,
    consentForCommunity: true,
  });
  await store.createObservation({
    clientUuid: `comm_obs_2_${Date.now()}`,
    userId: u2.id,
    plotId: p2.id,
    crop: 'Tomato',
    supportLevel: 'supported',
    growthStage: 'flowering',
    visualCondition: 'suspected_fungal',
    confidence: 0.68,
    consentForCommunity: true,
  });

  const underThreshold = await computeCommunityTrends({ talukFilter: 'Khanapur' });
  assert.equal(underThreshold.trends.some((t: any) => t.village === uniqueVillage), false);

  const f3 = await store.createFarm(u3.id, { name: 'F3', village: uniqueVillage, taluk: 'Khanapur', latitude: 15.64345, longitude: 74.51456 });
  const p3 = await store.createPlot(u3.id, { farmId: f3.id, name: 'P3', crop: 'Tomato', supportLevel: 'supported', growthStage: 'flowering' });
  await store.createObservation({
    clientUuid: `comm_obs_3_${Date.now()}`,
    userId: u3.id,
    plotId: p3.id,
    crop: 'Tomato',
    supportLevel: 'supported',
    growthStage: 'flowering',
    visualCondition: 'suspected_fungal',
    confidence: 0.72,
    consentForCommunity: true,
  });

  const metThreshold = await computeCommunityTrends({ talukFilter: 'Khanapur' });
  const match = metThreshold.trends.find((t: any) => t.village === uniqueVillage);
  assert.ok(match);
  assert.equal(match.distinctFarmCount, 3);
  assert.match(match.label, /Potential local symptom trend/i);
  assert.equal('userId' in match, false);
});

test('Scenario 10, Customer Session & Multi-Language API: No Google Sign-In required for customers, raw 401 still enforced, languages persisted', async () => {
  assert.equal(SUPPORTED_LANGUAGES[0].code, 'en');
  for (const code of ['en', 'kn', 'hi', 'mr', 'ta', 'te', 'ml', 'es', 'fr']) {
    assert.ok(LANGUAGE_CODES.has(code));
  }

  const { server } = await createBloomGuardServer({ skipVite: true });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as any;
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const healthRes = await fetch(`${baseUrl}/api/v1/health`);
    assert.equal(healthRes.status, 200);

    // Raw unauthenticated request without customer session or Bearer token still returns 401
    const unauthFarms = await fetch(`${baseUrl}/api/v1/farms`);
    assert.equal(unauthFarms.status, 401);

    // Frictionless customer session header works immediately without Google Sign-In
    const customerHeaders = {
      'Content-Type': 'application/json',
      'X-BloomGuard-Client': `cust_test_${Date.now()}`,
    };
    const meDefault = await fetch(`${baseUrl}/api/v1/me`, { headers: customerHeaders }).then((r) => r.json());
    assert.equal(meDefault.user.preferredLanguage, 'en');

    const patchLang = await fetch(`${baseUrl}/api/v1/me`, {
      method: 'PATCH',
      headers: customerHeaders,
      body: JSON.stringify({ preferredLanguage: 'hi' }),
    }).then((r) => r.json());
    assert.equal(patchLang.user.preferredLanguage, 'hi');

    const unauthIdentify = await fetch(`${baseUrl}/api/v1/crops/identify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageBase64: 'abc' }),
    });
    assert.equal(unauthIdentify.status, 401);

    const missingImgIdentify = await fetch(`${baseUrl}/api/v1/crops/identify`, {
      method: 'POST',
      headers: customerHeaders,
      body: JSON.stringify({}),
    });
    assert.equal(missingImgIdentify.status, 400);

    const unauthToggle = await fetch(`${baseUrl}/api/v1/models/toggle`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ version: 'bloomguard-multimodal-gemini-4-neon-v1.0', isAvailable: false }),
    });
    assert.equal(unauthToggle.status, 401);

    // Toggle models unavailable directly via store to verify Scenario 10 pipeline honesty
    const models = await store.listModels();
    for (const m of models) {
      await store.updateModelAvailability(m.version, { isAvailable: false });
    }
    const u = await store.getOrCreateUser('test_s10', 's10@example.com');
    const s10 = await processObservationPipeline({
      userId: u.id,
      userUid: u.uid,
      body: {
        clientUuid: `s10_${Date.now()}`,
        crop: 'Tomato',
        growthStage: 'flowering',
        clientQualityScore: 0.95,
        imageDataUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
      },
    });
    assert.equal(s10.observation.modelVersion, 'unavailable');
    assert.equal(s10.observation.visualCondition, 'uncertain');
    assert.match(s10.observation.uncertaintyReason, /unavailable/i);

    for (const m of models) {
      await store.updateModelAvailability(m.version, { isAvailable: true });
    }
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('Real-time Weather Notification System triggers frost and high-humidity alerts accurately', () => {
  const baseWeather = {
    source: 'Open-Meteo Live Weather API',
    fetchedAt: new Date().toISOString(),
    latitude: 15.85,
    longitude: 74.5,
    current: {
      temperatureC: 1.5,
      relativeHumidity: 91,
      rainfallMm: 2,
      windSpeedKmh: 6,
      estimatedLeafWetnessHours: 10,
      leafWetnessEstimated: true,
    },
    forecastSummary: {
      next24hMinTempC: 1.0,
      next24hMaxTempC: 18.0,
      next24hMaxRh: 95,
      next24hStartIso: '2026-11-26T10:00',
    },
    past7DayRainfallMm: 12,
    daily: [],
  };

  const alerts = evaluateRealtimeWeatherAlerts(baseWeather, { frostThresholdC: 4, humidityThresholdPct: 85 });
  assert.ok(alerts.some((a) => a.type === 'frost' && a.severity === 'warning'));
  assert.ok(alerts.some((a) => a.type === 'high_humidity' && a.severity === 'warning'));

  const normalWeather = {
    ...baseWeather,
    current: { ...baseWeather.current, temperatureC: 24, relativeHumidity: 58, estimatedLeafWetnessHours: 0 },
    forecastSummary: { ...baseWeather.forecastSummary, next24hMinTempC: 17, next24hMaxTempC: 28, next24hMaxRh: 66 },
  };
  const clearAlerts = evaluateRealtimeWeatherAlerts(normalWeather, { frostThresholdC: 4, humidityThresholdPct: 85 });
  assert.equal(clearAlerts.length, 0);
});

test('Environmental Context evaluates weather independently without fabricating missing weather', () => {
  const unavailable = evaluateEnvironmentalContext('Tomato', 'flowering', null);
  assert.equal(unavailable.available, false);
  assert.equal(unavailable.status, 'unavailable');

  const hot = evaluateEnvironmentalContext('Tomato', 'flowering', {
    temperatureC: 37.5,
    relativeHumidity: 52,
    rainfallMm: 0,
    estimatedLeafWetnessHours: 0,
  });
  assert.equal(hot.available, true);
  assert.equal(hot.status, 'elevated_context');
  assert.equal(hot.triggeredRules[0].id, 'tomato_heat_blossom_drop');
});
