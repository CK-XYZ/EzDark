'use strict';

// Stand-in for extension storage so these checks also run in a plain Chromium tab.
const key = 'site:' + location.hostname;
let setting;
let change;
globalThis.chrome = {
  storage: { local: { get: async () => ({ [key]: setting }) }, onChanged: { addListener(fn) { change = fn; } } },
  runtime: { onMessage: { addListener() {} } }
};
const finishFrame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
const colour = (node, prop = 'backgroundColor') => getComputedStyle(node)[prop];
const article = document.querySelector('article');
const brand = document.querySelector('.brand');
const drawing = document.querySelector('.drawing');
const svg = document.querySelector('rect');
const notes = document.querySelector('textarea');
const checks = [];
function check(ok, name) {
  if (!ok) throw new Error(name);
  checks.push(name);
}
async function choose(enabled, shade = 'dim') {
  setting = { enabled, shade };
  change({ [key]: { newValue: setting } }, 'local');
  await finishFrame();
}
window.addEventListener('load', async () => {
  try {
    await finishFrame();
    check(!document.querySelector('[data-ezdark-tone]'), 'Off by default');
    const original = [colour(article), colour(brand), colour(brand,'color'), colour(drawing,'backgroundImage'), colour(svg,'fill')];
    const bounds = article.getBoundingClientRect().toJSON();
    await choose(true);
    check(colour(article) !== original[0], 'Light panel darkened');
    const modern = article.querySelector('[style]');
    check(colour(modern).startsWith('rgb(') && colour(modern,'color').startsWith('rgb('), 'Modern CSS surface and text colours adapted');
    check(colour(article.querySelector('[contenteditable]')) === original[0], 'Transparent editor retains its reading surface');
    check(colour(brand) === original[1] && colour(brand,'color') === original[2], 'Branded button colours preserved');
    check(colour(drawing,'backgroundImage') === original[3] && colour(svg,'fill') === original[4], 'Gradient and vector art preserved');
    check(JSON.stringify(bounds) === JSON.stringify(article.getBoundingClientRect().toJSON()), 'Layout preserved');
    const dim = colour(article);
    await choose(true, 'midnight');
    check(colour(article) !== dim, 'Shade changes live');
    const late = document.createElement('aside');
    late.style.cssText = 'background:white;color:black';
    article.append(late);
    await finishFrame();
    check(colour(late) !== 'rgb(255, 255, 255)', 'Dynamic content adapted');
    document.body.classList.add('dark');
    await finishFrame();
    check(!document.querySelector('[data-ezdark-tone]'), 'Native dark theme takes priority');
    document.body.classList.remove('dark');
    await finishFrame();
    check(colour(article) !== original[0], 'Returns after native theme change');
    notes.value = 'Draft retained';
    notes.focus();
    await choose(false);
    check(colour(article) === original[0] && !document.querySelector('[data-ezdark-tone]'), 'Original appearance restored');
    check(notes.value === 'Draft retained' && document.activeElement === notes, 'Form state and focus preserved');
    document.querySelector('#result').textContent = 'Passed ' + checks.length + ' checks\n' + checks.join('\n');
  } catch (error) {
    document.querySelector('#result').textContent = 'Failed: ' + error.message;
  }
});
