'use client';
// Sondages d'Asrar Chat : carte dans la discussion (vote, résultats en
// direct, échéance) et formulaire de création (question, 2 à 10 réponses,
// choix unique ou multiple, date de fin obligatoire).
import { useEffect, useState } from 'react';
import { BarChart3, Check, Plus, X, Clock } from 'lucide-react';
import { ac } from '@/lib/asrarChat/client';
import { normalizePoll, POLL_ERRORS, POLL_OPTIONS_MAX, POLL_QUESTION_MAX, POLL_OPTION_MAX } from '@/lib/asrarChat/logic';
import { useAc } from './context';
import { Sheet } from './ui';

/** « se termine dans 3 h », « terminé le 12 déc. à 18:00 ». */
export function pollDeadline(endsAt: number, now = Date.now()) {
  const d = new Date(endsAt);
  const at = d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) + ' à ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  if (now >= endsAt) return 'Terminé le ' + at;
  const min = Math.ceil((endsAt - now) / 60000);
  if (min < 60) return `Se termine dans ${min} min`;
  const h = Math.round(min / 60);
  if (h < 48) return `Se termine dans ${h} h`;
  return 'Se termine le ' + at;
}

export function PollCard({ cid, mid, poll, canVote, onVoted }: { cid: string; mid: string; poll: any; canVote: boolean; onVoted?: (p: any) => void }) {
  const { notify } = useAc();
  const [mine, setMine] = useState<number[]>(poll.mine || []);
  const [busy, setBusy] = useState(false);
  const serverMine = JSON.stringify(poll.mine || []);
  // Résultats relus (sondage régulier) : la sélection suit le vote enregistré.
  useEffect(() => { setMine(JSON.parse(serverMine)); }, [serverMine]);
  const voted = (poll.mine || []).length > 0;
  const showResults = voted || poll.closed || !canVote;
  const max = Math.max(1, ...poll.options.map((o: any) => o.votes));

  const vote = async (choices: number[]) => {
    setBusy(true);
    try { const r = await ac('poll.vote', { cid, mid, choices }); setMine(r.poll.mine); onVoted?.(r.poll); }
    catch (e: any) { notify(e.message, 'error'); setMine(poll.mine || []); }
    finally { setBusy(false); }
  };
  const pick = (i: number) => {
    if (!canVote || poll.closed || busy) return;
    if (poll.multiple) {
      setMine((m) => (m.includes(i) ? m.filter((x) => x !== i) : [...m, i].sort()));
    } else {
      vote(mine.length === 1 && mine[0] === i ? [] : [i]);
    }
  };
  const dirty = poll.multiple && JSON.stringify(mine) !== JSON.stringify(poll.mine || []);

  return (
    <div className={'ac-poll' + (poll.closed ? ' closed' : '')} role="group" aria-label={`Sondage : ${poll.question}`}>
      <p className="ac-poll-q" dir="auto"><BarChart3 size={16} aria-hidden="true" /> {poll.question}</p>
      <p className="ac-poll-mode">{poll.multiple ? 'Plusieurs réponses possibles' : 'Une seule réponse'}</p>
      <ul className="ac-poll-options">
        {poll.options.map((o: any, i: number) => {
          const on = mine.includes(i);
          const pct = poll.voters ? Math.round((o.votes / poll.voters) * 100) : 0;
          return (
            <li key={i}>
              <button type="button" className={'ac-poll-opt' + (on ? ' on' : '') + (o.votes === max && o.votes > 0 && showResults ? ' lead' : '')}
                role={poll.multiple ? 'checkbox' : 'radio'} aria-checked={on} disabled={!canVote || poll.closed || busy} onClick={() => pick(i)}>
                <span className="ac-poll-check" aria-hidden="true">{on && <Check size={14} />}</span>
                <span className="ac-poll-text" dir="auto">{o.text}</span>
                {showResults && <span className="ac-poll-pct">{pct} %</span>}
                {showResults && <span className="ac-poll-bar" style={{ width: pct + '%' }} aria-hidden="true" />}
              </button>
            </li>
          );
        })}
      </ul>
      {dirty && <button type="button" className="ac-btn filled small" disabled={busy} onClick={() => vote(mine)}>Voter</button>}
      <p className="ac-poll-foot">
        <span>{poll.voters} vote{poll.voters > 1 ? 's' : ''}</span>
        <span><Clock size={12} aria-hidden="true" /> {pollDeadline(poll.endsAt)}</span>
      </p>
    </div>
  );
}

