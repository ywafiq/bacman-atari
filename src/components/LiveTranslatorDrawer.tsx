import { Mic, MicOff, Trash2, Volume2, X } from 'lucide-react';
import { TranscriptEntry, TranslatorStatus } from '../hooks/useLiveTranslator';

interface LiveTranslatorDrawerProps {
  open: boolean;
  onClose: () => void;
  status: TranslatorStatus;
  error: string | null;
  targetLang: string;
  onTargetLangChange: (lang: string) => void;
  voice: string;
  onVoiceChange: (voice: string) => void;
  transcripts: TranscriptEntry[];
  onStart: () => void;
  onStop: () => void;
  onClear: () => void;
}

const TARGET_LANGUAGES = [
  { code: 'en', label: 'English (الإنجليزية)' },
  { code: 'ar', label: 'العربية (Arabic)' },
  { code: 'es', label: 'Español (الإسبانية)' },
  { code: 'fr', label: 'Français (الفرنسية)' },
  { code: 'de', label: 'Deutsch (الألمانية)' },
  { code: 'ja', label: '日本語 (اليابانية)' },
  { code: 'tr', label: 'Türkçe (التركية)' },
  { code: 'it', label: 'Italiano (الإيطالية)' },
  { code: 'ko', label: '한국어 (الكورية)' },
  { code: 'zh', label: '中文 (الصينية)' },
];

const VOICE_OPTIONS = [
  { value: 'auto', label: 'نفس نبرة المتحدث (تلقائي)' },
  { value: 'Zephyr', label: 'Zephyr' },
  { value: 'Kore', label: 'Kore' },
  { value: 'Puck', label: 'Puck' },
  { value: 'Charon', label: 'Charon' },
  { value: 'Fenrir', label: 'Fenrir' },
];

export function LiveTranslatorDrawer({
  open,
  onClose,
  status,
  error,
  targetLang,
  onTargetLangChange,
  voice,
  onVoiceChange,
  transcripts,
  onStart,
  onStop,
  onClear,
}: LiveTranslatorDrawerProps) {
  if (!open) return null;

  const isRunning = status === 'active' || status === 'connecting';

  return (
    <div
      className="fixed inset-y-0 left-0 z-40 w-full max-w-sm bg-[#0b1024] border-r border-blue-500/25 shadow-2xl flex flex-col"
      role="dialog"
      aria-label="الترجمة الصوتية الفورية"
    >
      <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
        <div className="flex items-center gap-2.5">
          <Volume2 className="w-4 h-4 text-[#facc15]" />
          <h2 className="text-base font-bold text-white">الترجمة الصوتية الفورية</h2>
          {status === 'active' && (
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" aria-label="متصل" />
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 transition-colors"
          aria-label="إغلاق لوحة الترجمة"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-5 space-y-4 border-b border-white/10">
        <div>
          <label htmlFor="target-lang" className="block text-xs font-semibold text-slate-300 mb-1.5">
            لغة الترجمة المستهدفة
          </label>
          <select
            id="target-lang"
            value={targetLang}
            disabled={isRunning}
            onChange={(e) => onTargetLangChange(e.target.value)}
            className="w-full rounded-lg bg-[#060916] border border-white/15 px-3 py-2.5 text-sm text-white focus:outline-none focus:border-[#facc15] disabled:opacity-50"
          >
            {TARGET_LANGUAGES.map((lang) => (
              <option key={lang.code} value={lang.code}>
                {lang.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="voice-preset" className="block text-xs font-semibold text-slate-300 mb-1.5">
            صوت المترجم
          </label>
          <select
            id="voice-preset"
            value={voice}
            disabled={isRunning}
            onChange={(e) => onVoiceChange(e.target.value)}
            className="w-full rounded-lg bg-[#060916] border border-white/15 px-3 py-2.5 text-sm text-white focus:outline-none focus:border-[#facc15] disabled:opacity-50"
          >
            {VOICE_OPTIONS.map((v) => (
              <option key={v.value} value={v.value}>
                {v.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2 pt-1">
          {isRunning ? (
            <button
              type="button"
              onClick={onStop}
              className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-sm font-bold transition-colors whitespace-nowrap"
            >
              <MicOff className="w-4 h-4" />
              <span>{status === 'connecting' ? 'جارٍ الاتصال... (إلغاء)' : 'إيقاف الترجمة'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onStart}
              className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#facc15] hover:bg-[#fde047] text-[#05060b] text-sm font-bold transition-colors whitespace-nowrap"
            >
              <Mic className="w-4 h-4" />
              <span>ابدأ التحدث والترجمة</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClear}
            className="p-2.5 rounded-lg border border-white/15 text-slate-300 hover:text-white hover:bg-white/5 transition-colors"
            aria-label="مسح السجل"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <p className="text-xs text-red-400 bg-red-950/50 border border-red-500/30 rounded-lg px-3 py-2">
            {error}
          </p>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-5 space-y-3">
        {transcripts.length === 0 ? (
          <p className="text-xs text-slate-400 leading-relaxed">
            تحدث عبر الميكروفون أثناء اللعب وسيتم تحويل كلامك صوتياً ونصياً فوراً إلى اللغة المختارة.
          </p>
        ) : (
          transcripts.map((item) => (
            <div
              key={item.id}
              className={`rounded-lg px-3.5 py-2.5 text-sm leading-relaxed ${
                item.role === 'input'
                  ? 'bg-white/5 text-slate-200 border border-white/10'
                  : 'bg-blue-950/50 text-amber-100 border border-blue-500/25'
              }`}
            >
              <div className="text-[11px] font-semibold text-slate-400 mb-1">
                {item.role === 'input' ? 'المتحدث' : 'الترجمة الصوتية'}
              </div>
              <div>{item.text}</div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
