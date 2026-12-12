import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import sharp from 'sharp';
import { createBloomGuardServer } from '../server.ts';
import { runUnifiedDetectionPipeline } from '../src/server/detection/detectionResultService.ts';
import { preprocessImageBuffer } from '../src/server/detection/imagePreprocessingService.ts';
import {
  decodeAndVerifyImagePayload,
  validateDecodedImageBuffer,
} from '../src/server/detection/imageValidationService.ts';
import { assessLocalBotanicalPresence } from '../src/server/detection/plantSpeciesIdentificationService.ts';

async function buildTexturedLeafJpeg(width = 256, height = 256, opts?: { powderySpots?: boolean; darkLesions?: boolean }): Promise<Buffer> {
  const raw = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 3;
      const veinWave = Math.sin(x * 0.21 + y * 0.14) * 26 + Math.cos(y * 0.35 - x * 0.11) * 18;
      const midrib = Math.abs(x - y) < 6 ? -24 : 0;
      let r = Math.max(12, Math.min(240, Math.round(38 + veinWave * 0.4 + midrib)));
      let g = Math.max(32, Math.min(250, Math.round(136 + veinWave + midrib * 0.4)));
      let b = Math.max(12, Math.min(220, Math.round(44 + veinWave * 0.35)));

      if (opts?.powderySpots) {
        const dx = x - width * 0.48;
        const dy = y - height * 0.48;
        if (dx * dx + dy * dy < 42 * 42) {
          r = 228;
          g = 230;
          b = 224;
        }
      }
      if (opts?.darkLesions) {
        const dx = x - width * 0.45;
        const dy = y - height * 0.52;
        if (dx * dx + dy * dy < 48 * 48) {
          r = 42;
          g = 28;
          b = 18;
        }
      }

      raw[idx] = r;
      raw[idx + 1] = g;
      raw[idx + 2] = b;
    }
  }
  return sharp(raw, { raw: { width, height, channels: 3 } }).jpeg({ quality: 92 }).toBuffer();
}

async function buildTexturedFlowerJpeg(width = 256, height = 256): Promise<Buffer> {
  const raw = Buffer.alloc(width * height * 3);
  const cx = width / 2;
  const cy = height / 2;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 3;
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const angle = Math.atan2(dy, dx);
      const petalMod = Math.sin(angle * 8) * 14;
      if (dist < 18) {
        // Golden stamen center
        raw[idx] = 225;
        raw[idx + 1] = 175;
        raw[idx + 2] = 35;
      } else if (dist < 78 + petalMod) {
        // Rich pink/coral petals with organic shading
        const shade = Math.round(Math.sin(dist * 0.25) * 20);
        raw[idx] = Math.max(160, Math.min(250, 224 + shade));
        raw[idx + 1] = Math.max(60, Math.min(185, 118 + shade));
        raw[idx + 2] = Math.max(95, Math.min(210, 152 + shade));
      } else {
        // Leafy dark green background
        const leafTex = Math.round(Math.sin(x * 0.18 + y * 0.15) * 22);
        raw[idx] = Math.max(15, 34 + leafTex);
        raw[idx + 1] = Math.max(40, 108 + leafTex);
        raw[idx + 2] = Math.max(15, 36 + leafTex);
      }
    }
  }
  return sharp(raw, { raw: { width, height, channels: 3 } }).jpeg({ quality: 92 }).toBuffer();
}

async function buildSolidImage(width: number, height: number, rgb: { r: number; g: number; b: number }, format: 'jpeg' | 'png' | 'webp' = 'jpeg'): Promise<Buffer> {
  const pipeline = sharp({ create: { width, height, channels: 3, background: rgb } });
  if (format === 'png') return pipeline.png().toBuffer();
  if (format === 'webp') return pipeline.webp().toBuffer();
  return pipeline.jpeg({ quality: 90 }).toBuffer();
}

