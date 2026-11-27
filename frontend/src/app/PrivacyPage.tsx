import { Card, Icon } from '@/components/ui';

const POINTS = [
  'StillHot has no camera and no microphone.',
  'It measures how warm the cooktop is (one infrared reading) and whether there was movement nearby.',
  'Raw readings are kept for 7 days, then deleted.',
  'The timeline keeps cooking events (“stove got hot at 5:12 pm”) for about 13 months. It never keeps a minute-by-minute record of anyone’s movements.',
  'Only people you add to your household can see it. We never sell data.',
  'When you mark an alert as a false alarm, we keep that label with the readings around it to make StillHot more accurate.',
  'The person living with StillHot should agree to it. You can record their consent in the app.',
  'You can remove a family member or delete the household at any time.',
];

export default function PrivacyPage() {
  return (
    <div className="container-page max-w-3xl py-10">
      <h1>Privacy, in plain language</h1>
      <p className="mt-3 text-[1.1rem] text-muted">What StillHot collects, how long we keep it, and who can see it.</p>
      <Card className="mt-6">
        <ul className="grid grid-cols-1 gap-3">
          {POINTS.map((p) => (
            <li key={p} className="flex gap-3">
              <Icon name="check" className="mt-0.5 shrink-0 text-ok" />
              <span>{p}</span>
            </li>
          ))}
        </ul>
      </Card>
      <p className="mt-6 text-muted">
        StillHot is a reminder, not a certified safety device. It does not turn off the stove and cannot promise that a problem will be noticed. This
        demo uses fictional people and data only.
      </p>
    </div>
  );
}
