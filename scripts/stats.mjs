// Génère stats.svg à partir de la réponse GraphQL (scripts/stats.graphql).
// Usage : node scripts/stats.mjs donnees.json stats.svg
import { readFileSync, writeFileSync } from 'node:fs';

const [input, output] = process.argv.slice(2);
let user;
try {
  user = JSON.parse(readFileSync(input, 'utf8')).data?.user;
} catch {
  throw new Error('Réponse GraphQL illisible');
}
if (!user) throw new Error('Réponse GraphQL sans utilisateur');
// Un jeton sans accès au privé ferait chuter les chiffres : on garde alors l'ancienne image.
if (!user.repositories.nodes.some((r) => r.isPrivate)) throw new Error('Aucun dépôt privé visible : vérifier STATS_TOKEN');

const font = (file) => readFileSync(new URL(`../assets/${file}`, import.meta.url)).toString('base64');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const nf = new Intl.NumberFormat('en-US');

const calendar = user.contributionsCollection.contributionCalendar;
const years = Math.floor((Date.now() - Date.parse(user.createdAt)) / (365.25 * 864e5));

// Répartition par langage principal : un dépôt compte une fois,
// ce qui évite que des fichiers tiers versionnés faussent le résultat.
const counts = new Map();
for (const repo of user.repositories.nodes) {
  const lang = repo.primaryLanguage;
  if (!lang) continue;
  const entry = counts.get(lang.name) ?? { name: lang.name, color: lang.color, n: 0 };
  entry.n += 1;
  counts.set(lang.name, entry);
}
const langs = [...counts.values()].sort((a, b) => b.n - a.n).slice(0, 8);
const total = langs.reduce((sum, l) => sum + l.n, 0);

const allLanguages = new Set(
  user.repositories.nodes.flatMap((r) => r.languages.edges.map((e) => e.node.name)),
);

const stack = [
  'PHP', 'Laravel', 'Vue.js', 'TypeScript', 'JavaScript', 'React', 'React Native', 'Node.js',
  'Java', 'Spring', 'Python', 'C#', 'Kotlin', 'HTML', 'CSS', 'Sass',
  'MySQL', 'MariaDB', 'PostgreSQL', 'SQLite', 'Redis', 'Docker', 'Nginx', 'GitLab CI', 'GitHub Actions',
];

