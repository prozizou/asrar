'use client';
// Champ « numéro WhatsApp » en deux parties (pays + numéro local), validé
// pays par pays (lib/whatsappPhone.js). Utilisé par l'écran obligatoire
// d'après-connexion (WhatsAppPhoneGate) et par « Mon compte ».
//
// Le pays est détecté sans permission ni réseau (fuseau horaire puis langue
// du navigateur — lib/phoneCountries.js detectCountryIso), jamais par-dessus
// un choix manuel. Un numéro complet commençant par « + » ou « 00 » prime sur
// le pays choisi.
import { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, ChevronDown } from 'lucide-react';
import {
  COUNTRIES, FREQUENT_COUNTRIES, OTHER_COUNTRIES, DEFAULT_COUNTRY_ISO, countryByIso, detectCountryIso,
} from '@/lib/phoneCountries';
import { validateWhatsAppPhone } from '@/lib/whatsappPhone';
import './whatsapp-phone.css';

export type WhatsAppPhoneValue = ReturnType<typeof validateWhatsAppPhone>;

/** Pays + numéro local d'un numéro déjà enregistré (pré-remplissage). */
function splitInitial(e164: string | undefined, country: string | undefined) {
  if (!e164) return null;
  const c = countryByIso(country || '');
  if (c && e164.startsWith('+' + c.dial)) return { iso: c.iso, local: e164.slice(1 + c.dial.length) };
  return { iso: DEFAULT_COUNTRY_ISO, local: e164 };
}

export default function WhatsAppPhoneField({ id, initialPhone, initialCountry, disabled, onChange }: {
  id: string;
  initialPhone?: string;
  initialCountry?: string;
  disabled?: boolean;
  onChange: (value: WhatsAppPhoneValue) => void;
}) {
  const initial = useMemo(() => splitInitial(initialPhone, initialCountry), [initialPhone, initialCountry]);
  const [iso, setIso] = useState(initial?.iso || DEFAULT_COUNTRY_ISO);
  const [local, setLocal] = useState(initial?.local || '');
  const [touched, setTouched] = useState(false);
  const countryChosen = useRef(!!initial);

  useEffect(() => {
    if (countryChosen.current) return;
    try {
      setIso(detectCountryIso({
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        languages: navigator.languages || [navigator.language],
      }));
    } catch {}
  }, []);

  const country = countryByIso(iso) || COUNTRIES[0];
  const result = useMemo(() => validateWhatsAppPhone(country.iso, local), [country.iso, local]);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  useEffect(() => { onChangeRef.current(result); }, [result]);

  const international = /^\s*(\+|00)/.test(local);
  const showError = touched && !result.ok && result.reason !== 'empty';
  const help = showError && !result.ok
    ? result.message
    : result.ok
      ? `Numéro reconnu : ${result.display}`
      : international
        ? 'Numéro international détecté : l’indicatif sélectionné est ignoré.'
        : 'Choisissez votre pays, puis saisissez votre numéro sans l’indicatif.';

  return (
    <div className="waf">
      <div className={'waf-row' + (showError ? ' is-invalid' : result.ok ? ' is-valid' : '')}>
        <label className={'waf-country' + (international ? ' is-ignored' : '')}>
          <span className="waf-iso" aria-hidden="true">{country.iso}</span>
          <span className="waf-dial" aria-hidden="true">+{country.dial}</span>
          <ChevronDown size={14} strokeWidth={2.4} aria-hidden="true" />
          <select
            value={country.iso}
            aria-label="Indicatif du pays"
            disabled={disabled}
            onChange={(e) => { countryChosen.current = true; setIso(e.target.value); }}
          >
            <optgroup label="Pays fréquents">
              {FREQUENT_COUNTRIES.map((c) => <option key={c.iso} value={c.iso}>{c.name} (+{c.dial})</option>)}
            </optgroup>
            <optgroup label="Tous les pays (A–Z)">
              {OTHER_COUNTRIES.map((c) => <option key={c.iso} value={c.iso}>{c.name} (+{c.dial})</option>)}
            </optgroup>
          </select>
        </label>
        <input
          id={id}
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          placeholder={country.iso === 'SN' ? '77 123 45 67' : 'Numéro WhatsApp'}
          value={local}
          maxLength={24}
          disabled={disabled}
          onChange={(e) => setLocal(e.target.value)}
          onBlur={() => setTouched(true)}
          aria-invalid={showError}
          aria-describedby={id + '-help'}
        />
        {result.ok && <CheckCircle2 className="waf-ok" size={18} strokeWidth={2.4} aria-hidden="true" />}
      </div>
      <p id={id + '-help'} className={'waf-help' + (showError ? ' is-error' : '')} aria-live="polite">{help}</p>
    </div>
  );
}
