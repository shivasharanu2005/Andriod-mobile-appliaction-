import React, { useState } from 'react';
import { NerMindStore } from '../firebase/nerMindStore.js';
import { PatientProfileDoc, ReminderCategoryType, ReminderDoc } from '../types/app.js';
import { EmptyState, PrimaryButton, SectionHeader } from '../components/ui/DesignSystem.js';
import { THEME_TOKENS } from '../styles/theme.js';

interface Props {
  patient: PatientProfileDoc;
  reminders: ReminderDoc[];
  onNotice: (msg: string) => void;
}

const CATS: Array<{ id: ReminderCategoryType; label: string; icon: string }> = [
  { id: 'medicine', label: 'Medicine', icon: '💊' },
  { id: 'meal', label: 'Meal', icon: '🍲' },
  { id: 'water', label: 'Water', icon: '💧' },
  { id: 'exercise', label: 'Walk / Exercise', icon: '🚶' },
  { id: 'appointment', label: 'Doctor Visit', icon: '🩺' },
  { id: 'family', label: 'Family Time', icon: '📞' },
  { id: 'sleep', label: 'Rest / Sleep', icon: '🌙' },
];

export const RemindersTab: React.FC<Props> = ({ patient, reminders, onNotice }) => {
  const [showForm, setShowForm] = useState(false);
  const [editId, setEditId] = useState<string | undefined>(undefined);
  const [title, setTitle] = useState('');
  const [time24, setTime24] = useState('09:00');
  const [category, setCategory] = useState<ReminderCategoryType>('medicine');
  const [recurrence, setRecurrence] = useState<'daily' | 'weekly' | 'once'>('daily');
  const [instructions, setInstructions] = useState('');

  const to12Hour = (hhmm: string): string => {
    const [hStr, mStr] = hhmm.split(':');
    let h = parseInt(hStr || '9', 10);
    const m = (mStr || '00').padStart(2, '0');
    const period = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return `${String(h).padStart(2, '0')}:${m} ${period}`;
  };

  const reset = () => {
    setEditId(undefined);
    setTitle('');
    setTime24('09:00');
    setCategory('medicine');
    setRecurrence('daily');
    setInstructions('');
    setShowForm(false);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const cat = CATS.find((c) => c.id === category) || CATS[0];
    await NerMindStore.saveReminder(patient.id, patient.caregiverUid, {
      id: editId,
      title: title.trim(),
      category,
      icon: cat.icon,
      time: to12Hour(time24),
      recurrence,
      enabled: true,
      instructions: instructions.trim(),
    });
    onNotice(editId ? 'Updated reminder on Patient phone.' : 'Added reminder — synced to Patient phone.');
    reset();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <SectionHeader
        icon="⏰"
        title="Reminders & Schedules"
        subtitle="Fires exact Android alarms on the Patient app even when closed; shows Done or Missed live"
        rightSlot={
          <PrimaryButton variant="primary" onClick={() => (showForm ? reset() : setShowForm(true))}>
            {showForm ? '✕ Close' : '+ Add Reminder'}
          </PrimaryButton>
        }
      />

      {showForm && (
        <form className="nm-card" onSubmit={handleSave} style={{ padding: 20, display: 'grid', gap: 14 }}>
          <div className="nm-caregiver-grid-2">
            <label style={{ display: 'grid', gap: 6, fontWeight: 700, fontSize: 14 }}>
              Reminder Title
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Morning Blood Pressure Medicine"
                style={{ padding: '10px 12px', borderRadius: 10, border: `1.5px solid ${THEME_TOKENS.colors.border}` }}
              />
            </label>

            <label style={{ display: 'grid', gap: 6, fontWeight: 700, fontSize: 14 }}>
              Time
              <input
                type="time"
                required
                value={time24}
                onChange={(e) => setTime24(e.target.value)}
                style={{ padding: '10px 12px', borderRadius: 10, border: `1.5px solid ${THEME_TOKENS.colors.border}` }}
              />
            </label>

            <label style={{ display: 'grid', gap: 6, fontWeight: 700, fontSize: 14 }}>
              Category
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ReminderCategoryType)}
                style={{ padding: '10px 12px', borderRadius: 10, border: `1.5px solid ${THEME_TOKENS.colors.border}` }}
              >
                {CATS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.icon} {c.label}
                  </option>
                ))}
              </select>
            </label>

            <label style={{ display: 'grid', gap: 6, fontWeight: 700, fontSize: 14 }}>
              Repeat
              <select
                value={recurrence}
                onChange={(e) => setRecurrence(e.target.value as 'daily' | 'weekly' | 'once')}
                style={{ padding: '10px 12px', borderRadius: 10, border: `1.5px solid ${THEME_TOKENS.colors.border}` }}
              >
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="once">Once</option>
              </select>
            </label>
          </div>

          <input
            type="text"
            placeholder="Instructions for patient (optional)"
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            style={{ padding: '10px 12px', borderRadius: 10, border: `1.5px solid ${THEME_TOKENS.colors.border}` }}
          />

          <PrimaryButton type="submit" variant="primary">
            💾 Save Reminder
          </PrimaryButton>
        </form>
      )}

      {reminders.length === 0 ? (
        <EmptyState
          icon="⏰"
          title="No reminders yet"
          description="Tap '+ Add Reminder' to schedule daily medication or meals."
        />
      ) : (
        <div style={{ display: 'grid', gap: 12 }}>
          {reminders.map((r) => {
            const statusColor =
              r.status === 'done'
                ? THEME_TOKENS.colors.semantic.done.text
                : r.status === 'missed'
                ? THEME_TOKENS.colors.semantic.emergency.text
                : THEME_TOKENS.colors.semantic.pending.text;

            return (
              <div
                key={r.id}
                className="nm-card"
                style={{
                  padding: '16px 18px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 12,
                }}
              >
                <div>
                  <div style={{ fontSize: 17, fontWeight: 800 }}>
                    {r.icon || '⏰'} {r.title}
                  </div>
                  <div style={{ fontSize: 14, color: THEME_TOKENS.colors.textSecondary }}>
                    {r.time} • {r.recurrence} •{' '}
                    <span style={{ color: statusColor, fontWeight: 900 }}>
                      {r.status.toUpperCase()}
                    </span>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 8 }}>
                  <PrimaryButton
                    variant="secondary"
                    style={{ minHeight: 40, padding: '6px 12px', fontSize: 13 }}
                    onClick={() => {
                      setEditId(r.id);
                      setTitle(r.title);
                      setCategory(r.category);
                      setRecurrence(r.recurrence);
                      setInstructions(r.instructions || '');
                      setShowForm(true);
                    }}
                  >
                    Edit
                  </PrimaryButton>
                  <PrimaryButton
                    variant="emergency"
                    style={{ minHeight: 40, padding: '6px 12px', fontSize: 13 }}
                    onClick={() => void NerMindStore.deleteReminder(patient.id, r.id)}
                  >
                    Delete
                  </PrimaryButton>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
