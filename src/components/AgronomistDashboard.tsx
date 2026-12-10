import React, { useEffect, useState } from 'react';
import { CheckCircle2, Cpu, Database, Download, Eye, FileCheck, Microscope, RefreshCw, Trash2 } from 'lucide-react';
import { type StoreUser } from '../server/store.ts';
import {
  apiFetch,
  deleteExpertCase,
  getCustomerSessionId,
  getExpertCaseDetails,
  getFlowerDatasetStatus,
  prepareFlowerDataset,
  resolveApiUrl,
} from '../lib/api.ts';
import { type Language, t } from '../shared/translations.ts';
import { getFreshIdToken } from '../lib/firebase.ts';
import { useTranslatedTexts } from '../lib/translateClient.ts';

interface AgronomistDashboardProps {
  lang?: Language;
  dbUser: StoreUser | null;
  dataResetNonce?: number;
  onRefreshData: () => Promise<void>;
}

export const AgronomistDashboard: React.FC<AgronomistDashboardProps> = ({
  lang = 'en',
  dbUser,
  dataResetNonce = 0,
  onRefreshData,
}) => {
  const [expertCases, setExpertCases] = useState<any[]>([]);
  const [activeLearning, setActiveLearning] = useState<any[]>([]);
  const [models, setModels] = useState<any[]>([]);
  const [plantdocModel, setPlantdocModel] = useState<any | null>(null);
  const [pathogenModel, setPathogenModel] = useState<any | null>(null);
  const [retrainingPlantDoc, setRetrainingPlantDoc] = useState<boolean>(false);
  const [retrainingPathogen, setRetrainingPathogen] = useState<boolean>(false);
  const [showPlantDocClasses, setShowPlantDocClasses] = useState<boolean>(false);
  const [showPathogenClasses, setShowPathogenClasses] = useState<boolean>(false);
  const [pilot, setPilot] = useState<any | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [selectedCase, setSelectedCase] = useState<any | null>(null);

  // Review form state
  const [reviewStatus, setReviewStatus] = useState<string>('expert_reviewed');
  const [expertLabel, setExpertLabel] = useState<string>('');
  const [expertComments, setExpertComments] = useState<string>('');
  const [labConfirmed, setLabConfirmed] = useState<boolean>(false);
  const [annotatedBox, setAnnotatedBox] = useState<{ ymin: number; xmin: number; ymax: number; xmax: number; note: string } | null>(null);
  const [notice, setNotice] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');

  // Pilot log form
  const [pilotSec, setPilotSec] = useState<string>('38');
  const [pilotRating, setPilotRating] = useState<string>('4');
  const [verifyingItem, setVerifyingItem] = useState<any | null>(null);
  const [verifyLabelInput, setVerifyLabelInput] = useState<string>('');
  const [verifyNotesInput, setVerifyNotesInput] = useState<string>('Verified via Agronomist Desk');
  const [inspectedCaseDetails, setInspectedCaseDetails] = useState<any | null>(null);
  const [inspectBusy, setInspectBusy] = useState<boolean>(false);
  const [flowerDatasetStatus, setFlowerDatasetStatus] = useState<any | null>(null);
  const [preparingFlowerDataset, setPreparingFlowerDataset] = useState<boolean>(false);
  const [deletingCaseId, setDeletingCaseId] = useState<number | null>(null);
  const [confirmDeleteCaseId, setConfirmDeleteCaseId] = useState<number | null>(null);

  const isStaff = dbUser?.role === 'agronomist' || dbUser?.role === 'admin';

  const loadAll = async () => {
    try {
      const [casesRes, modelsRes, plantdocRes, pathogenRes, pilotRes] = await Promise.all([
        apiFetch('/api/v1/expert-cases'),
        apiFetch('/api/v1/models'),
        apiFetch('/api/v1/models/plantdoc').catch(() => null),
        apiFetch('/api/v1/models/plantdoc/pathogens').catch(() => null),
        apiFetch('/api/v1/pilot-metrics'),
      ]);
      setExpertCases(casesRes.cases || []);
      setModels(modelsRes.models || []);
      setPlantdocModel(plantdocRes);
      setPathogenModel(pathogenRes);
      setPilot(pilotRes);
      if (isStaff) {
        const [alRes, flowerDsRes] = await Promise.all([
          apiFetch('/api/v1/active-learning'),
          getFlowerDatasetStatus().catch(() => null),
        ]);
        setActiveLearning(alRes.items || []);
        setFlowerDatasetStatus(flowerDsRes);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not load expert desk.');
    }
  };

  useEffect(() => {
    loadAll();
  }, [dbUser?.role]);

  useEffect(() => {
    if (!dataResetNonce) return;
    setSelectedCase(null);
    setInspectedCaseDetails(null);
    setVerifyingItem(null);
    setConfirmDeleteCaseId(null);
    setNotice('');
    setErrorMsg('');
    void loadAll();
  }, [dataResetNonce]);

  const handleInspectCase = async (caseId: number) => {
    setInspectBusy(true);
    setErrorMsg('');
    try {
      const details = await getExpertCaseDetails(caseId);
      setInspectedCaseDetails(details);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not load case evidence.');
    } finally {
      setInspectBusy(false);
    }
  };

  const handlePrepareFlowerDataset = async () => {
    setPreparingFlowerDataset(true);
    setErrorMsg('');
    setNotice('');
    try {
      const res = await prepareFlowerDataset();
      setFlowerDatasetStatus(res?.status || res);
      setNotice('Flower dataset manifest audited and updated.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not validate flower dataset.');
    } finally {
      setPreparingFlowerDataset(false);
    }
  };

  const handleImageAnnotateClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isStaff) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const xPct = Math.round(((e.clientX - rect.left) / rect.width) * 1000);
    const yPct = Math.round(((e.clientY - rect.top) / rect.height) * 1000);
    setAnnotatedBox({
      ymin: Math.max(0, yPct - 120),
      xmin: Math.max(0, xPct - 120),
      ymax: Math.min(1000, yPct + 120),
      xmax: Math.min(1000, xPct + 120),
      note: 'Agronomist-marked symptom region',
    });
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCase || !isStaff) return;
    setErrorMsg('');
    setNotice('');
    try {
      await apiFetch(`/api/v1/expert-cases/${selectedCase.id}/review`, {
        method: 'POST',
        body: JSON.stringify({
          status: reviewStatus,
          expertLabel,
          expertComments,
          labConfirmed,
          annotatedRegion: annotatedBox,
        }),
      });
      setNotice(`Case #${selectedCase.id} updated (${reviewStatus}).`);
      setSelectedCase(null);
      await loadAll();
      await onRefreshData();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Review submission failed.');
    }
  };

  const handleConfirmVerifyActiveLearning = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifyingItem || !verifyLabelInput.trim()) return;
    try {
      await apiFetch(`/api/v1/active-learning/${verifyingItem.id}/verify`, {
        method: 'POST',
        body: JSON.stringify({ verifiedLabel: verifyLabelInput.trim(), annotationNotes: verifyNotesInput.trim() }),
      });
      setNotice(`Active learning item #${verifyingItem.id} verified.`);
      setVerifyingItem(null);
      setVerifyLabelInput('');
      await loadAll();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to verify sample.');
    }
  };

  const handleToggleModel = async (version: string, updates: { isActive?: boolean; isAvailable?: boolean }) => {
    try {
      await apiFetch('/api/v1/models/toggle', {
        method: 'POST',
        body: JSON.stringify({ version, ...updates }),
      });
      setNotice(`Model registry updated for ${version}.`);
      await loadAll();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to update model registry.');
    }
  };

  const handleRetrainPlantDoc = async () => {
    setRetrainingPlantDoc(true);
    setErrorMsg('');
    setNotice('');
    try {
      const updated = await apiFetch('/api/v1/models/plantdoc/train', { method: 'POST' });
      setPlantdocModel(updated);
      setNotice(
        `PlantDoc classifier retrained on ${updated.trainSampleCount} train images (Test Top-1 ${(updated.evaluation.top1Accuracy * 100).toFixed(1)}%, Top-3 ${(updated.evaluation.top3Accuracy * 100).toFixed(1)}%).`
      );
      await loadAll();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not retrain PlantDoc model.');
    } finally {
      setRetrainingPlantDoc(false);
    }
  };

  const handleRetrainPathogen = async () => {
    setRetrainingPathogen(true);
    setErrorMsg('');
    setNotice('');
    try {
      const updated = await apiFetch('/api/v1/models/plantdoc/pathogens/train', { method: 'POST' });
      setPathogenModel(updated);
      setNotice(
        `Fungal/Bacterial classifier retrained on ${updated.trainSampleCount} images (Group Acc ${(updated.evaluation.groupAccuracy * 100).toFixed(1)}%, Top-3 ${(updated.evaluation.top3Accuracy * 100).toFixed(1)}%).`
      );
      await loadAll();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not retrain Fungal/Bacterial pathogen model.');
    } finally {
      setRetrainingPathogen(false);
    }
  };

  const handleDownloadCsv = async () => {
    try {
      const token = await getFreshIdToken().catch(() => null);
      const headers: Record<string, string> = token
        ? { Authorization: `Bearer ${token}` }
        : { 'X-BloomGuard-Client': getCustomerSessionId() };
      const res = await fetch(resolveApiUrl('/api/v1/expert-cases/export.csv'), { headers });
      if (!res.ok) throw new Error(`Export failed (${res.status})`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'bloomguard-expert-cases.csv';
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      setErrorMsg(err?.message || 'CSV export failed.');
    }
  };

  const handleLogPilotMetric = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/v1/pilot-metrics', {
        method: 'POST',
        body: JSON.stringify({
          captureDurationSec: Number(pilotSec) || 35,
          imageRejected: false,
          usefulResult: true,
          farmerUnderstandingRating: Number(pilotRating) || 4,
          recommendationUsefulnessRating: Number(pilotRating) || 4,
        }),
      });
      setNotice('Belagavi field pilot session recorded.');
      await loadAll();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not record pilot metric.');
    }
  };

  const filteredCases = expertCases.filter((c) => statusFilter === 'all' || c.status === statusFilter);

  const [trNotice, trErrorMsg, trPilotDisclaimer, trFlowerDisclosure] = useTranslatedTexts(
    [notice, errorMsg, pilot?.honestyDisclaimer, flowerDatasetStatus?.honestDisclosure],
    lang
  );

  return (
    <div className="space-y-6">
      <div className="card-surface rounded-2xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <h2 className="font-display text-xl font-bold text-[#14241C] tracking-tight">{t(lang, 'expertDeskTitle')}</h2>
          <p className="text-xs text-[#515C54]">
            {t(lang, 'shortExpert')} · Role: <span className="capitalize font-semibold text-[#14241C]">{dbUser?.role || 'farmer'}</span>
          </p>
        </div>
        {isStaff && (
          <button
            type="button"
            onClick={handleDownloadCsv}
            className="min-h-[44px] px-4 rounded-xl border border-[#CDD2C5] bg-white text-xs font-semibold text-[#14241C] inline-flex items-center gap-1.5 hover:bg-[#FAF9F5] cursor-pointer smooth-transition"
          >
            <Download className="w-4 h-4 text-[#1B4332]" />
            {t(lang, 'exportCsvBtn')}
          </button>
        )}
      </div>

      {notice && (
        <div className="rounded-xl border border-[#C8DAC8] bg-[#EFF4EE] px-4 py-3 text-xs text-[#14241C] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-[#1B4332] shrink-0" />
          <span>{trNotice || notice}</span>
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl border border-[#E9D19B] bg-[#FEF8EC] px-4 py-3 text-xs text-[#78350F]">
          {trErrorMsg || errorMsg}
        </div>
      )}

      {/* 1. Expert Cases Queue */}
      <section className="card-surface rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E4DC] pb-3.5">
          <div className="flex items-center gap-2">
            <Microscope className="w-5 h-5 text-[#1B4332]" />
            <h2 className="font-display text-lg font-bold text-[#14241C] tracking-tight">
              {isStaff ? t(lang, 'allFarmerCases') : t(lang, 'mySubmittedCases')}
            </h2>
          </div>
          <select
            aria-label="Filter cases by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="min-h-[44px] rounded-xl border border-[#CDD2C5] bg-white px-3 text-xs font-medium text-[#14241C]"
          >
            <option value="all">All Statuses</option>
            <option value="awaiting_review">Awaiting review</option>
            <option value="under_review">Under review</option>
            <option value="more_info_required">More info required</option>
            <option value="expert_reviewed">Expert reviewed</option>
            <option value="lab_confirmed">Lab confirmed</option>
            <option value="inconclusive">Inconclusive</option>
          </select>
        </div>

        {filteredCases.length === 0 ? (
          <div className="rounded-xl border border-[#E2E4DC] bg-[#FAF9F5] p-4 text-xs text-[#515C54]">
            No expert review cases matching this filter yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredCases.map((c) => (
              <div key={c.id} className="rounded-xl border border-[#E2E4DC] bg-[#FAF9F5] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2 text-xs font-mono">
                  <span className="font-bold text-[#14241C]">
                    #{c.id} · {c.crop} ({c.urgency})
                  </span>
                  <span className="uppercase font-semibold text-[#B45309]">{String(c.status).replace(/_/g, ' ')}</span>
                </div>
                <p className="text-xs text-[#515C54] leading-relaxed">{c.visibleSymptoms}</p>
                {c.expertLabel && (
                  <div className="rounded-lg bg-[#EFF4EE] border border-[#C8DAC8] px-3 py-2 text-xs text-[#14241C]">
                    <strong>{c.expertLabel}</strong> {c.labConfirmed ? '(Lab Confirmed)' : ''}
                    {c.expertComments ? <div className="mt-0.5 text-[#515C54]">{c.expertComments}</div> : null}
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={inspectBusy}
                    onClick={() => void handleInspectCase(c.id)}
                    className="min-h-[44px] px-3.5 rounded-xl border border-[#CDD2C5] bg-white text-xs font-semibold text-[#14241C] inline-flex items-center gap-1.5 hover:bg-[#EFF4EE] cursor-pointer smooth-transition"
                  >
                    <Eye className="w-3.5 h-3.5 text-[#1B4332]" />
                    {t(lang, 'inspectEvidenceBtn')}
                  </button>
                  {isStaff ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedCase(c);
                        setExpertLabel(c.expertLabel || '');
                        setExpertComments(c.expertComments || '');
                        setLabConfirmed(Boolean(c.labConfirmed));
                        setAnnotatedBox(c.annotatedRegion || null);
                      }}
                      className="min-h-[44px] px-3.5 rounded-xl bg-[#1B4332] hover:bg-[#14241C] text-white text-xs font-semibold cursor-pointer smooth-transition"
                    >
                      {t(lang, 'openReviewBtn')}
                    </button>
                  ) : (
                    <div className="flex items-center gap-2 px-1">
                      <span className="text-[11px] text-[#515C54]">Was this helpful?</span>
                      <button
                        type="button"
                        onClick={() =>
                          apiFetch(`/api/v1/expert-cases/${c.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ farmerFeedbackHelpful: true }),
                          }).then(loadAll)
                        }
                        className="min-h-[36px] px-2 text-xs font-semibold underline text-[#1B4332] cursor-pointer"
                      >
                        Yes
                      </button>
                    </div>
                  )}
                  {(isStaff || dbUser?.id === c.farmerUserId) && (
                    confirmDeleteCaseId === c.id ? (
                      <div className="inline-flex items-center gap-1.5 ml-auto">
                        <button
                          type="button"
                          disabled={deletingCaseId === c.id}
                          onClick={async () => {
                            setDeletingCaseId(c.id);
                            setErrorMsg('');
                            try {
                              await deleteExpertCase(c.id);
                              setConfirmDeleteCaseId(null);
                              if (selectedCase?.id === c.id) setSelectedCase(null);
                              if (inspectedCaseDetails?.expertCase?.id === c.id) setInspectedCaseDetails(null);
                              setNotice(`Expert case #${c.id} deleted.`);
                              await loadAll();
                              await onRefreshData();
                            } catch (err: any) {
                              setErrorMsg(err?.message || 'Could not delete expert case.');
                            } finally {
                              setDeletingCaseId(null);
                            }
                          }}
                          className="min-h-[40px] px-3 rounded-lg bg-[#9A3412] text-white text-xs font-semibold hover:bg-[#7C2D12] cursor-pointer"
                        >
                          {deletingCaseId === c.id ? t(lang, 'deletingBtn') : t(lang, 'confirmDeleteBtn')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteCaseId(null)}
                          className="min-h-[40px] px-3 rounded-lg border border-[#CDD2C5] bg-white text-xs font-semibold text-[#14241C] cursor-pointer"
                        >
                          {t(lang, 'cancelBtn')}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteCaseId(c.id)}
                        className="min-h-[44px] px-3 rounded-xl border border-[#E6B8A8] bg-white text-xs font-semibold text-[#9A3412] hover:bg-[#FDF5F2] inline-flex items-center gap-1 cursor-pointer ml-auto"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{t(lang, 'deleteBtn')}</span>
                      </button>
                    )
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {inspectedCaseDetails && (
          <div className="border-t border-[#E2E4DC] pt-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-bold text-[#14241C]">
                Case Evidence Inspector — Case #{inspectedCaseDetails.expertCase?.id} ({inspectedCaseDetails.expertCase?.crop})
              </div>
              <button
                type="button"
                onClick={() => setInspectedCaseDetails(null)}
                className="min-h-[40px] px-3.5 rounded-xl border border-[#CDD2C5] bg-white text-xs font-semibold text-[#14241C] hover:bg-[#FAF9F5] cursor-pointer"
              >
                Close Inspector
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
              <div className="lg:col-span-5 space-y-2">
                {(inspectedCaseDetails.observation?.imageDataUrl || inspectedCaseDetails.expertCase?.imageDataUrl) ? (
                  <img
                    src={inspectedCaseDetails.observation?.imageDataUrl || inspectedCaseDetails.expertCase?.imageDataUrl}
                    alt="Submitted specimen evidence"
                    className="w-full max-h-60 object-contain rounded-xl border border-[#E2E4DC] bg-[#FAF9F5]"
                  />
                ) : (
                  <div className="rounded-xl border border-[#E2E4DC] bg-[#FAF9F5] p-4 text-[#515C54]">No specimen photo attached.</div>
                )}
                {inspectedCaseDetails.plot && (
                  <div className="rounded-xl border border-[#E2E4DC] bg-[#FAF9F5] p-3 space-y-1">
                    <div className="font-bold text-[#14241C]">Linked Plot Context</div>
                    <div className="text-[#14241C]">
                      {inspectedCaseDetails.plot.name} · {inspectedCaseDetails.plot.crop} ({inspectedCaseDetails.plot.growthStage})
                    </div>
                    {inspectedCaseDetails.plot.irrigationMethod && (
                      <div className="text-[#515C54]">Irrigation: {inspectedCaseDetails.plot.irrigationMethod}</div>
                    )}
                  </div>
                )}
              </div>

              <div className="lg:col-span-7 space-y-3">
                {inspectedCaseDetails.observation?.fusionBreakdown?.modelSources && (
                  <div className="rounded-xl border border-[#E2E4DC] bg-[#FAF9F5] p-3.5 space-y-1.5 text-[#14241C]">
                    <div className="font-bold text-[#14241C]">Separated Model Attribution &amp; Limitations</div>
                    <div>
                      <strong>Visual Assistant:</strong>{' '}
                      {inspectedCaseDetails.observation.fusionBreakdown.modelSources.geminiAssistant?.used
                        ? inspectedCaseDetails.observation.fusionBreakdown.modelSources.geminiAssistant.model
                        : 'Unavailable'}
                    </div>
                    <div>
                      <strong>PlantDoc Leaf Classifier:</strong>{' '}
                      {inspectedCaseDetails.observation.fusionBreakdown.modelSources.plantdocLeafClassifier?.applicable
                        ? 'Applied (leaf scope)'
                        : `Suppressed (${inspectedCaseDetails.observation.fusionBreakdown.modelSources.plantdocLeafClassifier?.reasonNotApplicable || 'Non-leaf / unsupported species'})`}
                    </div>
                    <div className="text-[#515C54]">
                      <strong className="text-[#14241C]">Flower Pipeline:</strong>{' '}
                      {inspectedCaseDetails.observation.fusionBreakdown.modelSources.flowerPipeline?.limitationNote}
                    </div>
                  </div>
                )}

                {Array.isArray(inspectedCaseDetails.plantHistory) && inspectedCaseDetails.plantHistory.length > 0 && (
                  <div className="rounded-xl border border-[#E2E4DC] bg-white p-3.5 space-y-2">
                    <div className="font-bold text-[#14241C]">Prior Plant / Plot Scan History</div>
                    <div className="space-y-1.5 max-h-40 overflow-y-auto font-mono text-[11px] text-[#14241C]">
                      {inspectedCaseDetails.plantHistory.map((h: any) => (
                        <div key={h.id} className="flex items-center justify-between gap-2 border-b border-[#E2E4DC] pb-1.5 last:border-0">
                          <span>
                            #{h.id} · {String(h.capturedAt).slice(0, 10)} · {h.plantPart}
                          </span>
                          <span className="capitalize">
                            {String(h.visualCondition).replace(/_/g, ' ')} ({Math.round((h.confidence || 0) * 100)}%)
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Active Review Drawer */}
        {selectedCase && isStaff && (
          <form onSubmit={handleSubmitReview} className="border-t border-[#E2E4DC] pt-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-5 space-y-2">
              <div className="text-xs font-semibold text-[#14241C]">Click image to mark symptom bounding box</div>
              {selectedCase.imageDataUrl ? (
                <div
                  onClick={handleImageAnnotateClick}
                  className="relative rounded-xl overflow-hidden border border-[#CDD2C5] cursor-crosshair bg-[#14241C]/5"
                >
                  <img src={selectedCase.imageDataUrl} alt="Case photo" className="w-full max-h-64 object-contain" />
                  {annotatedBox && (
                    <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" className="absolute inset-0 w-full h-full pointer-events-none">
                      <rect
                        x={annotatedBox.xmin}
                        y={annotatedBox.ymin}
                        width={annotatedBox.xmax - annotatedBox.xmin}
                        height={annotatedBox.ymax - annotatedBox.ymin}
                        fill="rgba(27, 67, 50, 0.16)"
                        stroke="#2D6A4F"
                        strokeWidth="7"
                      />
                    </svg>
                  )}
                </div>
              ) : (
                <div className="rounded-xl border border-[#E2E4DC] bg-[#FAF9F5] p-6 text-xs text-[#515C54]">No image attached.</div>
              )}
            </div>

            <div className="lg:col-span-7 space-y-3">
              <div className="text-sm font-bold text-[#14241C]">Reviewing Case #{selectedCase.id}</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <select
                  aria-label="Case review status"
                  value={reviewStatus}
                  onChange={(e) => setReviewStatus(e.target.value)}
                  className="min-h-[44px] rounded-xl border border-[#CDD2C5] bg-white px-3 text-xs text-[#14241C]"
                >
                  <option value="under_review">Under review</option>
                  <option value="more_info_required">More info required</option>
                  <option value="expert_reviewed">Expert reviewed</option>
                  <option value="lab_confirmed">Lab confirmed</option>
                  <option value="inconclusive">Inconclusive</option>
                </select>
                <input
                  aria-label="Verified diagnosis label"
                  type="text"
                  required
                  placeholder="Verified Label (e.g., Alternaria petal blight)"
                  value={expertLabel}
                  onChange={(e) => setExpertLabel(e.target.value)}
                  className="min-h-[44px] rounded-xl border border-[#CDD2C5] bg-white px-3 text-xs text-[#14241C]"
                />
              </div>
              <textarea
                aria-label="Agronomist review comments and safe IPM instructions"
                rows={3}
                placeholder="Agronomist comments and safe IPM instructions..."
                value={expertComments}
                onChange={(e) => setExpertComments(e.target.value)}
                className="w-full rounded-xl border border-[#CDD2C5] bg-white px-3 py-2.5 text-xs text-[#14241C]"
              />
              <label className="flex items-center gap-2.5 text-xs text-[#14241C] cursor-pointer">
                <input
                  type="checkbox"
                  checked={labConfirmed}
                  onChange={(e) => setLabConfirmed(e.target.checked)}
                  className="w-4 h-4 rounded border-[#CDD2C5] accent-[#1B4332]"
                />
                <span>Pathogen confirmed via physical lab examination</span>
              </label>
              <div className="flex flex-wrap gap-2">
                <button type="submit" className="min-h-[44px] px-4 rounded-xl bg-[#1B4332] hover:bg-[#14241C] text-white text-xs font-semibold cursor-pointer">
                  Save Expert Review
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedCase(null)}
                  className="min-h-[44px] px-4 rounded-xl border border-[#CDD2C5] bg-white text-xs font-semibold text-[#14241C] hover:bg-[#FAF9F5] cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </form>
        )}
      </section>

      {/* 2. Active Learning Queue & Model Registry (Staff) */}
      {isStaff && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="card-surface rounded-2xl p-5 sm:p-6 space-y-3">
            <div className="flex items-center gap-2 border-b border-[#E2E4DC] pb-3">
              <FileCheck className="w-4 h-4 text-[#1B4332]" />
              <h2 className="font-display text-base font-bold text-[#14241C]">Active Learning Verification Queue</h2>
            </div>
            {activeLearning.length === 0 ? (
              <p className="text-xs text-[#515C54]">No low-confidence or uncertain samples queued yet.</p>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {activeLearning.map((item) => (
                  <div key={item.id} className="rounded-xl border border-[#E2E4DC] bg-[#FAF9F5] p-3 text-xs flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-[#14241C]">
                        Obs #{item.observationId} · {item.crop} (Priority {item.priorityScore})
                      </div>
                      <div className="text-[#515C54]">
                        {item.priorityReason} · Status: {item.status}
                        {item.verifiedLabel ? ` · Label: ${item.verifiedLabel}` : ''}
                      </div>
                    </div>
                    {item.status !== 'verified' && (
                      <button
                        type="button"
                        onClick={() => {
                          setVerifyingItem(item);
                          setVerifyLabelInput('');
                          setVerifyNotesInput('Verified via Agronomist Desk');
                        }}
                        className="min-h-[40px] px-3 py-1.5 rounded-lg bg-[#14241C] text-white text-[11px] font-semibold shrink-0 cursor-pointer"
                      >
                        Verify Label
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            {verifyingItem && (
              <form onSubmit={handleConfirmVerifyActiveLearning} className="mt-3 rounded-xl border border-[#C8DAC8] bg-[#EFF4EE] p-3.5 space-y-2.5 text-xs">
                <div className="font-bold text-[#14241C]">
                  Verify Active Learning Sample #{verifyingItem.id} ({verifyingItem.crop})
                </div>
                <input
                  aria-label="Verified active learning label"
                  type="text"
                  required
                  value={verifyLabelInput}
                  onChange={(e) => setVerifyLabelInput(e.target.value)}
                  placeholder="Verified label (e.g., Alternaria petal spot / Heat stress / Healthy)"
                  className="w-full min-h-[42px] rounded-lg border border-[#CDD2C5] bg-white px-2.5 text-[#14241C]"
                />
                <input
                  aria-label="Active learning annotation notes"
                  type="text"
                  value={verifyNotesInput}
                  onChange={(e) => setVerifyNotesInput(e.target.value)}
                  placeholder="Annotation notes"
                  className="w-full min-h-[42px] rounded-lg border border-[#CDD2C5] bg-white px-2.5 text-[#14241C]"
                />
                <div className="flex gap-2">
                  <button type="submit" className="min-h-[40px] px-3.5 py-1.5 rounded-lg bg-[#1B4332] text-white font-semibold cursor-pointer">
                    Save Verification
                  </button>
                  <button
                    type="button"
                    onClick={() => setVerifyingItem(null)}
                    className="min-h-[40px] px-3.5 py-1.5 rounded-lg border border-[#CDD2C5] bg-white font-semibold text-[#14241C] cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </section>

          <section className="card-surface rounded-2xl p-5 sm:p-6 space-y-3">
            <div className="flex items-center gap-2 border-b border-[#E2E4DC] pb-3">
              <Cpu className="w-4 h-4 text-[#1B4332]" />
              <h2 className="font-display text-base font-bold text-[#14241C]">Model Registry, Rollback &amp; Checkpoint Control</h2>
            </div>
            <div className="space-y-2.5">
              {models.map((m) => (
                <div key={m.version} className="rounded-xl border border-[#E2E4DC] bg-[#FAF9F5] p-3.5 text-xs space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono font-bold text-[#14241C]">{m.version}</span>
                    <span className="font-mono text-[11px] text-[#515C54]">
                      <span className={m.isActive ? 'font-bold text-[#1B4332]' : ''}>{m.isActive ? 'ACTIVE' : 'STANDBY'}</span> ·{' '}
                      {m.isAvailable ? 'Checkpoint Online' : 'Checkpoint Unavailable'}
                    </span>
                  </div>
                  <p className="text-[#515C54]">{m.evaluationReport?.note}</p>
                  <div className="flex flex-wrap gap-2">
                    {!m.isActive && (
                      <button
                        type="button"
                        onClick={() => handleToggleModel(m.version, { isActive: true })}
                        className="min-h-[38px] px-3 py-1 rounded-lg border border-[#CDD2C5] bg-white font-semibold text-[#14241C] hover:bg-[#EFF4EE] cursor-pointer"
                      >
                        Activate / Rollback To
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleToggleModel(m.version, { isAvailable: !m.isAvailable })}
                      className="min-h-[38px] px-3 py-1 rounded-lg border border-[#E9D19B] bg-white text-[#B45309] font-semibold hover:bg-[#FEF8EC] cursor-pointer"
                    >
                      {m.isAvailable ? 'Simulate Checkpoint Unavailable' : 'Restore Checkpoint'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* 2B. PlantDoc Dataset Vision Classifier & Held-Out Benchmark */}
      {plantdocModel?.available && (
        <section className="card-surface rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E2E4DC] pb-3.5">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Database className="w-4 h-4 text-[#1B4332]" />
                <h2 className="font-display text-base font-bold text-[#14241C]">
                  Trained PlantDoc Leaf &amp; Disease Vision Model ({plantdocModel.modelVersion})
                </h2>
              </div>
              <p className="text-xs text-[#515C54]">
                Trained strictly on {plantdocModel.trainSampleCount} PlantDoc train images across{' '}
                {plantdocModel.classes?.length || 28} classes and evaluated on {plantdocModel.testSampleCount} unseen held-out test images. Provides visual priors for crop scans.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowPlantDocClasses((v) => !v)}
                className="min-h-[40px] px-3 rounded-xl border border-[#CDD2C5] bg-white text-xs font-semibold text-[#14241C] hover:bg-[#FAF9F5] cursor-pointer"
              >
                {showPlantDocClasses ? 'Hide Class Metrics' : 'View 28 Classes'}
              </button>
              {isStaff && (
                <button
                  type="button"
                  disabled={retrainingPlantDoc}
                  onClick={handleRetrainPlantDoc}
                  className="min-h-[40px] px-3.5 rounded-xl bg-[#1B4332] text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#14241C] disabled:opacity-60 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${retrainingPlantDoc ? 'animate-spin' : ''}`} />
                  {retrainingPlantDoc ? 'Training...' : 'Retrain on PlantDoc'}
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
            <div className="rounded-xl border border-[#E2E4DC] bg-[#FAF9F5] p-3.5">
              <div className="text-[#515C54]">Top-1 Test Accuracy</div>
              <div className="text-lg font-bold font-mono tabular-nums text-[#14241C] mt-0.5">
                {(Number(plantdocModel.evaluation?.top1Accuracy || 0) * 100).toFixed(1)}%
              </div>
            </div>
            <div className="rounded-xl border border-[#E2E4DC] bg-[#FAF9F5] p-3.5">
              <div className="text-[#515C54]">Top-3 Test Recall</div>
              <div className="text-lg font-bold font-mono tabular-nums text-[#14241C] mt-0.5">
                {(Number(plantdocModel.evaluation?.top3Accuracy || 0) * 100).toFixed(1)}%
              </div>
            </div>
            <div className="rounded-xl border border-[#E2E4DC] bg-[#FAF9F5] p-3.5">
              <div className="text-[#515C54]">Top-5 Test Recall</div>
              <div className="text-lg font-bold font-mono tabular-nums text-[#14241C] mt-0.5">
                {(Number(plantdocModel.evaluation?.top5Accuracy || 0) * 100).toFixed(1)}%
              </div>
            </div>
            <div className="rounded-xl border border-[#E2E4DC] bg-[#FAF9F5] p-3.5">
              <div className="text-[#515C54]">Crop Identification</div>
              <div className="text-lg font-bold font-mono tabular-nums text-[#14241C] mt-0.5">
                {(Number(plantdocModel.evaluation?.cropAccuracy || 0) * 100).toFixed(1)}%
              </div>
            </div>
            <div className="rounded-xl border border-[#C8DAC8] bg-[#EFF4EE] p-3.5">
              <div className="text-[#1B4332]">Condition Group</div>
              <div className="text-lg font-bold font-mono tabular-nums text-[#1B4332] mt-0.5">
                {(Number(plantdocModel.evaluation?.conditionAccuracy || 0) * 100).toFixed(1)}%
              </div>
            </div>
          </div>

          {showPlantDocClasses && Array.isArray(plantdocModel.evaluation?.perClassMetrics) && (
            <div className="border-t border-[#E2E4DC] pt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-64 overflow-y-auto text-[11px]">
              {plantdocModel.evaluation.perClassMetrics.map((row: any) => (
                <div key={row.className} className="rounded-lg border border-[#E2E4DC] bg-[#FAF9F5] px-3 py-2 flex items-center justify-between gap-2">
                  <span className="font-medium text-[#14241C] truncate">{row.className}</span>
                  <span className="font-mono tabular-nums text-[#515C54] shrink-0">
                    {row.trainCount} tr · {row.testTop3Hits}/{row.testCount} top3
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 2C. Specialized Fungal & Bacterial PlantDoc Pathogen Classifier */}
      {pathogenModel?.available && (
        <section className="card-surface rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E2E4DC] pb-3.5">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Microscope className="w-4 h-4 text-[#1B4332]" />
                <h2 className="font-display text-base font-bold text-[#14241C]">
                  Specialized Fungal &amp; Bacterial Pathogen Model ({pathogenModel.modelVersion})
                </h2>
              </div>
              <p className="text-xs text-[#515C54]">
                Dedicated 22-class fungal, bacterial, and healthy leaf baseline classifier trained on {pathogenModel.trainSampleCount}{' '}
                PlantDoc images (Fungal: {pathogenModel.groupCounts?.train?.fungal_infection ?? 0}, Bacterial:{' '}
                {pathogenModel.groupCounts?.train?.bacterial_infection ?? 0}, Healthy:{' '}
                {pathogenModel.groupCounts?.train?.healthy ?? 0}) and evaluated on {pathogenModel.testSampleCount} unseen test images.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowPathogenClasses((v) => !v)}
                className="min-h-[40px] px-3 rounded-xl border border-[#CDD2C5] bg-white text-xs font-semibold text-[#14241C] hover:bg-[#FAF9F5] cursor-pointer"
              >
                {showPathogenClasses ? 'Hide Pathogen Classes' : 'View 22 Pathogen Classes'}
              </button>
              {isStaff && (
                <button
                  type="button"
                  disabled={retrainingPathogen}
                  onClick={handleRetrainPathogen}
                  className="min-h-[40px] px-3.5 rounded-xl bg-[#1B4332] text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#14241C] disabled:opacity-60 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${retrainingPathogen ? 'animate-spin' : ''}`} />
                  {retrainingPathogen ? 'Training...' : 'Retrain Fungal/Bacterial Model'}
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
            <div className="rounded-xl border border-[#E2E4DC] bg-[#FAF9F5] p-3.5">
              <div className="text-[#515C54]">Group Test Accuracy</div>
              <div className="text-lg font-bold font-mono tabular-nums text-[#14241C] mt-0.5">
                {(Number(pathogenModel.evaluation?.groupAccuracy || 0) * 100).toFixed(1)}%
              </div>
            </div>
            <div className="rounded-xl border border-[#E2E4DC] bg-[#FAF9F5] p-3.5">
              <div className="text-[#515C54]">Fungal Recall</div>
              <div className="text-lg font-bold font-mono tabular-nums text-[#B45309] mt-0.5">
                {(Number(pathogenModel.evaluation?.fungalDetectionAccuracy || 0) * 100).toFixed(1)}%
              </div>
            </div>
            <div className="rounded-xl border border-[#E2E4DC] bg-[#FAF9F5] p-3.5">
              <div className="text-[#515C54]">Bacterial Recall</div>
              <div className="text-lg font-bold font-mono tabular-nums text-[#1B4332] mt-0.5">
                {(Number(pathogenModel.evaluation?.bacterialDetectionAccuracy || 0) * 100).toFixed(1)}%
              </div>
            </div>
            <div className="rounded-xl border border-[#E2E4DC] bg-[#FAF9F5] p-3.5">
              <div className="text-[#515C54]">Pathogen Top-1</div>
              <div className="text-lg font-bold font-mono tabular-nums text-[#14241C] mt-0.5">
                {(Number(pathogenModel.evaluation?.top1Accuracy || 0) * 100).toFixed(1)}%
              </div>
            </div>
            <div className="rounded-xl border border-[#C8DAC8] bg-[#EFF4EE] p-3.5">
              <div className="text-[#1B4332]">Pathogen Top-3</div>
              <div className="text-lg font-bold font-mono tabular-nums text-[#1B4332] mt-0.5">
                {(Number(pathogenModel.evaluation?.top3Accuracy || 0) * 100).toFixed(1)}%
              </div>
            </div>
          </div>

          {showPathogenClasses && Array.isArray(pathogenModel.evaluation?.perClassMetrics) && (
            <div className="border-t border-[#E2E4DC] pt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-64 overflow-y-auto text-[11px]">
              {pathogenModel.evaluation.perClassMetrics.map((row: any) => (
                <div key={row.className} className="rounded-lg border border-[#E2E4DC] bg-[#FAF9F5] px-3 py-2 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-medium text-[#14241C] truncate">{row.className}</div>
                    <div className="text-[10px] font-mono text-[#515C54] uppercase">
                      {String(row.infectionType || '').replace(/_/g, ' ')}
                    </div>
                  </div>
                  <span className="font-mono tabular-nums text-[#515C54] shrink-0">
                    {row.trainCount} tr · {row.testTop3Hits}/{row.testCount} top3
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 2D. Local Flower Dataset Readiness & Leakage Gate (Staff) */}
      {isStaff && flowerDatasetStatus && (
        <section className="card-surface rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E2E4DC] pb-3.5">
            <div>
              <h2 className="font-display text-base font-bold text-[#14241C]">Flower Dataset Pipeline &amp; Readiness</h2>
              <p className="text-xs text-[#515C54] mt-0.5">{trFlowerDisclosure || flowerDatasetStatus.honestDisclosure}</p>
            </div>
            <button
              type="button"
              disabled={preparingFlowerDataset}
              onClick={() => void handlePrepareFlowerDataset()}
              className="min-h-[40px] px-3.5 rounded-xl bg-[#1B4332] hover:bg-[#14241C] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${preparingFlowerDataset ? 'animate-spin' : ''}`} />
              {preparingFlowerDataset ? 'Auditing...' : 'Validate Flower Dataset'}
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono tabular-nums">
            <div className="rounded-xl border border-[#E2E4DC] bg-[#FAF9F5] p-3.5">
              <div className="text-[#515C54] font-sans">Status</div>
              <div className="font-bold text-[#14241C] mt-0.5">
                {String(flowerDatasetStatus.readinessStatus || 'no_local_flower_dataset').replace(/_/g, ' ')}
              </div>
            </div>
            <div className="rounded-xl border border-[#E2E4DC] bg-[#FAF9F5] p-3.5">
              <div className="text-[#515C54] font-sans">Valid Flower Images</div>
              <div className="font-bold text-[#14241C] mt-0.5">{flowerDatasetStatus.validFlowerEntries ?? 0}</div>
            </div>
            <div className="rounded-xl border border-[#E2E4DC] bg-[#FAF9F5] p-3.5">
              <div className="text-[#515C54] font-sans">Filtered Non-Flower</div>
              <div className="font-bold text-[#14241C] mt-0.5">{flowerDatasetStatus.filteredNonFlowerEntries ?? 0}</div>
            </div>
            <div className="rounded-xl border border-[#E2E4DC] bg-[#FAF9F5] p-3.5">
              <div className="text-[#515C54] font-sans">Leakage Check</div>
              <div className="font-bold text-[#14241C] mt-0.5">
                {flowerDatasetStatus.leakageCheckPassed ? 'Passed (Plot/Plant Isolated)' : 'Leakage Flagged'}
              </div>
            </div>
          </div>
          {Array.isArray(flowerDatasetStatus.recommendedDatasets) &&
            flowerDatasetStatus.recommendedDatasets.length > 0 && (
              <div className="pt-3 border-t border-[#E2E4DC] space-y-2">
                <div className="text-xs font-semibold text-[#14241C]">
                  Registered Flower &amp; Bud Benchmark Datasets (External — 0 local images until imported)
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                  {flowerDatasetStatus.recommendedDatasets.map((ds: any) => (
                    <div
                      key={ds.datasetId}
                      className="rounded-xl border border-[#E2E4DC] bg-[#FAF9F5] px-3.5 py-2.5 flex items-start justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-[#14241C] truncate">{ds.name}</div>
                        <div className="text-[11px] text-[#515C54]">
                          Parts: {ds.plantParts}
                          {ds.reportedImages != null ? ` · ${ds.reportedImages.toLocaleString()} upstream imgs` : ''}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
        </section>
      )}

      {/* 3. Belagavi Field Pilot Metrics (Honest Actual Counts Only) */}
      {pilot && (
        <section className="card-surface rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="border-b border-[#E2E4DC] pb-3.5">
            <h2 className="font-display text-base font-bold text-[#14241C]">{t(lang, 'pilotTelemetryTitle')}</h2>
            <p className="text-xs text-[#515C54] mt-0.5">{trPilotDisclaimer || pilot.honestyDisclaimer}</p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="rounded-xl border border-[#E2E4DC] bg-[#FAF9F5] p-3.5">
              <div className="text-[#515C54]">Recorded Pilot Sessions</div>
              <div className="text-xl font-bold font-mono tabular-nums text-[#14241C] mt-0.5">{pilot.sampleCount}</div>
            </div>
            <div className="rounded-xl border border-[#E2E4DC] bg-[#FAF9F5] p-3.5">
              <div className="text-[#515C54]">Consented Community Obs</div>
              <div className="text-xl font-bold font-mono tabular-nums text-[#14241C] mt-0.5">
                {pilot.consentedCommunitySamples}
              </div>
            </div>
            <div className="rounded-xl border border-[#E2E4DC] bg-[#FAF9F5] p-3.5">
              <div className="text-[#515C54]">Avg Capture Time</div>
              <div className="text-xl font-bold font-mono tabular-nums text-[#14241C] mt-0.5">
                {pilot.averageCaptureDurationSec !== null ? `${pilot.averageCaptureDurationSec}s` : 'No sessions yet'}
              </div>
            </div>
            <div className="rounded-xl border border-[#E2E4DC] bg-[#FAF9F5] p-3.5">
              <div className="text-[#515C54]">Rejection Rate</div>
              <div className="text-xl font-bold font-mono tabular-nums text-[#14241C] mt-0.5">
                {pilot.imageRejectionRate !== null ? `${Math.round(pilot.imageRejectionRate * 100)}%` : 'No sessions yet'}
              </div>
            </div>
          </div>

          <form onSubmit={handleLogPilotMetric} className="flex flex-wrap items-end gap-3 pt-3 border-t border-[#E2E4DC] text-xs">
            <div>
              <label className="block font-semibold text-[#515C54] mb-1">Capture Time (sec)</label>
              <input
                aria-label="Capture time in seconds"
                type="number"
                value={pilotSec}
                onChange={(e) => setPilotSec(e.target.value)}
                className="w-28 min-h-[44px] rounded-xl border border-[#CDD2C5] bg-white px-3 font-mono text-[#14241C]"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#515C54] mb-1">Farmer Clarity Rating (1–5)</label>
              <input
                aria-label="Farmer clarity rating from 1 to 5"
                type="number"
                min={1}
                max={5}
                value={pilotRating}
                onChange={(e) => setPilotRating(e.target.value)}
                className="w-28 min-h-[44px] rounded-xl border border-[#CDD2C5] bg-white px-3 font-mono text-[#14241C]"
              />
            </div>
            <button type="submit" className="min-h-[44px] px-4 rounded-xl bg-[#1B4332] hover:bg-[#14241C] text-white font-semibold cursor-pointer">
              Record Pilot Session
            </button>
          </form>
        </section>
      )}
    </div>
  );
};
