import React from 'react';
import { THEME_TOKENS, ThemeTone } from '../../styles/theme.js';

export type ButtonVariant = 'primary' | 'secondary' | 'emergency' | 'ghost';

export interface PrimaryButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  fullWidth?: boolean;
  children: React.ReactNode;
}

/**
 * Accessible primary action button (min-height 48px, visible focus ring, high-contrast aware).
 */
export const PrimaryButton: React.FC<PrimaryButtonProps> = ({
  variant = 'primary',
  fullWidth = false,
  className = '',
  style,
  children,
  type = 'button',
  ...rest
}) => {
  const variantClass =
    variant === 'secondary'
      ? 'nm-btn-secondary'
      : variant === 'emergency'
      ? 'nm-btn-emergency'
      : variant === 'ghost'
      ? 'nm-btn-ghost'
      : 'nm-btn-primary';

  return (
    <button
      type={type}
      className={`nm-btn ${variantClass} ${className}`.trim()}
      style={{
        width: fullWidth ? '100%' : undefined,
        minHeight: THEME_TOKENS.touchTarget.minButtonHeightPx,
        ...style,
      }}
      {...rest}
    >
      {children}
    </button>
  );
};

export interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  ariaLabel: string;
  children: React.ReactNode;
}

/**
 * Accessible square icon button (minimum 44x44px touch target).
 */
export const IconButton: React.FC<IconButtonProps> = ({
  ariaLabel,
  className = '',
  style,
  children,
  type = 'button',
  ...rest
}) => {
  return (
    <button
      type={type}
      aria-label={ariaLabel}
      title={ariaLabel}
      className={`nm-icon-btn ${className}`.trim()}
      style={{
        minWidth: THEME_TOKENS.touchTarget.minControlPx,
        minHeight: THEME_TOKENS.touchTarget.minControlPx,
        ...style,
      }}
      {...rest}
    >
      {children}
    </button>
  );
};

export interface SectionHeaderProps {
  title: string;
  subtitle?: string;
  headingLevel?: 'h2' | 'h3';
  icon?: React.ReactNode;
  rightSlot?: React.ReactNode;
}

/**
 * Consistent section title + calm neutral subtitle + optional filter/action slot.
 */
export const SectionHeader: React.FC<SectionHeaderProps> = ({
  title,
  subtitle,
  headingLevel = 'h2',
  icon,
  rightSlot,
}) => {
  const HeadingTag = headingLevel;

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: THEME_TOKENS.spacing.md,
        marginBottom: THEME_TOKENS.spacing.md,
      }}
    >
      <div style={{ minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: THEME_TOKENS.spacing.sm }}>
          {icon && (
            <span aria-hidden="true" style={{ fontSize: '1.35rem', lineHeight: 1 }}>
              {icon}
            </span>
          )}
          <HeadingTag
            style={{
              fontSize: headingLevel === 'h2' ? THEME_TOKENS.typography.h2 : THEME_TOKENS.typography.xl,
              fontWeight: 800,
              color: THEME_TOKENS.colors.textPrimary,
              margin: 0,
              letterSpacing: '-0.015em',
              lineHeight: 1.25,
            }}
          >
            {title}
          </HeadingTag>
        </div>
        {subtitle && (
          <p
            style={{
              margin: '6px 0 0 0',
              fontSize: THEME_TOKENS.typography.base,
              color: THEME_TOKENS.colors.textSecondary,
              lineHeight: 1.45,
            }}
          >
            {subtitle}
          </p>
        )}
      </div>

      {rightSlot && <div style={{ flexShrink: 0 }}>{rightSlot}</div>}
    </div>
  );
};

export interface StatCardProps {
  label: string;
  value: string | number;
  helperText?: string;
  icon: string;
  tone?: ThemeTone;
}

/**
 * Calm neutral summary KPI card with optional semantic border/icon accent.
 */
