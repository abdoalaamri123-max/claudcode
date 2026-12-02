// Presenter notes pages: one A4 page per slide with the slide image and its speaker notes.
// Usage: node notes.js <deckRoot> <out.pdf> <fonts.css> <lucideIconsDir>
const {chromium} = require('/opt/node-tools/node_modules/playwright');
const fs = require('fs'), path = require('path');
const [root, out, fontsCss, iconsDir] = process.argv.slice(2);
const deck = JSON.parse(fs.readFileSync(root + '/project/deck.json', 'utf8'));
const ICON = {Book: 'book', Chart: 'chart-column', Globe: 'globe', GraduationCap: 'graduation-cap', Home: 'house', Lightbulb: 'lightbulb', Star: 'star', Trust: 'handshake', Users: 'users'};
const icon = n => fs.readFileSync(path.join(iconsDir, ICON[n] + '.svg'), 'utf8').replace(/<!--[\s\S]*?-->/g, '').replace('width="24"', 'width="100%"').replace('height="24"', 'height="100%"');
const fonts = fs.readFileSync(fontsCss, 'utf8');
const slideCss = [
  '* { margin: 0 } body { font: 32px/1.2 sans-serif; background: #fff }',
  'body > section { width: 1920px !important; height: 1080px !important; overflow: hidden !important; box-sizing: border-box !important; position: relative; isolation: isolate }',
  'aside { display: none !important } h1 { font-size: 96px; font-weight: 600 } h2 { font-size: 64px; font-weight: 600 } h3 { font-size: 44px; font-weight: 600 }',
  'p, li, h1, h2, h3 { overflow-wrap: break-word; text-wrap: pretty } x-shape, x-icon { display: block }',
  'x-shape[kind="diamond"] { clip-path: polygon(50% 0, 100% 50%, 50% 100%, 0 50%) } x-shape[kind="ellipse"] { border-radius: 50% }',
  'x-icon svg { width: 100%; height: 100%; display: block } .fragment { opacity: 1 !important } section { direction: ltr !important }',
  '*, *::before, *::after { animation-duration: 0s !important; animation-delay: 0s !important; transition: none !important }'
].join('\n') + fs.readFileSync(root + '/project/deck.css', 'utf8');
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const sectionOf = {};
for (const k of Object.keys(deck.sections || {})) sectionOf[deck.sections[k].start] = deck.sections[k].description;

