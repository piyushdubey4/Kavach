import { useCallback, useEffect, useRef, useState, type ClipboardEvent } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  FileAudio,
  FileText,
  ImagePlus,
  Loader2,
  MessageSquareText,
  Mic,
  ShieldCheck,
  Square,
  Upload,
  X,
} from 'lucide-react';
import { auth, signInWithGoogle, signOutUser } from './lib/firebase';
import {
  acceptFamilyInvite,
  acknowledgeFamilyAlert,
  createFamilyInvite,
  deleteScamCheck,
  ensureUserProfile,
  fetchUserFamilyLinks,
  revokeFamilyLink,
  saveScamCheck,
  sendFamilyAlert,
  subscribeGuardianAlerts,
  subscribeUserChecks,
} from './lib/firestoreStore';
import { SCAM_SAMPLES } from './shared/samples';
import {
  SUPPORTED_LANGUAGES,
  type FamilyAlertRecord,
  type FamilyLinkRecord,
  type InputType,
  type SavedScamCheck,
  type ScamAnalysisResult,
  type ScamSample,
  type SupportedLanguage,
} from './shared/types';
import { TopNav, type ActiveTab } from './components/TopNav';
import { VerdictPanel } from './components/VerdictPanel';
import { FamilyShieldPanel } from './components/FamilyShieldPanel';
import { HistoryPanel } from './components/HistoryPanel';
import { SamplesPanel } from './components/SamplesPanel';
import { DeckPanel } from './components/DeckPanel';

const MAX_FILE_BYTES = 8 * 1024 * 1024;

interface UploadedMedia {
  name: string;
  mimeType: string;
  base64: string;
  previewUrl: string;
}