// Durées proposées ; « Date précise » ouvre le sélecteur.
const DURATIONS = [
  { id: '1h', label: '1 heure', ms: 3600_000 },
  { id: '1d', label: '24 heures', ms: 86_400_000 },
  { id: '3d', label: '3 jours', ms: 3 * 86_400_000 },
  { id: '7d', label: '1 semaine', ms: 7 * 86_400_000 },
  { id: 'custom', label: 'Date précise', ms: 0 },
];
const localInput = (t: number) => { const d = new Date(t - new Date(t).getTimezoneOffset() * 60000); return d.toISOString().slice(0, 16); };

export function PollSheet({ onClose, onSubmit }: { onClose: () => void; onSubmit: (poll: any) => Promise<boolean> }) {
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);
  const [multiple, setMultiple] = useState(false);
  const [duration, setDuration] = useState('1d');
  const [custom, setCustom] = useState(() => localInput(Date.now() + 2 * 86_400_000));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const endsAt = () => (duration === 'custom' ? new Date(custom).getTime() : Date.now() + DURATIONS.find((d) => d.id === duration)!.ms);
  const submit = async () => {
    const input = { question, options: options.filter((o) => o.trim()), multiple, endsAt: endsAt() };
    const norm = normalizePoll(input, Date.now());
    if (norm.error) { setError((POLL_ERRORS as any)[norm.error]); return; }
    setBusy(true);
    if (await onSubmit(input)) onClose();
    setBusy(false);
  };

  return (
    <Sheet title="Nouveau sondage" onClose={onClose}>
      <form className="ac-form" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <label className="ac-field"><span>Question</span>
          <input value={question} onChange={(e) => { setQuestion(e.target.value); setError(''); }} maxLength={POLL_QUESTION_MAX} placeholder="Posez votre question" dir="auto" autoFocus />
        </label>
        <fieldset className="ac-field ac-poll-edit">
          <legend>Réponses</legend>
          {options.map((o, i) => (
            <div key={i} className="ac-poll-edit-row">
              <input value={o} aria-label={`Réponse ${i + 1}`} placeholder={`Réponse ${i + 1}`} maxLength={POLL_OPTION_MAX} dir="auto"
                onChange={(e) => { setOptions((list) => list.map((x, j) => (j === i ? e.target.value : x))); setError(''); }} />
              {options.length > 2 && (
                <button type="button" className="ac-icon-btn" aria-label={`Retirer la réponse ${i + 1}`} onClick={() => setOptions((list) => list.filter((_, j) => j !== i))}><X size={18} /></button>
              )}
            </div>
          ))}
          {options.length < POLL_OPTIONS_MAX && (
            <button type="button" className="ac-btn text small" onClick={() => setOptions((list) => [...list, ''])}><Plus size={16} aria-hidden="true" /> Ajouter une réponse</button>
          )}
        </fieldset>
        <label className="ac-check"><input type="checkbox" checked={multiple} onChange={(e) => setMultiple(e.target.checked)} /> Autoriser plusieurs réponses</label>
        <label className="ac-field"><span>Fin du sondage</span>
          <select value={duration} onChange={(e) => { setDuration(e.target.value); setError(''); }}>
            {DURATIONS.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
          </select>
        </label>
        {duration === 'custom' && (
          <label className="ac-field"><span>Date et heure de fin</span>
            <input type="datetime-local" value={custom} min={localInput(Date.now() + 10 * 60_000)} onChange={(e) => { setCustom(e.target.value); setError(''); }} />
          </label>
        )}
        {error && <p className="ac-form-error" role="alert">{error}</p>}
        <button type="submit" className="ac-btn filled" disabled={busy}>{busy ? 'Envoi…' : 'Envoyer le sondage'}</button>
      </form>
    </Sheet>
  );
}
