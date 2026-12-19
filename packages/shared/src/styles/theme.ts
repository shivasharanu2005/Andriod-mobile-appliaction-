export type ThemeTone = 'neutral' | 'primary' | 'done' | 'pending' | 'emergency';

export interface ThemeTokens {
  colors: {
    primary: string;
    primaryHover: string;
    primaryActive: string;
    primarySoft: string;
    primaryBorder: string;
    primaryTextOnSolid: string;
    canvas: string;
    surface: string;
    surfaceMuted: string;
    border: string;
    borderStrong: string;
    textPrimary: string;
    textSecondary: string;
    textMuted: string;
    focusRing: string;
    semantic: {
      emergency: { bg: string; border: string; solid: string; text: string };
      pending: { bg: string; border: string; solid: string; text: string };
      done: { bg: string; border: string; solid: string; text: string };
    };
  };
  spacing: {
    xs: number;
    sm: number;
    md: number;
    lg: number;
    xl: number;
    xxl: number;
  };
  radius: {
    sm: number;
    md: number;
    lg: number;
    pill: number;
  };
  shadows: {
    sm: string;
    card: string;
    hover: string;
    modal: string;
  };
  typography: {
    fontFamily: string;
    basePx: number;
    sm: string;
    base: string;
    lg: string;
    xl: string;
    h2: string;
    h1: string;
  };
  touchTarget: {
    minControlPx: number;
    minButtonHeightPx: number;
  };
}

/**
 * Central NER-MIND Design Tokens
 * - Calm healthcare teal primary + crisp neutral gray surfaces (WCAG AA+ contrast)
 * - Semantic colors reserved strictly for Emergency (red), Pending (amber), Done (green)
 * - 100% offline local system font stack
 */
export const THEME_TOKENS: ThemeTokens = {
  colors: {
    primary: 'var(--nm-primary)',
    primaryHover: 'var(--nm-primary-hover)',
    primaryActive: 'var(--nm-primary-active)',
    primarySoft: 'var(--nm-primary-soft)',
    primaryBorder: 'var(--nm-primary-border)',
    primaryTextOnSolid: '#FFFFFF',
    canvas: 'var(--nm-canvas)',
    surface: 'var(--nm-surface)',
    surfaceMuted: 'var(--nm-surface-muted)',
    border: 'var(--nm-border)',
    borderStrong: 'var(--nm-border-strong)',
    textPrimary: 'var(--nm-text-primary)',
    textSecondary: 'var(--nm-text-secondary)',
    textMuted: 'var(--nm-text-muted)',
    focusRing: 'var(--nm-focus-ring)',
    semantic: {
      emergency: {
        bg: 'var(--nm-emergency-bg)',
        border: 'var(--nm-emergency-border)',
        solid: 'var(--nm-emergency-solid)',
        text: 'var(--nm-emergency-text)',
      },
      pending: {
        bg: 'var(--nm-pending-bg)',
        border: 'var(--nm-pending-border)',
        solid: 'var(--nm-pending-solid)',
        text: 'var(--nm-pending-text)',
      },
      done: {
        bg: 'var(--nm-done-bg)',
        border: 'var(--nm-done-border)',
        solid: 'var(--nm-done-solid)',
        text: 'var(--nm-done-text)',
      },
    },
  },
  spacing: {
    xs: 4,
    sm: 8,
    md: 16,
    lg: 24,
    xl: 32,
    xxl: 40,
  },
  radius: {
    sm: 12,
    md: 14,
    lg: 16,
    pill: 9999,
  },
  shadows: {
    sm: 'var(--nm-shadow-sm)',
    card: 'var(--nm-shadow-card)',
    hover: 'var(--nm-shadow-hover)',
    modal: 'var(--nm-shadow-modal)',
  },
  typography: {
    fontFamily: 'var(--font-family)',
    basePx: 16,
    sm: '0.875rem',
    base: '1rem',
    lg: '1.125rem',
    xl: '1.375rem',
    h2: '1.5rem',
    h1: '1.875rem',
  },
  touchTarget: {
    minControlPx: 44,
    minButtonHeightPx: 48,
  },
};

/**
 * Restores persisted text-size and high-contrast settings onto document root/body.
 */
export function applyAccessibilityPreferencesFromStorage(): void {
  if (typeof document === 'undefined' || typeof localStorage === 'undefined') {
    return;
  }

  try {
    const savedSize = localStorage.getItem('ner_mind_setting_text_size');
    if (savedSize === 'xlarge') {
      document.documentElement.style.fontSize = '20px';
    } else if (savedSize === 'large') {
      document.documentElement.style.fontSize = '18px';
    } else {
      document.documentElement.style.fontSize = '16px';
    }

    const highContrast = localStorage.getItem('ner_mind_setting_high_contrast') === 'true';
    document.body.classList.toggle('ner-mind-high-contrast', highContrast);
  } catch {
    // Ignore storage access errors in restricted environments
  }
}
