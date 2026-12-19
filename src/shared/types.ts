export type SupportedLanguage =
  | 'hi'
  | 'en'
  | 'mr'
  | 'ta'
  | 'te'
  | 'bn'
  | 'gu'
  | 'kn';

export interface LanguageOption {
  code: SupportedLanguage;
  label: string;
  nativeLabel: string;
  bcp47: string;
}

export const SUPPORTED_LANGUAGES: LanguageOption[] = [
  { code: 'hi', label: 'Hindi', nativeLabel: 'हिन्दी', bcp47: 'hi-IN' },
  { code: 'en', label: 'English', nativeLabel: 'English', bcp47: 'en-IN' },
  { code: 'mr', label: 'Marathi', nativeLabel: 'मराठी', bcp47: 'mr-IN' },
  { code: 'ta', label: 'Tamil', nativeLabel: 'தமிழ்', bcp47: 'ta-IN' },
  { code: 'te', label: 'Telugu', nativeLabel: 'తెలుగు', bcp47: 'te-IN' },
  { code: 'bn', label: 'Bengali', nativeLabel: 'বাংলা', bcp47: 'bn-IN' },
  { code: 'gu', label: 'Gujarati', nativeLabel: 'ગુજરાતી', bcp47: 'gu-IN' },
  { code: 'kn', label: 'Kannada', nativeLabel: 'ಕನ್ನಡ', bcp47: 'kn-IN' },
];

export type InputType = 'text' | 'image' | 'pdf' | 'audio';
export type VerdictType = 'Scam' | 'Suspicious' | 'Looks safe';

export interface ScamAnalysisResult {
  verdict: VerdictType;
  riskScore: number;
  scamCategory: string;
  language: SupportedLanguage;
  headline: string;
  explanation: string;
  spokenScript: string;
  redFlags: string[];
  nextSteps: string[];
  redactedSnippet: string;
}

export interface AnalyzeRequestPayload {
  inputType: InputType;
  language: SupportedLanguage;
  text?: string;
  mediaBase64?: string;
  mimeType?: string;
}

export interface SpeakRequestPayload {
  text: string;
  language: SupportedLanguage;
}

export interface SpeakResponsePayload {
  mimeType: string;
  audioBase64: string;
}

export interface ScamSample {
  id: string;
  title: string;
  category: string;
  inputType: 'text' | 'image' | 'pdf';
  expectedVerdict: VerdictType;
  description: string;
  content: string;
  assetUrl?: string;
  mimeType?: string;
  fileName?: string;
}

export interface SavedScamCheck extends ScamAnalysisResult {
  id: string;
  uid: string;
  inputType: InputType;
  familyNotified: boolean;
  createdAtMs: number;
}

export interface FamilyLinkRecord {
  id: string;
  memberUid: string;
  memberName: string;
  guardianUid: string;
  guardianName: string;
  inviteCode: string;
  status: 'pending' | 'active' | 'revoked';
  createdAtMs: number;
}

export interface FamilyAlertRecord {
  id: string;
  linkId: string;
  checkId: string;
  memberUid: string;
  memberName: string;
  guardianUid: string;
  verdict: 'Scam' | 'Suspicious';
  scamCategory: string;
  headline: string;
  acknowledged: boolean;
  createdAtMs: number;
}
