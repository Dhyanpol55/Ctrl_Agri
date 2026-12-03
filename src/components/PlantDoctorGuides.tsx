import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bug,
  Camera,
  CheckCircle2,
  ChevronDown,
  Compass,
  Droplets,
  HelpCircle,
  Leaf,
  ShieldAlert,
  ThermometerSun,
} from 'lucide-react';
import { type Language } from '../shared/translations.ts';
import { useTranslatedTexts } from '../lib/translateClient.ts';

export interface SymptomGuideItem {
  id: string;
  title: string;
  subtitle: string;
  badgeTone: string;
  iconBg: string;
  causes: string[];
  immediateSteps: string[];
  prevention: string[];
  investigateSymptoms: string[];
  investigateNote: string;
}

const SYMPTOM_GUIDES: SymptomGuideItem[] = [
  {
    id: 'yellow_leaves',
    title: 'Yellow Leaves',
    subtitle: 'Chlorosis, lower-leaf yellowing, or pale veins',
    badgeTone: 'text-amber-800 bg-amber-50 border-amber-200',
    iconBg: 'text-amber-700 bg-amber-50 border-amber-200',
    causes: [
      'Overwatering or compacted, poorly drained soil suffocating feeder roots',
      'Nitrogen, magnesium, or iron deficiency during active vegetative or bud flush',
      'Sudden temperature swings, root shock, or normal aging of the oldest bottom leaves',
    ],
    immediateSteps: [
      'Check soil moisture 3–5 cm deep before watering again; let saturated topsoil dry down first.',
      'Inspect leaf undersides for fine sap-sucking pests before removing fully yellowed lower leaves.',
      'If new top leaves yellow while veins stay green, review soil pH and balanced organic compost/micronutrient nutrition.',
    ],
    prevention: [
      'Water deeply only when the top few centimeters feel dry rather than on a fixed daily timer.',
      'Maintain loose, well-aerated root media or raised beds so water never pools around roots.',
    ],
    investigateSymptoms: ['Leaves curling, puckering, or yellowing'],
    investigateNote: 'Investigating yellow leaves: checking moisture timing, lower vs upper leaf pattern, and undersides.',
  },
  {
    id: 'overwatering',
    title: 'Overwatering / Root Rot',
    subtitle: 'Soggy soil, limp stems, or dark collar decay',
    badgeTone: 'text-sky-800 bg-sky-50 border-sky-200',
    iconBg: 'text-sky-700 bg-sky-50 border-sky-200',
    causes: [
      'Frequent watering without letting air return to root pores',
      'Blocked pot drainage holes or heavy clay basins holding standing rainwater',
      'Opportunistic root-rot water molds thriving in oxygen-starved soil',
    ],
    immediateSteps: [
      'Pause watering immediately and clear any standing water in saucers or bed furrows.',
      'Gently check roots or stem base: healthy roots are firm and pale, whereas rotted roots are dark, mushy, and foul-smelling.',
      'Trim away clearly mushy, dead root segments with sanitized shears and move container plants to fresh, porous mix.',
    ],
    prevention: [
      'Ensure every container has unobstructed bottom drainage and raise field beds in monsoon zones.',
      'Irrigate early in the morning so excess surface moisture evaporates quickly.',
    ],
    investigateSymptoms: ['Sudden wilting or stem rot', 'Leaves curling, puckering, or yellowing'],
    investigateNote: 'Investigating suspected overwatering/root stress: checking drainage, soil odor, and stem firmness.',
  },
  {
    id: 'brown_spots',
    title: 'Brown Spots & Blight',
    subtitle: 'Target rings, dark necrotic patches, or leaf margins',
    badgeTone: 'text-stone-800 bg-stone-100 border-stone-300',
    iconBg: 'text-stone-700 bg-stone-100 border-stone-200',
    causes: [
      'Fungal leaf spot or early blight favored by prolonged leaf wetness and high humidity',
      'Bacterial speck or water-soaked lesions spreading via overhead splash',
      'Dry brown crisp edges from low humidity, wind scorch, or fertilizer salt buildup',
    ],
    immediateSteps: [
      'Prune heavily spotted leaves with clean tools and dispose of debris away from the plot—do not compost infected foliage.',
      'Switch strictly to soil-level or drip watering so leaves and blossoms stay dry overnight.',
      'Increase spacing or gently thin dense inner shoots to boost airflow through the canopy.',
    ],
    prevention: [
      'Mulch the soil surface to stop soil-borne spores from splashing onto lower leaves during rain.',
      'Sanitize pruning shears between plants and consult a local KVK agronomist if dark rings spread rapidly.',
    ],
    investigateSymptoms: ['Leaf spots, blight rings, or rust'],
    investigateNote: 'Investigating brown spots/blight: checking lesion rings, halos, and recent humidity or splash.',
  },
  {
    id: 'pests',
    title: 'Pests & Spider Mites',
    subtitle: 'Webbing, curled buds, sticky residue, or stippling',
    badgeTone: 'text-rose-800 bg-rose-50 border-rose-200',
    iconBg: 'text-rose-700 bg-rose-50 border-rose-200',
    causes: [
      'Spider mites thriving in warm, dry air—look for fine webbing and dusty speckling under leaves',
      'Thrips or aphids distorting young flower buds and tender shoot tips',
      'Mealybugs or whiteflies clustering along stems and leaf axils, often leaving sticky honeydew',
    ],
    immediateSteps: [
      'Isolate affected potted plants or flag affected plot rows immediately so pests do not spread.',
      'Rinse sturdy foliage undersides with a gentle stream of water or wipe visible clusters with a damp cloth.',
      'Tap suspected flower buds over white paper to confirm tiny moving thrips or mites before any safe IPM intervention.',
    ],
    prevention: [
      'Inspect the underside of new shoots and flower buds twice weekly during warm, dry weather.',
      'Encourage beneficial predators (ladybugs, lacewings) and avoid unnecessary broad-spectrum sprays.',
    ],
    investigateSymptoms: [
      'Holes, borers, or chewing on leaves/fruits',
      'Leaves curling, puckering, or yellowing',
    ],
    investigateNote: 'Investigating suspected pest activity: checking leaf undersides, bud webbing, and honeydew.',
  },
  {
    id: 'wilting',
    title: 'Wilting & Heat Stress',
    subtitle: 'Drooping leaves, crisp tips, or midday flower drop',
    badgeTone: 'text-orange-800 bg-orange-50 border-orange-200',
    iconBg: 'text-orange-700 bg-orange-50 border-orange-200',
    causes: [
      'Underwatering or hydrophobic dry root balls repelling water straight down container edges',
      'Afternoon heat above 35°C or dry hot winds accelerating moisture loss faster than roots can drink',
      'Root damage or vascular wilt when soil is wet yet leaves remain limp in cool morning hours',
    ],
    immediateSteps: [
      'Feel the root zone first: if bone dry, water slowly at the base (or bottom-soak pots for 15 minutes) so moisture penetrates evenly.',
      'Provide temporary afternoon shade cloth during heatwaves and mulch topsoil to cool roots.',
      'If plants stay wilted overnight even in moist soil, scan the stem base for collar rot or vascular wilt.',
    ],
    prevention: [
      'Check soil moisture consistently during flowering and bud set when water demand peaks.',
      'Apply organic surface mulch to keep root zones cool and reduce moisture swings.',
    ],
    investigateSymptoms: ['Sudden wilting or stem rot', 'Flowers or buds falling early'],
    investigateNote: 'Investigating wilting/heat stress: checking soil moisture vs afternoon heat and overnight recovery.',
  },
];

