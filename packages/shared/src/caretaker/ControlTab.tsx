import React, { useState } from 'react';
import { NerMindStore } from '../firebase/nerMindStore.js';
import {
  ALL_GAMES,
  ContactDoc,
  FamilyPhotoDoc,
  GameId,
  PatientProfileDoc,
} from '../types/app.js';
import { SupportedLanguage } from '../core/types/language.js';
import { normalizePhoneToE164 } from '../calling/phoneUtils.js';
import { dialPhoneNumber } from '../calling/realDialer.js';
import { EmptyState, PrimaryButton, SectionHeader } from '../components/ui/DesignSystem.js';
import { THEME_TOKENS } from '../styles/theme.js';

interface Props {
  patient: PatientProfileDoc;
  contacts: ContactDoc[];
  familyPhotos: FamilyPhotoDoc[];
  onNotice: (msg: string) => void;
}

export const ControlTab: React.FC<Props> = ({ patient, contacts, familyPhotos, onNotice }) => {
  // Contact form state
  const [cName, setCName] = useState('');
  const [cRel, setCRel] = useState('Son / Daughter');
  const [cPhone, setCPhone] = useState('');
  const [cPrimary, setCPrimary] = useState(true);
  const [cSos, setCSos] = useState(true);
  const [cError, setCError] = useState<string | null>(null);

  // Family Photo form state
  const [pName, setPName] = useState('');
  const [pRel, setPRel] = useState('Daughter');
  const [pCat, setPCat] = useState<FamilyPhotoDoc['category']>('family');
  const [pDesc, setPDesc] = useState('');
  const [pDataUrl, setPDataUrl] = useState('');
  const [pError, setPError] = useState<string | null>(null);

  const handleToggleGame = async (gameId: GameId) => {
    const nextEnabled = {
      ...patient.enabledGames,
      [gameId]: !(patient.enabledGames[gameId] !== false),
    };
    await NerMindStore.updatePatientSettings(patient.id, { enabledGames: nextEnabled });
    onNotice(
      nextEnabled[gameId]
        ? 'Enabled game on Patient app.'
        : 'Disabled game — hidden on Patient app immediately.'
    );
  };

  const handleToggleLock = async (key: keyof PatientProfileDoc['featureLocks']) => {
    const nextLocks = {
      ...patient.featureLocks,
      [key]: !patient.featureLocks[key],
    };
    await NerMindStore.updatePatientSettings(patient.id, { featureLocks: nextLocks });
    onNotice('Updated feature lock settings.');
  };

  const handleLanguage = async (lang: SupportedLanguage) => {
    await NerMindStore.updatePatientSettings(patient.id, { preferredLanguage: lang });
    onNotice(`Switched Patient app language to ${lang.toUpperCase()}.`);
  };

  const handleSaveContact = async (e: React.FormEvent) => {
    e.preventDefault();
    setCError(null);
    if (!cName.trim()) {
      setCError('Enter contact name.');
      return;
    }
    const norm = normalizePhoneToE164(cPhone.trim());
    if (!norm.isValid) {
      setCError('Enter a valid phone number (10 digits or +91...).');
      return;
    }
    await NerMindStore.saveContact(patient.id, patient.caregiverUid, {
      name: cName.trim(),
      relationship: cRel.trim(),
      phone: norm.displayFormatted,
      isPrimary: cPrimary,
      isSosContact: cSos,
    });
    setCName('');
    setCPhone('');
    onNotice(`Saved contact ${cName.trim()} (${norm.displayFormatted}).`);
  };

  const handleSelectPhotoFile = (file?: File) => {
    setPError(null);
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 4 * 1024 * 1024) {
      setPError('Choose a JPG, PNG, or WebP photo smaller than 4 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSavePhoto = async (e: React.FormEvent) => {
    e.preventDefault();
    setPError(null);
    if (!pName.trim() || !pDataUrl) {
      setPError('Enter a name and choose a photo to upload.');
      return;
    }
    await NerMindStore.saveFamilyPhoto(patient.id, patient.caregiverUid, {
      name: pName.trim(),
      relationship: pRel.trim() || 'Family',
      category: pCat,
      description: pDesc.trim() || `${pName.trim()} (${pRel.trim()})`,
      photoDataUrl: pDataUrl,
      includeInGame: true,
    });
    setPName('');
    setPDesc('');
    setPDataUrl('');
    onNotice(`Added ${pName.trim()} to Family Recognition library.`);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
      <SectionHeader
        icon="🎛️"
        title="Patient App Control"
        subtitle="Toggle games, lock features, set language/voice, and manage contacts & family photos"
      />

      {/* 1. Toggle 10 Games ON/OFF */}
      <section className="nm-card" style={{ padding: 20 }}>
        <h3 style={{ margin: '0 0 6px 0', fontSize: 18, fontWeight: 800 }}>
          🎮 Enable / Disable Games (Instant Sync)
        </h3>
        <p style={{ margin: '0 0 14px 0', fontSize: 13, color: THEME_TOKENS.colors.textMuted }}>
          Disabled games disappear from {patient.name}’s Patient app right away.
        </p>

        <div className="nm-caregiver-grid-2">
          {ALL_GAMES.map((g) => {
            const enabled = patient.enabledGames[g.id] !== false;
            return (
              <div
                key={g.id}
                style={{
                  padding: '12px 14px',
                  borderRadius: 12,
                  border: `1.5px solid ${
                    enabled ? THEME_TOKENS.colors.primaryBorder : THEME_TOKENS.colors.border
                  }`,
                  backgroundColor: enabled ? THEME_TOKENS.colors.primarySoft : '#FFFFFF',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                }}
              >
                <div>
                  <div style={{ fontWeight: 800 }}>
                    {g.icon} {g.title}
                  </div>
                  <div style={{ fontSize: 12, color: THEME_TOKENS.colors.textMuted }}>
                    {g.domain.toUpperCase()}
                  </div>
                </div>
                <PrimaryButton
                  variant={enabled ? 'primary' : 'secondary'}
                  style={{ minHeight: 40, padding: '6px 14px', fontSize: 13 }}
                  onClick={() => void handleToggleGame(g.id)}
                >
                  {enabled ? 'Enabled' : 'Disabled'}
                </PrimaryButton>
              </div>
            );
          })}
        </div>
      </section>

      {/* 2. Language, Voice & Feature Locks */}
      <div className="nm-caregiver-grid-2">
        <section className="nm-card" style={{ padding: 20, display: 'grid', gap: 14 }}>
          <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>🗣️ Language & Voice</h3>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {(
              [
                { code: 'en', label: 'English' },
                { code: 'hi', label: 'हिन्दी Hindi' },
                { code: 'kn', label: 'ಕನ್ನಡ Kannada' },
              ] as Array<{ code: SupportedLanguage; label: string }>
            ).map((l) => (
              <PrimaryButton
                key={l.code}
                variant={patient.preferredLanguage === l.code ? 'primary' : 'secondary'}
                onClick={() => void handleLanguage(l.code)}
              >
                {l.label}
              </PrimaryButton>
            ))}
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontWeight: 700 }}>Voice Prompts on Patient App</span>
            <PrimaryButton
              variant={patient.voiceEnabled ? 'primary' : 'secondary'}
              onClick={() =>
                void NerMindStore.updatePatientSettings(patient.id, {
                  voiceEnabled: !patient.voiceEnabled,
                })
              }
            >
              {patient.voiceEnabled ? '🔊 Voice On' : '🔇 Muted'}
            </PrimaryButton>
          </div>
        </section>

        <section className="nm-card" style={{ padding: 20, display: 'grid', gap: 12 }}>
          <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>🔒 Feature Locks</h3>
          {(
            [
              { key: 'showEmergencyButton', label: 'Show SOS Button on Patient Home' },
              { key: 'confirmBeforeSosCall', label: 'Ask Confirmation Before SOS Phone Dial' },
              { key: 'lockCallingAccess', label: 'Hide Calling Buttons on Patient App' },
              { key: 'lockRemindersEdit', label: 'Lock Reminders Editing on Patient App' },
            ] as Array<{ key: keyof PatientProfileDoc['featureLocks']; label: string }>
          ).map((item) => {
            const val = patient.featureLocks[item.key];
            return (
              <div
                key={item.key}
                style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}
              >
                <span style={{ fontSize: 14, fontWeight: 700 }}>{item.label}</span>
                <PrimaryButton
                  variant={val ? 'primary' : 'secondary'}
                  style={{ minHeight: 38, padding: '6px 12px', fontSize: 13 }}
                  onClick={() => void handleToggleLock(item.key)}
                >
                  {val ? 'ON' : 'OFF'}
                </PrimaryButton>
              </div>
            );
          })}
        </section>
      </div>

      {/* 3. Contacts & SOS Contacts */}
      <section className="nm-card" style={{ padding: 20, display: 'grid', gap: 16 }}>
        <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>
          📞 Caregiver & SOS Phone Contacts ({contacts.length})
        </h3>

        {cError && (
          <div role="alert" style={{ color: THEME_TOKENS.colors.semantic.emergency.text, fontWeight: 700 }}>
            {cError}
          </div>
        )}

        <form onSubmit={handleSaveContact} className="nm-caregiver-grid-2">
          <input
            type="text"
            placeholder="Full Name (e.g. Pranjal Sharma)"
            value={cName}
            onChange={(e) => setCName(e.target.value)}
            style={{ padding: '10px 12px', borderRadius: 10, border: `1.5px solid ${THEME_TOKENS.colors.border}` }}
          />
          <input
            type="text"
            placeholder="Relationship (e.g. Son / Doctor)"
            value={cRel}
            onChange={(e) => setCRel(e.target.value)}
            style={{ padding: '10px 12px', borderRadius: 10, border: `1.5px solid ${THEME_TOKENS.colors.border}` }}
          />
          <input
            type="tel"
            placeholder="Phone (+91 98640 12345)"
            value={cPhone}
            onChange={(e) => setCPhone(e.target.value)}
            style={{ padding: '10px 12px', borderRadius: 10, border: `1.5px solid ${THEME_TOKENS.colors.border}` }}
          />
          <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
            <label style={{ fontSize: 14, fontWeight: 700 }}>
              <input type="checkbox" checked={cPrimary} onChange={(e) => setCPrimary(e.target.checked)} /> Primary
            </label>
            <label style={{ fontSize: 14, fontWeight: 700 }}>
              <input type="checkbox" checked={cSos} onChange={(e) => setCSos(e.target.checked)} /> SOS Contact
            </label>
            <PrimaryButton type="submit" variant="primary">
              + Save Contact
            </PrimaryButton>
          </div>
        </form>

        {contacts.length === 0 ? (
          <EmptyState
            icon="📞"
            title="No contacts added"
            description="Save a caregiver phone number above so it appears on the Patient Call screen."
          />
        ) : (
          <div style={{ display: 'grid', gap: 10 }}>
            {contacts.map((c) => (
              <div
                key={c.id}
                style={{
                  padding: '12px 14px',
                  borderRadius: 12,
                  border: `1px solid ${THEME_TOKENS.colors.border}`,
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 10,
                }}
              >
                <div>
                  <div style={{ fontWeight: 800 }}>
                    {c.name} ({c.relationship}) {c.isPrimary ? '• Primary' : ''}{' '}
                    {c.isSosContact ? '• SOS' : ''}
                  </div>
                  <div style={{ fontSize: 14, color: THEME_TOKENS.colors.textSecondary }}>{c.phone}</div>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <PrimaryButton
                    variant="primary"
                    style={{ minHeight: 40, padding: '6px 12px', fontSize: 13, backgroundColor: '#15803D' }}
                    onClick={() => {
                      void dialPhoneNumber(c.phone).then((out) => {
                        void NerMindStore.recordCallLog(patient.id, patient.caregiverUid, {
                          initiatedBy: 'caretaker',
                          contactId: c.id,
                          contactName: c.name,
                          phone: c.phone,
                          channel: 'tel',
                          status: out.ok ? 'dialed' : 'failed',
                        });
                        onNotice(out.message);
                      });
                    }}
                  >
                    📞 Call
                  </PrimaryButton>
                  <PrimaryButton
                    variant="emergency"
                    style={{ minHeight: 40, padding: '6px 12px', fontSize: 13 }}
                    onClick={() => void NerMindStore.deleteContact(patient.id, c.id)}
                  >
                    Delete
                  </PrimaryButton>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 4. Family Recognition Photos */}
      <section className="nm-card" style={{ padding: 20, display: 'grid', gap: 16 }}>
        <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>
          📷 Family Recognition Photos ({familyPhotos.length})
        </h3>

        {pError && (
          <div role="alert" style={{ color: THEME_TOKENS.colors.semantic.emergency.text, fontWeight: 700 }}>
            {pError}
          </div>
        )}

        <form onSubmit={handleSavePhoto} className="nm-caregiver-grid-2">
          <input
            type="text"
            placeholder="Person / Item Name (e.g. Priya)"
            value={pName}
            onChange={(e) => setPName(e.target.value)}
            style={{ padding: '10px 12px', borderRadius: 10, border: `1.5px solid ${THEME_TOKENS.colors.border}` }}
          />
          <input
            type="text"
            placeholder="Relationship (e.g. Daughter)"
            value={pRel}
            onChange={(e) => setPRel(e.target.value)}
            style={{ padding: '10px 12px', borderRadius: 10, border: `1.5px solid ${THEME_TOKENS.colors.border}` }}
          />
          <select
            value={pCat}
            onChange={(e) => setPCat(e.target.value as FamilyPhotoDoc['category'])}
            style={{ padding: '10px 12px', borderRadius: 10, border: `1.5px solid ${THEME_TOKENS.colors.border}` }}
          >
            <option value="family">Family Member</option>
            <option value="friends">Friends & Relatives</option>
            <option value="animals">Animals</option>
            <option value="plants">Plants</option>
            <option value="objects">Familiar Objects</option>
          </select>
          <input
            type="text"
            placeholder="Helpful memory note"
            value={pDesc}
            onChange={(e) => setPDesc(e.target.value)}
            style={{ padding: '10px 12px', borderRadius: 10, border: `1.5px solid ${THEME_TOKENS.colors.border}` }}
          />
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => handleSelectPhotoFile(e.target.files?.[0])}
          />
          <PrimaryButton type="submit" variant="primary">
            + Upload & Sync Photo
          </PrimaryButton>
        </form>

        <div className="nm-games-grid">
          {familyPhotos.map((p) => (
            <div key={p.id} className="nm-card" style={{ padding: 12, display: 'grid', gap: 8 }}>
              <img
                src={p.photoDataUrl}
                alt={p.name}
                style={{ width: '100%', height: 140, objectFit: 'cover', borderRadius: 10 }}
              />
              <div style={{ fontWeight: 800 }}>
                {p.name} ({p.relationship})
              </div>
              <PrimaryButton
                variant="emergency"
                style={{ minHeight: 38, fontSize: 13 }}
                onClick={() => void NerMindStore.deleteFamilyPhoto(patient.id, p.id)}
              >
                Remove
              </PrimaryButton>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
