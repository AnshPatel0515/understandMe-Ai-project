import type { ReactNode } from 'react';

interface PageHeaderProps {
  title: string;
  subtitle: string;
  eyebrow?: string;
  actions?: ReactNode;
  children?: ReactNode;
}

export function PageHeader({ title, subtitle, eyebrow, actions, children }: PageHeaderProps) {
  return (
    <section className="page-hero-band relative overflow-hidden">
      <div className="page-container py-9 sm:py-11 lg:py-12">
        <div className="grid items-end gap-6 lg:grid-cols-12">
          <div className={children ? 'lg:col-span-7' : 'lg:col-span-9'}>
            {eyebrow && (
              <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.12em] text-[#6655E8] dark:text-[#A599FA]">
                {eyebrow}
              </p>
            )}
            <h1
              className="font-display font-bold tracking-tight text-[#20243A] dark:text-white text-balance"
              style={{ fontSize: 'clamp(1.65rem, 2.8vw, 2.35rem)', lineHeight: 1.15 }}
            >
              {title}
            </h1>
            <p className="mt-2.5 max-w-2xl text-sm sm:text-[15px] leading-relaxed text-[#6B7280] dark:text-[#9EA3B8]">
              {subtitle}
            </p>
            {actions && <div className="mt-5 flex flex-wrap items-center gap-2.5">{actions}</div>}
          </div>
          {children && <div className="lg:col-span-5">{children}</div>}
        </div>
      </div>
    </section>
  );
}
