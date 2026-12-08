/**
 * ============================================================================
 * SERVICE: ID GENERATOR — leads, pre-admission students, enrolled students
 * ============================================================================
 * Every id has the shape  CG<PREFIX><YY><4-digit serial>:
 *   - A lead (website enquiry) and a student with no approved admission yet
 *     both get a temporary "TEM" id, e.g. CGTEM260001 — one shared counter per
 *     year, since neither is a confirmed admission.
 *   - Once a student's first admission is approved, their id is replaced with
 *     a permanent one built from the course's own short code (the same code
 *     shown in the course picker and used in batch codes), e.g. CGMERN260001.
 *     A later 2nd course does not change an already-permanent id.
 * One atomic counter per prefix per year, so ids never repeat or collide.
 */

import { Counter } from '../models/Counter.js';

export const getDefaultBranchCode = () =>
  (process.env.DEFAULT_BRANCH_CODE || 'AYD').toString().trim().toUpperCase().replace(/[^A-Z]/g, '').slice(0, 5) || 'AYD';

export const normalizeBranchCode = (code) =>
  (code || '').toString().trim().toUpperCase().replace(/[^A-Z]/g, '').slice(0, 5) || getDefaultBranchCode();

// ---------------------------------------------------------------------------
// Course short code — kept identical to admin/src/utils/courseCatalog.js so a
// course's code is the same everywhere (course picker, batch codes, and here).
// ---------------------------------------------------------------------------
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

const titleKey = (title) => String(title || '').toLowerCase().replace(/\s+/g, ' ').trim();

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

/** Short course code for a course title: a fixed one for the main courses, else made from its title. */
export const courseCode = (title) => KNOWN_CODES[titleKey(title)] || makeCode(title);

// ---------------------------------------------------------------------------
// "CG<PREFIX><YY><SEQ>" ids
// ---------------------------------------------------------------------------
const yy = () => String(new Date().getFullYear()).slice(-2);

async function nextSeqFor(key) {
  const counter = await Counter.findByIdAndUpdate({ _id: key }, { $inc: { seq: 1 } }, { new: true, upsert: true });
  return counter.seq;
}

/** A fresh temporary id (website enquiry, or a student with no approved admission yet). */
export async function nextLeadId() {
  const y = yy();
  const seq = await nextSeqFor(`id:TEM:${y}`);
  return `CGTEM${y}${String(seq).padStart(4, '0')}`;
}

/** A fresh permanent id for a course, once an admission for it is approved. */
export async function nextStudentIdForCourse(courseTitle) {
  const y = yy();
  const code = courseCode(courseTitle);
  const seq = await nextSeqFor(`id:${code}:${y}`);
  return `CG${code}${y}${String(seq).padStart(4, '0')}`;
}

export const isTempStudentId = (id) => /^CGTEM\d{6}$/.test(id || '');

/** Give a student a temporary id if they don't have one yet (mutates, does not save). */
export async function ensureStudentId(student) {
  if (student.studentId) return student.studentId;
  if (!student.branchCode) student.branchCode = getDefaultBranchCode();
  student.studentId = await nextLeadId();
  return student.studentId;
}

/**
 * Turn a student's temporary id into a permanent, course-based one — called
 * once, when their first admission is approved (mutates, does not save). A
 * student who already has a permanent id (an earlier approved admission)
 * keeps it; a 2nd course later never changes it.
 */
export async function finalizeStudentId(student, courseTitle) {
  if (student.studentId && !isTempStudentId(student.studentId)) return student.studentId;
  student.studentId = await nextStudentIdForCourse(courseTitle);
  return student.studentId;
}
