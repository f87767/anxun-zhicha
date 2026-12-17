import React, { useId, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Info,
  X,
} from 'lucide-react';
import type { NoticeSeverity } from '../../utils/noticeSystem';

export interface NoticeBannerAction {
  label: string;
  onClick: () => void;
  variant?: 'primary' | 'secondary';
  disabled?: boolean;
  testId?: string;
}

export interface NoticeBannerProps {
  severity: NoticeSeverity;
  badgeLabel: string;
  title: string;
  description?: string;
  nextStep?: string;
  /** Collapsible raw items (e.g., original omission warnings); scrollable with max height so 100 items never crowd UI */
  details?: string[];
  detailToggleLabel?: string;
  /** Optional sanitized technical diagnostic text (collapsed by default) */
  techDetails?: string;
  actions?: NoticeBannerAction[];
  onDismiss?: () => void;
  testId?: string;
  compact?: boolean;
}

const SEVERITY_STYLE: Record<
  NoticeSeverity,
  {
    container: string;
    badge: string;
    title: string;
    body: string;
    primaryBtn: string;
    secondaryBtn: string;
    Icon: React.FC<{ className?: string }>;
  }
> = {
  info: {
    container: 'border-[#E5E5E3] bg-[#FAFAFA] text-[#3F3F46]',
    badge: 'bg-[#EAEAE6] text-[#3F3F46]',
    title: 'text-[#18181B]',
    body: 'text-[#52525B]',
    primaryBtn: 'bg-[#18181B] hover:bg-[#27272A] text-white',
    secondaryBtn: 'border-[#D4D4D2] bg-white hover:bg-[#EFEFED] text-[#18181B]',
    Icon: Info,
  },
  warning: {
    container: 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]',
    badge: 'bg-[#FEF3C7] text-[#92400E]',
    title: 'text-[#78350F]',
    body: 'text-[#92400E]',
    primaryBtn: 'bg-[#92400E] hover:bg-[#78350F] text-white',
    secondaryBtn: 'border-[#F59E0B]/50 bg-white hover:bg-[#FEF3C7]/60 text-[#92400E]',
    Icon: AlertTriangle,
  },
  danger: {
    container: 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]',
    badge: 'bg-[#FEE2E2] text-[#B91C1C]',
    title: 'text-[#991B1B]',
    body: 'text-[#B91C1C]',
    primaryBtn: 'bg-[#B91C1C] hover:bg-[#991B1B] text-white',
    secondaryBtn: 'border-[#FECACA] bg-white hover:bg-[#FEE2E2]/50 text-[#B91C1C]',
    Icon: AlertCircle,
  },
  success: {
    container: 'border-[#BBF7D0] bg-[#ECFDF5] text-[#15803D]',
    badge: 'bg-[#DCFCE7] text-[#15803D]',
    title: 'text-[#14532D]',
    body: 'text-[#15803D]',
    primaryBtn: 'bg-[#15803D] hover:bg-[#166534] text-white',
    secondaryBtn: 'border-[#BBF7D0] bg-white hover:bg-[#DCFCE7]/50 text-[#15803D]',
    Icon: CheckCircle2,
  },
};

/**
 * Shared accessible notice / omission / exception banner used across conversation,
 * material panel, workspace shell, and start screens.
 * - Always combines semantic color + icon + explicit text label.
 * - Supports collapsible scrollable detail list (safe for 100+ items) & collapsible sanitized tech details.
 * - Keyboard accessible (`aria-expanded`, `aria-controls`); never triggers network calls or state mutations.
 */
