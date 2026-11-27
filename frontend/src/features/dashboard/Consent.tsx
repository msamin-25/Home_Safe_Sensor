import { useState, type FormEvent } from 'react';
import { Button, Callout, Card, CardHeader, Icon, SelectField, TextField } from '@/components/ui';
import type { HouseholdOut } from '@/lib/api';
import { useConsent, useRecordConsent } from './api';

const EXPLAIN = [
  'It notices when the stove is warm and whether someone moved nearby. No camera, no microphone.',
  'If the stove stays hot with no one around, it chimes in the kitchen first. Pressing the big button means "I\'m here".',
  'If no one comes, it tells the family members on the list. It does not turn off the stove.',
  'The family sees cooking events, not a minute-by-minute record of your day.',
  'You can unplug it at any time. The family will see that it went offline.',
];

/** The person living with StillHot should agree to it. Respect, not surveillance. */
export function ConsentPanel({ household }: { household: HouseholdOut }) {
  const consent = useConsent(household.id);
  const record = useRecordConsent(household.id);
  const [name, setName] = useState(household.parent_name);
  const [method, setMethod] = useState<'in_person' | 'phone' | 'video'>('in_person');
  const [explained, setExplained] = useState(false);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!explained || !name.trim()) return;
    record.mutate({ parent_name: name.trim(), method });
  };

  return (
    <Card>
      <CardHeader title={`${household.parent_label}'s agreement`} subtitle="StillHot works best, and is fairest, when the person living with it agrees to it." />
      {consent.data ? (
        <Callout tone="ok" title={`${consent.data.parent_name} agreed`}>
          Recorded {new Date(consent.data.consented_at).toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' })} ({consent.data.method.replace('_', ' ')}).
        </Callout>
      ) : null}
      <h3 className="mt-5">What to explain, in your own words</h3>
      <ul className="mt-2 grid grid-cols-1 gap-2">
        {EXPLAIN.map((t) => (
          <li key={t} className="flex gap-2.5">
            <Icon name="check" className="mt-0.5 shrink-0 text-ok" /> {t}
          </li>
        ))}
      </ul>
      <form onSubmit={submit} className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <TextField label="Their name" value={name} onChange={(e) => setName(e.target.value)} required />
        <SelectField label="How you talked" value={method} onChange={(e) => setMethod(e.target.value as typeof method)}>
          <option value="in_person">In person</option>
          <option value="phone">On the phone</option>
          <option value="video">Video call</option>
        </SelectField>
        <label className="flex min-h-12 items-start gap-3 sm:col-span-2">
          <input type="checkbox" className="mt-1 h-6 w-6 accent-[var(--primary)]" checked={explained} onChange={(e) => setExplained(e.target.checked)} />
          <span>I explained what StillHot senses, who gets told, and how to unplug it, and they agreed.</span>
        </label>
        <Button type="submit" disabled={!explained} loading={record.isPending} className="sm:col-span-2 sm:justify-self-start">
          {consent.data ? 'Update agreement' : 'Record agreement'}
        </Button>
      </form>
    </Card>
  );
}
