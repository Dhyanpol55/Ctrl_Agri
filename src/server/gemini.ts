import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

export const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

export function formatGeminiError(err: unknown): { status: number; message: string; code: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();
  if (lower.includes('resource_exhausted') || lower.includes('429') || lower.includes('quota')) {
    return {
      status: 429,
      code: 'QUOTA_OR_PAID_KEY_REQUIRED',
      message:
        'Gemini API quota or billing tier limit reached for this model. Select a billing-enabled API key in Settings > Secrets, or switch to the Standard (gemini-4-hydrogen) analysis mode.',
    };
  }
  if (lower.includes('permission_denied') || lower.includes('403') || lower.includes('api_key_invalid')) {
    return {
      status: 403,
      code: 'API_KEY_PERMISSION_DENIED',
      message:
        'Gemini API rejected the configured key for this model. Check GEMINI_API_KEY in Settings > Secrets or use Standard mode (gemini-4-hydrogen).',
    };
  }
  if (lower.includes('not_found') || lower.includes('404')) {
    return {
      status: 502,
      code: 'MODEL_NOT_FOUND',
      message: `Requested Gemini model was unavailable: ${raw}`,
    };
  }
  return {
    status: 500,
    code: 'GEMINI_UPSTREAM_ERROR',
    message: raw || 'Upstream Gemini inference error.',
  };
}

export async function analyzeFlowerMultiStage(params: {
  imageBase64: string;
  mimeType: string;
  crop: string;
  supportLevel?: string;
  growthStage: string;
  notes?: string;
  weatherSummary?: string;
  previousObservationSummary?: string;
  useHighAccuracyModel?: boolean;
  language?: string;
}) {
  const model = params.useHighAccuracyModel ? 'gemini-4-neon' : 'gemini-4-hydrogen';
  const targetLangName = LANGUAGE_NAMES[params.language || 'en'] || 'plain English';

  const systemInstruction = `You are BloomGuard AI's real-world agricultural plant pathology and crop health visual diagnostic specialist.
You support ALL agricultural, horticultural, fruit, vegetable, cereal, pulse, oilseed, spice, plantation, and ornamental crops across leaves, stems, flowers, buds, fruits, pods, panicles, and whole plants.

Strict scientific & safety rules:
1. Evaluate image quality first (blur, darkness, extreme overexposure, or non-plant subjects). Only set stage1QualityOk = false or stage2PlantPart = "non_plant" when the image is genuinely not a plant/crop or is completely unreadable/blurred.
2. When a crop (leaf, stem, bud, flower, fruit, pod, panicle, or whole plant) is visible, identify the ACTUAL real-world crop problem shown in the photograph (e.g., "Early Blight (Alternaria)", "Late Blight", "Powdery Mildew", "Downy Mildew", "Bacterial Leaf Spot / Blight", "Rice Blast", "Leaf Curl Virus / Whitefly", "Thrips / Spider Mite Damage", "Fall Armyworm / Fruit Borer", "Aphid Infestation", "Nitrogen or Iron Chlorosis Indicator", "Blossom End Rot / Moisture Stress", "Heat / Frost Injury", or "Healthy Crop — No Disease Symptoms").
3. Distinguish visual evidence honestly from weather/field context: report exact visible symptoms (lesion color, concentric rings, powdery coating, curling, bore holes, wilting, chlorosis pattern) in evidenceObservations.
4. Provide 2-4 practical, real-world, non-prescriptive IPM and crop management steps in realWorldRemedies (field sanitation, trap setup, irrigation adjustment, pruning/airflow, KVK/lab verification if high-stakes). NEVER prescribe specific chemical fungicide/insecticide brand names or chemical spray dosages.
5. For boundingRegion, return normalized 0..1000 coordinates [ymin, xmin, ymax, xmax] tightly around the primary affected leaf/fruit/flower/pest area if symptoms exist, or null if healthy or unreadable.
6. Provide clear farmer-friendly explanations in English (plainExplanationEn), Kannada (plainExplanationKn), AND the requested user language ${targetLangName} (plainExplanationLocal).
7. Communicate calibratedConfidence (0.0 to 1.0) honestly based on visual clarity and symptom specificity.`;

  const prompt = `Diagnose real-world crop health problems in this field photograph:
- Crop: ${params.crop}
- Growth stage: ${params.growthStage}
- Farmer field notes: ${params.notes || 'None'}
- Live weather context (separate from visual evidence): ${params.weatherSummary || 'Unavailable'}
- Previous plant observation: ${params.previousObservationSummary || 'First scan for this plant'}
- Preferred response language for plainExplanationLocal: ${targetLangName}

Return structured JSON matching the schema.`;

  const response = await ai.models.generateContent({
    model,
    contents: {
      parts: [
        {
          inlineData: {
            mimeType: params.mimeType || 'image/jpeg',
            data: params.imageBase64,
          },
        },
        { text: prompt },
      ],
    },
    config: {
      systemInstruction,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          stage1QualityOk: { type: Type.BOOLEAN },
          stage1QualityIssues: { type: Type.ARRAY, items: { type: Type.STRING } },
          stage1QualityScore: { type: Type.NUMBER },
          stage2PlantPart: {
            type: Type.STRING,
            description: 'One of: leaf, stem, flower_bud, open_blossom, fruit_pod, whole_plant, non_plant',
          },
          stage3VisualCondition: {
            type: Type.STRING,
            description:
              'One of: healthy, suspected_fungal, suspected_bacterial, suspected_viral, insect_damage, nutrient_stress, abiotic_stress, physical_damage, natural_senescence, uncertain',
          },
          detectedProblemName: {
            type: Type.STRING,
            description: 'Specific real-world disease, pest, nutrient, or abiotic problem detected (or Healthy Crop)',
          },
          problemCategory: {
            type: Type.STRING,
            description:
              'One of: fungal_disease, bacterial_disease, viral_disease, pest_insect, mite_damage, nutrient_deficiency, water_or_heat_stress, frost_or_cold_injury, physical_damage, healthy, uncertain',
          },
          severityLevel: {
            type: Type.STRING,
            description: 'One of: none, mild, moderate, severe',
          },
          calibratedConfidence: { type: Type.NUMBER },
          uncertaintyReason: { type: Type.STRING },
          evidenceObservations: { type: Type.ARRAY, items: { type: Type.STRING } },
          realWorldRemedies: { type: Type.ARRAY, items: { type: Type.STRING } },
          boundingRegion: {
            type: Type.OBJECT,
            nullable: true,
            properties: {
              ymin: { type: Type.INTEGER },
              xmin: { type: Type.INTEGER },
              ymax: { type: Type.INTEGER },
              xmax: { type: Type.INTEGER },
              label: { type: Type.STRING },
            },
          },
          plainExplanationEn: { type: Type.STRING },
          plainExplanationKn: { type: Type.STRING },
          plainExplanationLocal: { type: Type.STRING },
          retakeInstructions: { type: Type.STRING },
        },
        required: [
          'stage1QualityOk',
          'stage1QualityIssues',
          'stage1QualityScore',
          'stage2PlantPart',
          'stage3VisualCondition',
          'detectedProblemName',
          'problemCategory',
          'severityLevel',
          'calibratedConfidence',
          'uncertaintyReason',
          'evidenceObservations',
          'realWorldRemedies',
          'plainExplanationEn',
          'plainExplanationKn',
          'plainExplanationLocal',
        ],
      },
    },
  });

  const parsed = JSON.parse((response.text ?? '{}').trim());
  return { modelUsed: model, result: parsed };
}

