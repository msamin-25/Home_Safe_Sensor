// Generate docs/personas.md and docs/journeys.md from the same data the /journeys page uses.
// Run: node --experimental-strip-types scripts/gen-journey-docs.mjs
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FAILURE_PATHS, JOURNEYS, PERSONAS } from '../src/features/journeys/data.ts';

const docs = join(dirname(fileURLToPath(import.meta.url)), '../../docs');
const note = '> Generated from `frontend/src/features/journeys/data.ts` (`npm run gen:docs`). All people are fictional; no quotes are real testimonials and no statistics are invented.\n';

const personas = ['# Personas', '', note];
for (const p of PERSONAS) {
  personas.push(`## ${p.name}, ${p.age} · ${p.role}`, '', p.summary, '', `**Context:** ${p.context.join(' · ')}`, '');
  personas.push('**Needs**', '', ...p.needs.map((n) => `- ${n}`), '', '**Worries**', '', ...p.worries.map((n) => `- ${n}`), '');
}
writeFileSync(join(docs, 'personas.md'), personas.join('\n'));

const j = ['# User journeys', '', note, 'Interactive version, with live simulator clips: `/journeys` in the web app.', ''];
for (const p of PERSONAS) {
  j.push(`## ${p.name}'s journey`, '', '| # | Phase | Moment | Feels | Does | Sees | System |', '| --- | --- | --- | --- | --- | --- | --- |');
  JOURNEYS[p.id].forEach((s, i) => {
    const cell = (t) => t.replace(/\|/g, '\\|');
    const sys = `${s.system ?? ''}${s.system ? ': ' : ''}${s.systemNote}${s.sim ? ` (sim: \`${s.sim.scenario}\`)` : ''}`;
    j.push(`| ${i + 1} | ${s.phase} | ${cell(s.title)} | ${cell(s.feels)} | ${cell(s.does)} | ${cell(s.sees)} | ${cell(sys)} |`);
  });
  j.push('');
}
j.push('## Failure paths and how the design recovers', '');
for (const f of FAILURE_PATHS) {
  j.push(`### ${f.title}`, '', `**What happens:** ${f.whatHappens}`, '', ...f.recovery.map((r) => `- ${r}`), '');
}
writeFileSync(join(docs, 'journeys.md'), j.join('\n'));
console.log('wrote docs/personas.md and docs/journeys.md');
