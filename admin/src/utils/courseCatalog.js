/**
 * Course catalogue for the batch / admission forms: courses grouped by website
 * category, each with a short course code (used in new batch codes, e.g. AYD-MERN-01).
 * Read-only: uses the public /courses and /categories lists, never changes them.
 */
import { apiFetch } from '../models/apiClient';

// Fixed codes for the main courses. Any other course gets a code made from its title.
const KNOWN_CODES = {
  'html, css & javascript frontend': 'HCJ',
  'react.js frontend developer': 'REACT',
  'angular frontend developer': 'ANGLR',
  'php & laravel backend': 'PHP',
  'node.js & express backend': 'NODE',
  'java & spring boot backend': 'JAVA',
  '.net core (c#) backend': 'NET',
  'python & django backend': 'DJNGO',
  'mern stack (mongodb, express, react, node)': 'MERN',
  'mean stack (mongodb, express, angular, node)': 'MEAN',
  'php full stack (laravel + react)': 'PHPFS',
  'java full stack (spring boot + react)': 'JAVFS',
  '.net full stack (asp.net core + angular)': 'NETFS',
  'python full stack (django + react)': 'PYFS',
  'android app development (kotlin)': 'ANDRD',
  'ios app development (swift)': 'IOS',
  'flutter app development': 'FLTR',
  'react native app development': 'RN',
  'full stack app developer (flutter + node + firebase)': 'APPFS',
  'python for data analytics': 'PYDA',
  'machine learning with python': 'ML',
  'deep learning & computer vision': 'DLCV',
  'generative ai, llm & prompt engineering': 'GENAI',
  'data science professional': 'DS',
  'ai & ml engineer': 'AIML',
  'robotics fundamentals (arduino)': 'ROBO',
  'drone technology: design, build & fly': 'DRONE',
  'robotic arm & hand movement': 'RARM',
  'legged robots: walking & leg movement': 'LEGR',
  'humanoid robot: full body movement': 'HUMR',
  'complete robotics engineering': 'ROBENG',
  'iot with arduino & esp32': 'IOT',
  'smart home automation': 'SHA',
  'industrial iot professional': 'IIOT',
  'embedded c & microcontrollers': 'EMBC',
  'arm cortex & rtos': 'RTOS',
  'embedded systems engineer': 'EMBENG',
  'split & window ac repair': 'AC',
  'refrigerator & washing machine repair': 'RFWM',
  'complete home appliance technician (inverter ac included)': 'HAT',
  'basic electronics & pcb repair': 'PCB',
  'advanced pcb & inverter board repair': 'APCB',
  'mobile hardware repair': 'MHW',
  'mobile software, flashing & unlocking': 'MSW',
  'advanced chip-level mobile repair': 'MCHIP',
  'computer hardware & assembly': 'CHW',
  'laptop & desktop chip-level repair': 'LCHIP',
  'bga reballing & ic replacement': 'BGA',
  'advanced micro-soldering': 'MSOLD',
  'ccna networking': 'CCNA',
  'linux server administration': 'LINUX',
  'windows server administration': 'WINSV',
  'complete network & server engineer': 'NSENG',
  'aws solutions architect': 'AWS',
  'microsoft azure administrator': 'AZURE',
  'devops: docker, kubernetes & ci/cd': 'DEVOPS',
  'cloud & devops engineer': 'CLOUD',
  'ethical hacking': 'EH',
  'network security & soc analyst': 'SOC',
  'complete cyber security professional': 'CYBER',
  'google ads expert': 'GADS',
  'meta (facebook & instagram) ads': 'META',
  'performance marketing professional': 'PERF',
  'seo specialist': 'SEO',
  'social media marketing': 'SMM',
  'complete digital marketing': 'DM'
};

const STOP = new Set(['and', 'the', 'of', 'for', 'with', 'to', 'in', 'a', 'an', 'class']);
const DURATION = [[/45\s*days/i, '45D'], [/3\s*months/i, '3M'], [/6\s*months/i, '6M'], [/1\s*year/i, '1Y']];

const key = (title) => String(title || '').toLowerCase().replace(/\s+/g, ' ').trim();

