import React, { useState } from 'react';
import { NerMindStore } from '../firebase/nerMindStore.js';
import { AlertDoc, ContactDoc, PatientProfileDoc } from '../types/app.js';
import { dialPhoneNumber } from '../calling/realDialer.js';
import { EmptyState, PrimaryButton, SectionHeader } from '../components/ui/DesignSystem.js';
import { THEME_TOKENS } from '../styles/theme.js';

interface Props {
  patient: PatientProfileDoc;
  alerts: AlertDoc[];
  contacts: ContactDoc[];
  pushStatusText: string;
  onEnablePush: () => void;
  onNotice: (msg: string) => void;
}

export const AlertsTab: React.FC<Props> = ({
  patient,
  alerts,
  contacts,
  pushStatusText,
  onEnablePush,
  onNotice,
}) => {
  const [noteById, setNoteById] = useState<Record<string, string>>({});
  const primaryContact = contacts.find((c) => c.isPrimary) || contacts[0];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <SectionHeader
        icon="🔔"
        title="Real-Time Alerts (SOS, Missed & Drops)"
        subtitle={`FCM Status: ${pushStatusText}`}
        rightSlot={
          <PrimaryButton variant="secondary" onClick={onEnablePush}>
            🔔 Enable Push Alerts
          </PrimaryButton>
        }
      />

      {alerts.length === 0 ? (
        <EmptyState
          icon="✅"
          title="No alerts"
          description="Urgent SOS taps, missed reminders, and sharp score drops appear here immediately."
        />
      ) : (
        <div style={{ display: 'grid', gap: 12 }}>
          {alerts.map((a) => {
            const isPending = a.status === 'pending';
            const isCritical = a.severity === 'critical';
            return (
              <div
                key={a.id}
                className="nm-card"
                style={{
                  padding: 18,
                  backgroundColor: isPending
                    ? isCritical
                      ? THEME_TOKENS.colors.semantic.emergency.bg
                      : THEME_TOKENS.colors.semantic.pending.bg
                    : '#FFFFFF',
                  border: `2px solid ${
                    isPending
                      ? isCritical
                        ? THEME_TOKENS.colors.semantic.emergency.border
                        : THEME_TOKENS.colors.semantic.pending.border
                      : THEME_TOKENS.colors.border
                  }`,
                  display: 'grid',
                  gap: 10,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                  <strong style={{ fontSize: 16 }}>
                    {a.type === 'sos' ? '🚨' : a.type === 'missed_reminder' ? '⏰' : '📉'} {a.title}
                  </strong>
                  <span style={{ fontSize: 13, color: THEME_TOKENS.colors.textMuted }}>
                    {new Date(a.createdAt).toLocaleString()} • {a.status.toUpperCase()}
                  </span>
                </div>

                <p style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>{a.message}</p>

                {isPending && (
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                    <input
                      type="text"
                      placeholder="Optional check-in note..."
                      value={noteById[a.id] || ''}
                      onChange={(e) =>
                        setNoteById((prev) => ({ ...prev, [a.id]: e.target.value }))
                      }
                      style={{
                        flex: '1 1 200px',
                        padding: '8px 12px',
                        borderRadius: 10,
                        border: `1.5px solid ${THEME_TOKENS.colors.border}`,
                        backgroundColor: '#FFFFFF',
                      }}
                    />
                    <PrimaryButton
                      variant="secondary"
                      onClick={() =>
                        void NerMindStore.updateAlertStatus(patient.id, a.id, 'acknowledged')
                      }
                    >
                      Acknowledge
                    </PrimaryButton>
                    <PrimaryButton
                      variant="primary"
                      onClick={() =>
                        void NerMindStore.updateAlertStatus(
                          patient.id,
                          a.id,
                          'resolved',
                          noteById[a.id]
                        )
                      }
                    >
                      Resolve ✓
                    </PrimaryButton>
                    {primaryContact && (
                      <PrimaryButton
                        variant="emergency"
                        onClick={() =>
                          void dialPhoneNumber(primaryContact.phone).then((o) =>
                            onNotice(o.message)
                          )
                        }
                      >
                        📞 Call
                      </PrimaryButton>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