export const NoticeBanner: React.FC<NoticeBannerProps> = ({
  severity,
  badgeLabel,
  title,
  description,
  nextStep,
  details,
  detailToggleLabel,
  techDetails,
  actions,
  onDismiss,
  testId,
  compact = false,
}) => {
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [techOpen, setTechOpen] = useState(false);
  const detailsPanelId = useId();
  const techPanelId = useId();

  const style = SEVERITY_STYLE[severity];
  const Icon = style.Icon;
  const hasDetails = Boolean(details && details.length > 0);
  const hasTech = Boolean(techDetails && techDetails.trim());

  return (
    <div
      data-testid={testId}
      role={severity === 'danger' ? 'alert' : 'status'}
      className={`rounded-xl border ${style.container} ${
        compact ? 'px-3 py-2 text-[12.5px]' : 'px-3.5 py-2.5 text-[13px]'
      } space-y-2 max-w-full min-w-0`}
    >
      <div className="flex items-start justify-between gap-2 min-w-0">
        <div className="flex items-start gap-2 min-w-0 flex-1">
          <Icon className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span
                className={`px-1.5 py-0.5 rounded text-[11.5px] font-semibold leading-none shrink-0 ${style.badge}`}
              >
                {badgeLabel}
              </span>
              <span className={`font-semibold leading-snug break-words ${style.title}`}>
                {title}
              </span>
            </div>

            {description && (
              <div className={`leading-relaxed break-words ${style.body}`}>{description}</div>
            )}

            {nextStep && (
              <div className={`leading-relaxed break-words opacity-95 ${style.body}`}>
                <span className="font-medium">建议操作：</span>
                {nextStep}
              </div>
            )}
          </div>
        </div>

        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="关闭提示"
            className="p-0.5 rounded hover:bg-black/5 cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Action Row + Collapsible Toggles */}
      {(hasDetails || hasTech || (actions && actions.length > 0)) && (
        <div className="flex items-center gap-2 flex-wrap pl-6">
          {actions?.map((act, idx) => (
            <button
              key={`${act.label}-${idx}`}
              type="button"
              data-testid={act.testId}
              disabled={act.disabled}
              onClick={act.onClick}
              className={`min-h-7.5 py-1 px-2.5 rounded-lg text-[12.5px] font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed transition-colors ${
                act.variant === 'primary'
                  ? style.primaryBtn
                  : `border ${style.secondaryBtn}`
              }`}
            >
              {act.label}
            </button>
          ))}

          {hasDetails && (
            <button
              type="button"
              data-testid={testId ? `${testId}-details-toggle` : 'notice-details-toggle'}
              aria-expanded={detailsOpen}
              aria-controls={detailsPanelId}
              onClick={() => setDetailsOpen((v) => !v)}
              className="min-h-7 py-0.5 px-2 rounded-lg border border-current/20 bg-white/80 hover:bg-white text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer"
            >
              <span>
                {detailsOpen
                  ? '收起核对详情'
                  : detailToggleLabel || `查看核对详情（${details!.length}）`}
              </span>
              {detailsOpen ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          )}

          {hasTech && (
            <button
              type="button"
              data-testid={testId ? `${testId}-tech-toggle` : 'notice-tech-toggle'}
              aria-expanded={techOpen}
              aria-controls={techPanelId}
              onClick={() => setTechOpen((v) => !v)}
              className="min-h-7 py-0.5 px-2 rounded-lg text-[12px] opacity-80 hover:opacity-100 underline underline-offset-2 inline-flex items-center gap-0.5 cursor-pointer"
            >
              <span>{techOpen ? '收起技术详情' : '技术详情'}</span>
            </button>
          )}
        </div>
      )}

      {/* Collapsible Scrollable Details Drawer (Bounded max-h-48 so 100+ items never push composer/draft off-screen!) */}
      {hasDetails && detailsOpen && (
        <div
          id={detailsPanelId}
          data-testid={testId ? `${testId}-details-panel` : 'notice-details-panel'}
          className="ml-6 rounded-lg border border-current/15 bg-white/90 p-2.5 max-h-48 overflow-y-auto space-y-1 text-[12.5px] text-[#3F3F46]"
        >
          {details!.map((item, i) => (
            <div
              key={i}
              className="leading-relaxed whitespace-pre-wrap break-words flex items-start gap-1.5"
            >
              <span className="text-[#A1A1AA] tabular-nums shrink-0">{i + 1}.</span>
              <span className="min-w-0 flex-1">{item}</span>
            </div>
          ))}
        </div>
      )}

      {/* Collapsible Sanitized Technical Details */}
      {hasTech && techOpen && (
        <div
          id={techPanelId}
          data-testid={testId ? `${testId}-tech-panel` : 'notice-tech-panel'}
          className="ml-6 rounded-lg border border-current/15 bg-white/85 px-2.5 py-2 text-[12px] font-mono text-[#52525B] whitespace-pre-wrap break-all"
        >
          {techDetails}
        </div>
      )}
    </div>
  );
};
