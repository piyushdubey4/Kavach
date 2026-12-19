import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  ExternalLink,
  FileDown,
  Loader2,
  PhoneCall,
  Share2,
  ShieldAlert,
  Square,
  Volume2,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { downloadVerdictPdf } from '../lib/pdfReport';
import {
  SUPPORTED_LANGUAGES,
  type FamilyLinkRecord,
  type ScamAnalysisResult,
  type SpeakResponsePayload,
} from '../shared/types';

interface VerdictPanelProps {
  result: ScamAnalysisResult | null;
  isAnalyzing: boolean;
  savedCheckId: string | null;
  user: User | null;
  activeLinks: FamilyLinkRecord[];
  familyNotified: boolean;
  onAlertFamily: (link: FamilyLinkRecord) => Promise<void>;
  onRequireSignIn: () => void;
  onOpenFamilyTab: () => void;
}

export function VerdictPanel({
  result,
  isAnalyzing,
  savedCheckId,
  user,
  activeLinks,
  familyNotified,
  onAlertFamily,
  onRequireSignIn,
  onOpenFamilyTab,
}: VerdictPanelProps) {
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isAudioPlaying, setIsAudioPlaying] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [cachedAudioKey, setCachedAudioKey] = useState<string>('');
  const [cachedAudioUrl, setCachedAudioUrl] = useState<string | null>(null);

  const [alertSending, setAlertSending] = useState(false);
  const [alertFeedback, setAlertFeedback] = useState<string | null>(null);
  const [confirmGuardianId, setConfirmGuardianId] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      if (cachedAudioUrl) {
        URL.revokeObjectURL(cachedAudioUrl);
      }
    };
  }, [cachedAudioUrl]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    setIsAudioPlaying(false);
    setAudioError(null);
    setAlertFeedback(null);
    setConfirmGuardianId(null);
  }, [result]);

  async function handleListenAloud() {
    if (!result) return;
    setAudioError(null);

    if (isAudioPlaying && audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      setIsAudioPlaying(false);
      return;
    }

    const script = result.spokenScript || result.explanation;
    const key = `${result.language}:${script}`;

    if (cachedAudioUrl && cachedAudioKey === key) {
      playAudioUrl(cachedAudioUrl);
      return;
    }

    setIsSpeaking(true);
    try {
      const response = await fetch('/api/speak', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: script, language: result.language }),
      });
      const rawText = await response.text();
      let data: (SpeakResponsePayload & { error?: string }) | null = null;
      try {
        data = JSON.parse(rawText) as SpeakResponsePayload & { error?: string };
      } catch {
        throw new Error('Speech service returned an unexpected response.');
      }
      if (!response.ok || !data?.audioBase64) {
        throw new Error(data?.error || 'Could not generate voice audio.');
      }

      const byteChars = atob(data.audioBase64);
      const byteArray = new Uint8Array(byteChars.length);
      for (let i = 0; i < byteChars.length; i++) {
        byteArray[i] = byteChars.charCodeAt(i);
      }
      const blob = new Blob([byteArray], { type: data.mimeType || 'audio/wav' });
      const url = URL.createObjectURL(blob);

      if (cachedAudioUrl) {
        URL.revokeObjectURL(cachedAudioUrl);
      }
      setCachedAudioKey(key);
      setCachedAudioUrl(url);
      playAudioUrl(url);
    } catch (err) {
      setAudioError(err instanceof Error ? err.message : 'Voice playback unavailable.');
    } finally {
      setIsSpeaking(false);
    }
  }

  function playAudioUrl(url: string) {
    if (audioRef.current) {
      audioRef.current.pause();
    }
    const audio = new Audio(url);
    audioRef.current = audio;
    audio.onended = () => setIsAudioPlaying(false);
    audio.onerror = () => {
      setIsAudioPlaying(false);
      setAudioError('Audio playback failed on this browser.');
    };
    setIsAudioPlaying(true);
    void audio.play().catch(() => {
      setIsAudioPlaying(false);
      setAudioError('Tap Listen again to allow audio playback.');
    });
  }

  async function handleConfirmFamilyAlert(link: FamilyLinkRecord) {
    setAlertSending(true);
    setAlertFeedback(null);
    try {
      await onAlertFamily(link);
      setConfirmGuardianId(null);
      setAlertFeedback(`Alert sent to ${link.guardianName || 'your family guardian'}.`);
    } catch (err) {
      setAlertFeedback(err instanceof Error ? err.message : 'Could not send alert.');
    } finally {
      setAlertSending(false);
    }
  }

  if (isAnalyzing) {
    return (
      <section className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 flex flex-col items-center justify-center min-h-[360px] text-center">
        <Loader2 className="w-10 h-10 text-amber-600 animate-spin mb-4" />
        <h2 className="text-xl font-bold text-slate-900 mb-2">Checking for scam signs...</h2>
        <p className="text-sm text-slate-600 max-w-sm leading-relaxed">
          Kavach is inspecting text, screenshot visuals, PDF notices, or voice cues for urgency threats, fake links, and OTP or UPI PIN traps.
        </p>
      </section>
    );
  }

  if (!result) {
    return (
      <section className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 flex flex-col justify-between min-h-[360px]">
        <div>
          <p className="text-xs font-semibold tracking-wide text-amber-700 mb-2">
            How Kavach protects your family
          </p>
          <h2 className="text-2xl font-bold text-slate-900 mb-4">
            Clear answers before money leaves the bank
          </h2>
          <div className="divide-y divide-slate-100">
            <div className="py-3.5">
              <p className="text-sm font-semibold text-slate-900">
                1. Share text, screenshot, PDF notice, or call audio
              </p>
              <p className="text-sm text-slate-600 mt-0.5">
                Paste an SMS/WhatsApp message, upload or paste a screenshot, attach a suspicious PDF warrant/bill, or record a call clip.
              </p>
            </div>
            <div className="py-3.5">
              <p className="text-sm font-semibold text-slate-900">2. Listen in your own language</p>
              <p className="text-sm text-slate-600 mt-0.5">
                Hear calm, plain-language reasons in Hindi, English, Marathi, Tamil, Telugu, Bengali, Gujarati, or Kannada.
              </p>
            </div>
            <div className="py-3.5">
              <p className="text-sm font-semibold text-slate-900">
                3. Download PDF report & alert family safely
              </p>
              <p className="text-sm text-slate-600 mt-0.5">
                Save a clean PDF verdict report or notify a linked family guardian—always with your explicit confirmation.
              </p>
            </div>
          </div>
        </div>

        <div className="mt-6 pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
          <span>Emergency India Cyber Helpline</span>
          <span className="font-mono font-semibold text-slate-900 tabular-nums">
            1930 · cybercrime.gov.in
          </span>
        </div>
      </section>
    );
  }

  const langInfo = SUPPORTED_LANGUAGES.find((l) => l.code === result.language);
  const verdictStyles =
    result.verdict === 'Scam'
      ? {
          bannerBg: 'bg-red-50 border-red-200',
          titleColor: 'text-red-900',
          badgeColor: 'text-red-700',
          Icon: ShieldAlert,
          label: 'Likely Scam — Do Not Pay or Share OTP',
        }
      : result.verdict === 'Suspicious'
        ? {
            bannerBg: 'bg-amber-50 border-amber-200',
            titleColor: 'text-amber-950',
            badgeColor: 'text-amber-800',
            Icon: AlertTriangle,
            label: 'Suspicious — Pause and Verify',
          }
        : {
            bannerBg: 'bg-emerald-50 border-emerald-200',
            titleColor: 'text-emerald-950',
            badgeColor: 'text-emerald-800',
            Icon: CheckCircle2,
            label: 'Looks Safe — Stay Alert',
          };

  const VerdictIcon = verdictStyles.Icon;
  const shareSummary = `Kavach Check (${result.verdict}): ${result.headline}. ${result.explanation}`;
  const whatsappShareHref = `https://wa.me/?text=${encodeURIComponent(shareSummary)}`;

  return (
    <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
      <div className={`p-6 border-b ${verdictStyles.bannerBg}`}>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold mb-2">
          <span className={`inline-flex items-center gap-1.5 ${verdictStyles.badgeColor}`}>
            <VerdictIcon className="w-4 h-4 shrink-0" />
            <span>{verdictStyles.label}</span>
          </span>
          <span className="font-mono text-slate-700 tabular-nums">
            {result.scamCategory} · Risk {result.riskScore}/100 · {langInfo?.label}
          </span>
        </div>

        <h2 className={`text-2xl font-extrabold leading-snug ${verdictStyles.titleColor}`}>
          {result.headline}
        </h2>
        <p className="text-base text-slate-800 leading-relaxed mt-2.5">{result.explanation}</p>

        <div className="mt-5 flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void handleListenAloud()}
            disabled={isSpeaking}
            className="inline-flex items-center gap-2 min-h-[48px] px-5 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isSpeaking ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                <span>Preparing voice...</span>
              </>
            ) : isAudioPlaying ? (
              <>
                <Square className="w-4 h-4 shrink-0" />
                <span>Stop audio</span>
              </>
            ) : (
              <>
                <Volume2 className="w-4 h-4 shrink-0" />
                <span>Listen in {langInfo?.nativeLabel || 'Language'}</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => downloadVerdictPdf(result)}
            className="inline-flex items-center gap-2 min-h-[48px] px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-800 text-sm font-semibold hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileDown className="w-4 h-4 shrink-0" />
            <span>Download PDF</span>
          </button>

          <a
            href={whatsappShareHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 min-h-[48px] px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-800 text-sm font-semibold hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Share2 className="w-4 h-4 shrink-0" />
            <span>Share on WhatsApp</span>
          </a>
        </div>

        {audioError && (
          <p className="mt-3 text-xs font-medium text-red-700" role="alert">
            {audioError}
          </p>
        )}
      </div>

      <div className="p-6 divide-y divide-slate-100">
        {result.redFlags.length > 0 && (
          <div className="pb-5">
            <h3 className="text-sm font-bold text-slate-900 mb-2.5">What Kavach noticed</h3>
            <ul className="space-y-2">
              {result.redFlags.map((flag, idx) => (
                <li key={idx} className="text-sm text-slate-700 flex items-start gap-2.5">
                  <span className="font-mono text-xs text-slate-400 mt-0.5 tabular-nums">
                    0{idx + 1}.
                  </span>
                  <span>{flag}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="py-5">
          <h3 className="text-sm font-bold text-slate-900 mb-2.5">What to do right now</h3>
          <ul className="space-y-2">
            {result.nextSteps.map((step, idx) => (
              <li key={idx} className="text-sm text-slate-700 flex items-start gap-2.5">
                <span className="font-mono text-xs text-amber-700 mt-0.5 tabular-nums">
                  {idx + 1}.
                </span>
                <span>{step}</span>
              </li>
            ))}
          </ul>

          {result.verdict !== 'Looks safe' && (
            <div className="mt-4 pt-4 border-t border-slate-100 flex flex-wrap items-center gap-3">
              <a
                href="tel:1930"
                className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-xl bg-red-600 text-white text-sm font-semibold hover:bg-red-700 transition-colors whitespace-nowrap shrink-0"
              >
                <PhoneCall className="w-4 h-4 shrink-0" />
                <span>Call 1930 Helpline</span>
              </a>
              <a
                href="https://cybercrime.gov.in"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 bg-white text-slate-800 text-sm font-semibold hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                <span>Report on cybercrime.gov.in</span>
                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              </a>
            </div>
          )}
        </div>

        {result.verdict !== 'Looks safe' && (
          <div className="pt-5">
            <h3 className="text-sm font-bold text-slate-900 mb-1.5">Family Shield Alert</h3>
            {!user ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-slate-600">
                  Sign in with Google to save this check and notify a linked family guardian.
                </p>
                <button
                  type="button"
                  onClick={onRequireSignIn}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Sign in to alert family
                </button>
              </div>
            ) : activeLinks.length === 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-slate-600">
                  No active family guardian linked yet. Create an invite code in Family Shield.
                </p>
                <button
                  type="button"
                  onClick={onOpenFamilyTab}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 bg-white text-slate-800 text-sm font-semibold hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Set up Family Shield
                </button>
              </div>
            ) : familyNotified ? (
              <p className="text-sm font-medium text-emerald-700">
                Family guardian notified for this check.
              </p>
            ) : !savedCheckId ? (
              <p className="text-sm text-slate-600">Saving check to your account...</p>
            ) : (
              <div className="space-y-3">
                <p className="text-sm text-slate-600">
                  Send an in-app alert to your trusted guardian (requires your confirmation):
                </p>
                <div className="flex flex-wrap gap-2.5">
                  {activeLinks.map((link) => {
                    const isConfirming = confirmGuardianId === link.id;
                    return isConfirming ? (
                      <div key={link.id} className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={alertSending}
                          onClick={() => void handleConfirmFamilyAlert(link)}
                          className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-xl bg-amber-600 text-white text-sm font-semibold hover:bg-amber-700 disabled:opacity-60 transition-colors cursor-pointer"
                        >
                          <BellRing className="w-4 h-4 shrink-0" />
                          <span>
                            {alertSending
                              ? 'Sending...'
                              : `Confirm alert to ${link.guardianName}`}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmGuardianId(null)}
                          className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        key={link.id}
                        type="button"
                        onClick={() => setConfirmGuardianId(link.id)}
                        className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 bg-white text-slate-800 text-sm font-semibold hover:bg-slate-50 transition-colors cursor-pointer"
                      >
                        <BellRing className="w-4 h-4 shrink-0" />
                        <span>Alert {link.guardianName}</span>
                      </button>
                    );
                  })}
                </div>
                {alertFeedback && (
                  <p className="text-sm font-medium text-emerald-700">{alertFeedback}</p>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