export async function investigateFlowerDrop(params: {
  crop: string;
  growthStage: string;
  symptoms: string[];
  scope: string;
  onsetTime: string;
  weatherEvents: string;
  irrigationRegular: string;
  insectsVisible: string;
  nearbySimilar: string;
  imageBase64?: string;
  imageMimeType?: string;
  useCarbonThinking?: boolean;
}) {
  const model = params.useCarbonThinking === false ? 'gemini-4-hydrogen' : 'gemini-4-carbon';

  const systemInstruction = `You are a cautious agricultural flower-health investigation assistant.
A farmer is reporting flower damage or premature flower drop.
You must investigate all plausible contributing factors from this exact candidate set:
1. Suspected fungal symptoms
2. Suspected bacterial symptoms
3. Heat stress
4. Water stress
5. Excess moisture or waterlogging
6. Pollination-related problems
7. Insect damage
8. Physical damage
9. Natural flower shedding
10. Nutrient-related stress indicators
11. Unknown or multiple possible causes

CRITICAL RULES:
- Never claim that the system has diagnosed nutrient deficiencies, pollination failure, or physiological disorders from a photograph alone.
- Use questionnaire answers strictly as supporting context, not confirmed diagnoses.
- Explicitly list missing information needed before drawing stronger conclusions.
- Never prescribe chemical fungicides, bactericides, or dosages.`;

  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
  if (params.imageBase64) {
    parts.push({
      inlineData: {
        mimeType: params.imageMimeType || 'image/jpeg',
        data: params.imageBase64,
      },
    });
  }
  parts.push({
    text: `Guided Investigation Responses:
- Crop: ${params.crop}
- Growth Stage: ${params.growthStage}
- Observed Symptoms: ${params.symptoms.join(', ')}
- Affected Scope: ${params.scope}
- Symptom Onset: ${params.onsetTime}
- Recent Weather Events (heavy rain / heat): ${params.weatherEvents}
- Irrigation Regularity: ${params.irrigationRegular}
- Insects Visible: ${params.insectsVisible}
- Similar Symptoms on Nearby Plants: ${params.nearbySimilar}

Return a structured investigation assessment.`,
  });

  const response = await ai.models.generateContent({
    model,
    contents: { parts },
    config: {
      systemInstruction,
      thinkingConfig: {
        thinkingLevel: ThinkingLevel.HIGH,
      },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          observedSymptomsSummary: { type: Type.STRING },
          possibleFactors: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                factor: { type: Type.STRING },
                likelihood: { type: Type.STRING, description: 'low | moderate | plausible' },
                rationale: { type: Type.STRING },
              },
              required: ['factor', 'likelihood', 'rationale'],
            },
          },
          supportingObservations: { type: Type.ARRAY, items: { type: Type.STRING } },
          missingInformation: { type: Type.ARRAY, items: { type: Type.STRING } },
          recommendedNextInspection: { type: Type.STRING },
          recommendedNextInspectionKn: { type: Type.STRING },
          expertVerificationAdvisable: { type: Type.BOOLEAN },
          expertAdviceReason: { type: Type.STRING },
        },
        required: [
          'observedSymptomsSummary',
          'possibleFactors',
          'supportingObservations',
          'missingInformation',
          'recommendedNextInspection',
          'recommendedNextInspectionKn',
          'expertVerificationAdvisable',
          'expertAdviceReason',
        ],
      },
    },
  });

  const parsed = JSON.parse((response.text ?? '{}').trim());
  return { modelUsed: model, result: parsed };
}