/** Code from the title: Junior/Senior kids batches → JR/SR + subject + duration; others → initials */
const makeCode = (title) => {
  const t = String(title || '');
  const dur = (DURATION.find(([rx]) => rx.test(t)) || [])[1] || '';
  const level = /^junior\b/i.test(t) ? 'JR' : /^senior\b/i.test(t) ? 'SR' : '';
  const words = t
    .replace(/\(.*?\)/g, ' ')
    .replace(/[–-]\s*(45\s*days|\d+\s*months?|1\s*year)/gi, ' ')
    .replace(/^(junior|senior)\b/i, ' ')
    .split(/[^A-Za-z0-9]+/)
    .filter((w) => w && !STOP.has(w.toLowerCase()) && !/^batch$/i.test(w));
  const initials = words.map((w) => w[0].toUpperCase()).join('').slice(0, level ? 3 : 5);
  return (level + initials + dur).slice(0, 8) || 'GEN';
};

export const isValidCourseCode = (code) => /^[A-Z0-9]{2,8}$/.test(code || '');

const getJson = async (path) => {
  const res = await apiFetch(path);
  const data = await res.json().catch(() => ({}));
  return Array.isArray(data.data) ? data.data : [];
};

// Category pictures like /images/categories/x.png live on the website, not in the admin
const SITE_URL = 'https://codegurru.in';
const siteImage = (src) => (!src ? '' : /^https?:\/\//.test(src) ? src : `${SITE_URL}${src.startsWith('/') ? '' : '/'}${src}`);

/** "6 Months (4 Modules × 45 Days)" → 6, "1 Year…" → 12, "45 Days" → 1.5; unknown → 0 */
export const durationToMonths = (text) => {
  const t = String(text || '').toLowerCase();
  const m = t.match(/(\d+(?:\.\d+)?)\s*(year|yr|month|mo|week|day)/);
  if (!m) return 0;
  const n = parseFloat(m[1]);
  const months = m[2].startsWith('y') ? n * 12 : m[2].startsWith('mo') ? n : m[2].startsWith('w') ? (n * 7) / 30 : n / 30;
  return Math.max(0.5, Math.round(months * 2) / 2);
};

let cache = null;

/**
 * @returns {Promise<{ groups: {id:string,label:string,courses:{title:string,code:string}[]}[], byTitle: Map<string,{title,code,group}> }>}
 */
export async function loadCourseCatalog() {
  if (cache) return cache;
  cache = (async () => {
    const [courses, categories] = await Promise.all([getJson('/courses'), getJson('/categories')]);
    const catInfo = new Map(categories.map((c, i) => [c.id || c.category, { label: c.label || c.id, order: c.order ?? 100 + i, icon: siteImage(c.icon), subs: (c.subCategories || []).map((x) => ({ id: x.id, label: x.label || x.id })) }]));

    const groups = new Map();
    const byTitle = new Map();
    const used = new Set();

    for (const c of courses) {
      const title = String(c.title || '').replace(/\s+/g, ' ').trim();
      if (!title || byTitle.has(key(title))) continue;
      const catId = c.category || 'other';
      const info = catInfo.get(catId) || { label: catId === 'n' ? 'Networking & Server' : 'Other', order: 999, icon: '', subs: [] };

      let code = KNOWN_CODES[key(title)] || makeCode(title);
      if (used.has(code)) {
        let n = 2;
        while (used.has(`${code.slice(0, 7)}${n}`)) n += 1;
        code = `${code.slice(0, 7)}${n}`;
      }
      used.add(code);

      if (!groups.has(catId)) groups.set(catId, { id: catId, label: info.label, order: info.order, icon: info.icon, subs: info.subs, courses: [] });
      const item = { title, code, group: info.label, sub: c.subCat || '', duration: c.duration || '', months: durationToMonths(c.duration) };
      groups.get(catId).courses.push(item);
      byTitle.set(key(title), item);
    }

    // Sub-category tabs (e.g. Web Development / App Development / AI & ML), in the website's order;
    // courses whose sub-category is not in the list go under "Other"
    for (const g of groups.values()) {
      const known = g.subs.filter((sub) => g.courses.some((c) => c.sub === sub.id));
      const other = g.courses.filter((c) => !known.some((sub) => sub.id === c.sub));
      g.subs = [...known, ...(other.length && known.length ? [{ id: '__other', label: 'Other' }] : [])];
      if (other.length && known.length) other.forEach((c) => { c.sub = '__other'; });
    }

    return {
      groups: [...groups.values()].sort((a, b) => a.order - b.order),
      byTitle
    };
  })().catch((err) => {
    cache = null;
    throw err;
  });
  return cache;
}

export const findCourse = (catalog, title) => catalog?.byTitle.get(key(title)) || null;