const URGENT_RED_FLAGS = [
  {
    id: 'rapid_drop',
    title: 'Rapid leaf drop',
    detail: 'Many leaves turning yellow and falling within just a few days—often points to root stress or sharp environment shifts.',
  },
  {
    id: 'mushy_stems',
    title: 'Soft, mushy stems',
    detail: 'Water-soaked, darkening, or collapsing stems indicate advanced overwatering or root/collar rot requiring urgent action.',
  },
  {
    id: 'spreading_pests',
    title: 'Visible pests spreading',
    detail: 'Fine webbing, cottony clusters, or crawling insects moving onto neighboring plants—isolate immediately.',
  },
  {
    id: 'foul_soil',
    title: 'Foul smell from the soil',
    detail: 'A sour or rotting odor rising from the root zone signals oxygen-starved, decaying roots.',
  },
  {
    id: 'black_spots',
    title: 'Spreading black or dark brown spots',
    detail: 'Fast-expanding dark lesions are often infectious fungal or bacterial spots that can jump to nearby foliage.',
  },
];

const PLANT_DOCTOR_FAQS = [
  {
    q: 'How does the AI Plant Doctor work?',
    a: 'Upload or capture a clear photo showing the affected leaves, blossoms, or stems. BloomGuard AI runs local visual screening plus vision analysis (when configured) to identify likely diseases, pests, or abiotic stress, then gives safe step-by-step care and prevention advice.',
  },
  {
    q: 'Can it diagnose all plant diseases?',
    a: 'It covers the most common horticultural and houseplant problems—including fungal blights, powdery mildew, bacterial leaf spots, mites/thrips/aphids, nutrient stress, and watering issues. For rare symptoms or severe crop loss, escalate to the Expert Review desk or your local KVK specialist.',
  },
  {
    q: 'Is the diagnosis free and private?',
    a: 'Yes—photo screening is free with no account required. Photos are compressed and EXIF/location metadata is stripped on your device before analysis, and you control community data sharing and deletion anytime in Settings.',
  },
  {
    q: 'How accurate is the diagnosis?',
    a: 'Clear, sharp photos taken in natural daylight give the strongest confidence. If an image is blurry, too dark, or ambiguous, BloomGuard honestly flags uncertainty and shows differential possibilities instead of guessing.',
  },
  {
    q: 'What should I include in the photo?',
    a: 'Capture a close-up of the affected area (yellowing leaves, spots, flower buds, or leaf undersides) in bright natural daylight without heavy shadows, plus note the crop and growth stage for best accuracy.',
  },
];