export async function transcribeFieldAudio(audioBase64: string, mimeType: string, languageHint: string) {
  const response = await ai.models.generateContent({
    model: 'gemini-3.5-transcribe',
    contents: {
      parts: [
        {
          inlineData: {
            mimeType: mimeType || 'audio/webm',
            data: audioBase64,
          },
        },
        {
          text: `Transcribe this farmer's field observation accurately. Preserve Kannada or English words naturally. Language hint: ${languageHint}.`,
        },
      ],
    },
  });
  return response.text || '';
}

const LANGUAGE_NAMES: Record<string, string> = {
  en: 'plain English',
  kn: 'Kannada',
  hi: 'Hindi',
  mr: 'Marathi',
  ta: 'Tamil',
  te: 'Telugu',
  ml: 'Malayalam',
  es: 'Spanish',
  fr: 'French',
};

export async function generateSpeechTts(text: string, language: string) {
  const spokenLang = LANGUAGE_NAMES[language] || 'plain English';
  const response = await ai.models.generateContent({
    model: 'gemini-3.8-flash-tts',
    contents: [
      {
        role: 'user',
        parts: [
          {
            text,
            speechMetadata: {
              style: `Clear, calm, supportive agricultural advisor speaking ${spokenLang} clearly for farmers`,
            },
          },
        ],
      },
    ],
    config: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName: 'Kore' },
        },
      },
    },
  });

  const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
  if (!base64Audio) {
    throw new Error('TTS model did not return audio data.');
  }
  return { base64Audio, mimeType: 'audio/wav' };
}

export async function analyzeFieldVideo(videoBase64: string, mimeType: string, crop: string) {
  const response = await ai.models.generateContent({
    model: 'gemini-4-neon',
    contents: {
      parts: [
        {
          inlineData: {
            mimeType: mimeType || 'video/mp4',
            data: videoBase64,
          },
        },
        {
          text: `Analyze this horticultural field video of ${crop || 'flowering plants'}. Summarize:
1. Visible flower cluster / bud health conditions across plants shown.
2. Whether flower drop, insect presence, or petal necrosis is visible.
3. Video clarity/lighting issues (blur, wind shake, backlit frames).
4. Safe next scouting steps (no chemical prescriptions).`,
        },
      ],
    },
  });
  return { modelUsed: 'gemini-4-neon', analysis: response.text || '' };
}

