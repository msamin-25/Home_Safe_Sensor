import { useState, type FormEvent } from 'react';
import { Badge, Button, Card, CardHeader, Icon, Switch, TextField } from '@/components/ui';
import type { MemberOut } from '@/lib/api';
import { useAddMember, useReorderMembers, useUpdateMember } from './api';

function QuietHours({ m, householdId }: { m: MemberOut; householdId: number }) {
  const update = useUpdateMember(householdId);
  const [start, setStart] = useState(m.quiet_start ?? '');
  const [end, setEnd] = useState(m.quiet_end ?? '');
  const save = () => update.mutate({ memberId: m.id, patch: { quiet_start: start || null, quiet_end: end || null } });
  return (
    <div className="mt-3 grid grid-cols-[1fr_1fr_auto] items-end gap-2">
      <TextField label="Quiet from" type="time" value={start} onChange={(e) => setStart(e.target.value)} />
      <TextField label="until" type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
      <Button variant="secondary" onClick={save} loading={update.isPending}>
        Save
      </Button>
    </div>
  );
}

export function Recipients({ householdId, members, parentLabel }: { householdId: number; members: MemberOut[]; parentLabel: string }) {
  const reorder = useReorderMembers(householdId);
  const update = useUpdateMember(householdId);
  const add = useAddMember(householdId);
  const [open, setOpen] = useState<number | null>(null);
  const [name, setName] = useState('');
  const [contact, setContact] = useState('');
  const people = members.filter((m) => m.role !== 'parent');

  const move = (idx: number, dir: -1 | 1) => {
    const ids = people.map((m) => m.id);
    const j = idx + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[idx], ids[j]] = [ids[j], ids[idx]];
    reorder.mutate(ids);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const isEmail = contact.includes('@');
    add.mutate({ display_name: name.trim(), email: isEmail ? contact : null, phone: !isEmail && contact ? contact : null }, { onSuccess: () => (setName(''), setContact('')) });
  };

  return (
    <Card>
      <CardHeader
        title="Who gets told, and in what order"
        subtitle={`If ${parentLabel}'s stove is hot with no one around: a chime in the kitchen first, then person 1 after 3 minutes, then everyone after 5.`}
      />
      <ol className="grid grid-cols-1 gap-3" aria-label="Escalation order">
        {people.map((m, i) => (
          <li key={m.id} className="rounded-lg border border-border p-4">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-primary-soft font-bold text-primary" aria-hidden>
                {i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-bold">
                  {m.display_name} {m.relationship ? <span className="font-normal text-muted">({m.relationship})</span> : null}
                </p>
                <p className="text-[0.9rem] text-muted">
                  {i === 0 ? 'Told first' : 'Told if no one responds'}
                  {m.quiet_start && m.quiet_end ? ` · Quiet ${m.quiet_start}–${m.quiet_end}` : ''}
                </p>
              </div>
              {!m.receives_alerts ? <Badge tone="slate">Not receiving alerts</Badge> : null}
              <div className="flex gap-1">
                <Button variant="ghost" size="sm" aria-label={`Move ${m.display_name} up`} onClick={() => move(i, -1)} disabled={i === 0}>
                  <Icon name="chevronDown" className="rotate-180" />
                </Button>
                <Button variant="ghost" size="sm" aria-label={`Move ${m.display_name} down`} onClick={() => move(i, 1)} disabled={i === people.length - 1}>
                  <Icon name="chevronDown" />
                </Button>
                <Button variant="ghost" size="sm" aria-expanded={open === m.id} onClick={() => setOpen(open === m.id ? null : m.id)}>
                  Settings
                </Button>
              </div>
            </div>
            {open === m.id ? (
              <div className="mt-3 border-t border-border pt-3">
                <Switch label="Receives stove alerts" checked={m.receives_alerts} onCheckedChange={(v) => update.mutate({ memberId: m.id, patch: { receives_alerts: v } })} />
                <Switch label="Weekly peace-of-mind email" description="A short Monday summary of cooking events." checked={m.weekly_summary} onCheckedChange={(v) => update.mutate({ memberId: m.id, patch: { weekly_summary: v } })} />
                <QuietHours m={m} householdId={householdId} />
                <p className="mt-2 text-[0.85rem] text-muted">
                  During quiet hours this person is skipped for the first message. They&rsquo;re still told if no one responds after 5 minutes.
                </p>
              </div>
            ) : null}
          </li>
        ))}
      </ol>
      <form onSubmit={submit} className="mt-5 grid grid-cols-1 gap-3 rounded-lg bg-surface-2 p-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <TextField label="Invite someone" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
        <TextField label="Email or phone" placeholder="name@example.com" value={contact} onChange={(e) => setContact(e.target.value)} />
        <Button type="submit" icon="users" loading={add.isPending}>
          Add
        </Button>
      </form>
    </Card>
  );
}