test('Detection Pipeline: strict format, size, magic-byte, blur, exposure & EXIF preprocessing checks', async () => {
  const leafJpg = await buildTexturedLeafJpeg(256, 256);
  const leafPng = await sharp(leafJpg).png().toBuffer();
  const leafWebp = await sharp(leafJpg).webp().toBuffer();

  // Valid JPG, PNG, WebP pass decode + validation
  for (const [mime, buf] of [
    ['image/jpeg', leafJpg],
    ['image/png', leafPng],
    ['image/webp', leafWebp],
  ] as const) {
    const decoded = decodeAndVerifyImagePayload({
      imageDataUrl: `data:${mime};base64,${buf.toString('base64')}`,
    });
    assert.equal(decoded.ok, true, `Expected ${mime} to pass magic-byte decode`);
    if (decoded.ok) {
      const val = await validateDecodedImageBuffer({ buffer: decoded.buffer, mimeType: decoded.mimeType });
      assert.equal(val.valid, true, `Expected textured ${mime} to pass clarity validation`);
      const pre = await preprocessImageBuffer(decoded.buffer);
      assert.ok(pre.visionBuffer.length > 0);
      assert.ok(pre.classifierBuffer.length > 0);
      assert.equal(pre.exifStripped, true);
    }
  }

  // Unsupported SVG & corrupt binary bytes fail cleanly
  const svgCheck = decodeAndVerifyImagePayload({
    imageDataUrl: `data:image/svg+xml;base64,${Buffer.from('<svg></svg>').toString('base64')}`,
  });
  assert.equal(svgCheck.ok, false);

  const corruptCheck = decodeAndVerifyImagePayload({
    imageDataUrl: `data:image/jpeg;base64,${Buffer.from('not-actually-a-jpeg').toString('base64')}`,
  });
  assert.equal(corruptCheck.ok, false);

  // Oversize >5MB rejected cleanly
  const oversizeB64 = Buffer.alloc(5 * 1024 * 1024 + 64, 0xff).toString('base64');
  const oversizeCheck = decodeAndVerifyImagePayload({
    imageDataUrl: `data:image/jpeg;base64,${oversizeB64}`,
  });
  assert.equal(oversizeCheck.ok, false);
  if (!oversizeCheck.ok) {
    assert.equal(oversizeCheck.status, 413);
  }

  // Tiny 24x24 icon rejected
  const tinyBuf = await buildSolidImage(24, 24, { r: 40, g: 130, b: 45 });
  const tinyVal = await validateDecodedImageBuffer({ buffer: tinyBuf, mimeType: 'image/jpeg' });
  assert.equal(tinyVal.valid, false);

  // Dark / blank / uniform blurry images flagged honestly as unable to assess
  const blackBuf = await buildSolidImage(240, 240, { r: 3, g: 3, b: 3 });
  const blackVal = await validateDecodedImageBuffer({ buffer: blackBuf, mimeType: 'image/jpeg' });
  assert.equal(blackVal.valid, false);
  assert.equal(blackVal.errorCode, 'IMAGE_TOO_DARK');

  const whiteBuf = await buildSolidImage(240, 240, { r: 252, g: 252, b: 252 });
  const whiteVal = await validateDecodedImageBuffer({ buffer: whiteBuf, mimeType: 'image/jpeg' });
  assert.equal(whiteVal.valid, false);
  assert.equal(whiteVal.errorCode, 'IMAGE_OVEREXPOSED');

  // Uniform flat green wall has low Laplacian blur variance and zero organic plant texture
  const flatGreenBuf = await buildSolidImage(240, 240, { r: 30, g: 175, b: 45 });
  const flatPre = await preprocessImageBuffer(flatGreenBuf);
  const flatBotanical = assessLocalBotanicalPresence(flatPre.metrics);
  assert.equal(flatBotanical.isLikelyBotanical, false);
  assert.equal(flatBotanical.isFlatNonBotanicalGreen, true);
});

test('Detection Pipeline: honest inconclusive fallback without cloud keys (never forces Tomato or invents Latin names)', async () => {
  const prevGemini = process.env.GEMINI_API_KEY;
  const prevGoogle = process.env.GOOGLE_API_KEY;
  const prevPlantNet = process.env.PLANTNET_API_KEY;
  const prevGemma = process.env.LOCAL_GEMMA_BASE_URL;
  delete process.env.GEMINI_API_KEY;
  delete process.env.GOOGLE_API_KEY;
  delete process.env.PLANTNET_API_KEY;
  delete process.env.LOCAL_GEMMA_BASE_URL;

  try {
    const leafBuf = await buildTexturedLeafJpeg(256, 256, { powderySpots: true });
    const flowerBuf = await buildTexturedFlowerJpeg(256, 256);

    const plantRes = await runUnifiedDetectionPipeline({
      imageBuffer: leafBuf,
      mimeType: 'image/jpeg',
      mode: 'identify_plant',
    });
    assert.equal(plantRes.validation.valid, true);
    assert.ok(plantRes.plantIdentification);
    assert.equal(plantRes.plantIdentification.isPlant, true);
    assert.equal(plantRes.plantIdentification.inconclusive, true);
    assert.equal(plantRes.plantIdentification.commonName, 'Species identification inconclusive');
    assert.equal(plantRes.plantIdentification.scientificName, null);
    assert.notEqual(plantRes.plantIdentification.commonName, 'Tomato');

    const flowerRes = await runUnifiedDetectionPipeline({
      imageBuffer: flowerBuf,
      mimeType: 'image/jpeg',
      mode: 'identify_flower',
    });
    assert.ok(flowerRes.flowerIdentification);
    assert.equal(flowerRes.flowerIdentification.isFloweringSubject, true);
    assert.equal(flowerRes.flowerIdentification.inconclusive, true);
    assert.equal(flowerRes.flowerIdentification.flowerName, 'Flower identification inconclusive');
    assert.equal(flowerRes.flowerIdentification.scientificName, null);

    // Blurry image in detect_disease mode returns "Unable to assess reliably"
    const blurryFlat = await buildSolidImage(256, 256, { r: 70, g: 130, b: 65 });
    const blurryDiseaseRes = await runUnifiedDetectionPipeline({
      imageBuffer: blurryFlat,
      mimeType: 'image/jpeg',
      mode: 'detect_disease',
    });
    assert.equal(blurryDiseaseRes.validation.valid, false);
    assert.ok(blurryDiseaseRes.diseaseAssessment);
    assert.equal(blurryDiseaseRes.diseaseAssessment.status, 'unable_to_assess');
    assert.equal(blurryDiseaseRes.diseaseAssessment.suspectedCondition, 'Unable to assess reliably');
  } finally {
    if (prevGemini !== undefined) process.env.GEMINI_API_KEY = prevGemini;
    if (prevGoogle !== undefined) process.env.GOOGLE_API_KEY = prevGoogle;
    if (prevPlantNet !== undefined) process.env.PLANTNET_API_KEY = prevPlantNet;
    if (prevGemma !== undefined) process.env.LOCAL_GEMMA_BASE_URL = prevGemma;
  }
});

