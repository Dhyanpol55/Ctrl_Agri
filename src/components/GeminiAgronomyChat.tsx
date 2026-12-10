import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  Camera,
  Compass,
  ExternalLink,
  Loader2,
  MapPin,
  MessageSquare,
  Mic,
  MicOff,
  PhoneCall,
  PhoneOff,
  RotateCcw,
  Send,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { connectLiveVoiceSession, type LiveVoiceSessionHandle } from '../lib/audioClient';
import { compressAndAssessImage } from '../lib/imageQuality';
import {
  CHATBOT_ROLES,
  CHAT_MODEL_MODES,
  type ChatTaskMode,
  type ChatbotRoleId,
  getChatbotRole,
} from '../shared/chatbotConfig';
import type { Language } from '../shared/translations';

export interface ChatGroundedPlace {
  title: string;
  uri: string;
  placeId?: string;
  snippets?: string[];
}

export interface ChatMessageItem {
  id: string;
  role: 'user' | 'model';
  text: string;
  modelUsed?: string;
  resolvedMode?: string;
  roleLabel?: string;
  mapsGrounded?: boolean;
  groundingPlaces?: ChatGroundedPlace[];
  groundingSources?: Array<{ uri: string; title: string }>;
  createdAt: string;
}

export interface ChatFieldContext {
  activeCrop?: string;
  plotName?: string;
  latestDiagnosis?: string;
  weatherSummary?: string;
  lat?: number;
  lng?: number;
}

interface GeminiAgronomyChatProps {
  lang: Language;
  fieldContext?: ChatFieldContext;
  openTriggerNonce?: number;
  externalPromptRequest?: {
    id: number;
    prompt: string;
    roleId?: ChatbotRoleId;
    mode?: ChatTaskMode;
    enableMapsGrounding?: boolean;
  } | null;
}

const CHAT_STORAGE_KEY = 'bloomguard_gemini_chat_history_v1';

