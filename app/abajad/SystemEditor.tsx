'use client';
// Éditeur d'un système de valeurs personnel (module Abajad) : un nom, puis la
// valeur de chacune des 33 lettres (les 28 lettres et ة ى ء ؤ ئ). Fenêtre
// modale ; Annuler / retour Android ferme sans rien changer.
import { useState } from 'react';
import ModalUntyped from '@/components/Modal';
import { MAX_LETTER_VALUE, MAX_NAME_LENGTH, SYSTEM_LETTERS, valuesFrom } from '@/lib/abajadSystems';

const Modal = ModalUntyped as any;

export type AbajadSystem = { id: string; name: string; values: Record<string, number> };

type Props = {
  system: AbajadSystem;
  isNew: boolean;
  onSave: (s: AbajadSystem) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
};

export default function SystemEditor({ system, isNew, onSave, onDelete, onClose }: Props) {
  const [name, setName] = useState(system.name);
  // Saisie en texte (un champ vide reste vide pendant la frappe), convertie à l'enregistrement.
  const [values, setValues] = useState<Record<string, string>>(
    () => Object.fromEntries(SYSTEM_LETTERS.map((l) => [l, String(system.values[l] ?? 0)])),
  );
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  function fill(next: Record<string, number>) {
    setValues(Object.fromEntries(SYSTEM_LETTERS.map((l) => [l, String(next[l] ?? 0)])));
  }

  function save() {
    const trimmed = name.trim();
    if (!trimmed) { setError('Donnez un nom à ce système.'); return; }
    const parsed: Record<string, number> = {};
    for (const letter of SYSTEM_LETTERS) {
      const raw = values[letter].trim();
      const n = raw === '' ? 0 : Number(raw);
      if (!Number.isInteger(n) || n < 0 || n > MAX_LETTER_VALUE) {
        setError(`Valeur invalide pour « ${letter} » : un nombre entier positif est attendu.`);
        return;
      }
      parsed[letter] = n;
    }
    onSave({ id: system.id, name: trimmed, values: parsed });
  }

  return (
    <Modal className="abajad-editor-overlay" label={isNew ? 'Nouveau système de valeurs' : 'Modifier le système de valeurs'} onClose={onClose}>
      <div className="abajad-editor">
        <h2 className="abajad-editor-title">{isNew ? 'Nouveau système' : 'Modifier le système'}</h2>
        <label className="abajad-field">
          <span>Nom</span>
          <input
            className="abajad-editor-name"
            value={name}
            maxLength={MAX_NAME_LENGTH}
            onChange={(e) => { setName(e.target.value); setError(null); }}
            placeholder="ex. مغرب, Mon système…"
          />
        </label>
        <div className="abajad-editor-presets">
          <span>Remplir avec :</span>
          <button type="button" className="abajad-chip" onClick={() => fill(valuesFrom('maghrebi'))}>Maghrébi</button>
          <button type="button" className="abajad-chip" onClick={() => fill(valuesFrom('mashriqi'))}>Mashreqi</button>
          <button type="button" className="abajad-chip" onClick={() => fill({})}>Tout à 0</button>
        </div>
        <div className="abajad-editor-grid" dir="rtl">
          {SYSTEM_LETTERS.map((letter) => (
            <label key={letter} className="abajad-editor-cell">
              <span className="abajad-editor-letter" lang="ar">{letter}</span>
              <input
                dir="ltr"
                inputMode="numeric"
                pattern="[0-9]*"
                aria-label={`Valeur de ${letter}`}
                value={values[letter]}
                onChange={(e) => { setValues((v) => ({ ...v, [letter]: e.target.value.replace(/[^0-9]/g, '') })); setError(null); }}
              />
            </label>
          ))}
        </div>
        {error && <p className="abajad-error" role="alert">{error}</p>}
        <div className="abajad-editor-actions">
          <button type="button" className="abajad-primary" onClick={save}>Enregistrer</button>
          <button type="button" className="abajad-secondary" onClick={onClose}>Annuler</button>
        </div>
        {!isNew && (
          confirmDelete ? (
            <div className="abajad-editor-delete">
              <span>Supprimer « {system.name} » ?</span>
              <button type="button" className="abajad-danger" onClick={() => onDelete(system.id)}>Supprimer</button>
              <button type="button" className="abajad-link" onClick={() => setConfirmDelete(false)}>Non</button>
            </div>
          ) : (
            <button type="button" className="abajad-link abajad-delete-link" onClick={() => setConfirmDelete(true)}>Supprimer ce système</button>
          )
        )}
      </div>
    </Modal>
  );
}