export const StatCard: React.FC<StatCardProps> = ({
  label,
  value,
  helperText,
  icon,
  tone = 'neutral',
}) => {
  const accentColor =
    tone === 'done'
      ? THEME_TOKENS.colors.semantic.done.solid
      : tone === 'pending'
      ? THEME_TOKENS.colors.semantic.pending.solid
      : tone === 'emergency'
      ? THEME_TOKENS.colors.semantic.emergency.solid
      : tone === 'primary'
      ? THEME_TOKENS.colors.primary
      : THEME_TOKENS.colors.textSecondary;

  const badgeBg =
    tone === 'done'
      ? THEME_TOKENS.colors.semantic.done.bg
      : tone === 'pending'
      ? THEME_TOKENS.colors.semantic.pending.bg
      : tone === 'emergency'
      ? THEME_TOKENS.colors.semantic.emergency.bg
      : tone === 'primary'
      ? THEME_TOKENS.colors.primarySoft
      : THEME_TOKENS.colors.surfaceMuted;

  return (
    <div
      className="nm-card"
      style={{
        padding: THEME_TOKENS.spacing.md,
        display: 'flex',
        alignItems: 'center',
        gap: 14,
        minHeight: 96,
        height: '100%',
      }}
    >
      <div
        aria-hidden="true"
        style={{
          width: 48,
          height: 48,
          borderRadius: THEME_TOKENS.radius.sm,
          backgroundColor: badgeBg,
          color: accentColor,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: '1.4rem',
          flexShrink: 0,
        }}
      >
        {icon}
      </div>

      <div style={{ minWidth: 0, flex: 1 }}>
        <div
          style={{
            fontSize: THEME_TOKENS.typography.sm,
            fontWeight: 700,
            color: THEME_TOKENS.colors.textSecondary,
            lineHeight: 1.3,
          }}
        >
          {label}
        </div>
        <div
          style={{
            fontSize: THEME_TOKENS.typography.xl,
            fontWeight: 800,
            color: THEME_TOKENS.colors.textPrimary,
            lineHeight: 1.25,
            marginTop: 2,
          }}
        >
          {value}
        </div>
        {helperText && (
          <div
            style={{
              fontSize: THEME_TOKENS.typography.sm,
              color: accentColor,
              fontWeight: 600,
              marginTop: 2,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {helperText}
          </div>
        )}
      </div>
    </div>
  );
};

export interface GameCardProps {
  title: string;
  description: string;
  categoryLabel: string;
  icon: string;
  playLabel: string;
  speakAriaLabel: string;
  onPlay: () => void;
  onSpeak: () => void;
}

/**
 * Equal-height game card using neutral surface + single calm teal accent + one primary Play action.
 */
export const GameCard: React.FC<GameCardProps> = ({
  title,
  description,
  categoryLabel,
  icon,
  playLabel,
  speakAriaLabel,
  onPlay,
  onSpeak,
}) => {
  return (
    <article
      className="nm-card nm-card-interactive"
      style={{
        padding: THEME_TOKENS.spacing.lg,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        height: '100%',
        gap: THEME_TOKENS.spacing.md,
      }}
    >
      <div>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: THEME_TOKENS.spacing.sm,
            marginBottom: THEME_TOKENS.spacing.md,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
            <div
              aria-hidden="true"
              style={{
                width: 48,
                height: 48,
                borderRadius: THEME_TOKENS.radius.sm,
                backgroundColor: THEME_TOKENS.colors.primarySoft,
                border: `1.5px solid ${THEME_TOKENS.colors.primaryBorder}`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '1.5rem',
                flexShrink: 0,
              }}
            >
              {icon}
            </div>
            <span
              style={{
                fontSize: THEME_TOKENS.typography.sm,
                fontWeight: 700,
                color: THEME_TOKENS.colors.primary,
                backgroundColor: THEME_TOKENS.colors.primarySoft,
                padding: '4px 10px',
                borderRadius: THEME_TOKENS.radius.pill,
                border: `1px solid ${THEME_TOKENS.colors.primaryBorder}`,
              }}
            >
              {categoryLabel}
            </span>
          </div>

          <IconButton ariaLabel={speakAriaLabel} onClick={onSpeak}>
            <span aria-hidden="true" style={{ fontSize: '1.2rem' }}>🔊</span>
          </IconButton>
        </div>

        <h3
          style={{
            fontSize: THEME_TOKENS.typography.lg,
            fontWeight: 800,
            color: THEME_TOKENS.colors.textPrimary,
            margin: '0 0 8px 0',
            lineHeight: 1.3,
          }}
        >
          {title}
        </h3>

        <p
          style={{
            fontSize: THEME_TOKENS.typography.base,
            color: THEME_TOKENS.colors.textSecondary,
            margin: 0,
            lineHeight: 1.5,
          }}
        >
          {description}
        </p>
      </div>

      <PrimaryButton variant="primary" fullWidth onClick={onPlay} aria-label={`${playLabel}: ${title}`}>
        <span>{playLabel}</span>
        <span aria-hidden="true">▶</span>
      </PrimaryButton>
    </article>
  );
};

export interface ReminderItemProps {
  id: string;
  title: string;
  time: string;
  icon: string;
  isCompleted: boolean;
  toggleAriaLabel: string;
  speakAriaLabel: string;
  onToggle: (id: string) => void;
  onSpeak: () => void;
}

/**
 * Clean timeline reminder row with 44px+ accessible toggle checkbox & audio speaker button.
 */
export const ReminderItem: React.FC<ReminderItemProps> = ({
  id,
  title,
  time,
  icon,
  isCompleted,
  toggleAriaLabel,
  speakAriaLabel,
  onToggle,
  onSpeak,
}) => {
  const statusBg = isCompleted
    ? THEME_TOKENS.colors.semantic.done.bg
    : THEME_TOKENS.colors.semantic.pending.bg;
  const statusBorder = isCompleted
    ? THEME_TOKENS.colors.semantic.done.border
    : THEME_TOKENS.colors.semantic.pending.border;

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
        padding: '12px 14px',
        borderRadius: THEME_TOKENS.radius.md,
        backgroundColor: isCompleted ? THEME_TOKENS.colors.surfaceMuted : THEME_TOKENS.colors.surface,
        border: `1.5px solid ${statusBorder}`,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0, flex: 1 }}>
        <button
          type="button"
          role="checkbox"
          aria-checked={isCompleted}
          aria-label={toggleAriaLabel}
          onClick={() => onToggle(id)}
          style={{
            minWidth: 44,
            minHeight: 44,
            borderRadius: THEME_TOKENS.radius.sm,
            backgroundColor: isCompleted
              ? THEME_TOKENS.colors.semantic.done.solid
              : THEME_TOKENS.colors.surface,
            border: `2px solid ${
              isCompleted
                ? THEME_TOKENS.colors.semantic.done.solid
                : THEME_TOKENS.colors.borderStrong
            }`,
            color: '#FFFFFF',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '1.25rem',
            fontWeight: 900,
            cursor: 'pointer',
            flexShrink: 0,
          }}
        >
          {isCompleted ? '✓' : ''}
        </button>

        <div style={{ minWidth: 0, flex: 1 }}>
          <div
            style={{
              fontSize: THEME_TOKENS.typography.base,
              fontWeight: 700,
              color: isCompleted
                ? THEME_TOKENS.colors.textMuted
                : THEME_TOKENS.colors.textPrimary,
              textDecoration: isCompleted ? 'line-through' : 'none',
              lineHeight: 1.35,
            }}
          >
            <span aria-hidden="true" style={{ marginRight: 6 }}>{icon}</span>
            {title}
          </div>
          <div
            style={{
              display: 'inline-block',
              marginTop: 4,
              fontSize: THEME_TOKENS.typography.sm,
              fontWeight: 700,
              color: isCompleted
                ? THEME_TOKENS.colors.semantic.done.text
                : THEME_TOKENS.colors.semantic.pending.text,
              backgroundColor: statusBg,
              padding: '2px 8px',
              borderRadius: THEME_TOKENS.radius.pill,
            }}
          >
            {time}
          </div>
        </div>
      </div>

      <IconButton ariaLabel={speakAriaLabel} onClick={onSpeak}>
        <span aria-hidden="true" style={{ fontSize: '1.15rem' }}>🔊</span>
      </IconButton>
    </div>
  );
};

