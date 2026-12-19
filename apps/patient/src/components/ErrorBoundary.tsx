import React from 'react';
import { PrimaryButton, THEME_TOKENS } from '@ner-mind/shared';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string | null;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected error while loading NER-MIND Patient.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('[NER-MIND Patient ErrorBoundary]', error, info?.componentStack);
  }

  private handleRetry = (): void => {
    this.setState({ hasError: false, errorMessage: null });
    if (typeof window !== 'undefined') {
      try {
        window.location.reload();
      } catch {
        // State reset already re-renders children cleanly
      }
    }
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <main
        role="alert"
        style={{
          minHeight: '100vh',
          backgroundColor: THEME_TOKENS.colors.canvas,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 24,
        }}
      >
        <div className="nm-card" style={{ maxWidth: 460, width: '100%', padding: 28, textAlign: 'center' }}>
          <div style={{ fontSize: 52, marginBottom: 10 }}>🌿</div>
          <h1 style={{ margin: '0 0 8px 0', fontSize: 26, fontWeight: 900 }}>
            We hit a small hiccup
          </h1>
          <p style={{ margin: '0 0 18px 0', fontSize: 16, color: THEME_TOKENS.colors.textSecondary }}>
            Everything on your phone is safely saved. Tap Retry below to open NER-MIND Patient again.
          </p>
          {this.state.errorMessage && (
            <p
              style={{
                margin: '0 0 20px 0',
                padding: '10px 12px',
                borderRadius: 10,
                backgroundColor: THEME_TOKENS.colors.surfaceMuted,
                fontSize: 13,
                color: THEME_TOKENS.colors.textMuted,
              }}
            >
              {this.state.errorMessage}
            </p>
          )}
          <PrimaryButton variant="primary" fullWidth onClick={this.handleRetry}>
            ↻ Retry Opening App
          </PrimaryButton>
        </div>
      </main>
    );
  }
}
