import React from 'react';
import { CaretakerActivityAnalytics } from '../analytics/computeAnalytics.js';
import { EmptyState, StatCard } from '../components/ui/DesignSystem.js';
import { THEME_TOKENS } from '../styles/theme.js';

interface Props {
  analytics: CaretakerActivityAnalytics;
}

export const RealAnalyticsCharts: React.FC<Props> = ({ analytics }) => {
  const domainNames: Array<{ key: keyof CaretakerActivityAnalytics['domainAccuracy']; label: string }> = [
    { key: 'memory', label: 'Memory' },
    { key: 'attention', label: 'Attention' },
    { key: 'language', label: 'Language' },
    { key: 'visuospatial', label: 'Visuospatial' },
    { key: 'executive', label: 'Executive Function' },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* KPI Summary Strip */}
      <div className="nm-stats-grid">
        <StatCard
          icon="🎮"
          label="Games Played"
          value={analytics.totalGamesPlayed}
          helperText={
            analytics.avgTimeSeconds !== null
              ? `Avg ${analytics.avgTimeSeconds}s / game`
              : 'No games played yet'
          }
          tone="primary"
        />
        <StatCard
          icon="🎯"
          label="Overall Score"
          value={analytics.overallAccuracyPct !== null ? `${analytics.overallAccuracyPct}%` : 'No data yet'}
          helperText="Real recorded answers"
          tone="neutral"
        />
        <StatCard
          icon="⏰"
          label="Reminder Adherence"
          value={
            analytics.reminderAdherencePct !== null
              ? `${analytics.reminderAdherencePct}%`
              : 'No data yet'
          }
          helperText={`${analytics.doneRemindersCount} done • ${analytics.missedRemindersCount} missed`}
          tone={
            analytics.missedRemindersCount > 0
              ? 'pending'
              : analytics.doneRemindersCount > 0
              ? 'done'
              : 'neutral'
          }
        />
        <StatCard
          icon="👨‍👩‍👧"
          label="Recognition Accuracy"
          value={
            analytics.recognitionAccuracyPct !== null
              ? `${analytics.recognitionAccuracyPct}%`
              : 'No data yet'
          }
          helperText={`${analytics.recognitionMetrics.length} family profile(s)`}
          tone="neutral"
        />
      </div>

      {/* Real Bar Charts: Score Trends + Games Per Day */}
      <div className="nm-caregiver-grid-2">
        <div className="nm-card" style={{ padding: 20 }}>
          <h3 style={{ margin: '0 0 6px 0', fontSize: 18, fontWeight: 800 }}>
            📈 Score Trend (Recorded Sessions)
          </h3>
          <p style={{ margin: '0 0 14px 0', fontSize: 13, color: THEME_TOKENS.colors.textMuted }}>
            Shows real score % across up to the last 10 recorded games
          </p>

          {analytics.scoreTrendPoints.length === 0 ? (
            <EmptyState
              icon="📉"
              title="No game data yet"
              description="Once the patient plays any enabled game, score bars appear automatically."
            />
          ) : (
            <div
              style={{
                display: 'flex',
                alignItems: 'flex-end',
                gap: 8,
                height: 170,
                padding: '12px 6px 4px',
                borderBottom: `2px solid ${THEME_TOKENS.colors.border}`,
              }}
              aria-label="Recorded score trend chart"
            >
              {analytics.scoreTrendPoints.map((pt) => (
                <div
                  key={pt.sessionId}
                  style={{
                    flex: 1,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    height: '100%',
                    justifyContent: 'flex-end',
                    gap: 4,
                  }}
                >
                  <span style={{ fontSize: 12, fontWeight: 800 }}>{pt.scorePct}%</span>
                  <div
                    title={`${pt.gameName} (${pt.label}): ${pt.scorePct}%`}
                    style={{
                      width: '100%',
                      maxWidth: 32,
                      height: `${Math.max(10, Math.round((pt.scorePct / 100) * 110))}px`,
                      backgroundColor:
                        pt.scorePct >= 75
                          ? THEME_TOKENS.colors.semantic.done.solid
                          : pt.scorePct >= 45
                          ? THEME_TOKENS.colors.primary
                          : THEME_TOKENS.colors.semantic.emergency.solid,
                      borderRadius: '6px 6px 2px 2px',
                    }}
                  />
                  <span style={{ fontSize: 11, color: THEME_TOKENS.colors.textMuted }}>{pt.label}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="nm-card" style={{ padding: 20 }}>
          <h3 style={{ margin: '0 0 6px 0', fontSize: 18, fontWeight: 800 }}>
            📅 Games Played Per Day
          </h3>
          <p style={{ margin: '0 0 14px 0', fontSize: 13, color: THEME_TOKENS.colors.textMuted }}>
            Daily count of completed or played sessions
          </p>

          {analytics.gamesPerDaySeries.length === 0 ? (
            <EmptyState
              icon="🗓️"
              title="No daily activity yet"
              description="Daily play counts appear once sessions are recorded."
            />
          ) : (
            (() => {
              const maxGames = Math.max(...analytics.gamesPerDaySeries.map((d) => d.gamesCount), 1);
              return (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'flex-end',
                    gap: 10,
                    height: 170,
                    padding: '12px 6px 4px',
                    borderBottom: `2px solid ${THEME_TOKENS.colors.border}`,
                  }}
                  aria-label="Games played per day chart"
                >
                  {analytics.gamesPerDaySeries.map((bucket) => (
                    <div
                      key={bucket.dateKey}
                      style={{
                        flex: 1,
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        height: '100%',
                        justifyContent: 'flex-end',
                        gap: 4,
                      }}
                    >
                      <span style={{ fontSize: 12, fontWeight: 800 }}>{bucket.gamesCount}</span>
                      <div
                        title={`${bucket.dateKey}: ${bucket.gamesCount} games (avg ${bucket.avgScorePct}%)`}
                        style={{
                          width: '100%',
                          maxWidth: 36,
                          height: `${Math.max(12, Math.round((bucket.gamesCount / maxGames) * 110))}px`,
                          backgroundColor: THEME_TOKENS.colors.primary,
                          borderRadius: '6px 6px 2px 2px',
                        }}
                      />
                      <span style={{ fontSize: 11, color: THEME_TOKENS.colors.textMuted }}>
                        {bucket.label}
                      </span>
                    </div>
                  ))}
                </div>
              );
            })()
          )}
        </div>
      </div>

      {/* Domain Breakdown & Family Recognition Accuracy */}
      <div className="nm-caregiver-grid-2">
        <div className="nm-card" style={{ padding: 20 }}>
          <h3 style={{ margin: '0 0 12px 0', fontSize: 18, fontWeight: 800 }}>
            🧠 Cognitive Domain Accuracy
          </h3>
          <div style={{ display: 'grid', gap: 12 }}>
            {domainNames.map((d) => {
              const info = analytics.domainAccuracy[d.key];
              return (
                <div key={d.key}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, fontWeight: 700, marginBottom: 4 }}>
                    <span>{d.label}</span>
                    <span>
                      {info.accuracyPct !== null
                        ? `${info.accuracyPct}% (${info.count})`
                        : 'No data yet'}
                    </span>
                  </div>
                  <div
                    style={{
                      height: 10,
                      borderRadius: 999,
                      backgroundColor: THEME_TOKENS.colors.surfaceMuted,
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        width: `${info.accuracyPct ?? 0}%`,
                        height: '100%',
                        backgroundColor: THEME_TOKENS.colors.primary,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="nm-card" style={{ padding: 20 }}>
          <h3 style={{ margin: '0 0 12px 0', fontSize: 18, fontWeight: 800 }}>
            👨‍👩‍👧 Family Recognition Accuracy
          </h3>
          {analytics.recognitionMetrics.length === 0 ? (
            <EmptyState
              icon="📷"
              title="No recognition trials yet"
              description="Add family photos and have the patient play Family Recognition."
            />
          ) : (
            <div style={{ display: 'grid', gap: 10 }}>
              {analytics.recognitionMetrics.map((m) => (
                <div
                  key={m.memberId}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '10px 12px',
                    borderRadius: 10,
                    backgroundColor: THEME_TOKENS.colors.surfaceMuted,
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 800 }}>{m.memberName}</div>
                    <div style={{ fontSize: 12, color: THEME_TOKENS.colors.textMuted }}>
                      {m.relationship} • {m.correct}/{m.attempts} correct
                    </div>
                  </div>
                  <span style={{ fontWeight: 900, color: THEME_TOKENS.colors.primary }}>
                    {m.accuracyPct !== null ? `${m.accuracyPct}%` : 'Not tested'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