function safeMapsUrl(raw?: string): string | null {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export const GeminiAgronomyChat: React.FC<GeminiAgronomyChatProps> = ({
  lang,
  fieldContext,
  openTriggerNonce,
  externalPromptRequest,
}) => {
  const [open, setOpen] = useState(false);
  const [roleId, setRoleId] = useState<ChatbotRoleId>('plant_doctor');
  const [mode, setMode] = useState<ChatTaskMode>('general');
  const [enableMapsGrounding, setEnableMapsGrounding] = useState(true);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [geminiConfigured, setGeminiConfigured] = useState<boolean | null>(null);
  const [checkingCapabilities, setCheckingCapabilities] = useState(false);
  const [lookingUpDirectory, setLookingUpDirectory] = useState(false);
  const [errorInfo, setErrorInfo] = useState<{
    message: string;
    code?: string;
    fallbackSuggestion?: 'general' | 'fast' | null;
    lastAttemptedPrompt?: string;
  } | null>(null);

  const [messages, setMessages] = useState<ChatMessageItem[]>(() => {
    try {
      const raw = window.localStorage.getItem(CHAT_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.slice(-30) : [];
    } catch {
      return [];
    }
  });

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const liveVoiceRef = useRef<LiveVoiceSessionHandle | null>(null);
  const livePhotoInputRef = useRef<HTMLInputElement | null>(null);
  const liveUserTurnRef = useRef<string>('');
  const liveModelTurnRef = useRef<string>('');

  const [liveActive, setLiveActive] = useState(false);
  const [liveMuted, setLiveMuted] = useState(false);
  const [liveVoiceName, setLiveVoiceName] = useState<string>('Zephyr');
  const [liveStatus, setLiveStatus] = useState<string>('');
  const [liveStreamingUser, setLiveStreamingUser] = useState<string>('');
  const [liveStreamingModel, setLiveStreamingModel] = useState<string>('');

  const activeRoleSpec = useMemo(() => getChatbotRole(roleId), [roleId]);

  const stopLiveVoice = () => {
    if (liveVoiceRef.current) {
      liveVoiceRef.current.close();
      liveVoiceRef.current = null;
    }
    setLiveActive(false);
    setLiveMuted(false);
    setLiveStatus('');
    setLiveStreamingUser('');
    setLiveStreamingModel('');
    liveUserTurnRef.current = '';
    liveModelTurnRef.current = '';
  };

  useEffect(() => {
    return () => {
      if (liveVoiceRef.current) {
        liveVoiceRef.current.close();
        liveVoiceRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(messages.slice(-30)));
    } catch {
      // Ignore storage quota errors
    }
  }, [messages]);

  const refreshCapabilities = async (): Promise<boolean | null> => {
    setCheckingCapabilities(true);
    try {
      const caps = await apiFetch('/api/v1/capabilities');
      const configured = Boolean(caps?.geminiFreeTierConfigured);
      setGeminiConfigured(configured);
      if (configured && errorInfo?.code === 'GEMINI_API_KEY_NOT_CONFIGURED') {
        setErrorInfo(null);
      }
      return configured;
    } catch {
      return null;
    } finally {
      setCheckingCapabilities(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    void refreshCapabilities();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const el = scrollContainerRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages, sending, open, liveStreamingUser, liveStreamingModel]);

  const commitLiveTurnIfAny = () => {
    const uText = liveUserTurnRef.current.trim();
    const mText = liveModelTurnRef.current.trim();
    if (uText || mText) {
      setMessages((prev) => {
        const next = [...prev];
        if (uText) {
          next.push({
            id: `u_live_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            role: 'user',
            text: uText,
            createdAt: new Date().toISOString(),
          });
        }
        if (mText) {
          next.push({
            id: `m_live_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            role: 'model',
            text: mText,
            modelUsed: 'gemini-4-live',
            roleLabel: 'Live Voice',
            createdAt: new Date().toISOString(),
          });
        }
        return next;
      });
    }
    liveUserTurnRef.current = '';
    liveModelTurnRef.current = '';
    setLiveStreamingUser('');
    setLiveStreamingModel('');
  };

  const toggleLiveVoice = async () => {
    if (liveActive) {
      commitLiveTurnIfAny();
      stopLiveVoice();
      return;
    }
    setErrorInfo(null);
    const ctxParts = [
      fieldContext?.activeCrop ? `Crop: ${fieldContext.activeCrop}` : '',
      fieldContext?.plotName ? `Plot: ${fieldContext.plotName}` : '',
      fieldContext?.latestDiagnosis ? `Latest scan: ${fieldContext.latestDiagnosis}` : '',
      fieldContext?.weatherSummary ? `Weather: ${fieldContext.weatherSummary}` : '',
    ].filter(Boolean);

    try {
      setLiveActive(true);
      setLiveStatus('Connecting to Gemini Live...');
      liveVoiceRef.current = await connectLiveVoiceSession({
        language: lang,
        voiceName: liveVoiceName,
        contextSummary: ctxParts.join(' | '),
        onStatus: (s) => {
          setLiveStatus(s);
          if (s.toLowerCase().includes('ended')) {
            commitLiveTurnIfAny();
            setLiveActive(false);
            setLiveMuted(false);
          }
        },
        onInputTranscript: (txt) => {
          liveUserTurnRef.current = liveUserTurnRef.current
            ? `${liveUserTurnRef.current} ${txt}`.trim()
            : txt;
          setLiveStreamingUser(liveUserTurnRef.current);
        },
        onOutputTranscript: (txt) => {
          liveModelTurnRef.current = liveModelTurnRef.current
            ? `${liveModelTurnRef.current} ${txt}`.trim()
            : txt;
          setLiveStreamingModel(liveModelTurnRef.current);
        },
        onText: (txt) => {
          if (!liveModelTurnRef.current) {
            liveModelTurnRef.current = txt;
            setLiveStreamingModel(txt);
          }
        },
        onTurnComplete: () => {
          commitLiveTurnIfAny();
        },
        onError: (msg) => {
          setErrorInfo({ message: msg });
          stopLiveVoice();
        },
      });
    } catch (err: any) {
      stopLiveVoice();
      setErrorInfo({
        message: err?.message || 'Unable to start Gemini Live voice conversation.',
      });
    }
  };

  const handleLivePhotoAttach = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !liveVoiceRef.current) return;
    try {
      const compressed = await compressAndAssessImage(file, true);
      if (compressed.dataUrl && liveVoiceRef.current) {
        liveVoiceRef.current.sendVideoFrame(compressed.dataUrl, compressed.mimeType);
        liveVoiceRef.current.sendText('Please inspect this plant photo I just shared.');
        return;
      }
    } catch {
      // Fallback to raw FileReader if compression fails
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      if (dataUrl && liveVoiceRef.current) {
        liveVoiceRef.current.sendVideoFrame(dataUrl, file.type || 'image/jpeg');
        liveVoiceRef.current.sendText('Please inspect this plant photo I just shared.');
      }
    };
    reader.readAsDataURL(file);
  };

  const sendMessage = async (
    textOverride?: string,
    overrideMode?: ChatTaskMode,
    overrideRoleId?: ChatbotRoleId,
    overrideMaps?: boolean
  ) => {
    const cleanText = String(textOverride ?? input).trim();
    if (!cleanText || sending) return;

    const chosenRoleId = overrideRoleId ?? roleId;
    const chosenMode = overrideMode ?? mode;
    const chosenMaps = overrideMaps ?? enableMapsGrounding;

    setErrorInfo(null);
    if (!textOverride) {
      setInput('');
    }

    const userMsg: ChatMessageItem = {
      id: `u_${Date.now()}`,
      role: 'user',
      text: cleanText,
      createdAt: new Date().toISOString(),
    };

    const historySnapshot = messages.slice(-18).map((m) => ({
      role: m.role,
      text: m.text,
    }));

    setMessages((prev) => [...prev, userMsg]);
    setSending(true);

    try {
      const res = await apiFetch('/api/v1/chat', {
        method: 'POST',
        body: JSON.stringify({
          message: cleanText,
          history: historySnapshot,
          roleId: chosenRoleId,
          mode: chosenMode,
          language: lang,
          enableMapsGrounding: chosenMaps,
          lat: fieldContext?.lat,
          lng: fieldContext?.lng,
          fieldContext: {
            activeCrop: fieldContext?.activeCrop,
            plotName: fieldContext?.plotName,
            latestDiagnosis: fieldContext?.latestDiagnosis,
            weatherSummary: fieldContext?.weatherSummary,
          },
        }),
      });

      const assistantMsg: ChatMessageItem = {
        id: `m_${Date.now()}`,
        role: 'model',
        text: String(res.reply || '').trim() || 'No response returned.',
        modelUsed: res.modelUsed,
        resolvedMode: res.resolvedMode,
        roleLabel: res.roleLabel || getChatbotRole(chosenRoleId).shortLabel,
        mapsGrounded: Boolean(res.mapsGrounded),
        groundingPlaces: Array.isArray(res.groundingPlaces) ? res.groundingPlaces : [],
        groundingSources: Array.isArray(res.groundingSources) ? res.groundingSources : [],
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err: any) {
      const rawMsg = err?.message || 'Unable to reach Gemini chat assistant right now.';
      const errCode = typeof err?.code === 'string' ? err.code : undefined;
      if (errCode === 'GEMINI_API_KEY_NOT_CONFIGURED' || rawMsg.includes('GEMINI_API_KEY')) {
        setGeminiConfigured(false);
      }
      const isPaidKeyIssue =
        rawMsg.includes('requires a paid') ||
        rawMsg.includes('PAID_MODEL') ||
        rawMsg.includes('billing') ||
        rawMsg.includes('403') ||
        rawMsg.includes('429');
      setErrorInfo({
        message: rawMsg,
        code: errCode,
        fallbackSuggestion: isPaidKeyIssue ? 'general' : null,
        lastAttemptedPrompt: cleanText,
      });
    } finally {
      setSending(false);
    }
  };

  const runLocalKnowledgeLookup = async (rawQuery?: string) => {
    const query = String(rawQuery || input || fieldContext?.activeCrop || '').trim() || 'flower drop';
    setLookingUpDirectory(true);
    try {
      const [knowledgeSettled, mapsSettled] = await Promise.allSettled([
        apiFetch(`/api/v1/knowledge-base?crop=${encodeURIComponent(fieldContext?.activeCrop || '')}`),
        apiFetch('/api/v1/maps/extension-centers', {
          method: 'POST',
          body: JSON.stringify({
            lat: fieldContext?.lat ?? 15.8497,
            lng: fieldContext?.lng ?? 74.4977,
            language: lang,
            category: 'kvk',
            query,
          }),
        }),
      ]);

      const knowledgeRes = knowledgeSettled.status === 'fulfilled' ? knowledgeSettled.value : null;
      const mapsRes = mapsSettled.status === 'fulfilled' ? mapsSettled.value : null;
      const rawArticles: any[] = Array.isArray(knowledgeRes?.articles) ? knowledgeRes.articles : [];
      const tokens = query
        .toLowerCase()
        .split(/\s+/)
        .filter((t) => t.length >= 3);
      const matchedArticles =
        tokens.length > 0
          ? rawArticles.filter((a) => {
              const hay = `${a.title || ''} ${a.crop || ''} ${a.description || a.summary || ''}`.toLowerCase();
              return tokens.some((tok) => hay.includes(tok));
            })
          : rawArticles;
      const articles = (matchedArticles.length > 0 ? matchedArticles : rawArticles).slice(0, 3);
      const places: ChatGroundedPlace[] = Array.isArray(mapsRes?.places) ? mapsRes.places.slice(0, 4) : [];

      const parts: string[] = [];
      if (articles.length > 0) {
        parts.push(
          'Matching crop & extension advisories:\n' +
            articles
              .map(
                (a, idx) =>
                  `${idx + 1}. ${a.title}${a.description || a.summary ? ` — ${a.description || a.summary}` : ''}`
              )
              .join('\n')
        );
      }
      if (mapsRes?.markdown) {
        parts.push(String(mapsRes.markdown).trim());
      }
      const replyText =
        parts.join('\n\n') ||
        `No matching local knowledge records were found for "${query}". Try searching by crop name (e.g., Tomato, Jasmine, Rose, Chilli) or open the Weather & Map tab to browse nearby KVK centers.`;

      setMessages((prev) => [
        ...prev,
        {
          id: `m_dir_${Date.now()}`,
          role: 'model',
          text: replyText,
          modelUsed: mapsRes?.modelUsed || 'local-knowledge-directory',
          roleLabel: 'Local Knowledge & KVK Directory',
          mapsGrounded: places.length > 0,
          groundingPlaces: places,
          createdAt: new Date().toISOString(),
        },
      ]);
    } finally {
      setLookingUpDirectory(false);
    }
  };

  useEffect(() => {
    if (!externalPromptRequest || !externalPromptRequest.prompt) return;
    setOpen(true);
    if (externalPromptRequest.roleId) setRoleId(externalPromptRequest.roleId);
    if (externalPromptRequest.mode) setMode(externalPromptRequest.mode);
    if (typeof externalPromptRequest.enableMapsGrounding === 'boolean') {
      setEnableMapsGrounding(externalPromptRequest.enableMapsGrounding);
    }
    void sendMessage(
      externalPromptRequest.prompt,
      externalPromptRequest.mode,
      externalPromptRequest.roleId,
      externalPromptRequest.enableMapsGrounding
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalPromptRequest?.id]);

  useEffect(() => {
    if (openTriggerNonce && openTriggerNonce > 0) {
      setOpen(true);
    }
  }, [openTriggerNonce]);

  const handleClearChat = () => {
    setMessages([]);
    setErrorInfo(null);
    try {
      window.localStorage.removeItem(CHAT_STORAGE_KEY);
    } catch {
      // Ignore
    }
  };

  const handleRoleChange = (nextRole: ChatbotRoleId) => {
    setRoleId(nextRole);
    const spec = getChatbotRole(nextRole);
    // Only auto-switch to paid modes if explicitly desired; keep free-tier friendly when default is fast/general
    if (spec.defaultMode === 'fast' || spec.defaultMode === 'general') {
      setMode(spec.defaultMode);
    } else {
      setMode(spec.defaultMode);
    }
  };

  return (
    <>
      {/* Compact Floating Launcher (hidden on mobile where top bar & action bar expose Plant Doctor directly) */}
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open Plant Doctor Gemini Chat"
          className="hidden md:flex fixed bottom-6 right-6 z-40 min-h-[46px] px-4 py-2 rounded-xl bg-[#1B4332] hover:bg-[#14241C] text-white text-xs font-semibold border border-[#2D6A4F]/50 shadow-lg items-center gap-2 smooth-transition cursor-pointer whitespace-nowrap shrink-0 print:hidden"
        >
          <MessageSquare className="w-4 h-4 shrink-0" />
          <span>Plant Doctor Chat</span>
        </button>
      )}

      {/* Multi-Turn Gemini Chat Drawer */}
      {open && (
        <aside
          aria-label="BloomGuard Gemini Multi-Turn Agronomy Chat"
          className="fixed inset-y-0 right-0 z-50 w-full sm:w-[440px] md:w-[480px] bg-[#F7F6F2] border-l border-[#E2E4DC] shadow-2xl flex flex-col print:hidden"
        >
          {/* Drawer Header */}
          <div className="bg-white border-b border-[#E2E4DC] px-4 py-3.5 flex items-center justify-between gap-3">
            <div className="min-w-0 flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#EFF4EE] border border-[#D3E0D4] flex items-center justify-center shrink-0">
                <Bot className="w-4 h-4 text-[#1B4332]" />
              </div>
              <div className="min-w-0">
                <h2 className="font-display text-sm font-bold text-[#14241C] truncate">
                  BloomGuard Agronomy Chat
                </h2>
                <p className="text-[11px] text-[#515C54] truncate">
                  {activeRoleSpec.label}
                  {fieldContext?.activeCrop ? ` · ${fieldContext.activeCrop}` : ''}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => void toggleLiveVoice()}
                title={liveActive ? 'End Live Voice conversation' : 'Start real-time Live Voice conversation'}
                className={`min-h-[40px] px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap smooth-transition ${
                  liveActive
                    ? 'bg-rose-700 text-white hover:bg-rose-800'
                    : 'bg-[#1B4332] text-white hover:bg-[#14241C]'
                }`}
              >
                {liveActive ? <PhoneOff className="w-3.5 h-3.5" /> : <PhoneCall className="w-3.5 h-3.5" />}
                <span>{liveActive ? 'End Voice' : 'Live Voice'}</span>
              </button>
              <button
                type="button"
                onClick={handleClearChat}
                title="Start new conversation"
                className="min-h-[40px] px-2.5 py-1.5 rounded-lg border border-[#CDD2C5] bg-white hover:bg-[#FAF9F5] text-xs font-semibold text-[#14241C] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap smooth-transition"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">New Chat</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  stopLiveVoice();
                  setOpen(false);
                }}
                aria-label="Close chat panel"
                className="min-h-[40px] min-w-[40px] rounded-lg border border-[#CDD2C5] bg-white hover:bg-[#FAF9F5] text-[#515C54] flex items-center justify-center cursor-pointer smooth-transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Live Voice Session Bar (gemini-4-live) */}
          {liveActive && (
            <div className="bg-[#EFF4EE] border-b border-[#C8DAC8] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 animate-pulse shrink-0" />
                <div className="min-w-0">
                  <div className="font-semibold text-[#14241C] truncate">
                    Live Voice (gemini-4-live) · {liveVoiceName}
                  </div>
                  <div className="text-[11px] text-[#515C54] truncate">
                    {liveStatus || 'Listening — speak naturally'}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <input
                  aria-label="Attach plant photo to live voice conversation"
                  ref={livePhotoInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleLivePhotoAttach}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => livePhotoInputRef.current?.click()}
                  title="Share a plant photo into live voice conversation"
                  className="min-h-[34px] px-2.5 rounded-lg border border-[#B6CEB7] bg-white text-[#1B4332] font-semibold inline-flex items-center gap-1 cursor-pointer hover:bg-[#FAF9F5]"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>Show Plant</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = !liveMuted;
                    setLiveMuted(next);
                    liveVoiceRef.current?.setMuted(next);
                  }}
                  className={`min-h-[34px] px-2.5 rounded-lg border font-semibold inline-flex items-center gap-1 cursor-pointer ${
                    liveMuted
                      ? 'border-amber-300 bg-amber-50 text-amber-900'
                      : 'border-[#B6CEB7] bg-white text-[#14241C]'
                  }`}
                >
                  {liveMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5 text-[#1B4332]" />}
                  <span>{liveMuted ? 'Muted' : 'Mute'}</span>
                </button>
              </div>
            </div>
          )}

          {/* Role & Task Model Controls */}
          <div className="bg-[#FAF9F5] border-b border-[#E2E4DC] px-4 py-2.5 space-y-2">
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Chatbot specialist role">
              {CHATBOT_ROLES.map((r) => {
                const active = roleId === r.id;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => handleRoleChange(r.id)}
                    className={`min-h-[36px] px-2.5 py-1 rounded-lg text-[11px] font-semibold smooth-transition cursor-pointer whitespace-nowrap shrink-0 border ${
                      active
                        ? 'bg-[#1B4332] border-[#1B4332] text-white'
                        : 'bg-white border-[#E2E4DC] text-[#515C54] hover:border-[#CDD2C5] hover:text-[#14241C]'
                    }`}
                  >
                    {r.shortLabel}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-2 text-[11px]">
              <label className="flex items-center gap-1.5 text-[#515C54] font-medium min-w-0 flex-1">
                <span className="shrink-0">Model:</span>
                <select
                  value={mode}
                  onChange={(e) => setMode(e.target.value as ChatTaskMode)}
                  className="min-h-[36px] px-2 py-1 rounded-lg border border-[#CDD2C5] bg-white text-[#14241C] font-semibold text-[11px] truncate flex-1"
                >
                  {CHAT_MODEL_MODES.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                      {m.requiresPaidKey ? ' [Paid Key]' : ''}
                    </option>
                  ))}
                </select>
              </label>
              <select
                aria-label="Select live voice preset"
                value={liveVoiceName}
                disabled={liveActive}
                onChange={(e) => setLiveVoiceName(e.target.value)}
                title="Live Voice preset"
                className="min-h-[36px] px-2 py-1 rounded-lg border border-[#CDD2C5] bg-white text-[#14241C] font-semibold text-[11px] disabled:opacity-60"
              >
                <option value="Zephyr">Voice: Zephyr</option>
                <option value="Kore">Voice: Kore</option>
                <option value="Puck">Voice: Puck</option>
                <option value="Charon">Voice: Charon</option>
                <option value="Fenrir">Voice: Fenrir</option>
              </select>
              <button
                type="button"
                onClick={() => setEnableMapsGrounding((v) => !v)}
                className={`min-h-[36px] px-2.5 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 smooth-transition ${
                  enableMapsGrounding
                    ? 'border-[#B6CEB7] bg-[#EFF4EE] text-[#1B4332]'
                    : 'border-[#CDD2C5] bg-white text-[#515C54]'
                }`}
              >
                <Compass className="w-3.5 h-3.5" />
                <span>Maps Grounding</span>
              </button>
            </div>
          </div>

          {/* Missing GEMINI_API_KEY Notice */}
          {geminiConfigured === false && (
            <div className="bg-amber-50 border-b border-amber-200 px-4 py-2.5 text-xs text-amber-950 space-y-2">
              <div>
                <span className="font-semibold">Gemini chat needs an API key:</span> Add{' '}
                <code className="font-mono font-semibold">GEMINI_API_KEY</code> in{' '}
                <strong>Settings &gt; Secrets</strong> to enable multi-turn Gemini chat and Live Voice.
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={checkingCapabilities}
                  onClick={() => void refreshCapabilities()}
                  className="min-h-[32px] px-2.5 py-1 rounded-lg border border-amber-300 bg-white hover:bg-amber-100/60 text-[11px] font-semibold text-amber-950 cursor-pointer disabled:opacity-60"
                >
                  {checkingCapabilities ? 'Checking...' : 'Recheck Status'}
                </button>
                <button
                  type="button"
                  disabled={lookingUpDirectory}
                  onClick={() => void runLocalKnowledgeLookup()}
                  className="min-h-[32px] px-2.5 py-1 rounded-lg bg-[#1B4332] hover:bg-[#14241C] text-[11px] font-semibold text-white cursor-pointer disabled:opacity-60"
                >
                  {lookingUpDirectory ? 'Searching...' : 'Search Local Knowledge & KVKs'}
                </button>
              </div>
            </div>
          )}

          {/* Scrollable Multi-Turn Conversation Thread */}
          <div
            ref={scrollContainerRef}
            className="flex-1 overflow-y-auto px-4 py-4 space-y-3"
          >
            {messages.length === 0 ? (
              <div className="rounded-xl border border-[#E2E4DC] bg-white p-4 space-y-3 shadow-xs">
                <div>
                  <div className="text-xs font-bold text-[#14241C]">{activeRoleSpec.label}</div>
                  <p className="text-xs text-[#515C54] mt-0.5 leading-relaxed">{activeRoleSpec.tagline}</p>
                </div>
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-[#515C54]">
                    Suggested questions
                  </div>
                  <div className="flex flex-col gap-1.5">
                    {activeRoleSpec.starterPrompts.map((promptText, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => void sendMessage(promptText)}
                        className="text-left px-3 py-2.5 rounded-lg border border-[#E2E4DC] bg-[#FAF9F5] hover:border-[#1B4332] hover:bg-white text-xs text-[#14241C] smooth-transition cursor-pointer"
                      >
                        {promptText}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${
                    msg.role === 'user' ? 'items-end' : 'items-start'
                  }`}
                >
                  <div
                    className={`max-w-[90%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed ${
                      msg.role === 'user'
                        ? 'bg-[#1B4332] text-white'
                        : 'bg-white border border-[#E2E4DC] text-[#14241C]'
                    }`}
                  >
                    <div className="whitespace-pre-wrap break-words">{msg.text}</div>

                    {/* Google Maps Grounding Links inside Assistant Turn */}
                    {msg.role === 'model' &&
                      Array.isArray(msg.groundingPlaces) &&
                      msg.groundingPlaces.length > 0 && (
                        <div className="mt-3 pt-2.5 border-t border-[#E2E4DC] space-y-1.5">
                          <div className="text-[11px] font-semibold text-[#1B4332] flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5" />
                            <span>Grounded Google Maps Locations</span>
                          </div>
                          {msg.groundingPlaces.map((place, pIdx) => {
                            const href = safeMapsUrl(place.uri);
                            return (
                              <div
                                key={pIdx}
                                className="rounded-lg border border-[#E2E4DC] bg-[#FAF9F5] p-2 space-y-0.5"
                              >
                                {href ? (
                                  <a
                                    href={href}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="font-semibold text-[#1B4332] hover:underline inline-flex items-center gap-1"
                                  >
                                    <span>{place.title}</span>
                                    <ExternalLink className="w-3 h-3 shrink-0" />
                                  </a>
                                ) : (
                                  <span className="font-semibold text-[#14241C]">
                                    {place.title}
                                  </span>
                                )}
                                {Array.isArray(place.snippets) &&
                                  place.snippets.slice(0, 2).map((snip, sIdx) => (
                                    <p key={sIdx} className="text-[11px] text-[#515C54]">
                                      {snip}
                                    </p>
                                  ))}
                              </div>
                            );
                          })}
                        </div>
                      )}
                  </div>

                  {/* Clean Unboxed Turn Metadata */}
                  <div className="mt-1 px-1 text-[11px] text-[#6B766E] flex items-center gap-1.5">
                    <span>{msg.role === 'user' ? 'You' : msg.roleLabel || 'Assistant'}</span>
                    {msg.modelUsed && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{msg.modelUsed}</span>
                      </>
                    )}
                    {msg.mapsGrounded && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>Google Maps</span>
                      </>
                    )}
                  </div>
                </div>
              ))
            )}

            {liveStreamingUser && (
              <div className="flex flex-col items-end">
                <div className="max-w-[90%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed bg-[#1B4332]/85 text-white">
                  {liveStreamingUser}
                </div>
                <div className="mt-1 px-1 text-[11px] text-[#6B766E]">You · Speaking live</div>
              </div>
            )}

            {liveStreamingModel && (
              <div className="flex flex-col items-start">
                <div className="max-w-[90%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed bg-white border border-[#B6CEB7] text-[#14241C]">
                  {liveStreamingModel}
                </div>
                <div className="mt-1 px-1 text-[11px] text-[#1B4332] font-mono">
                  Live Voice · gemini-4-live
                </div>
              </div>
            )}

            {sending && (
              <div className="flex items-center gap-2 text-xs text-[#515C54] bg-white border border-[#E2E4DC] rounded-xl px-3.5 py-2.5 w-fit">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1B4332]" />
                <span>Thinking with Gemini...</span>
              </div>
            )}

            {errorInfo && (
              <div className="rounded-xl border border-[#E9D19B] bg-[#FEF8EC] p-3 text-xs text-[#78350F] space-y-2">
                <div>{errorInfo.message}</div>
                <div className="flex flex-wrap items-center gap-2">
                  {(errorInfo.code === 'GEMINI_API_KEY_NOT_CONFIGURED' ||
                    errorInfo.message.includes('GEMINI_API_KEY')) && (
                    <>
                      <button
                        type="button"
                        disabled={checkingCapabilities}
                        onClick={async () => {
                          const ok = await refreshCapabilities();
                          if (ok && errorInfo.lastAttemptedPrompt) {
                            void sendMessage(errorInfo.lastAttemptedPrompt);
                          }
                        }}
                        className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[#D8C28A] bg-white text-[#78350F] font-semibold cursor-pointer whitespace-nowrap disabled:opacity-60"
                      >
                        {checkingCapabilities ? 'Checking...' : 'Recheck & Retry'}
                      </button>
                      <button
                        type="button"
                        disabled={lookingUpDirectory}
                        onClick={() => void runLocalKnowledgeLookup(errorInfo.lastAttemptedPrompt)}
                        className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#1B4332] text-white font-semibold cursor-pointer whitespace-nowrap disabled:opacity-60"
                      >
                        {lookingUpDirectory ? 'Searching...' : 'Search KVK & Crop Knowledge'}
                      </button>
                    </>
                  )}
                  {errorInfo.fallbackSuggestion && errorInfo.lastAttemptedPrompt && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode('general');
                        void sendMessage(errorInfo.lastAttemptedPrompt, 'general');
                      }}
                      className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#1B4332] text-white font-semibold cursor-pointer whitespace-nowrap"
                    >
                      Retry with General (gemini-4-hydrogen)
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Message Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (liveActive && liveVoiceRef.current && input.trim()) {
                const txt = input.trim();
                setInput('');
                liveVoiceRef.current.sendText(txt);
                setMessages((prev) => [
                  ...prev,
                  { id: `u_${Date.now()}`, role: 'user', text: txt, createdAt: new Date().toISOString() },
                ]);
                return;
              }
              void sendMessage();
            }}
            className="bg-white border-t border-[#E2E4DC] p-3 space-y-2"
          >
            <div className="flex items-end gap-2">
              <textarea
                aria-label="Ask Plant Doctor message"
                rows={2}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    if (liveActive && liveVoiceRef.current && input.trim()) {
                      const txt = input.trim();
                      setInput('');
                      liveVoiceRef.current.sendText(txt);
                      setMessages((prev) => [
                        ...prev,
                        { id: `u_${Date.now()}`, role: 'user', text: txt, createdAt: new Date().toISOString() },
                      ]);
                    } else {
                      void sendMessage();
                    }
                  }
                }}
                placeholder={
                  liveActive
                    ? 'Speak naturally or type a follow-up into the live voice session...'
                    : `Ask ${activeRoleSpec.shortLabel} about symptoms, flower drop, IPM, or nearby KVKs...`
                }
                className="flex-1 resize-none rounded-xl border border-[#CDD2C5] bg-[#FAF9F5] px-3 py-2 text-xs text-[#14241C] focus:outline-none focus:border-[#1B4332]"
              />
              <button
                type="submit"
                disabled={sending || !input.trim()}
                aria-label="Send message"
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1B4332] hover:bg-[#14241C] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Send</span>
              </button>
            </div>
          </form>
        </aside>
      )}
    </>
  );
};