export const LoadingSkeleton: React.FC<{ height?: number; count?: number }> = ({
  height = 100,
  count = 3,
}) => (
  <div role="status" aria-busy="true" style={{ display: 'grid', gap: 16 }}>
    {Array.from({ length: count }).map((_, idx) => (
      <div key={idx} className="nm-skeleton" style={{ height, width: '100%' }} />
    ))}
  </div>
);

export const EmptyState: React.FC<{ icon: string; title: string; description: string }> = ({
  icon,
  title,
  description,
}) => (
  <div
    className="nm-card"
    style={{
      padding: THEME_TOKENS.spacing.xl,
      textAlign: 'center',
      borderStyle: 'dashed',
    }}
  >
    <div aria-hidden="true" style={{ fontSize: '2.5rem', marginBottom: 8 }}>{icon}</div>
    <h3 style={{ fontSize: THEME_TOKENS.typography.lg, fontWeight: 800, margin: '0 0 6px 0' }}>
      {title}
    </h3>
    <p style={{ fontSize: THEME_TOKENS.typography.base, color: THEME_TOKENS.colors.textSecondary, margin: 0 }}>
      {description}
    </p>
  </div>
);

export const ErrorState: React.FC<{
  title: string;
  message: string;
  retryLabel?: string;
  onRetry?: () => void;
}> = ({ title, message, retryLabel, onRetry }) => (
  <div
    role="alert"
    style={{
      backgroundColor: THEME_TOKENS.colors.semantic.emergency.bg,
      border: `2px solid ${THEME_TOKENS.colors.semantic.emergency.border}`,
      borderRadius: THEME_TOKENS.radius.lg,
      padding: THEME_TOKENS.spacing.lg,
      color: THEME_TOKENS.colors.semantic.emergency.text,
    }}
  >
    <h3 style={{ fontSize: THEME_TOKENS.typography.lg, fontWeight: 800, margin: '0 0 6px 0' }}>
      ⚠️ {title}
    </h3>
    <p style={{ fontSize: THEME_TOKENS.typography.base, margin: '0 0 12px 0' }}>{message}</p>
    {onRetry && retryLabel && (
      <PrimaryButton variant="secondary" onClick={onRetry}>
        {retryLabel}
      </PrimaryButton>
    )}
  </div>
);

export const ConnectionBadge: React.FC<{
  mode: 'cloud_connected' | 'cloud_offline_queued' | 'local_only';
  shortLabel: string;
  label?: string;
}> = ({ mode, shortLabel, label }) => {
  const colors =
    mode === 'cloud_connected'
      ? THEME_TOKENS.colors.semantic.done
      : mode === 'cloud_offline_queued'
      ? THEME_TOKENS.colors.semantic.pending
      : {
          bg: THEME_TOKENS.colors.surfaceMuted,
          border: THEME_TOKENS.colors.border,
          text: THEME_TOKENS.colors.textSecondary,
        };
  const icon = mode === 'cloud_connected' ? '🟢' : mode === 'cloud_offline_queued' ? '🟠' : '🟡';
  return (
    <span
      role="status"
      title={label || shortLabel}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        padding: '4px 10px',
        borderRadius: 999,
        fontSize: 12,
        fontWeight: 800,
        backgroundColor: colors.bg,
        color: colors.text,
        border: `1.5px solid ${colors.border}`,
      }}
    >
      <span aria-hidden="true">{icon}</span>
      <span>{shortLabel}</span>
    </span>
  );
};
