import { Card, CardHeader, Icon, Skeleton } from '@/components/ui';
import { useSummary } from './api';

export function WeeklySummary({ householdId }: { householdId: number }) {
  const q = useSummary(householdId);
  return (
    <Card>
      <CardHeader title="Weekly peace-of-mind email" subtitle="A preview of what people on the list receive on Mondays (if they opted in)." />
      {q.isLoading ? <Skeleton className="h-40" label="Loading summary" /> : null}
      {q.data ? (
        <div className="rounded-lg border border-border bg-surface-2 p-5">
          <p className="flex items-center gap-2 text-[0.85rem] font-bold text-muted">
            <Icon name="heart" size={16} /> StillHot weekly
          </p>
          <p className="mt-2 text-[1.2rem] font-bold">{q.data.headline}</p>
          <ul className="mt-3 grid grid-cols-1 gap-1.5">
            {q.data.body.split('\n').map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ['Cooking sessions', q.data.cooking_sessions],
              ['Kitchen chimes', q.data.chimes],
              ['Family alerts', q.data.family_alerts],
              ['False alarms', q.data.false_alarms],
            ].map(([k, v]) => (
              <div key={k} className="rounded-md bg-surface p-3">
                <dt className="text-[0.85rem] text-muted">{k}</dt>
                <dd className="text-[1.4rem] font-bold tabular">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      ) : null}
    </Card>
  );
}