(async () => {
  const b = await chromium.launch();
  const pg = await b.newPage({viewport: {width: 1920, height: 1080}});
  const pages = [];
  let currentSection = '';
  for (let i = 0; i < deck.order.length; i++) {
    const id = deck.order[i];
    let src = fs.readFileSync(path.join(root, 'project/slides', id + '.html'), 'utf8')
      .replace(/<x-icon name="([A-Za-z]+)"([^>]*)><\/x-icon>/g, (m, n, a) => '<x-icon name="' + n + '"' + a + '>' + icon(n) + '</x-icon>');
    const m = src.match(/<aside>([\s\S]*?)<\/aside>/);
    const notes = m ? m[1].replace(/&#8207;/g, '').trim() : '';
    await pg.setContent('<!doctype html><html><head><meta charset="utf-8"><style>' + fonts + slideCss + '</style></head><body>' + src + '</body></html>', {waitUntil: 'load'});
    await pg.evaluate(() => document.fonts.ready);
    const png = await (await pg.$('body > section')).screenshot({type: 'jpeg', quality: 82});
    const title = await pg.evaluate(() => { const h = document.querySelector('section h1, section h2, section .eyebrow'); return h ? h.textContent.trim() : ''; });
    if (sectionOf[id]) currentSection = sectionOf[id];
    pages.push({n: i + 1, id, title, section: currentSection, img: png.toString('base64'), notes});
  }
  const paras = t => t.split(/\n+/).map(l => l.trim()).filter(Boolean).map(l => {
    const cls = /^\(|^\[/.test(l) ? ' class="meta"' : (/^\d\)/.test(l) ? ' class="key"' : '');
    return '<p' + cls + '>' + esc(l) + '</p>';
  }).join('');
  const css = fonts + `
  @page { size: A4; margin: 14mm 14mm 16mm }
  * { box-sizing: border-box; margin: 0 }
  body { font-family: 'Tajawal', Tahoma, sans-serif; color: #1d1f3a; direction: rtl; }
  .page { break-after: page; display: flex; flex-direction: column; gap: 5mm; min-height: 265mm }
  .page:last-child { break-after: auto }
  .head { display: flex; justify-content: space-between; align-items: baseline; border-bottom: 2px solid #E8640A; padding-bottom: 2mm }
  .head .n { font-weight: 800; font-size: 15pt; color: #0B106E }
  .head .s { font-size: 9.5pt; color: #A94300; font-weight: 700 }
  img { width: 100%; border-radius: 2mm; border: 1px solid #D3D5E0 }
  .lbl { font-size: 10pt; font-weight: 800; color: #E8640A; letter-spacing: .02em }
  .notes { background: #F8F8FB; border-right: 4px solid #0B106E; border-radius: 2mm; padding: 4mm 5mm; display: flex; flex-direction: column; gap: 2.2mm }
  .notes p { font-size: 11.5pt; line-height: 1.75 }
  .notes p.meta { color: #A94300; font-weight: 700 }
  .notes p.key { background: #FFF3E8; border-radius: 1.5mm; padding: 1mm 3mm }
  .empty { color: #888; font-size: 11pt }
  .cover { justify-content: center; align-items: center; text-align: center; gap: 8mm }
  .cover h1 { font-size: 30pt; color: #0B106E; font-weight: 800 }
  .cover p { font-size: 13pt; line-height: 1.8 }
  table { border-collapse: collapse; width: 100%; font-size: 10.5pt }
  td, th { border: 1px solid #D3D5E0; padding: 2mm 3mm; text-align: right; vertical-align: top; line-height: 1.6 }
  th { background: #0B106E; color: #fff }
  `;
  let html = '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><style>' + css + '</style></head><body>';
  html += '<div class="page cover"><h1>بوصلتك الداخلية</h1><p>ملاحظات المحاضر وتعليماته لكل شريحة<br>' + deck.order.length + ' شريحة · 90 دقيقة</p><p style="font-size:11pt;color:#A94300">للمحاضر فقط، لا تُعرض على الطلبة</p>' +
    '<table><tr><th>القسم</th><th>تبدأ من الشريحة</th></tr>' +
    Object.keys(deck.sections).map(k => '<tr><td>' + esc(deck.sections[k].description) + '</td><td>' + (deck.order.indexOf(deck.sections[k].start) + 1) + '</td></tr>').join('') + '</table></div>';
  for (const p of pages) {
    html += '<div class="page"><div class="head"><span class="n">الشريحة ' + p.n + ' من ' + pages.length + (p.title ? ' · ' + esc(p.title) : '') + '</span><span class="s">' + esc(p.section) + '</span></div>' +
      '<img src="data:image/jpeg;base64,' + p.img + '">' +
      '<div class="lbl">ملاحظات المحاضر وتعليماته</div>' +
      (p.notes ? '<div class="notes">' + paras(p.notes) + '</div>' : '<p class="empty">لا توجد ملاحظات لهذه الشريحة.</p>') + '</div>';
  }
  html += '</body></html>';
  const np = await b.newPage();
  await np.setContent(html, {waitUntil: 'load'});
  await np.evaluate(() => document.fonts.ready);
  await np.pdf({path: out, format: 'A4', printBackground: true});
  console.log('pages', pages.length + 1, 'without notes:', pages.filter(p => !p.notes).map(p => p.id).join(',') || 'none');
  await b.close();
})();
