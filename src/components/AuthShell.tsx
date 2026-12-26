import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Cpu } from 'lucide-react';
import { BrandLogoGold } from './BrandLogoGold';
import robotPortrait from '../assets/images/ai_robot_portrait_1798279546736.jpg';

interface AuthShellProps {
  children: ReactNode;
}

const AMBIENT_PARTICLES = [
  { top: '14%', left: '16%', size: 'h-1.5 w-1.5', delay: '0s', duration: '6.5s' },
  { top: '26%', right: '18%', size: 'h-1 w-1', delay: '1.4s', duration: '7.5s' },
  { top: '44%', left: '12%', size: 'h-1 w-1', delay: '2.2s', duration: '8s' },
  { top: '58%', right: '14%', size: 'h-1.5 w-1.5', delay: '0.8s', duration: '7s' },
  { top: '34%', right: '28%', size: 'h-1 w-1', delay: '3s', duration: '9s' },
];

export function AuthShell({ children }: AuthShellProps) {
  const [imageFailed, setImageFailed] = useState(false);

  return (
    <div className="auth-canvas relative flex min-h-[100dvh] w-full items-center justify-center overflow-x-clip px-3 py-4 sm:px-6 sm:py-8 lg:px-8 lg:py-10 pt-safe pb-safe">
      {/* Subtle outer ambient olive/gold light blooms */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden"
      >
        <div
          className="absolute -left-24 -top-24 h-[420px] w-[420px] rounded-full opacity-35 blur-[110px]"
          style={{ background: 'radial-gradient(circle, #5D8200 0%, transparent 70%)' }}
        />
        <div
          className="absolute -bottom-32 -right-24 h-[480px] w-[480px] rounded-full opacity-30 blur-[120px]"
          style={{ background: 'radial-gradient(circle, #D8AD55 0%, transparent 70%)' }}
        />
      </div>

      {/* Centered Futuristic Rounded Container */}
      <main className="auth-shell-card relative z-10 grid w-full max-w-[1160px] overflow-hidden rounded-[24px] sm:rounded-[30px] lg:grid-cols-[48%_52%] items-stretch">
        {/* Mobile Top Brand + Full 3D Robot Visual Card with Glass Welcome Panel */}
        <div className="relative flex flex-col lg:hidden">
          <div className="flex items-center justify-between gap-2 px-4 pt-4 pb-3 sm:px-6 sm:pt-5">
            <Link to="/welcome" className="inline-flex min-w-0 items-center gap-2.5">
              <BrandLogoGold className="h-8 w-8 shrink-0" />
              <span className="truncate font-display text-base font-bold tracking-tight text-white">
                UnderstandMe
              </span>
            </Link>
            <Link
              to="/privacy"
              className="shrink-0 text-xs font-medium text-[#A5A59A] hover:text-[#FFD600] transition-colors"
            >
              Privacy
            </Link>
          </div>

          <div className="relative mx-3 sm:mx-5 overflow-hidden rounded-[22px] border border-[#D8AD55]/25 bg-[#080B06] shadow-[0_20px_50px_-20px_rgba(0,0,0,0.85)]">
            <div className="relative aspect-[4/5] max-h-[410px] sm:max-h-[460px] w-full overflow-hidden">
              {!imageFailed ? (
                <img
                  src={robotPortrait}
                  alt="UnderstandMe futuristic metallic humanoid AI robot wearing sleek glasses with subtle golden circuitry"
                  referrerPolicy="no-referrer"
                  loading="eager"
                  decoding="async"
                  onError={() => setImageFailed(true)}
                  className="h-full w-full object-cover object-[50%_14%]"
                />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#11140A] via-[#0A0C06] to-[#1B180B] px-6 pb-28 text-center">
                  <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-[#D8AD55]/35 bg-[#11140A]">
                    <Cpu className="h-8 w-8 text-[#FFD600]" />
                  </div>
                  <p className="mt-3 font-auth-serif text-xl font-semibold text-white">
                    UnderstandMe AI
                  </p>
                </div>
              )}

              {/* Subtle golden top hairline accent */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-[#D8AD55]/60 to-transparent"
              />

              {/* Bottom contrast scrim so frosted glass card reads crisply */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#050605]/92 via-[#050605]/20 to-transparent"
              />

              {/* Translucent Frosted Glass Welcome Panel */}
              <div className="absolute inset-x-3 bottom-3 sm:inset-x-4 sm:bottom-4">
                <div className="auth-glass-overlay rounded-2xl p-4 sm:p-5">
                  <div
                    aria-hidden="true"
                    className="mb-2 h-[2px] w-10 rounded-full bg-gradient-to-r from-[#FFD600] to-[#8BC400]"
                  />
                  <h2 className="font-auth-serif text-[20px] sm:text-[24px] font-semibold leading-tight tracking-tight text-white">
                    Welcome to UnderstandMe
                  </h2>
                  <p className="mt-1.5 text-[12.5px] sm:text-[13.5px] leading-relaxed text-[#E2E2D8]">
                    Your personal AI workspace to understand documents, explore ideas, and learn in your own language.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Left Column — Authentication Form (48% Desktop, Below Robot Card on Mobile) */}
        <section className="relative flex flex-col justify-between bg-[#050605] px-4 pt-5 pb-6 sm:px-8 sm:py-8 lg:px-11 lg:py-10">
          <div>
            {/* Desktop Brand Header */}
            <Link
              to="/welcome"
              className="mb-7 hidden lg:inline-flex items-center gap-3 focus-visible:outline-[#FFD600]"
            >
              <BrandLogoGold className="h-9 w-9 shrink-0" />
              <span className="font-display text-lg font-bold tracking-tight text-white">
                UnderstandMe
              </span>
            </Link>

            {children}
          </div>

          {/* Quiet Legal & Support Links */}
          <footer className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4 text-xs text-[#A5A59A]">
            <span>UnderstandMe</span>
            <nav aria-label="Legal links" className="flex items-center gap-3.5">
              <Link to="/privacy" className="hover:text-[#FFD600] transition-colors">
                Privacy
              </Link>
              <span aria-hidden="true" className="text-white/20">·</span>
              <Link to="/terms" className="hover:text-[#FFD600] transition-colors">
                Terms
              </Link>
              <span aria-hidden="true" className="text-white/20">·</span>
              <Link to="/contact" className="hover:text-[#FFD600] transition-colors">
                Contact
              </Link>
            </nav>
          </footer>
        </section>

        {/* Right Column — 3D Futuristic AI Robot Visual (52%, Desktop) */}
        <section
          aria-label="UnderstandMe AI workspace showcase"
          className="relative hidden lg:flex min-h-[680px] flex-col justify-end overflow-hidden border-l border-white/10 bg-[#080B06]"
        >
          {/* Ambient golden circuit shimmer behind the portrait */}
          <div
            aria-hidden="true"
            className="auth-circuit-glow pointer-events-none absolute inset-0 z-10"
            style={{
              background:
                'radial-gradient(ellipse 65% 50% at 52% 28%, rgba(216, 173, 85, 0.16) 0%, rgba(139, 196, 0, 0.05) 45%, transparent 72%)',
            }}
          />

          {/* Subtle floating golden particles */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-10">
            {AMBIENT_PARTICLES.map((p, i) => (
              <span
                key={i}
                className={`auth-particle absolute rounded-full bg-[#FFD600] ${p.size}`}
                style={{
                  top: p.top,
                  left: p.left,
                  right: p.right,
                  animationDelay: p.delay,
                  animationDuration: p.duration,
                  boxShadow: '0 0 10px rgba(255, 214, 0, 0.7)',
                }}
              />
            ))}
          </div>

          {/* High-Fidelity 3D AI Robot Portrait with Resilient Fallback */}
          {!imageFailed ? (
            <img
              src={robotPortrait}
              alt="Sophisticated futuristic metallic silver humanoid AI robot wearing sleek black glasses with subtle golden circuitry"
              referrerPolicy="no-referrer"
              onError={() => setImageFailed(true)}
              className="auth-robot-float absolute inset-0 h-full w-full object-cover object-[50%_18%]"
            />
          ) : (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-gradient-to-br from-[#0F1308] via-[#050605] to-[#1D180A] px-10 pb-36 text-center">
              <div className="flex h-20 w-20 items-center justify-center rounded-2xl border border-[#D8AD55]/35 bg-[#11140A]">
                <Cpu className="h-10 w-10 text-[#FFD600]" />
              </div>
              <p className="mt-5 font-auth-serif text-2xl font-semibold text-white">
                Understand Anything
              </p>
              <p className="mt-2 max-w-xs text-sm text-[#A5A59A]">
                Multilingual document analysis, tutoring, and real-time chat inside one workspace.
              </p>
            </div>
          )}

          {/* Measured contrast scrim so foreground glass card stays razor-sharp */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-10 bg-gradient-to-t from-[#050605]/95 via-[#050605]/20 to-[#050605]/15"
          />

          {/* Subtle golden top hairline accent */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-10 top-0 z-20 h-px bg-gradient-to-r from-transparent via-[#D8AD55]/55 to-transparent"
          />

          {/* Floating Frosted Glass Info Card Overlapping the Lower Visual */}
          <div className="relative z-20 m-6 lg:m-8">
            <div className="auth-glass-overlay rounded-2xl p-6 lg:p-7">
              <div
                aria-hidden="true"
                className="mb-3 h-[2px] w-12 rounded-full bg-gradient-to-r from-[#FFD600] to-[#8BC400]"
              />
              <h2 className="font-auth-serif text-[28px] lg:text-[31px] font-semibold leading-tight tracking-tight text-white">
                Welcome to UnderstandMe
              </h2>
              <p className="mt-2.5 text-sm leading-relaxed text-[#E2E2D8]">
                Your personal AI workspace to understand documents, explore ideas, and learn anything
                in your own language.
              </p>
              <p className="mt-4 text-xs text-[#A5A59A]">
                Documents · Images · Voice · Private Chat History
              </p>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