test('Detection Pipeline HTTP API (/api/v1/detect): open-world Lotus ID, flower types, cautious disease report & persistence', async () => {
  const prevGemini = process.env.GEMINI_API_KEY;
  const prevGoogle = process.env.GOOGLE_API_KEY;
  const prevPlantNet = process.env.PLANTNET_API_KEY;
  const prevGemma = process.env.LOCAL_GEMMA_BASE_URL;
  const prevGemmaModel = process.env.LOCAL_GEMMA_MODEL;
  const origFetch = globalThis.fetch;

  delete process.env.GEMINI_API_KEY;
  delete process.env.GOOGLE_API_KEY;

  // Start mock Gemma 4 vision server on localhost (tested across species, flower, and disease prompts)
  const mockGemmaServer = http.createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const ch of req) chunks.push(ch);
    const bodyStr = Buffer.concat(chunks).toString('utf8');
    let promptText = '';
    try {
      const parsed = JSON.parse(bodyStr);
      const msgs = Array.isArray(parsed?.messages) ? parsed.messages : [];
      promptText = msgs
        .map((m: any) =>
          typeof m.content === 'string'
            ? m.content
            : Array.isArray(m.content)
              ? m.content.map((p: any) => p?.text || '').join(' ')
              : ''
        )
        .join(' ')
        .toLowerCase();
    } catch {
      promptText = '';
    }

    let jsonPayload: Record<string, any>;
    if (
      promptText.includes('botanical taxonomist') ||
      promptText.includes('botanical crop identification classifier') ||
      promptText.includes('identifycrop')
    ) {
      jsonPayload = {
        isPlant: true,
        inconclusive: false,
        commonName: 'Lotus',
        suggestedCrop: 'Lotus',
        scientificName: 'Nelumbo nucifera',
        botanicalName: 'Nelumbo nucifera',
        plantFamily: 'Nelumbonaceae',
        family: 'Nelumbonaceae',
        genus: 'Nelumbo',
        plantCategory: 'Aquatic & Ornamental Flower',
        plantPart: 'open_blossom',
        suggestedGrowthStage: 'flowering',
        confidence: 0.89,
        visualTraitsObserved: ['Layered pink petals around central seed receptacle'],
        identificationExplanation: 'Broad pink lotus petals radiating around a central flat-topped golden receptacle confirm Nelumbo nucifera.',
        visualCue: 'Broad pink lotus petals radiating around a central flat-topped golden receptacle.',
        alternatives: [{ commonName: 'Water Lily', scientificName: 'Nymphaea alba', family: 'Nymphaeaceae', confidence: 0.34 }],
      };
    } else if (promptText.includes('botanical flower classifier')) {
      jsonPayload = {
        isPlant: true,
        subjectClassification: 'individual_flower',
        isFloweringSubject: true,
        flowerName: 'Lotus',
        broadFlowerCategory: 'Aquatic / Sacred Ornamental Blossom',
        scientificName: 'Nelumbo nucifera',
        family: 'Nelumbonaceae',
        confidence: 0.88,
        inconclusive: false,
        visibleCharacteristics: ['Single open pink bloom', 'Central raised receptacle with yellow stamens'],
        alternativeMatches: [{ flowerName: 'Water Lily', scientificName: 'Nymphaea alba', confidence: 0.31 }],
        explanation: 'Distinct individual open blossom with layered pink petals and raised central receptacle.',
      };
    } else {
      jsonPayload = {
        stage1QualityOk: true,
        stage1QualityScore: 0.91,
        stage1QualityIssues: [],
        stage2PlantPart: 'leaf',
        stage3VisualCondition: 'suspected_fungal',
        detectedProblemName: 'Suspected Powdery Mildew',
        problemCategory: 'fungal_disease',
        severityLevel: 'moderate',
        affectedAreaEstimate: '18% upper surface',
        calibratedConfidence: 0.82,
        visualSymptomsSeen: 'White superficial powdery patches across green leaf blade.',
        symptomsDetected: ['White powdery coating on upper leaf surface', 'Mild chlorotic halo around patches'],
        possibleCauses: ['Erysiphales fungal sporulation in humid stagnant air'],
        furtherInspectionRequired: true,
        immediateAction: 'Prune heavily coated leaves cleanly into a sealed bag and avoid overhead misting.',
        organicOption: 'Increase plant spacing and airflow; inspect adjacent lower leaves.',
        preventionSuggestions: ['Water at soil level early in the morning', 'Inspect leaf undersides every 48 hours'],
        plainExplanationEn: 'Suspected Powdery Mildew signs detected on leaf surface; inspect nearby stems before treating.',
        boundingRegion: { ymin: 220, xmin: 240, ymax: 690, xmax: 720, label: 'Powdery patch zone' },
      };
    }

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        choices: [{ message: { content: JSON.stringify(jsonPayload) } }],
      })
    );
  });

  await new Promise<void>((resolve) => mockGemmaServer.listen(0, '127.0.0.1', resolve));
  const gemmaPort = (mockGemmaServer.address() as { port: number }).port;
  process.env.LOCAL_GEMMA_BASE_URL = `http://127.0.0.1:${gemmaPort}/v1`;
  process.env.LOCAL_GEMMA_MODEL = 'google/gemma-4-E4B-it';
  process.env.PLANTNET_API_KEY = 'mock_plantnet_key_for_test';

  // Intercept only my-api.plantnet.org while letting local Express & Gemma HTTP calls pass natively
  globalThis.fetch = (async (input: any, init?: any) => {
    const urlStr = typeof input === 'string' ? input : input?.url || '';
    if (urlStr.includes('my-api.plantnet.org')) {
      return new Response(
        JSON.stringify({
          version: '2026-test',
          bestMatch: 'Nelumbo nucifera',
          remainingIdentificationRequests: 499,
          predictedOrgans: [{ organ: 'flower', score: 0.93 }],
          results: [
            {
              score: 0.91,
              species: {
                scientificNameWithoutAuthor: 'Nelumbo nucifera',
                scientificName: 'Nelumbo nucifera Gaertn.',
                genus: { scientificNameWithoutAuthor: 'Nelumbo' },
                family: { scientificNameWithoutAuthor: 'Nelumbonaceae' },
                commonNames: ['Lotus', 'Sacred Lotus'],
              },
            },
            {
              score: 0.28,
              species: {
                scientificNameWithoutAuthor: 'Nymphaea alba',
                scientificName: 'Nymphaea alba L.',
                genus: { scientificNameWithoutAuthor: 'Nymphaea' },
                family: { scientificNameWithoutAuthor: 'Nymphaeaceae' },
                commonNames: ['Water Lily'],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return origFetch(input, init);
  }) as typeof fetch;

  const { server } = await createBloomGuardServer({ skipVite: true });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const apiPort = (server.address() as { port: number }).port;
  const baseUrl = `http://127.0.0.1:${apiPort}`;
  const clientHeaders = {
    'Content-Type': 'application/json',
    'X-BloomGuard-Client': `detect_test_${Date.now()}`,
  };

  try {
    const flowerBuf = await buildTexturedFlowerJpeg(256, 256);
    const flowerDataUrl = `data:image/jpeg;base64,${flowerBuf.toString('base64')}`;

    // 1. Mode: identify_plant -> identifies open-world Lotus (Nelumbo nucifera, Nelumbonaceae)
    const plantHttp = await origFetch(`${baseUrl}/api/v1/detect`, {
      method: 'POST',
      headers: clientHeaders,
      body: JSON.stringify({
        mode: 'identify_plant',
        imageDataUrl: flowerDataUrl,
      }),
    });
    assert.equal(plantHttp.status, 200);
    const plantPayload: any = await plantHttp.json();
    assert.equal(plantPayload.detection.mode, 'identify_plant');
    assert.equal(plantPayload.detection.plantIdentification.commonName, 'Lotus');
    assert.equal(plantPayload.detection.plantIdentification.scientificName, 'Nelumbo nucifera');
    assert.equal(plantPayload.detection.plantIdentification.plantFamily, 'Nelumbonaceae');
    assert.ok(plantPayload.detection.plantIdentification.confidence > 0.7);
    assert.equal(plantPayload.detection.flowerIdentification, null);
    assert.equal(plantPayload.detection.diseaseAssessment, null);

    // 2. Mode: identify_flower -> classifies individual_flower + Lotus
    const flowerHttp = await origFetch(`${baseUrl}/api/v1/detect`, {
      method: 'POST',
      headers: clientHeaders,
      body: JSON.stringify({
        mode: 'identify_flower',
        imageDataUrl: flowerDataUrl,
      }),
    });
    assert.equal(flowerHttp.status, 200);
    const flowerPayload: any = await flowerHttp.json();
    assert.equal(flowerPayload.detection.mode, 'identify_flower');
    assert.equal(flowerPayload.detection.flowerIdentification.subjectClassification, 'individual_flower');
    assert.equal(flowerPayload.detection.flowerIdentification.flowerName, 'Lotus');
    assert.equal(flowerPayload.detection.flowerIdentification.inconclusive, false);

    // 3. Mode: detect_disease on diseased leaf -> cautious Suspected phrasing + furtherInspectionRequired
    const leafDiseaseBuf = await buildTexturedLeafJpeg(256, 256, { powderySpots: true });
    const leafDiseaseUrl = `data:image/jpeg;base64,${leafDiseaseBuf.toString('base64')}`;
    const diseaseHttp = await origFetch(`${baseUrl}/api/v1/detect`, {
      method: 'POST',
      headers: clientHeaders,
      body: JSON.stringify({
        mode: 'detect_disease',
        crop: 'Tomato',
        plantPart: 'leaf',
        imageDataUrl: leafDiseaseUrl,
      }),
    });
    assert.equal(diseaseHttp.status, 200);
    const diseasePayload: any = await diseaseHttp.json();
    const da = diseasePayload.detection.diseaseAssessment;
    assert.equal(da.unableToAssess, false);
    assert.match(da.suspectedCondition, /^Suspected|Possible/);
    assert.equal(da.furtherInspectionRequired, true);
    assert.ok(da.symptomsDetected.length > 0);
    assert.ok(diseasePayload.detection.recommendedActions.preventionSuggestions.length > 0);

    // 4. Mode: complete_analysis + saveObservation: true -> saves to observations store with full detectionReport
    const completeHttp = await origFetch(`${baseUrl}/api/v1/detect`, {
      method: 'POST',
      headers: clientHeaders,
      body: JSON.stringify({
        mode: 'complete_analysis',
        saveObservation: true,
        imageDataUrl: flowerDataUrl,
      }),
    });
    assert.equal(completeHttp.status, 200);
    const completePayload: any = await completeHttp.json();
    assert.ok(completePayload.observation?.id);
    assert.ok(completePayload.detection.processingSteps.length >= 4);
    assert.ok(completePayload.observation.fusionBreakdown?.detectionReport);

    // Verify observation shows up in user's history
    const listHttp = await origFetch(`${baseUrl}/api/v1/observations`, {
      headers: { 'X-BloomGuard-Client': clientHeaders['X-BloomGuard-Client'] },
    });
    assert.equal(listHttp.status, 200);
    const listPayload: any = await listHttp.json();
    assert.ok(listPayload.observations.some((o: any) => o.id === completePayload.observation.id));
  } finally {
    globalThis.fetch = origFetch;
    if (prevGemini === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevGemini;
    if (prevGoogle === undefined) delete process.env.GOOGLE_API_KEY;
    else process.env.GOOGLE_API_KEY = prevGoogle;
    if (prevPlantNet === undefined) delete process.env.PLANTNET_API_KEY;
    else process.env.PLANTNET_API_KEY = prevPlantNet;
    if (prevGemma === undefined) delete process.env.LOCAL_GEMMA_BASE_URL;
    else process.env.LOCAL_GEMMA_BASE_URL = prevGemma;
    if (prevGemmaModel === undefined) delete process.env.LOCAL_GEMMA_MODEL;
    else process.env.LOCAL_GEMMA_MODEL = prevGemmaModel;
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await new Promise<void>((resolve) => mockGemmaServer.close(() => resolve()));
  }
});

test('SSC-STUDIO ConvNeXt-Small (convnext-small-filtered-v0.1): 117-class label parsing, foliar REST inference & flower exclusion', async () => {
  const { parseSscPddLabel, getSscPddModelStatus } = await import('../src/server/sscPlantsDiseaseService.ts');
  const { createBloomGuardServer } = await import('../server.ts');

  // Verify 117-class catalog & parser accuracy
  const modelStatus = getSscPddModelStatus();
  assert.equal(modelStatus.numClasses, 117);
  assert.equal(modelStatus.labelsLoaded, true);
  assert.equal(modelStatus.architecture, 'convnext_small');

  const lateBlight = parseSscPddLabel('Tomato___Late_blight', 30);
  assert.equal(lateBlight.host, 'Tomato');
  assert.equal(lateBlight.visualCondition, 'suspected_fungal');
  assert.match(lateBlight.cautiousLabel, /^Suspected Tomato Late Blight/);

  const sigatoka = parseSscPddLabel('banana_banana_black_streak_banana_black_sigatoka_()', 47);
  assert.equal(sigatoka.host, 'Banana');
  assert.match(sigatoka.cautiousLabel, /^Suspected Banana/);

  const spiderMite = parseSscPddLabel('Tomato___Spider_mites Two-spotted_spider_mite', 33);
  assert.equal(spiderMite.visualCondition, 'insect_damage');
  assert.equal(spiderMite.status, 'pest_damage');

  const hostOnly = parseSscPddLabel('basil', 53);
  assert.equal(hostOnly.isHostOnly, true);
  assert.equal(hostOnly.status, 'unable_to_assess');

  // Spin up mock ConvNeXt-Small REST server
  let sscCallCount = 0;
  let forceFlatAmbiguous = false;
  const mockSscServer = http.createServer(async (req, res) => {
    for await (const _chunk of req) {
      // drain
    }
    sscCallCount += 1;
    const topk = forceFlatAmbiguous
      ? [
          { class_id: 29, label: 'Tomato___Early_blight', score: 0.22 },
          { class_id: 30, label: 'Tomato___Late_blight', score: 0.21 },
          { class_id: 32, label: 'Tomato___Septoria_leaf_spot', score: 0.2 },
          { class_id: 34, label: 'Tomato___Target_Spot', score: 0.19 },
        ]
      : [
          { class_id: 30, label: 'Tomato___Late_blight', score: 0.88 },
          { class_id: 29, label: 'Tomato___Early_blight', score: 0.08 },
          { class_id: 32, label: 'Tomato___Septoria_leaf_spot', score: 0.03 },
        ];
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ top_prediction: topk[0], topk }));
  });
  await new Promise<void>((resolve) => mockSscServer.listen(0, '127.0.0.1', resolve));
  const sscPort = (mockSscServer.address() as { port: number }).port;

  const prevSscUrl = process.env.PLANT_DISEASE_MODEL_API_URL;
  const prevGemini = process.env.GEMINI_API_KEY;
  const prevGemma = process.env.LOCAL_GEMMA_BASE_URL;
  const prevPlantNet = process.env.PLANTNET_API_KEY;
  delete process.env.GEMINI_API_KEY;
  delete process.env.LOCAL_GEMMA_BASE_URL;
  delete process.env.PLANTNET_API_KEY;
  process.env.PLANT_DISEASE_MODEL_API_URL = `http://127.0.0.1:${sscPort}`;

  const { server } = await createBloomGuardServer({ skipVite: true });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const apiPort = (server.address() as { port: number }).port;
  const baseUrl = `http://127.0.0.1:${apiPort}`;
  const headers = {
    'Content-Type': 'application/json',
    'X-BloomGuard-Client': `ssc_pdd_test_${Date.now()}`,
  };

  try {
    // Model health metadata endpoint
    const infoRes = await fetch(`${baseUrl}/api/v1/models/ssc-plant-disease`, { headers });
    assert.equal(infoRes.status, 200);
    const infoJson: any = await infoRes.json();
    assert.equal(infoJson.configured, true);
    assert.equal(infoJson.numClasses, 117);

    // 1. Confident Tomato leaf diagnosis via ConvNeXt-Small (Path 2.5)
    const leafBuf = await buildTexturedLeafJpeg(256, 256, { powderySpots: true });
    const leafDataUrl = `data:image/jpeg;base64,${leafBuf.toString('base64')}`;
    const leafRes = await fetch(`${baseUrl}/api/v1/detect`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        mode: 'detect_disease',
        crop: 'Tomato',
        plantPart: 'leaf',
        imageDataUrl: leafDataUrl,
      }),
    });
    assert.equal(leafRes.status, 200);
    const leafJson: any = await leafRes.json();
    const da = leafJson.detection.diseaseAssessment;
    assert.match(da.modelUsed, /convnext_small/);
    assert.equal(da.suspectedCondition, 'Suspected Tomato Late Blight');
    assert.equal(da.furtherInspectionRequired, true);
    assert.equal(da.differentialDiagnoses.length, 3);
    assert.ok(sscCallCount >= 1);

    // 2. Flower blossom capture MUST suppress foliar ConvNeXt-Small classifier
    const callsBeforeFlower = sscCallCount;
    const flowerBuf = await buildTexturedFlowerJpeg(256, 256);
    const flowerRes = await fetch(`${baseUrl}/api/v1/detect`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        mode: 'detect_disease',
        crop: 'Lotus',
        plantPart: 'open_blossom',
        imageDataUrl: `data:image/jpeg;base64,${flowerBuf.toString('base64')}`,
      }),
    });
    assert.equal(flowerRes.status, 200);
    const flowerJson: any = await flowerRes.json();
    assert.equal(sscCallCount, callsBeforeFlower);
    assert.doesNotMatch(flowerJson.detection.diseaseAssessment.modelUsed, /convnext_small/);

    // 3. Flat high-entropy ConvNeXt output is rejected and falls back cleanly without false confidence
    forceFlatAmbiguous = true;
    const flatRes = await fetch(`${baseUrl}/api/v1/detect`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        mode: 'detect_disease',
        crop: 'Tomato',
        plantPart: 'leaf',
        imageDataUrl: leafDataUrl,
      }),
    });
    assert.equal(flatRes.status, 200);
    const flatJson: any = await flatRes.json();
    assert.doesNotMatch(flatJson.detection.diseaseAssessment.modelUsed, /convnext_small/);
  } finally {
    if (prevSscUrl === undefined) delete process.env.PLANT_DISEASE_MODEL_API_URL;
    else process.env.PLANT_DISEASE_MODEL_API_URL = prevSscUrl;
    if (prevGemini !== undefined) process.env.GEMINI_API_KEY = prevGemini;
    if (prevGemma !== undefined) process.env.LOCAL_GEMMA_BASE_URL = prevGemma;
    if (prevPlantNet !== undefined) process.env.PLANTNET_API_KEY = prevPlantNet;
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await new Promise<void>((resolve) => mockSscServer.close(() => resolve()));
  }
});