function readBlobAsBase64(blob: Blob): Promise<{ base64: string; dataUrl: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const commaIdx = dataUrl.indexOf(',');
      if (commaIdx === -1) {
        reject(new Error('Failed to read uploaded file.'));
        return;
      }
      resolve({
        base64: dataUrl.slice(commaIdx + 1),
        dataUrl,
      });
    };
    reader.onerror = () => reject(new Error('Could not read file from device.'));
    reader.readAsDataURL(blob);
  });
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('checker');
  const [language, setLanguage] = useState<SupportedLanguage>('hi');
  const [inputType, setInputType] = useState<InputType>('text');

  const [textInput, setTextInput] = useState('');
  const [imageFile, setImageFile] = useState<UploadedMedia | null>(null);
  const [pdfFile, setPdfFile] = useState<UploadedMedia | null>(null);
  const [audioFile, setAudioFile] = useState<UploadedMedia | null>(null);

  const [isRecording, setIsRecording] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [result, setResult] = useState<ScamAnalysisResult | null>(null);
  const [savedCheckId, setSavedCheckId] = useState<string | null>(null);
  const [currentNotified, setCurrentNotified] = useState(false);

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [checks, setChecks] = useState<SavedScamCheck[]>([]);
  const [familyLinks, setFamilyLinks] = useState<FamilyLinkRecord[]>([]);
  const [guardianAlerts, setGuardianAlerts] = useState<FamilyAlertRecord[]>([]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setChecks([]);
        setFamilyLinks([]);
        setGuardianAlerts([]);
      }
    });
    return unsubscribe;
  }, []);

  const refreshFamilyLinks = useCallback(async (uid: string) => {
    try {
      const links = await fetchUserFamilyLinks(uid);
      setFamilyLinks(links);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Could not load family links.');
    }
  }, []);

  useEffect(() => {
    if (!authReady || !user) return;
    void refreshFamilyLinks(user.uid);
    const unsubChecks = subscribeUserChecks(user.uid, setChecks, (msg) => setAuthError(msg));
    const unsubAlerts = subscribeGuardianAlerts(user.uid, setGuardianAlerts, (msg) =>
      setAuthError(msg)
    );
    return () => {
      unsubChecks();
      unsubAlerts();
    };
  }, [authReady, user, refreshFamilyLinks]);

  useEffect(() => {
    if (!authReady || !user) return;
    void ensureUserProfile(user, language).catch((err) => {
      console.warn('Profile sync warning:', err);
    });
  }, [authReady, user, language]);

  useEffect(() => {
    return () => {
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  useEffect(() => {
    const urlToCleanup = pdfFile?.previewUrl;
    return () => {
      if (urlToCleanup && urlToCleanup.startsWith('blob:')) {
        URL.revokeObjectURL(urlToCleanup);
      }
    };
  }, [pdfFile?.previewUrl]);

  async function handleSignIn() {
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google sign-in failed.');
    }
  }

  async function handleSignOut() {
    setAuthError(null);
    try {
      await signOutUser();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-out failed.');
    }
  }

  async function handleImagePick(file: File | undefined) {
    if (!file) return;
    setAnalyzeError(null);
    if (file.size > MAX_FILE_BYTES) {
      setAnalyzeError('Screenshot must be 8 MB or smaller.');
      return;
    }
    try {
      const { base64, dataUrl } = await readBlobAsBase64(file);
      setImageFile({
        name: file.name || 'pasted-screenshot.png',
        mimeType: file.type || 'image/png',
        base64,
        previewUrl: dataUrl,
      });
    } catch (err) {
      setAnalyzeError(err instanceof Error ? err.message : 'Could not read image.');
    }
  }

  function handlePasteScreenshot(e: ClipboardEvent<HTMLElement>) {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          setInputType('image');
          void handleImagePick(file);
          return;
        }
      }
    }
  }

  async function handlePdfPick(file: File | undefined) {
    if (!file) return;
    setAnalyzeError(null);
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setAnalyzeError('Please select a valid PDF document (.pdf).');
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setAnalyzeError('PDF document must be 8 MB or smaller.');
      return;
    }
    try {
      const { base64 } = await readBlobAsBase64(file);
      const blobPreviewUrl = URL.createObjectURL(file);
      setPdfFile({
        name: file.name,
        mimeType: 'application/pdf',
        base64,
        previewUrl: blobPreviewUrl,
      });
    } catch (err) {
      setAnalyzeError(err instanceof Error ? err.message : 'Could not read PDF file.');
    }
  }

  async function handleAudioPick(file: File | undefined) {
    if (!file) return;
    setAnalyzeError(null);
    if (file.size > MAX_FILE_BYTES) {
      setAnalyzeError('Audio file must be 8 MB or smaller.');
      return;
    }
    try {
      const { base64, dataUrl } = await readBlobAsBase64(file);
      setAudioFile({
        name: file.name,
        mimeType: file.type || 'audio/mpeg',
        base64,
        previewUrl: dataUrl,
      });
    } catch (err) {
      setAnalyzeError(err instanceof Error ? err.message : 'Could not read audio.');
    }
  }

  async function handleToggleRecording() {
    setAnalyzeError(null);
    if (isRecording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setAnalyzeError(
        'Microphone recording is not supported in this browser. Upload an audio file instead.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      const mimeType = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : 'audio/ogg';
      const recorder = new MediaRecorder(stream, { mimeType });
      recordedChunksRef.current = [];

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          recordedChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        mediaStreamRef.current = null;
        const blob = new Blob(recordedChunksRef.current, { type: mimeType });
        if (blob.size > MAX_FILE_BYTES) {
          setAnalyzeError('Recorded audio exceeded the 8 MB limit.');
          return;
        }
        const { base64, dataUrl } = await readBlobAsBase64(blob);
        setAudioFile({
          name: 'Recorded call clip',
          mimeType,
          base64,
          previewUrl: dataUrl,
        });
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
    } catch {
      setAnalyzeError(
        'Microphone permission was denied. You can upload a call recording file instead.'
      );
      setIsRecording(false);
    }
  }

  async function runAnalysis(options?: {
    overrideType?: InputType;
    overrideText?: string;
    overrideMedia?: UploadedMedia;
  }) {
    const activeType = options?.overrideType ?? inputType;
    const textToSend = options?.overrideText !== undefined ? options.overrideText : textInput;
    const activeMedia =
      options?.overrideMedia ??
      (activeType === 'image'
        ? imageFile
        : activeType === 'pdf'
          ? pdfFile
          : activeType === 'audio'
            ? audioFile
            : null);

    setAnalyzeError(null);
    setSavedCheckId(null);
    setCurrentNotified(false);

    if (activeType === 'text' && !textToSend.trim()) {
      setAnalyzeError('Paste an SMS, WhatsApp message, or call transcript first.');
      return;
    }
    if (activeType === 'image' && !activeMedia) {
      setAnalyzeError('Upload or paste a screenshot first.');
      return;
    }
    if (activeType === 'pdf' && !activeMedia) {
      setAnalyzeError('Upload a PDF notice or document first.');
      return;
    }
    if (activeType === 'audio' && !activeMedia) {
      setAnalyzeError('Upload or record a suspicious call audio clip first.');
      return;
    }

    setIsAnalyzing(true);
    try {
      const response = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          inputType: activeType,
          language,
          text: textToSend.trim() || undefined,
          mediaBase64: activeType === 'text' ? undefined : activeMedia?.base64,
          mimeType: activeType === 'text' ? undefined : activeMedia?.mimeType,
        }),
      });

      const rawText = await response.text();
      let data: (ScamAnalysisResult & { error?: string }) | null = null;
      try {
        data = JSON.parse(rawText) as ScamAnalysisResult & { error?: string };
      } catch {
        throw new Error('Server returned an unexpected response. Please try again.');
      }

      if (!response.ok || !data?.verdict) {
        throw new Error(data?.error || 'Could not analyze this submission.');
      }

      setResult(data);
      if (user) {
        try {
          const docId = await saveScamCheck(user, activeType, data);
          setSavedCheckId(docId);
        } catch (saveErr) {
          console.warn('Could not persist check history:', saveErr);
        }
      }
    } catch (err) {
      setAnalyzeError(err instanceof Error ? err.message : 'Something went wrong while checking.');
    } finally {
      setIsAnalyzing(false);
    }
  }

  async function handleTrySample(sample: ScamSample) {
    setActiveTab('checker');
    setAnalyzeError(null);

    if (sample.inputType === 'text') {
      setInputType('text');
      setTextInput(sample.content);
      await runAnalysis({ overrideType: 'text', overrideText: sample.content });
      return;
    }

    if (!sample.assetUrl) return;

    try {
      setIsAnalyzing(true);
      const res = await fetch(sample.assetUrl);
      if (!res.ok) {
        throw new Error(`Failed to load sample asset (${res.status})`);
      }
      const blob = await res.blob();
      const { base64, dataUrl } = await readBlobAsBase64(blob);
      const media: UploadedMedia = {
        name: sample.fileName || sample.title,
        mimeType:
          sample.mimeType || (sample.inputType === 'pdf' ? 'application/pdf' : 'image/png'),
        base64,
        previewUrl: sample.inputType === 'pdf' ? sample.assetUrl : dataUrl,
      };

      if (sample.inputType === 'image') {
        setInputType('image');
        setImageFile(media);
      } else {
        setInputType('pdf');
        setPdfFile(media);
      }
      setTextInput(sample.content);
      await runAnalysis({
        overrideType: sample.inputType,
        overrideText: sample.content,
        overrideMedia: media,
      });
    } catch (err) {
      setIsAnalyzing(false);
      setAnalyzeError(err instanceof Error ? err.message : 'Could not load sample file.');
    }
  }

  async function handleAlertFamily(link: FamilyLinkRecord) {
    if (!user || !savedCheckId || !result) return;
    await sendFamilyAlert(user, link, savedCheckId, result);
    setCurrentNotified(true);
  }

  const activeMemberLinks = user
    ? familyLinks.filter((l) => l.memberUid === user.uid && l.status === 'active')
    : [];
  const unreadAlertsCount = guardianAlerts.filter((a) => !a.acknowledged).length;

  const textSamples = SCAM_SAMPLES.filter((s) => s.inputType === 'text').slice(0, 3);
  const imageSamples = SCAM_SAMPLES.filter((s) => s.inputType === 'image');
  const pdfSamples = SCAM_SAMPLES.filter((s) => s.inputType === 'pdf');

  return (
    <div
      className="min-h-screen bg-slate-50 text-slate-900 flex flex-col pb-20 md:pb-10"
      onPaste={handlePasteScreenshot}
    >
      <TopNav
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        user={user}
        authLoading={!authReady}
        unreadAlerts={unreadAlertsCount}
        onSignIn={() => void handleSignIn()}
        onSignOut={() => void handleSignOut()}
      />

      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 pt-6 sm:pt-8">
        {authError && (
          <div
            role="alert"
            className="mb-6 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-800 flex items-center justify-between gap-3"
          >
            <span>{authError}</span>
            <button
              type="button"
              onClick={() => setAuthError(null)}
              className="text-red-700 hover:text-red-900 cursor-pointer"
              aria-label="Dismiss sign-in message"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {activeTab === 'checker' && (
          <div className="space-y-6">
            <section className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div className="max-w-2xl">
                <p className="text-xs font-semibold text-amber-700 mb-1.5">
                  Scam pehchano, paisa bachao · AI Scam Shield for Indian Families
                </p>
                <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900">
                  Check any message, screenshot, PDF notice, or call
                </h1>
              </div>

              <div className="shrink-0">
                <label
                  htmlFor="kavach-lang-select"
                  className="block text-xs font-semibold text-slate-600 mb-1.5"
                >
                  Explanation & voice language
                </label>
                <select
                  id="kavach-lang-select"
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as SupportedLanguage)}
                  className="min-h-[44px] w-full sm:w-56 px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-600 cursor-pointer"
                >
                  {SUPPORTED_LANGUAGES.map((lang) => (
                    <option key={lang.code} value={lang.code}>
                      {lang.nativeLabel} ({lang.label})
                    </option>
                  ))}
                </select>
              </div>
            </section>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <section className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 bg-slate-100 rounded-xl">
                  <button
                    type="button"
                    onClick={() => {
                      setInputType('text');
                      setAnalyzeError(null);
                    }}
                    className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] px-2.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      inputType === 'text'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <MessageSquareText className="w-4 h-4 shrink-0" />
                    <span>Message</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setInputType('image');
                      setAnalyzeError(null);
                    }}
                    className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] px-2.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      inputType === 'image'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <ImagePlus className="w-4 h-4 shrink-0" />
                    <span>Screenshot</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setInputType('pdf');
                      setAnalyzeError(null);
                    }}
                    className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] px-2.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      inputType === 'pdf'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <FileText className="w-4 h-4 shrink-0" />
                    <span>PDF Notice</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setInputType('audio');
                      setAnalyzeError(null);
                    }}
                    className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] px-2.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      inputType === 'audio'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <FileAudio className="w-4 h-4 shrink-0" />
                    <span>Call Audio</span>
                  </button>
                </div>

                {inputType === 'text' && (
                  <div className="space-y-3">
                    <label
                      htmlFor="scam-text-input"
                      className="block text-sm font-semibold text-slate-900"
                    >
                      Paste SMS, WhatsApp forward, or what the caller said
                    </label>
                    <textarea
                      id="scam-text-input"
                      rows={6}
                      value={textInput}
                      onChange={(e) => setTextInput(e.target.value)}
                      maxLength={4000}
                      placeholder="Example: Dear customer, your bank KYC is suspended. Click link to update..."
                      className="w-full rounded-xl border border-slate-300 px-4 py-3 text-base text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-600"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                      <div className="flex flex-wrap items-center gap-2">
                        <span>Try example:</span>
                        {textSamples.map((sample) => (
                          <button
                            key={sample.id}
                            type="button"
                            onClick={() => setTextInput(sample.content)}
                            className="font-semibold text-amber-800 hover:underline cursor-pointer"
                          >
                            {sample.category}
                          </button>
                        ))}
                      </div>
                      <span className="font-mono tabular-nums">{textInput.length}/4000</span>
                    </div>
                  </div>
                )}

                {inputType === 'image' && (
                  <div className="space-y-4">
                    <label className="block text-sm font-semibold text-slate-900">
                      Upload or paste (Ctrl+V) a screenshot of an SMS, WhatsApp chat, or UPI request
                    </label>

                    {!imageFile ? (
                      <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-300 rounded-2xl p-7 text-center hover:border-amber-600 transition-colors cursor-pointer">
                        <Upload className="w-8 h-8 text-slate-500 mb-2" />
                        <span className="text-sm font-semibold text-slate-900">
                          Tap to choose screenshot (or paste from clipboard)
                        </span>
                        <span className="text-xs text-slate-500 mt-1">
                          PNG, JPG, or WebP up to 8 MB · Analyzed in memory, never stored
                        </span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          className="sr-only"
                          onChange={(e) => void handleImagePick(e.target.files?.[0])}
                        />
                      </label>
                    ) : (
                      <div className="border border-slate-200 rounded-xl p-3 space-y-3">
                        <div className="flex items-center justify-between gap-3">
                          <span className="text-xs font-semibold text-slate-700 truncate">
                            {imageFile.name}
                          </span>
                          <button
                            type="button"
                            onClick={() => setImageFile(null)}
                            className="text-xs font-semibold text-red-700 hover:underline cursor-pointer"
                          >
                            Remove
                          </button>
                        </div>
                        <img
                          src={imageFile.previewUrl}
                          alt="Uploaded screenshot preview"
                          referrerPolicy="no-referrer"
                          className="max-h-64 w-auto mx-auto rounded-lg object-contain border border-slate-100"
                        />
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span>Try sample screenshot:</span>
                      {imageSamples.map((sample) => (
                        <button
                          key={sample.id}
                          type="button"
                          onClick={() => void handleTrySample(sample)}
                          className="font-semibold text-amber-800 hover:underline cursor-pointer"
                        >
                          {sample.category}
                        </button>
                      ))}
                    </div>

                    <input
                      type="text"
                      value={textInput}
                      onChange={(e) => setTextInput(e.target.value)}
                      maxLength={400}
                      placeholder="Optional note (e.g., OLX buyer sent this screenshot on WhatsApp)"
                      className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-600"
                    />
                  </div>
                )}

                {inputType === 'pdf' && (
                  <div className="space-y-4">
                    <label className="block text-sm font-semibold text-slate-900">
                      Upload a suspicious PDF notice (e.g., fake CBI/TRAI warrant, RBI order, or bill PDF)
                    </label>

                    {!pdfFile ? (
                      <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-300 rounded-2xl p-7 text-center hover:border-amber-600 transition-colors cursor-pointer">
                        <FileText className="w-8 h-8 text-slate-500 mb-2" />
                        <span className="text-sm font-semibold text-slate-900">
                          Tap to choose PDF document
                        </span>
                        <span className="text-xs text-slate-500 mt-1">
                          PDF up to 8 MB · Analyzed in memory, never stored
                        </span>
                        <input
                          type="file"
                          accept="application/pdf,.pdf"
                          className="sr-only"
                          onChange={(e) => void handlePdfPick(e.target.files?.[0])}
                        />
                      </label>
                    ) : (
                      <div className="border border-slate-200 rounded-xl p-3 space-y-3">
                        <div className="flex items-center justify-between gap-3">
                          <span className="text-xs font-semibold text-slate-700 truncate">
                            {pdfFile.name}
                          </span>
                          <button
                            type="button"
                            onClick={() => setPdfFile(null)}
                            className="text-xs font-semibold text-red-700 hover:underline cursor-pointer"
                          >
                            Remove
                          </button>
                        </div>
                        <object
                          data={pdfFile.previewUrl}
                          type="application/pdf"
                          aria-label="Uploaded PDF preview"
                          className="w-full h-56 rounded-lg border border-slate-200 bg-slate-50 block"
                        >
                          <div className="h-56 flex flex-col items-center justify-center p-4 text-center text-xs text-slate-600">
                            <p className="mb-2">PDF ready for inspection ({pdfFile.name}).</p>
                            <a
                              href={pdfFile.previewUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="font-semibold text-amber-800 hover:underline"
                            >
                              Open PDF in new tab
                            </a>
                          </div>
                        </object>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span>Try sample PDF:</span>
                      {pdfSamples.map((sample) => (
                        <button
                          key={sample.id}
                          type="button"
                          onClick={() => void handleTrySample(sample)}
                          className="font-semibold text-amber-800 hover:underline cursor-pointer"
                        >
                          {sample.category}
                        </button>
                      ))}
                    </div>

                    <input
                      type="text"
                      value={textInput}
                      onChange={(e) => setTextInput(e.target.value)}
                      maxLength={400}
                      placeholder="Optional note (e.g., caller sent this PDF warrant on WhatsApp)"
                      className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-600"
                    />
                  </div>
                )}

                {inputType === 'audio' && (
                  <div className="space-y-4">
                    <label className="block text-sm font-semibold text-slate-900">
                      Upload a call recording or record what happened
                    </label>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <label className="flex items-center justify-center gap-2 min-h-[52px] px-4 py-3 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-800 hover:bg-slate-50 transition-colors cursor-pointer">
                        <Upload className="w-4 h-4 shrink-0" />
                        <span>Upload audio file</span>
                        <input
                          type="file"
                          accept="audio/*"
                          className="sr-only"
                          onChange={(e) => void handleAudioPick(e.target.files?.[0])}
                        />
                      </label>

                      <button
                        type="button"
                        onClick={() => void handleToggleRecording()}
                        className={`inline-flex items-center justify-center gap-2 min-h-[52px] px-4 py-3 rounded-xl text-sm font-semibold transition-colors cursor-pointer ${
                          isRecording
                            ? 'bg-red-600 text-white hover:bg-red-700'
                            : 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                        }`}
                      >
                        {isRecording ? (
                          <>
                            <Square className="w-4 h-4 shrink-0" />
                            <span>Stop recording</span>
                          </>
                        ) : (
                          <>
                            <Mic className="w-4 h-4 shrink-0" />
                            <span>Record voice clip</span>
                          </>
                        )}
                      </button>
                    </div>

                    {audioFile && (
                      <div className="border border-slate-200 rounded-xl p-3 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-700 truncate">
                            {audioFile.name}
                          </span>
                          <button
                            type="button"
                            onClick={() => setAudioFile(null)}
                            className="text-xs font-semibold text-red-700 hover:underline cursor-pointer"
                          >
                            Remove
                          </button>
                        </div>
                        <audio controls src={audioFile.previewUrl} className="w-full h-10" />
                      </div>
                    )}

                    <input
                      type="text"
                      value={textInput}
                      onChange={(e) => setTextInput(e.target.value)}
                      maxLength={400}
                      placeholder="Optional note (e.g., caller claimed to be from Mumbai Police)"
                      className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-600"
                    />
                  </div>
                )}

                {analyzeError && (
                  <p className="text-sm font-medium text-red-700" role="alert">
                    {analyzeError}
                  </p>
                )}

                <button
                  type="button"
                  disabled={isAnalyzing || isRecording}
                  onClick={() => void runAnalysis()}
                  className="w-full min-h-[52px] px-6 py-3 rounded-xl bg-amber-600 text-white text-base font-bold hover:bg-amber-700 disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  {isAnalyzing ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin shrink-0" />
                      <span>Checking...</span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-5 h-5 shrink-0" />
                      <span>Check Now</span>
                    </>
                  )}
                </button>
              </section>

              <div className="lg:col-span-6">
                <VerdictPanel
                  result={result}
                  isAnalyzing={isAnalyzing}
                  savedCheckId={savedCheckId}
                  user={user}
                  activeLinks={activeMemberLinks}
                  familyNotified={currentNotified}
                  onAlertFamily={handleAlertFamily}
                  onRequireSignIn={() => void handleSignIn()}
                  onOpenFamilyTab={() => setActiveTab('family')}
                />
              </div>
            </div>
          </div>
        )}

        {activeTab === 'samples' && (
          <SamplesPanel onTrySample={(sample) => void handleTrySample(sample)} />
        )}

        {activeTab === 'history' && (
          <HistoryPanel
            user={user}
            checks={checks}
            onSignIn={() => void handleSignIn()}
            onSelectCheck={(item) => {
              setResult(item);
              setSavedCheckId(item.id);
              setCurrentNotified(item.familyNotified);
              setLanguage(item.language);
              setActiveTab('checker');
            }}
            onDeleteCheck={deleteScamCheck}
          />
        )}

        {activeTab === 'family' && (
          <FamilyShieldPanel
            user={user}
            links={familyLinks}
            alerts={guardianAlerts}
            onSignIn={() => void handleSignIn()}
            onCreateInvite={async () => {
              if (!user) throw new Error('Sign in required.');
              const code = await createFamilyInvite(user);
              await refreshFamilyLinks(user.uid);
              return code;
            }}
            onAcceptInvite={async (code) => {
              if (!user) throw new Error('Sign in required.');
              await acceptFamilyInvite(user, code);
              await refreshFamilyLinks(user.uid);
            }}
            onRevokeLink={async (linkId) => {
              if (!user) return;
              await revokeFamilyLink(linkId);
              await refreshFamilyLinks(user.uid);
            }}
            onAcknowledgeAlert={acknowledgeFamilyAlert}
          />
        )}

        {activeTab === 'deck' && <DeckPanel />}
      </main>
    </div>
  );
}
