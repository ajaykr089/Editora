/** The documents behind the pictures in the README and on the docs site. scripts/readme-images.mjs makes them. */
import katex from 'katex';

const math = (tex, displayMode = false) => katex.renderToString(tex, { displayMode, output: 'mathml' });

export const report = `
<h1>Wind on the coast, 2026</h1>
<div data-type="toc"><ul><li><a href="#summary">Summary</a></li><li><a href="#how-much-power">How much power</a></li><li><a href="#sites">Sites</a></li><li><a href="#next-steps">Next steps</a></li></ul></div>
<h2>Summary</h2>
<p>Three sites were measured for a full year. <strong>Gull Point</strong> gave the most energy, and its neighbours <a href="https://example.com/survey">agree with the plan</a>.<sup class="rte-footnote-ref" data-footnote-id="fn-1">1</sup> The others are worth a second look when the harbour road is open again.</p>
<ul><li>Twelve months of readings, one every ten minutes</li><li>Masts at 40 and 80 metres<ul><li>checked by hand every quarter</li></ul></li></ul>
<h2>How much power</h2>
<p>The power in the wind grows with the cube of its speed, so a little more wind is a lot more energy:</p>
<p>${math('P = \\frac{1}{2}\\,\\rho A v^3 C_p, \\qquad \\bar v = \\sqrt[3]{\\frac{1}{n}\\sum_{i=1}^{n} v_i^3}', true)}</p>
<blockquote><p>A site with 8 m/s has more than twice the energy of one with 6 m/s.<sup class="rte-footnote-ref" data-footnote-id="fn-2">2</sup></p></blockquote>
<h3>What was measured</h3>
<table><thead><tr><th>Instrument</th><th>Height</th><th>Good readings</th></tr></thead><tbody><tr><td>Cup anemometer</td><td>40 m and 80 m</td><td>98.4%</td></tr><tr><td>Wind vane</td><td>78 m</td><td>99.1%</td></tr><tr><td>Thermometer and barometer</td><td>4 m</td><td>99.9%</td></tr></tbody></table>
<pre><code>npx @editora/pdf coast.md -o coast.pdf --page a4 --page-numbers</code></pre>
<h2>Sites</h2>
<table><thead><tr><th>Site</th><th style="text-align:right">Mean speed</th><th style="text-align:right">Energy a year</th><th>Verdict</th></tr></thead><tbody>
<tr><td>Gull Point</td><td style="text-align:right">8.1 m/s</td><td style="text-align:right">14.2 GWh</td><td>Build</td></tr>
<tr><td>Old Harbour</td><td style="text-align:right">6.9 m/s</td><td style="text-align:right">9.6 GWh</td><td>Measure again</td></tr>
<tr><td>North Dunes</td><td style="text-align:right">6.2 m/s</td><td style="text-align:right">7.1 GWh</td><td>Leave to the birds</td></tr>
</tbody></table>
<p>Each mast stood on open ground, away from trees and houses. The numbers are for one turbine of 4 MW at every site, with the losses of the cable already taken off.</p>
<h2>Next steps</h2>
<ol><li>Ask the council for the permit</li><li>Order the foundations</li><li>Tell the neighbours before anyone else does</li></ol>
<section class="rte-footnotes" data-type="footnotes"><ol><li id="fn-1">Survey of 212 households, May 2026.</li><li id="fn-2">(8 / 6)³ ≈ 2.4, at the same density of the air.</li></ol></section>`;

export const formulas = `
<p>The roots of a quadratic equation are ${math('x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}')}, and a sum can be long:</p>
<p>${math('\\sum_{k=0}^{\\infty} \\frac{(-1)^k}{2k+1} = \\frac{\\pi}{4} \\qquad \\int_0^{1} \\frac{dx}{1+x^2} = \\frac{\\pi}{4}', true)}</p>
<p>${math('R(\\theta) = \\begin{pmatrix} \\cos\\theta & -\\sin\\theta \\\\ \\sin\\theta & \\cos\\theta \\end{pmatrix}', true)}</p>`;

/** A diagram as Mermaid and draw.io write them (boxes with HTML in them), and a chart with a gradient and shadows. */
const box = (x, y, color, title, text) => `<g filter="url(#shadow)"><rect x="${x}" y="${y}" width="150" height="64" rx="10" fill="${color}"/></g>
<foreignObject x="${x}" y="${y}" width="150" height="64"><div xmlns="http://www.w3.org/1999/xhtml" style="height:64px;display:flex;flex-direction:column;align-items:center;justify-content:center;font:13px Arial;color:#fff"><b>${title}</b><span style="font-size:11px">${text}</span></div></foreignObject>`;
const bars = [38, 52, 47, 70, 92, 84, 110];
export const drawing = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 560 300" width="560" height="300" role="img" aria-label="Orders go to the warehouse and then to the customer; a bar chart of orders for each day">
<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#38bdf8"/><stop offset="1" stop-color="#1d4ed8"/></linearGradient>
<filter id="shadow" x="-20%" y="-20%" width="140%" height="160%"><feDropShadow dx="0" dy="3" stdDeviation="4" flood-color="#0f172a" flood-opacity=".35"/></filter>
<marker id="a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 10 5 0 10z" fill="#475569"/></marker></defs>
<g stroke="#475569" stroke-width="2" marker-end="url(#a)"><path d="M165 50H203"/><path d="M356 50H394"/></g>
${box(14, 18, '#1d4ed8', 'Order', '1,284 this week')}${box(205, 18, '#7c3aed', 'Warehouse', 'packed in 4 hours')}${box(396, 18, '#059669', 'Customer', '98% on time')}
<path d="M30 270H540" stroke="#cbd5e1"/>
${bars.map((value, i) => `<rect x="${46 + i * 70}" y="${270 - value * 1.35}" width="42" height="${value * 1.35}" rx="4" fill="url(#g)"/><text x="${67 + i * 70}" y="288" text-anchor="middle" font-family="Arial" font-size="12" fill="#334155">${'Mon Tue Wed Thu Fri Sat Sun'.split(' ')[i]}</text><text x="${67 + i * 70}" y="${263 - value * 1.35}" text-anchor="middle" font-family="Arial" font-size="11" fill="#64748b">${value}</text>`).join('')}
</svg>`;

export const pictures = `
<h1>Pictures from Node</h1>
<p><img src="dusk.avif" alt="Hills at dusk" width="451"></p>
<p>AVIF above; below, WebP, GIF, and an AVIF logo with a clear background.</p>
<table><tbody><tr><td><img src="morning.webp" alt="Hills in the morning" width="170"></td><td><img src="night.gif" alt="Hills at night" width="170"></td><td style="background-color:#fef3c7"><img src="badge.avif" alt="Three overlapping circles" width="100"></td></tr></tbody></table>`;

export const languages = `
<h1>One document, six scripts</h1>
<p>English, with <strong>bold</strong> and <em>italic</em> words.</p>
<h2>العربية</h2><p>تتصل الحروف العربية ببعضها، ويبدأ السطر من اليمين.</p>
<h2>हिन्दी</h2><p>हिन्दी के संयुक्त अक्षर सही ढंग से जुड़ते हैं।</p>
<h2>ภาษาไทย</h2><p>บรรทัดภาษาไทยตัดระหว่างคำ</p>
<h2>中文 · 日本語</h2><p>你好，世界。文字可以选择和搜索。こんにちは、世界。</p>`;
