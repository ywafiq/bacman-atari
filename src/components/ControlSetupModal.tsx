import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, X } from 'lucide-react';

export type ControlLayoutMode = 'split' | 'single' | 'hidden';
export type SplitHandOrder = 'lr_left_ud_right' | 'ud_left_lr_right';
export type SingleHandSide = 'left' | 'center' | 'right';

export interface ControlPreferences {
  layoutMode: ControlLayoutMode;
  splitOrder: SplitHandOrder;
  singleSide: SingleHandSide;
}

interface ControlSetupModalProps {
  open: boolean;
  pendingStart: boolean;
  value: ControlPreferences;
  onChange: (next: ControlPreferences) => void;
  onConfirm: () => void;
  onClose: () => void;
}

function MiniKey({ children }: { children: React.ReactNode }) {
  return (
    <span className="w-8 h-8 rounded-md bg-[#050816] border border-blue-500/40 flex items-center justify-center text-[#facc15]">
      {children}
    </span>
  );
}

export function ControlSetupModal({
  open,
  pendingStart,
  value,
  onChange,
  onConfirm,
  onClose,
}: ControlSetupModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#05060b]/85 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="control-setup-title"
    >
      <div className="w-full max-w-lg rounded-xl bg-[#0b1024] border border-blue-500/35 p-6 space-y-5 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 id="control-setup-title" className="text-xl font-extrabold text-[#facc15]">
              أين تحب وضع أسهم التحكم؟
            </h2>
            <p className="text-xs text-slate-300 leading-relaxed">
              اختر أماكن الأسهم بما يناسب راحتك وطريقة لعبك، ويمكنك تعديلها في أي وقت.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 transition-colors"
            aria-label="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode selection */}
        <div className="grid grid-cols-3 gap-2 p-1 rounded-lg bg-[#050816] border border-white/10">
          <button
            type="button"
            onClick={() => onChange({ ...value, layoutMode: 'split' })}
            className={`py-2.5 px-2 rounded-md text-xs font-bold transition-colors whitespace-nowrap ${
              value.layoutMode === 'split'
                ? 'bg-[#facc15] text-[#05060b]'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            يدين (مقسم)
          </button>
          <button
            type="button"
            onClick={() => onChange({ ...value, layoutMode: 'single' })}
            className={`py-2.5 px-2 rounded-md text-xs font-bold transition-colors whitespace-nowrap ${
              value.layoutMode === 'single'
                ? 'bg-[#facc15] text-[#05060b]'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            يد واحدة
          </button>
          <button
            type="button"
            onClick={() => onChange({ ...value, layoutMode: 'hidden' })}
            className={`py-2.5 px-2 rounded-md text-xs font-bold transition-colors whitespace-nowrap ${
              value.layoutMode === 'hidden'
                ? 'bg-[#facc15] text-[#05060b]'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            سحب / لوحة مفاتيح
          </button>
        </div>

        {/* Two-hand split arrangement */}
        {value.layoutMode === 'split' && (
          <div className="space-y-3">
            <div className="text-xs font-semibold text-slate-300">
              حدد جهة كل مجموعة أسهم (اليسار أمامك في الشاشة ← واليمين →):
            </div>

            <div className="grid grid-cols-1 gap-2.5">
              <button
                type="button"
                onClick={() => onChange({ ...value, splitOrder: 'lr_left_ud_right' })}
                className={`w-full rounded-xl p-3.5 border text-right transition-colors ${
                  value.splitOrder === 'lr_left_ud_right'
                    ? 'bg-blue-950/60 border-[#facc15]'
                    : 'bg-[#050816] border-white/10 hover:border-white/25'
                }`}
              >
                <div className="flex items-center justify-between gap-3" dir="ltr">
                  <div className="flex flex-col items-start gap-1.5">
                    <span className="text-[11px] font-semibold text-slate-300">اليسار: يمين ويسار</span>
                    <div className="flex items-center gap-1.5">
                      <MiniKey><ChevronLeft className="w-4 h-4" /></MiniKey>
                      <MiniKey><ChevronRight className="w-4 h-4" /></MiniKey>
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1.5">
                    <span className="text-[11px] font-semibold text-slate-300">اليمين: أعلى وأسفل</span>
                    <div className="flex items-center gap-1.5">
                      <MiniKey><ChevronUp className="w-4 h-4" /></MiniKey>
                      <MiniKey><ChevronDown className="w-4 h-4" /></MiniKey>
                    </div>
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onChange({ ...value, splitOrder: 'ud_left_lr_right' })}
                className={`w-full rounded-xl p-3.5 border text-right transition-colors ${
                  value.splitOrder === 'ud_left_lr_right'
                    ? 'bg-blue-950/60 border-[#facc15]'
                    : 'bg-[#050816] border-white/10 hover:border-white/25'
                }`}
              >
                <div className="flex items-center justify-between gap-3" dir="ltr">
                  <div className="flex flex-col items-start gap-1.5">
                    <span className="text-[11px] font-semibold text-slate-300">اليسار: أعلى وأسفل</span>
                    <div className="flex items-center gap-1.5">
                      <MiniKey><ChevronUp className="w-4 h-4" /></MiniKey>
                      <MiniKey><ChevronDown className="w-4 h-4" /></MiniKey>
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1.5">
                    <span className="text-[11px] font-semibold text-slate-300">اليمين: يمين ويسار</span>
                    <div className="flex items-center gap-1.5">
                      <MiniKey><ChevronLeft className="w-4 h-4" /></MiniKey>
                      <MiniKey><ChevronRight className="w-4 h-4" /></MiniKey>
                    </div>
                  </div>
                </div>
              </button>
            </div>
          </div>
        )}

        {/* Single-hand D-Pad placement */}
        {value.layoutMode === 'single' && (
          <div className="space-y-3">
            <div className="text-xs font-semibold text-slate-300">
              في أي جهة تفضل وضع الأسهم المجمعة؟
            </div>
            <div className="grid grid-cols-3 gap-2" dir="ltr">
              <button
                type="button"
                onClick={() => onChange({ ...value, singleSide: 'left' })}
                className={`py-3 px-2 rounded-xl border text-xs font-bold transition-colors ${
                  value.singleSide === 'left'
                    ? 'bg-blue-950/60 border-[#facc15] text-[#facc15]'
                    : 'bg-[#050816] border-white/10 text-slate-300 hover:border-white/25'
                }`}
              >
                جهة اليسار
              </button>
              <button
                type="button"
                onClick={() => onChange({ ...value, singleSide: 'center' })}
                className={`py-3 px-2 rounded-xl border text-xs font-bold transition-colors ${
                  value.singleSide === 'center'
                    ? 'bg-blue-950/60 border-[#facc15] text-[#facc15]'
                    : 'bg-[#050816] border-white/10 text-slate-300 hover:border-white/25'
                }`}
              >
                المنتصف
              </button>
              <button
                type="button"
                onClick={() => onChange({ ...value, singleSide: 'right' })}
                className={`py-3 px-2 rounded-xl border text-xs font-bold transition-colors ${
                  value.singleSide === 'right'
                    ? 'bg-blue-950/60 border-[#facc15] text-[#facc15]'
                    : 'bg-[#050816] border-white/10 text-slate-300 hover:border-white/25'
                }`}
              >
                جهة اليمين
              </button>
            </div>
          </div>
        )}

        {/* Hidden / Swipe / Keyboard only */}
        {value.layoutMode === 'hidden' && (
          <div className="rounded-xl bg-[#050816] border border-white/10 p-4 text-xs text-slate-300 leading-relaxed">
            سيتم إخفاء الأزرار لتوسيع شاشة المتاهة. يمكنك التحرك في أي وقت بسحب إصبع واحد على الشاشة أو عبر الأسهم وWASD في لوحة المفاتيح.
          </div>
        )}

        <div className="flex items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={onConfirm}
            className="flex-1 py-3 rounded-lg bg-[#facc15] hover:bg-[#fde047] text-[#05060b] font-extrabold text-sm transition-colors whitespace-nowrap"
          >
            {pendingStart ? 'حفظ وبدء اللعب' : 'حفظ التغييرات'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-3 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 text-sm font-semibold transition-colors whitespace-nowrap"
          >
            إلغاء
          </button>
        </div>
      </div>
    </div>
  );
}
