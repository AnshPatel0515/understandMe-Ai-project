import { Check } from 'lucide-react';

export function SuccessDocument3D() {
  return (
    <div
      className="relative mx-auto flex h-36 w-36 shrink-0 items-center justify-center sm:h-40 sm:w-40"
      style={{ perspective: '700px' }}
      aria-hidden="true"
    >
      {/* Soft diffused aura */}
      <div className="pointer-events-none absolute inset-3 rounded-full bg-gradient-to-tr from-[#6655E8]/25 via-[#8B7CF6]/20 to-[#F0EEFE]/40 blur-2xl" />

      {/* Back tilted glass sheet */}
      <div
        className="absolute h-24 w-20 rounded-2xl border border-[#6655E8]/20 bg-gradient-to-br from-[#F0EEFE]/80 to-white/40 dark:from-[#262B5A]/80 dark:to-[#202235]/40 shadow-lg"
        style={{ transform: 'rotate(-10deg) translate(-12px, 4px) rotateY(12deg)' }}
      />

      {/* Front frosted glass document card */}
      <div
        className="relative flex h-28 w-24 flex-col justify-between rounded-2xl border border-white/80 dark:border-white/20 bg-gradient-to-br from-white/95 to-[#F3F1FF]/90 dark:from-[#1D234B]/95 dark:to-[#202235]/90 p-3.5 shadow-[0_20px_40px_-16px_rgba(121,87,255,0.45)]"
        style={{ transform: 'rotate(5deg) rotateX(6deg) rotateY(-10deg)' }}
      >
        <div className="space-y-2">
          <div className="h-2 w-9 rounded-full bg-gradient-to-r from-[#6655E8] to-[#8B7CF6]" />
          <div className="h-1.5 w-full rounded-full bg-[#20243A]/12 dark:bg-white/20" />
          <div className="h-1.5 w-4/5 rounded-full bg-[#20243A]/10 dark:bg-white/15" />
          <div className="h-1.5 w-11/12 rounded-full bg-[#20243A]/10 dark:bg-white/15" />
        </div>
        <div className="space-y-1.5">
          <div className="h-1.5 w-3/5 rounded-full bg-[#8B7CF6]/40" />
          <div className="h-1.5 w-full rounded-full bg-[#20243A]/8 dark:bg-white/12" />
        </div>

        {/* Floating check seal */}
        <div className="absolute -bottom-3 -right-3 flex h-10 w-10 items-center justify-center rounded-2xl border-2 border-white dark:border-[#202235] bg-gradient-to-br from-[#6655E8] to-[#8B7CF6] text-white shadow-lg shadow-[#6655E8]/35">
          <Check className="h-5 w-5" strokeWidth={2.75} />
        </div>
      </div>
    </div>
  );
}