test('White/pale textured blossom & all /api/detect route aliases succeed without false non-plant rejection or 404', async () => {
  const { assessLocalBotanicalPresence } = await import('../src/server/detection/plantSpeciesIdentificationService.ts');
  const { createBloomGuardServer } = await import('../server.ts');

  // Pale textured jasmine-like flower metrics should pass botanical presence gate (not falsely flagged non-plant)
  const paleFlowerPresence = assessLocalBotanicalPresence({
    greenFoliagePct: 0.02,
    diseasedFoliagePct: 0.01,
    floralPetalPct: 0.02,
    palePetalPct: 0.28,
    centerBotanicalPct: 0.3,
    blueSkyWaterPct: 0.05,
    grayNeutralPct: 0.12,
    skinWoodPct: 0.04,
    edgeDensity: 0.08,
    organicTextureRatio: 0.65,
    axisAlignedRatio: 0.1,
    meanSaturation: 0.14,
    meanBrightness: 0.68,
    blurVariance: 85,
    colorClusterCount: 24,
  });
  assert.equal(paleFlowerPresence.isLikelyBotanical, true);

  const { server } = await createBloomGuardServer({ skipVite: true });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as { port: number }).port;
  const baseUrl = `http://127.0.0.1:${port}`;
  const headers = {
    'Content-Type': 'application/json',
    'X-BloomGuard-Client': `route_alias_test_${Date.now()}`,
  };
  const leafBuf = await buildTexturedLeafJpeg(256, 256, { powderySpots: false });
  const dataUrl = `data:image/jpeg;base64,${leafBuf.toString('base64')}`;

  try {
    for (const route of ['/api/v1/detect', '/api/detect', '/api/v1/scan/detect', '/api/scan/detect']) {
      const r = await fetch(`${baseUrl}${route}`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ mode: 'complete_analysis', imageDataUrl: dataUrl }),
      });
      assert.equal(r.status, 200, `${route} should return 200`);
      const body: any = await r.json();
      assert.equal(body.detection.validation.valid, true);
      assert.ok(body.detection.processingSteps.length >= 4);
    }
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('Keyless Live Speech-to-Speech Translation works over /ws/live-translate and /api/v1/translate-speech without GEMINI_API_KEY', async () => {
  const prevGemini = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;

  const { WebSocket } = await import('ws');
  const { server } = await createBloomGuardServer({ skipVite: true });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as { port: number }).port;
  const clientId = `speech_trans_test_${Date.now()}`;

  try {
    // 1. Verify /ws/live-translate enters speech_bridge mode and translates without GEMINI_API_KEY_NOT_CONFIGURED error
    const wsEvents: any[] = await new Promise((resolve, reject) => {
      const events: any[] = [];
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/live-translate?clientId=${clientId}&sourceLang=en&targetLang=kn`);
      const timer = setTimeout(() => {
        ws.close();
        resolve(events);
      }, 6000);
      ws.on('message', (raw) => {
        const msg = JSON.parse(raw.toString());
        events.push(msg);
        if (msg.type === 'ready') {
          ws.send(JSON.stringify({ type: 'translate_text', text: 'Leaves have spots', sourceLang: 'en' }));
        } else if (msg.type === 'turnComplete') {
          clearTimeout(timer);
          ws.close();
          resolve(events);
        }
      });
      ws.on('error', reject);
    });

    assert.equal(wsEvents.some((e) => e.type === 'error'), false, 'Should not emit GEMINI_API_KEY error');
    const readyEv = wsEvents.find((e) => e.type === 'ready');
    assert.equal(readyEv?.mode, 'speech_bridge');
    assert.ok(wsEvents.some((e) => e.type === 'outputTranscript' && String(e.text).trim().length > 0));
    assert.ok(
      wsEvents.some((e) => e.type === 'ttsAudio' || e.type === 'speakFallback'),
      'Expected synthesized TTS audio or browser speakFallback frame'
    );

    // 2. Verify HTTP /api/v1/translate-speech returns translated output without GEMINI_API_KEY
    const httpRes = await fetch(`http://127.0.0.1:${port}/api/v1/translate-speech`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-BloomGuard-Client': clientId,
      },
      body: JSON.stringify({ text: 'Leaves have spots', sourceLang: 'en', targetLang: 'hi' }),
    });
    assert.equal(httpRes.status, 200);
    const httpJson: any = await httpRes.json();
    assert.equal(httpJson.inputTranscript, 'Leaves have spots');
    assert.ok(String(httpJson.outputTranscript || '').trim().length > 0);
  } finally {
    if (prevGemini !== undefined) process.env.GEMINI_API_KEY = prevGemini;
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('Input Gate, Phenology Stage Labels, Flower Drop Risk & Targeted Nutrient Guidance work cleanly without dosages', async () => {
  const { buildTargetedNutrientGuidance, formatPhenologyStageLabel } = await import('../src/shared/ipmEngine.ts');
  const { runUnifiedDetectionPipeline } = await import('../src/server/detection/detectionResultService.ts');

  assert.equal(formatPhenologyStageLabel('bud_initiation'), 'Budding');
  assert.equal(formatPhenologyStageLabel('flowering'), 'Peak Flowering');
  assert.equal(formatPhenologyStageLabel('fruit_set'), 'Pollination / Fruit Set');
  assert.equal(formatPhenologyStageLabel('maturity'), 'Fruiting');

  const dropGuidance = buildTargetedNutrientGuidance({
    crop: 'Tomato',
    growthStage: 'flowering',
    visualCondition: 'abiotic_stress',
    detectedProblemName: 'Flower Drop Risk under heat stress',
    imageQualityOk: true,
    plantPart: 'open_blossom',
    heatDrynessStress: true,
  });
  assert.equal(dropGuidance.targetIssueType, 'flower_drop_micronutrient');
  assert.ok(dropGuidance.primaryNutrients.some((n) => /boron/i.test(n)));
  assert.ok(dropGuidance.primaryNutrients.some((n) => /calcium/i.test(n)));
  assert.match(dropGuidance.avoidExcessNote, /nitrogen/i);
  assert.doesNotMatch(JSON.stringify(dropGuidance), /mancozeb|carbendazim|azoxystrobin|ml\/l|g\/l|dosage:/i);

  const solidJpeg = await sharp({
    create: { width: 256, height: 256, channels: 3, background: { r: 20, g: 20, b: 20 } },
  })
    .jpeg({ quality: 80 })
    .toBuffer();

  const blurryRes = await runUnifiedDetectionPipeline({
    imageBuffer: solidJpeg,
    mimeType: 'image/jpeg',
    mode: 'complete_analysis',
    cropHint: 'Tomato',
    growthStageHint: 'flowering',
  });
  assert.equal(blurryRes.validation.valid, false);
  assert.equal(blurryRes.inputGate?.qualityPassed, false);
  assert.equal(blurryRes.inputGate?.routeSuggestion, 'retake_photo');
  assert.equal(blurryRes.healthObservations.flowerDropRiskLevel, 'none');
  assert.equal(blurryRes.recommendedActions.nutrientFertilizerGuidance?.targetIssueType, 'hold_pending_retake');

  const leafBuf = await buildTexturedLeafJpeg(256, 256, { powderySpots: false });
  const leafRes = await runUnifiedDetectionPipeline({
    imageBuffer: leafBuf,
    mimeType: 'image/jpeg',
    mode: 'complete_analysis',
    cropHint: 'Chilli',
    growthStageHint: 'flowering',
    organHint: 'leaf',
  });
  assert.equal(leafRes.validation.valid, true);
  assert.ok(leafRes.inputGate);
  assert.equal(leafRes.healthObservations.phenologyStageLabel, 'Peak Flowering');
  assert.ok(leafRes.recommendedActions.nutrientFertilizerGuidance);
});

test('Strict non-plant gate sets isValidPlant=false, clears diagnosis/pesticide outputs, and skips saving observations', async () => {
  const { runUnifiedDetectionPipeline } = await import('../src/server/detection/detectionResultService.ts');
  const { createBloomGuardServer } = await import('../server.ts');

  // Build a non-plant high-contrast gray geometric screen/surface image (passes sharpness/brightness, zero botanical hue)
  const w = 256;
  const h = 256;
  const raw = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 3;
      const isGrid = x % 32 < 2 || y % 32 < 2;
      const v = isGrid ? 70 : 185;
      raw[idx] = v;
      raw[idx + 1] = v;
      raw[idx + 2] = v;
    }
  }
  const nonPlantBuf = await sharp(raw, { raw: { width: w, height: h, channels: 3 } })
    .jpeg({ quality: 90 })
    .toBuffer();

  const nonPlantRes = await runUnifiedDetectionPipeline({
    imageBuffer: nonPlantBuf,
    mimeType: 'image/jpeg',
    mode: 'complete_analysis',
    cropHint: 'auto',
    growthStageHint: 'auto',
  });

  assert.equal(nonPlantRes.isValidPlant, false);
  assert.equal(nonPlantRes.structuredScan?.isValidPlant, false);
  assert.ok(
    nonPlantRes.structuredScan?.subjectType === 'non_plant' ||
      nonPlantRes.structuredScan?.subjectType === 'unreadable'
  );
  assert.equal(nonPlantRes.displayNameWithBotanical || '', '');
  assert.deepEqual(nonPlantRes.pesticideLinks || [], []);
  assert.equal(nonPlantRes.structuredScan?.riskScore, null);
  assert.equal(nonPlantRes.structuredScan?.healthStatus, 'unknown');
  assert.equal(nonPlantRes.structuredScan?.plantDoctorExplanation?.visibleSymptoms, '');
  assert.deepEqual(nonPlantRes.structuredScan?.differentialDiagnoses || [], []);
  assert.deepEqual(nonPlantRes.structuredScan?.treatmentPlan?.immediateActions || [], []);
  assert.deepEqual(nonPlantRes.structuredScan?.treatmentPlan?.organicRemedies || [], []);
  assert.deepEqual(nonPlantRes.structuredScan?.treatmentPlan?.targetedChemicalInputs || [], []);
  assert.equal(nonPlantRes.structuredScan?.recoveryTimeline?.expectedRecoveryDays, '');
  assert.equal(nonPlantRes.structuredScan?.fertilizerAdvice.summary, '');
  assert.deepEqual(nonPlantRes.structuredScan?.pestAndDiseaseGuidance.identifiedIssues, []);

  // Verify HTTP /api/v1/detect with saveObservation=true does NOT save non-plant attempts
  const { server } = await createBloomGuardServer({ skipVite: true });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as { port: number }).port;
  const clientId = `nonplant-test-${Date.now()}`;
  const prevGemini = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;

  try {
    const beforeObsRes = await fetch(`http://127.0.0.1:${port}/api/v1/observations`, {
      headers: { 'X-BloomGuard-Client': clientId },
    });
    const beforeObsJson: any = await beforeObsRes.json();
    const initialCount = Array.isArray(beforeObsJson.observations) ? beforeObsJson.observations.length : 0;

    const detectRes = await fetch(`http://127.0.0.1:${port}/api/v1/detect`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-BloomGuard-Client': clientId,
      },
      body: JSON.stringify({
        imageDataUrl: `data:image/jpeg;base64,${nonPlantBuf.toString('base64')}`,
        mode: 'complete_analysis',
        crop: 'auto',
        growthStage: 'auto',
        saveObservation: true,
      }),
    });
    assert.equal(detectRes.status, 200);
    const detectJson: any = await detectRes.json();
    assert.equal(detectJson.isValidPlant, false);
    assert.equal(detectJson.displayNameWithBotanical, null);
    assert.deepEqual(detectJson.pesticideLinks, []);
    assert.equal(detectJson.observation ?? null, null);
    assert.equal(detectJson.detection?.isValidPlant, false);
    assert.equal(detectJson.structuredScan?.isValidPlant, false);

    const afterObsRes = await fetch(`http://127.0.0.1:${port}/api/v1/observations`, {
      headers: { 'X-BloomGuard-Client': clientId },
    });
    const afterObsJson: any = await afterObsRes.json();
    const finalCount = Array.isArray(afterObsJson.observations) ? afterObsJson.observations.length : 0;
    assert.equal(finalCount, initialCount);

    // Real leaf scan still yields valid plant output
    const leafBuf = await buildTexturedLeafJpeg(256, 256, { powderySpots: false });
    const validRes = await runUnifiedDetectionPipeline({
      imageBuffer: leafBuf,
      mimeType: 'image/jpeg',
      mode: 'complete_analysis',
      cropHint: 'Tomato',
      growthStageHint: 'flowering',
    });
    assert.equal(validRes.isValidPlant, true);
    assert.equal(validRes.structuredScan?.isValidPlant, true);
    assert.ok(
      validRes.structuredScan?.healthStatus === 'healthy' ||
        validRes.structuredScan?.healthStatus === 'needs_care' ||
        validRes.structuredScan?.healthStatus === 'critical'
    );
    assert.ok(Boolean(validRes.structuredScan?.plantDoctorExplanation?.visibleSymptoms));
    assert.ok(Boolean(validRes.structuredScan?.plantDoctorExplanation?.rootCausePlain));
    assert.ok(Boolean(validRes.structuredScan?.treatmentPlan?.careAdjustments?.watering));
    assert.ok(Boolean(validRes.structuredScan?.recoveryTimeline?.beforeAfterScanGuidance));
    assert.doesNotMatch(
      JSON.stringify(validRes.structuredScan || {}),
      /mancozeb|carbendazim|azoxystrobin|ml\/l|g\/l|dosage:/i
    );
  } finally {
    if (prevGemini !== undefined) process.env.GEMINI_API_KEY = prevGemini;
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('Voice transcription and quick-assist endpoints enforce Google-only analysis without third-party fallbacks', async () => {
  const { createBloomGuardServer } = await import('../server.ts');
  const prevGemini = process.env.GEMINI_API_KEY;
  const prevGoogle = process.env.GOOGLE_API_KEY;
  const prevGroq = process.env.GROQ_API_KEY;
  delete process.env.GEMINI_API_KEY;
  delete process.env.GOOGLE_API_KEY;
  process.env.GROQ_API_KEY = 'fake_groq_key_should_never_be_used';

  const { server } = await createBloomGuardServer({ skipVite: true });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as { port: number }).port;
  const headers = {
    'Content-Type': 'application/json',
    'X-BloomGuard-Client': `google_voice_only_${Date.now()}`,
  };

  try {
    const sampleAudioB64 = Buffer.from('mock-audio-bytes').toString('base64');
    const transcribeRes = await fetch(`http://127.0.0.1:${port}/api/v1/audio/transcribe`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ audioBase64: sampleAudioB64, mimeType: 'audio/webm;codecs=opus', languageHint: 'en' }),
    });
    assert.equal(transcribeRes.status, 503);
    const transcribeJson: any = await transcribeRes.json();
    assert.equal(transcribeJson.code, 'GEMINI_API_KEY_NOT_CONFIGURED');

    const assistRes = await fetch(`http://127.0.0.1:${port}/api/v1/ai/quick-assist`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ prompt: 'Tomato flower drop check', language: 'en' }),
    });
    assert.equal(assistRes.status, 503);
    const assistJson: any = await assistRes.json();
    assert.equal(assistJson.code, 'GEMINI_API_KEY_NOT_CONFIGURED');
  } finally {
    if (prevGemini !== undefined) process.env.GEMINI_API_KEY = prevGemini;
    if (prevGoogle !== undefined) process.env.GOOGLE_API_KEY = prevGoogle;
    if (prevGroq === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = prevGroq;
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});