function renderSymptomIcon(id: string) {
  switch (id) {
    case 'yellow_leaves':
      return <AlertTriangle className="w-5 h-5" />;
    case 'overwatering':
      return <Droplets className="w-5 h-5" />;
    case 'brown_spots':
      return <Leaf className="w-5 h-5" />;
    case 'pests':
      return <Bug className="w-5 h-5" />;
    case 'wilting':
    default:
      return <ThermometerSun className="w-5 h-5" />;
  }
}

interface PlantDoctorGuidesProps {
  lang: Language;
  onStartScan: () => void;
  onJumpToInvestigation: (symptoms: string[], note: string) => void;
}

export const PlantDoctorGuides: React.FC<PlantDoctorGuidesProps> = ({
  lang,
  onStartScan,
  onJumpToInvestigation,
}) => {
  const [selectedSymptomId, setSelectedSymptomId] = useState<string>('yellow_leaves');
  const [checkedFlags, setCheckedFlags] = useState<Record<string, boolean>>({});

  const activeGuide =
    SYMPTOM_GUIDES.find((g) => g.id === selectedSymptomId) || SYMPTOM_GUIDES[0];

  const checkedCount = Object.values(checkedFlags).filter(Boolean).length;

  const [
    trSymptomsHeading,
    trSymptomsSub,
    trLikelyCauses,
    trImmediateCare,
    trPreventionLabel,
    trScanSymptomBtn,
    trInvestigateSymptomBtn,
    trWhenToWorryTitle,
    trWhenToWorryIntro,
    trWhenToWorryFooter,
    trUrgentSelectedMsg,
    trClearChecks,
    trFaqHeading,
  ] = useTranslatedTexts(
    [
      'Common Symptoms',
      'Already know what the problem looks like? Jump directly to a care guide or guided symptom check.',
      'Likely Causes',
      'Immediate Safe Care Steps',
      'Prevention Tips',
      'Scan Affected Plant',
      'Investigate This Symptom',
      'When to Worry — Urgent Plant Triage',
      'One yellowing lower leaf is often natural aging. Act fast if you notice any of these warning signs:',
      'When in doubt, capture a clear daylight photo in the scanner above for instant triage and safe IPM next steps.',
      checkedCount > 0
        ? `${checkedCount} urgent sign${checkedCount > 1 ? 's' : ''} checked: isolate the plant from healthy neighbors, avoid fertilizing or overhead watering until checked, and run a close-up scan or symptom investigation now.`
        : '',
      'Clear checklist',
      'Frequently Asked Questions',
    ],
    lang
  );

  // Translate active guide strings cleanly
  const guideStrings = [
    activeGuide.title,
    activeGuide.subtitle,
    ...activeGuide.causes,
    ...activeGuide.immediateSteps,
    ...activeGuide.prevention,
  ];
  const trGuideStrings = useTranslatedTexts(guideStrings, lang);

  const [trCard0, trCard1, trCard2, trCard3, trCard4] = useTranslatedTexts(
    SYMPTOM_GUIDES.map((g) => g.title),
    lang
  );
  const trCardTitles = [trCard0, trCard1, trCard2, trCard3, trCard4];

  const trFlagTexts = useTranslatedTexts(
    URGENT_RED_FLAGS.flatMap((f) => [f.title, f.detail]),
    lang
  );

  const trFaqTexts = useTranslatedTexts(
    PLANT_DOCTOR_FAQS.flatMap((f) => [f.q, f.a]),
    lang
  );

  const causeStart = 2;
  const stepStart = causeStart + activeGuide.causes.length;
  const prevStart = stepStart + activeGuide.immediateSteps.length;

  return (
    <div className="space-y-6 pt-2 print:hidden">
      {/* 1. Common Symptoms Quick-Jump Cards & Guide Drawer */}
      <section className="card-surface rounded-2xl p-5 sm:p-7 space-y-5">
        <div className="max-w-2xl space-y-1.5">
          <h2 className="text-xl sm:text-2xl font-bold text-[#13261E] tracking-[-0.015em]">
            {trSymptomsHeading || 'Common Symptoms'}
          </h2>
          <p className="text-xs sm:text-sm text-stone-600">
            {trSymptomsSub ||
              'Already know what the problem looks like? Jump directly to a care guide or guided symptom check.'}
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {SYMPTOM_GUIDES.map((guide, idx) => {
            const active = guide.id === activeGuide.id;
            return (
              <button
                key={guide.id}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedSymptomId(guide.id)}
                className={`text-left rounded-xl border p-4 flex flex-col gap-3 smooth-transition cursor-pointer min-h-[112px] ${
                  active
                    ? 'border-[#1B4332] bg-[#F2F7F3] shadow-xs ring-1 ring-[#1B4332]/20'
                    : 'border-[#E3E6DD] bg-white hover:border-[#BFC6B6] hover:bg-[#FAFBF8]'
                }`}
              >
                <div
                  className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${guide.iconBg}`}
                >
                  {renderSymptomIcon(guide.id)}
                </div>
                <div className="font-bold text-sm text-[#13261E] leading-snug">
                  {trCardTitles[idx] || guide.title}
                </div>
              </button>
            );
          })}
        </div>

        {/* Selected Symptom Guide Detail Card */}
        <div className="rounded-2xl border border-[#DCE2D4] bg-[#F9FAF7] p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E6E9DF] pb-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <h3 className="text-lg font-bold text-[#13261E]">
                  {trGuideStrings[0] || activeGuide.title}
                </h3>
                <span
                  className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold ${activeGuide.badgeTone}`}
                >
                  Plant Doctor Guide
                </span>
              </div>
              <p className="text-xs sm:text-sm text-stone-600">
                {trGuideStrings[1] || activeGuide.subtitle}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onStartScan}
                className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#1B4332] text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#13261E] smooth-transition cursor-pointer whitespace-nowrap"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>{trScanSymptomBtn || 'Scan Affected Plant'}</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  onJumpToInvestigation(
                    activeGuide.investigateSymptoms,
                    activeGuide.investigateNote
                  )
                }
                className="min-h-[42px] px-3.5 py-2 rounded-xl border border-[#D4D8CD] bg-white text-[#13261E] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#F3F5EF] smooth-transition cursor-pointer whitespace-nowrap"
              >
                <Compass className="w-3.5 h-3.5 text-[#1B4332]" />
                <span>{trInvestigateSymptomBtn || 'Investigate This Symptom'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs sm:text-[13px]">
            <div className="rounded-xl border border-[#E4E6DF] bg-white p-4 space-y-2">
              <div className="font-bold text-[#13261E]">
                {trLikelyCauses || 'Likely Causes'}
              </div>
              <ul className="list-disc pl-4 space-y-1.5 text-stone-700 leading-relaxed">
                {activeGuide.causes.map((c, i) => (
                  <li key={i}>{trGuideStrings[causeStart + i] || c}</li>
                ))}
              </ul>
            </div>

            <div className="rounded-xl border border-[#CFE0D4] bg-[#F2F7F3] p-4 space-y-2">
              <div className="font-bold text-[#1B4332]">
                {trImmediateCare || 'Immediate Safe Care Steps'}
              </div>
              <ol className="list-decimal pl-4 space-y-1.5 text-[#13261E] leading-relaxed">
                {activeGuide.immediateSteps.map((s, i) => (
                  <li key={i}>{trGuideStrings[stepStart + i] || s}</li>
                ))}
              </ol>
            </div>

            <div className="rounded-xl border border-[#E4E6DF] bg-white p-4 space-y-2">
              <div className="font-bold text-[#13261E]">
                {trPreventionLabel || 'Prevention Tips'}
              </div>
              <ul className="list-disc pl-4 space-y-1.5 text-stone-700 leading-relaxed">
                {activeGuide.prevention.map((p, i) => (
                  <li key={i}>{trGuideStrings[prevStart + i] || p}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* 2. "When to Worry" Red-Flag Urgent Triage + 3. Plant Doctor FAQ */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
        {/* When to Worry Checklist */}
        <section className="lg:col-span-6 card-surface rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#13261E] text-white flex items-center justify-center shrink-0">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-[#13261E]">
                  {trWhenToWorryTitle || 'When to Worry — Urgent Plant Triage'}
                </h2>
                <p className="text-xs text-stone-600 mt-0.5">
                  {trWhenToWorryIntro ||
                    'One yellowing lower leaf is often natural aging. Act fast if you notice any of these warning signs:'}
                </p>
              </div>
            </div>
            {checkedCount > 0 && (
              <button
                type="button"
                onClick={() => setCheckedFlags({})}
                className="text-xs font-semibold text-[#1B4332] underline cursor-pointer shrink-0 whitespace-nowrap"
              >
                {trClearChecks || 'Clear checklist'}
              </button>
            )}
          </div>

          <div className="space-y-2">
            {URGENT_RED_FLAGS.map((flag, idx) => {
              const checked = Boolean(checkedFlags[flag.id]);
              const titleText = trFlagTexts[idx * 2] || flag.title;
              const detailText = trFlagTexts[idx * 2 + 1] || flag.detail;
              return (
                <label
                  key={flag.id}
                  className={`flex items-start gap-3 rounded-xl border p-3 cursor-pointer smooth-transition ${
                    checked
                      ? 'border-amber-400 bg-amber-50/70'
                      : 'border-[#E4E6DF] bg-[#FAFBF8] hover:bg-white'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) =>
                      setCheckedFlags((prev) => ({
                        ...prev,
                        [flag.id]: e.target.checked,
                      }))
                    }
                    className="mt-1 rounded border-[#D8DBD2] text-[#1B4332] shrink-0"
                  />
                  <div className="text-xs space-y-0.5">
                    <div className="font-bold text-[#13261E]">{titleText}</div>
                    <p className="text-stone-600 leading-relaxed">{detailText}</p>
                  </div>
                </label>
              );
            })}
          </div>

          {checkedCount > 0 ? (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 space-y-3 text-xs text-amber-950">
              <div className="flex items-start gap-2 font-semibold">
                <CheckCircle2 className="w-4 h-4 text-amber-800 shrink-0 mt-0.5" />
                <span>{trUrgentSelectedMsg}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={onStartScan}
                  className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#1B4332] text-white font-semibold inline-flex items-center gap-1.5 hover:bg-[#13261E] cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>{trScanSymptomBtn || 'Scan Affected Plant'}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onJumpToInvestigation(
                      ['Sudden wilting or stem rot', 'Leaf spots, blight rings, or rust'],
                      `Urgent triage flags checked (${URGENT_RED_FLAGS.filter((f) => checkedFlags[f.id])
                        .map((f) => f.title)
                        .join(', ')})`
                    )
                  }
                  className="min-h-[38px] px-3 py-1.5 rounded-lg border border-amber-400 bg-white text-[#13261E] font-semibold inline-flex items-center gap-1.5 hover:bg-amber-100/40 cursor-pointer"
                >
                  <Compass className="w-3.5 h-3.5 text-[#1B4332]" />
                  <span>{trInvestigateSymptomBtn || 'Investigate This Symptom'}</span>
                </button>
              </div>
            </div>
          ) : (
            <p className="text-xs text-stone-600 leading-relaxed pt-1">
              {trWhenToWorryFooter ||
                'When in doubt, capture a clear daylight photo in the scanner above for instant triage and safe IPM next steps.'}
            </p>
          )}
        </section>

        {/* Plant Doctor FAQ Accordion */}
        <section className="lg:col-span-6 card-surface rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-[#EDF4EE] text-[#1B4332] border border-[#CFE0D4] flex items-center justify-center shrink-0">
              <HelpCircle className="w-5 h-5" />
            </div>
            <h2 className="text-lg font-bold text-[#13261E]">
              {trFaqHeading || 'Frequently Asked Questions'}
            </h2>
          </div>

          <div className="divide-y divide-[#E6E9DF] border-y border-[#E6E9DF]">
            {PLANT_DOCTOR_FAQS.map((item, idx) => {
              const qText = trFaqTexts[idx * 2] || item.q;
              const aText = trFaqTexts[idx * 2 + 1] || item.a;
              return (
                <details key={item.q} className="group">
                  <summary className="flex min-h-[48px] cursor-pointer items-center justify-between gap-4 py-3 text-sm font-semibold text-[#13261E] hover:text-[#1B4332] list-none [&::-webkit-details-marker]:hidden">
                    <span>{qText}</span>
                    <ChevronDown className="w-4 h-4 text-stone-500 shrink-0 transition-transform duration-150 group-open:rotate-180" />
                  </summary>
                  <p className="pb-4 pr-6 text-xs sm:text-[13px] text-stone-600 leading-relaxed">
                    {aText}
                  </p>
                </details>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
};