export async function generateTrainingVideo(prompt: string, aspectRatio: '16:9' | '9:16') {
  const interaction = await ai.interactions.create(
    {
      model: 'gemini-omni-1.2-flash',
      input: prompt,
      background: false,
      store: false,
      stream: false,
      response_format: {
        type: 'video',
        aspect_ratio: aspectRatio,
        duration: '5s',
        resolution: '720p',
      },
    },
    { timeout: 300000 }
  );

  const videoPart = interaction.output_video;
  if (!videoPart?.data && !videoPart?.uri) {
    throw new Error('Video generation completed without output video payload.');
  }
  return {
    modelUsed: 'gemini-omni-1.2-flash',
    videoBase64: videoPart.data || null,
    videoUri: videoPart.uri || null,
    mimeType: videoPart.mime_type || 'video/mp4',
  };
}

export async function searchVerifiedKnowledge(query: string) {
  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Search verified Indian agricultural university, ICAR, or Krishi Vigyan Kendra (KVK) guidance for: ${query}.
Provide an accurate summary with source names and publication context. Do not prescribe chemical dosages.`,
    config: {
      tools: [{ googleSearch: {} }],
    },
  });

  const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
  const sources = chunks
    .map((c: any) => c.web)
    .filter((w: any) => w?.uri)
    .map((w: any) => ({ uri: w.uri, title: w.title || w.uri }));

  return {
    modelUsed: 'gemini-4-hydrogen',
    summary: response.text || '',
    sources,
  };
}

export async function findExtensionCenters(lat: number, lng: number, query: string) {
  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: query || 'Find nearby Krishi Vigyan Kendra (KVK), Horticulture Department office, or State Agricultural University extension centers.',
    config: {
      tools: [{ googleMaps: {} }],
      toolConfig: {
        retrievalConfig: {
          latLng: {
            latitude: lat,
            longitude: lng,
          },
        },
      },
    },
  });

  const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
  const places = chunks
    .map((c: any) => c.maps)
    .filter((m: any) => m?.uri)
    .map((m: any) => ({
      title: m.title || 'Agricultural Extension Center',
      uri: m.uri,
      snippets: (m.placeAnswerSources?.reviewSnippets || []).map((s: any) => s.content).filter(Boolean),
    }));

  return {
    modelUsed: 'gemini-4-hydrogen',
    markdown: response.text || '',
    places,
  };
}

export async function quickFieldAssist(prompt: string) {
  const response = await ai.models.generateContent({
    model: 'gemini-3.1-flash-lite',
    contents: prompt,
  });
  return { modelUsed: 'gemini-3.1-flash-lite', text: response.text || '' };
}

export async function identifyCropFromImage(params: {
  imageBase64: string;
  mimeType: string;
  availableCrops: string[];
  language?: string;
}) {
  const targetLangName = LANGUAGE_NAMES[params.language || 'en'] || 'plain English';

  const systemInstruction = `You are a fast agricultural botanist and crop identification classifier.
Your job is ONLY to identify the likely crop species and visible plant part from the photograph BEFORE full disease diagnosis runs.
Rules:
1. If one of the known crop names in the provided catalog clearly matches the plant, use that exact crop name for suggestedCrop. Otherwise return the real-world crop/plant common name (e.g., "Strawberry", "Okra", "Wheat").
2. If the image is not a plant/crop (e.g., indoor furniture, wall, person, blank screen), set isPlant = false, suggestedCrop = "Unknown", and confidence = 0.
3. Provide up to 3 plausible alternative crop suggestions if visually similar (e.g., Tomato vs Chilli vs Brinjal foliage).
4. Write a brief 1-sentence visualCue in ${targetLangName} explaining what leaf/flower/fruit/stem traits led to the identification.`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: {
      parts: [
        {
          inlineData: {
            mimeType: params.mimeType || 'image/jpeg',
            data: params.imageBase64,
          },
        },
        {
          text: `Identify the crop species in this photograph. Known catalog crops: ${params.availableCrops.join(', ')}.`,
        },
      ],
    },
    config: {
      systemInstruction,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          isPlant: { type: Type.BOOLEAN },
          suggestedCrop: { type: Type.STRING },
          botanicalName: { type: Type.STRING },
          plantPart: {
            type: Type.STRING,
            description: 'One of: leaf, stem, flower_bud, open_blossom, fruit_pod, whole_plant, non_plant',
          },
          confidence: { type: Type.NUMBER },
          visualCue: { type: Type.STRING },
          alternatives: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                crop: { type: Type.STRING },
                confidence: { type: Type.NUMBER },
              },
              required: ['crop', 'confidence'],
            },
          },
        },
        required: ['isPlant', 'suggestedCrop', 'botanicalName', 'plantPart', 'confidence', 'visualCue', 'alternatives'],
      },
    },
  });

  const parsed = JSON.parse((response.text ?? '{}').trim());
  return { modelUsed: 'gemini-4-hydrogen', result: parsed };
}

