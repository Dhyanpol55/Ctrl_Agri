import React, { useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BellRing,
  CheckCircle2,
  Clock,
  RefreshCw,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import { PestTrendAnalysisSummary, ProactivePestAlert } from '../shared/pestTrendAlerts.ts';
import { apiFetch } from '../lib/api.ts';

interface ProactivePestAlertCenterProps {
  alerts: ProactivePestAlert[];
  summary: PestTrendAnalysisSummary | null;
  windowDays: number;
  loading: boolean;
  acknowledgedIds: Record<string, boolean>;
  browserPushEnabled: boolean;
  onChangeWindowDays: (days: number) => void;
  onRefreshAlerts: () => Promise<void>;
  onEnablePush: () => Promise<void>;
  onAcknowledgeAlert: (alertId: string) => void;
  onResetAcknowledged: () => void;
  onRefreshFollowUps: () => Promise<void>;
}

const SEVERITY_CONFIG = {
  pre_critical: {
    label: 'PRE-CRITICAL ESCALATION',
    cardClass: 'border-rose-300 bg-rose-50/70 text-rose-950',
    tagClass: 'border-rose-300 bg-white text-rose-900',
  },
  elevated: {
    label: 'ELEVATED TREND WATCH',
    cardClass: 'border-amber-300 bg-amber-50/70 text-amber-950',
    tagClass: 'border-amber-300 bg-white text-amber-900',
  },
  proactive_watch: {
    label: 'EARLY SIGNAL LOGGED',
    cardClass: 'border-sky-200 bg-sky-50/60 text-sky-950',
    tagClass: 'border-sky-200 bg-white text-sky-900',
  },
};

export const ProactivePestAlertCenter: React.FC<ProactivePestAlertCenterProps> = ({
  alerts,
  summary,
  windowDays,
  loading,
  acknowledgedIds,
  browserPushEnabled,
  onChangeWindowDays,
  onRefreshAlerts,
  onEnablePush,
  onAcknowledgeAlert,
  onResetAcknowledged,
  onRefreshFollowUps,
}) => {
  const [schedulingId, setSchedulingId] = useState<string>('');
  const [scheduledMsg, setScheduledMsg] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [showMuted, setShowMuted] = useState<boolean>(false);

  const visibleAlerts = showMuted ? alerts : alerts.filter((a) => !acknowledgedIds[a.id]);
  const mutedCount = alerts.filter((a) => acknowledgedIds[a.id]).length;

  const handleScheduleFollowUp = async (alert: ProactivePestAlert) => {
    setSchedulingId(alert.id);
    setScheduledMsg('');
    setErrorMsg('');
    try {
      const dueDate = new Date(Date.now() + 48 * 3600 * 1000).toISOString().slice(0, 10);
      await apiFetch('/api/v1/follow-ups', {
        method: 'POST',
        body: JSON.stringify({
          plotId: alert.plotId,
          title: `Proactive Pest Re-Check: ${alert.crop} (${alert.plotName})`,
          dueDate,
          reminderType: 'proactive_pest_check',
          notes: `${alert.message} Target window: ${alert.estimatedEscalationWindow}.`,
        }),
      });
      setScheduledMsg(`48-hour follow-up reminder scheduled for ${dueDate} (${alert.crop}).`);
      await onRefreshFollowUps();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not schedule follow-up reminder.');
    } finally {
      setSchedulingId('');
    }
  };

  return (
    <section className="bg-white border border-stone-200 rounded-2xl p-5 sm:p-6 space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-stone-100 pb-4">
        <div className="space-y-1">
          <div className="text-[11px] font-mono uppercase tracking-wider text-emerald-800">
            Automated Historical Trend Monitor · Scans Every 60s &amp; On Every Photo
          </div>
          <h3 className="text-lg font-bold text-[#13261E] flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-emerald-800 shrink-0" />
            Proactive Pest Infestation Notifications
          </h3>
          <p className="text-xs text-stone-500 max-w-2xl">
            Detects rising pest, vector, and early blight incidence across your historical crop observations before infestations reach critical crop-loss thresholds.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Trend lookback window"
            value={windowDays}
            onChange={(e) => onChangeWindowDays(Number(e.target.value))}
            className="min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 text-xs font-semibold text-[#13261E]"
          >
            <option value={14}>14-Day Trend Window</option>
            <option value={21}>21-Day Trend Window</option>
            <option value={30}>30-Day Trend Window</option>
          </select>

          <button
            type="button"
            onClick={() => void onEnablePush()}
            className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
              browserPushEnabled
                ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                : 'border-stone-300 bg-white text-[#13261E] hover:bg-stone-50'
            }`}
          >
            {browserPushEnabled ? <BellRing className="w-4 h-4 text-emerald-700" /> : <Bell className="w-4 h-4" />}
            {browserPushEnabled ? 'Push Alerts Active' : 'Enable Push Alerts'}
          </button>

          <button
            type="button"
            disabled={loading}
            onClick={() => void onRefreshAlerts()}
            className="min-h-[44px] px-3.5 py-2 rounded-xl border border-stone-300 bg-white text-xs font-semibold text-[#13261E] hover:bg-stone-50 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Scan Trends
          </button>
        </div>
      </div>

      {/* Summary Metric Strip */}
      {summary && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-xl border border-stone-200 bg-[#FAF9F5] p-3">
            <div className="text-[11px] font-mono uppercase text-stone-500">Scans Analyzed</div>
            <div className="text-lg font-bold font-mono tabular-nums text-[#13261E] mt-0.5">
              {summary.totalObservationsAnalyzed}
            </div>
          </div>
          <div className="rounded-xl border border-stone-200 bg-[#FAF9F5] p-3">
            <div className="text-[11px] font-mono uppercase text-rose-800">Pre-Critical</div>
            <div className="text-lg font-bold font-mono tabular-nums text-rose-900 mt-0.5">
              {summary.preCriticalCount}
            </div>
          </div>
          <div className="rounded-xl border border-stone-200 bg-[#FAF9F5] p-3">
            <div className="text-[11px] font-mono uppercase text-amber-800">Elevated Watch</div>
            <div className="text-lg font-bold font-mono tabular-nums text-amber-900 mt-0.5">
              {summary.elevatedCount}
            </div>
          </div>
          <div className="rounded-xl border border-stone-200 bg-[#FAF9F5] p-3">
            <div className="text-[11px] font-mono uppercase text-sky-800">Early Signals</div>
            <div className="text-lg font-bold font-mono tabular-nums text-sky-900 mt-0.5">
              {summary.watchCount}
            </div>
          </div>
        </div>
      )}

      {scheduledMsg && (
        <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-950 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>{scheduledMsg}</span>
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950">
          {errorMsg}
        </div>
      )}

      {/* Alerts List */}
      {visibleAlerts.length === 0 ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 text-xs text-emerald-950 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold">
                {mutedCount > 0
                  ? `All ${mutedCount} active pest alert(s) acknowledged.`
                  : 'No rising pest or vector trends detected across recent scans.'}
              </div>
              <p className="text-emerald-900 mt-0.5">
                Every new crop photo is automatically checked against the past {windowDays} days of observations to catch infestations early.
              </p>
            </div>
          </div>
          {mutedCount > 0 && (
            <button
              type="button"
              onClick={() => {
                setShowMuted(true);
                onResetAcknowledged();
              }}
              className="min-h-[38px] px-3 py-1.5 rounded-lg border border-emerald-300 bg-white text-xs font-semibold text-emerald-900 cursor-pointer"
            >
              Restore Acknowledged ({mutedCount})
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {visibleAlerts.map((alert) => {
            const cfg = SEVERITY_CONFIG[alert.severity] || SEVERITY_CONFIG.proactive_watch;
            const isMuted = Boolean(acknowledgedIds[alert.id]);
            return (
              <div key={alert.id} className={`rounded-2xl border p-4 sm:p-5 space-y-3 ${cfg.cardClass}`}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`px-2 py-0.5 rounded-md border text-[10px] font-mono font-bold ${cfg.tagClass}`}>
                        {cfg.label}
                      </span>
                      <span className="text-[11px] font-mono tabular-nums opacity-85">
                        {alert.estimatedEscalationWindow}
                      </span>
                    </div>
                    <h4 className="text-base font-bold mt-1.5 flex items-center gap-1.5">
                      {alert.severity === 'pre_critical' ? (
                        <ShieldAlert className="w-4 h-4 shrink-0" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                      )}
                      {alert.title}
                    </h4>
                  </div>

                  <div className="text-right font-mono text-xs tabular-nums">
                    <div className="font-bold">
                      7d: {alert.recent7dIncidencePct}% · Prior 14d: {alert.prior14dIncidencePct}%
                    </div>
                    <div className="text-[11px] opacity-80">
                      Trend {alert.trendDeltaPct >= 0 ? `+${alert.trendDeltaPct}` : alert.trendDeltaPct}% ·{' '}
                      {alert.affectedPlantCount} plant(s)
                    </div>
                  </div>
                </div>

                <p className="text-xs leading-relaxed">{alert.message}</p>

                {alert.weatherAmplifierNote && (
                  <div className="rounded-xl border border-current/20 bg-white/75 px-3 py-2 text-xs">
                    <strong>Weather Amplifier:</strong> {alert.weatherAmplifierNote}
                  </div>
                )}

                <ul className="space-y-1 text-xs">
                  {alert.recommendedActions.map((act, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>{act}</span>
                    </li>
                  ))}
                </ul>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-current/15">
                  <span className="text-[11px] font-mono tabular-nums opacity-75">
                    Latest observation: {alert.latestObservedAt.slice(0, 10)} · {alert.matchingObservationCount} flagged scan(s)
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={schedulingId === alert.id}
                      onClick={() => void handleScheduleFollowUp(alert)}
                      className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#1B4332] text-white text-xs font-semibold hover:bg-[#13261E] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Clock className="w-3.5 h-3.5" />
                      {schedulingId === alert.id ? 'Scheduling...' : 'Schedule 48h Check'}
                    </button>
                    {!isMuted && (
                      <button
                        type="button"
                        onClick={() => onAcknowledgeAlert(alert.id)}
                        className="min-h-[40px] px-3 py-1.5 rounded-xl border border-stone-300 bg-white text-xs font-semibold text-stone-700 hover:bg-stone-50 cursor-pointer"
                      >
                        Acknowledge
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