const panel = (x, y, w, h) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="14" fill="#0b090a" stroke="#2a2527" stroke-width="2"/>`;
const text = (x, y, cls, content, extra = '') => `<text x="${x}" y="${y}" class="${cls}" ${extra}>${esc(content)}</text>`;

const out = [];

// 1. Cartes de chiffres
const tiles = [
  [nf.format(user.repositories.totalCount), 'REPOSITORIES'],
  [nf.format(calendar.totalContributions), 'CONTRIBUTIONS / YR'],
  [nf.format(allLanguages.size), 'LANGUAGES'],
  [nf.format(years), 'YEARS ON GITHUB'],
];
tiles.forEach(([value, label], i) => {
  const x = 1 + i * 253;
  out.push(`<g class="in" style="animation-delay:${i * 0.12}s">${panel(x, 1, 239, 136)}`);
  out.push(text(x + 119.5, 72, 'num', value, 'text-anchor="middle"'));
  out.push(text(x + 119.5, 108, 'label', label, 'text-anchor="middle"'));
  out.push('</g>');
});

// 2. Calendrier des contributions, aux couleurs du portfolio
const levels = { NONE: '#1d1a1b', FIRST_QUARTILE: '#4a0d0f', SECOND_QUARTILE: '#7d1215', THIRD_QUARTILE: '#ba181b', FOURTH_QUARTILE: '#ff5a5d' };
out.push(panel(1, 157, 998, 252));
out.push(text(24, 196, 'title', 'Contributions'));
out.push(text(976, 196, 'label', `last 12 months: ${nf.format(calendar.totalContributions)}`, 'text-anchor="end"'));
let lastMonth = -1;
let lastLabelX = -100;
calendar.weeks.forEach((week, w) => {
  const x = 68 + w * 17.2;
  const first = new Date(`${week.contributionDays[0].date}T00:00:00Z`);
  const month = first.getUTCMonth();
  if (month !== lastMonth) {
    if (x - lastLabelX > 52 && x < 940) {
      out.push(text(x, 226, 'small', first.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' })));
      lastLabelX = x;
    }
    lastMonth = month;
  }
  out.push(`<g class="in" style="animation-delay:${(0.5 + w * 0.025).toFixed(3)}s">`);
  for (const day of week.contributionDays) {
    out.push(`<rect x="${x.toFixed(1)}" y="${240 + day.weekday * 22}" width="14" height="18" rx="3" fill="${levels[day.contributionLevel]}"/>`);
  }
  out.push('</g>');
});
for (const [label, row] of [['Mon', 1], ['Wed', 3], ['Fri', 5]]) out.push(text(22, 254 + row * 22, 'small', label));

// 3. Technologies
const pills = [];
let px = 24;
let py = 490;
stack.forEach((name, i) => {
  const w = Math.round(name.length * 12 + 34);
  if (px + w > 976) { px = 24; py += 54; }
  pills.push(`<g class="in" style="animation-delay:${(1 + i * 0.05).toFixed(2)}s"><rect x="${px}" y="${py}" width="${w}" height="40" rx="20" fill="#161a1d" stroke="${i < 2 ? '#e5383b' : '#4a4042'}" stroke-width="2"/>`);
  pills.push(text(px + w / 2, py + 27, 'pill', name, `text-anchor="middle" textLength="${name.length * 12}" lengthAdjust="spacingAndGlyphs"`));
  pills.push('</g>');
  px += w + 12;
});
const stackEnd = py + 64;
out.push(panel(1, 429, 998, stackEnd - 429), text(24, 468, 'title', 'Core technologies'), ...pills);

// 4. Anneau des langages
const top = stackEnd + 20;
const cy = top + 150;
const height = top + 291;
out.push(panel(1, top, 998, 290));
out.push(text(24, top + 39, 'title', 'Languages'));
let offset = 0;
out.push('<g class="in" style="animation-delay:1.2s">');
for (const lang of langs) {
  const share = (100 * lang.n) / total;
  out.push(`<circle cx="170" cy="${cy}" r="82" fill="none" stroke="${lang.color ?? '#b1a7a6'}" stroke-width="34" pathLength="100" stroke-dasharray="${share.toFixed(2)} ${(100 - share).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 170 ${cy})"/>`);
  offset += share;
}
out.push(text(170, cy + 8, 'pill', `${langs.length} langs`, 'text-anchor="middle"'));
langs.forEach((lang, i) => {
  const x = i < 4 ? 340 : 670;
  const y = cy - 66 + (i % 4) * 48;
  out.push(`<circle cx="${x}" cy="${y - 8}" r="9" fill="${lang.color ?? '#b1a7a6'}"/>`);
  out.push(text(x + 24, y, 'legend', lang.name));
  out.push(text(x + 280, y, 'legend muted', `${Math.round((100 * lang.n) / total)}%`, 'text-anchor="end"'));
});
out.push('</g>');
out.push(text(24, top + 272, 'small', `Main language of ${total} repositories, public and private`));

const summary = `${tiles.map(([v, l]) => `${v} ${l.toLowerCase()}`).join(', ')}. Core technologies: ${stack.join(', ')}. Languages: ${langs.map((l) => `${l.name} ${Math.round((100 * l.n) / total)}%`).join(', ')}.`;

writeFileSync(output, `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="${height}" viewBox="0 0 1000 ${height}" role="img" aria-labelledby="t">
<title id="t">${esc(summary)}</title>
<style>
@font-face{font-family:'OrbitronE';font-weight:700;src:url(data:font/woff2;base64,${font('orbitron-700.woff2')}) format('woff2')}
@font-face{font-family:'MonoE';font-weight:100 800;src:url(data:font/woff2;base64,${font('jetbrains-mono.woff2')}) format('woff2')}
text{font-family:'MonoE',ui-monospace,Consolas,monospace;fill:#f5f3f4}
.num{font:700 48px 'OrbitronE',ui-sans-serif,sans-serif}
.title{font-size:24px;font-weight:700}
.label{font-size:19px;fill:#b1a7a6}
.small{font-size:17px;fill:#b1a7a6}
.pill{font-size:20px}
.legend{font-size:24px}
.muted{fill:#b1a7a6}
.in{animation:in .5s ease-out both}
@keyframes in{from{opacity:0}to{opacity:1}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}
</style>
${out.join('\n')}
</svg>
`);
