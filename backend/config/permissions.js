/**
 * ============================================================================
 * PERMISSIONS CATALOGUE (permissions.js)
 * ============================================================================
 * Every admin-panel module and the four actions a role can be given on it.
 * The owner (role "Master Admin") always has everything on every branch.
 */

export const ACTIONS = ['view', 'add', 'edit', 'delete'];

export const MODULES = [
  { key: 'leads', label: 'Calling & Leads', labelHi: 'कॉलिंग और लीड' },
  { key: 'students', label: 'Students', labelHi: 'स्टूडेंट' },
  { key: 'admissions', label: 'Counselling & Admission', labelHi: 'काउंसलिंग और एडमिशन' },
  { key: 'batches', label: 'Batches & Topics', labelHi: 'बैच' },
  { key: 'attendance', label: 'Attendance', labelHi: 'अटेंडेंस' },
  { key: 'finance', label: 'Fees & Finance', labelHi: 'फीस और फाइनेंस' },
  { key: 'payroll', label: 'Staff Salary', labelHi: 'स्टाफ़ सैलरी' },
  { key: 'certificates', label: 'Certificates', labelHi: 'सर्टिफ़िकेट' },
  { key: 'placements', label: 'HR & Placement', labelHi: 'HR और प्लेसमेंट' },
  { key: 'chat', label: 'Chat', labelHi: 'चैट' },
  { key: 'website', label: 'Website CMS', labelHi: 'वेबसाइट' },
  { key: 'courses', label: 'Course Catalog', labelHi: 'कोर्स' },
  { key: 'analytics', label: 'Analytics & Reports', labelHi: 'रिपोर्ट' },
  { key: 'branches', label: 'Branches', labelHi: 'ब्रांच' },
  { key: 'staff', label: 'Staff & Access', labelHi: 'स्टाफ़ और एक्सेस' },
  { key: 'audit', label: 'Audit Logs', labelHi: 'ऑडिट लॉग' }
];

export const MODULE_KEYS = MODULES.map((m) => m.key);

/** Keep only known modules/actions, de-duplicated; "view" is implied by any other action. */
export const normalizePermissions = (input) => {
  const out = {};
  if (!input || typeof input !== 'object') return out;
  for (const key of MODULE_KEYS) {
    const raw = Array.isArray(input[key]) ? input[key] : [];
    const actions = ACTIONS.filter((a) => raw.includes(a));
    if (actions.length && !actions.includes('view')) actions.unshift('view');
    if (actions.length) out[key] = actions;
  }
  return out;
};

export const fullPermissions = () =>
  Object.fromEntries(MODULE_KEYS.map((k) => [k, [...ACTIONS]]));

/** Intersection: an action survives only if both sides have it. */
export const intersectPermissions = (a, b) => {
  const out = {};
  for (const key of MODULE_KEYS) {
    const both = (a?.[key] || []).filter((x) => (b?.[key] || []).includes(x));
    if (both.length) out[key] = both;
  }
  return out;
};

/** True when every action in `child` is also in `parent`. */
export const isSubsetPermissions = (child, parent) =>
  Object.entries(child || {}).every(([key, actions]) =>
    (actions || []).every((a) => (parent?.[key] || []).includes(a)));

/** Built-in roles created on first start. The owner can edit them; nobody can delete them. */
export const SYSTEM_ROLES = [
  {
    key: 'branch_manager',
    name: 'Branch Manager',
    description: 'Runs one branch: calling, admissions, students, batches, attendance and its staff.',
    branchScope: 'own',
    permissions: {
      leads: ['view', 'add', 'edit', 'delete'],
      students: ['view', 'add', 'edit'],
      admissions: ['view', 'add', 'edit'],
      batches: ['view', 'add', 'edit', 'delete'],
      attendance: ['view', 'add', 'edit'],
      finance: ['view', 'add'],
      certificates: ['view'],
      placements: ['view', 'add', 'edit'],
      chat: ['view', 'add'],
      analytics: ['view'],
      branches: ['view'],
      staff: ['view', 'add', 'edit'],
      audit: ['view']
    }
  },
  {
    key: 'counsellor',
    name: 'Counsellor',
    description: 'Counselling calls, admission form and student details.',
    branchScope: 'own',
    permissions: {
      leads: ['view', 'add', 'edit'],
      students: ['view', 'edit'],
      admissions: ['view', 'add', 'edit'],
      chat: ['view', 'add']
    }
  },
  {
    key: 'caller',
    name: 'Calling Team',
    description: 'Calls new enquiries and updates call status.',
    branchScope: 'own',
    permissions: {
      leads: ['view', 'edit']
    }
  },
  {
    key: 'teacher',
    name: 'Teacher / Trainer',
    description: 'Only their own batches: students, daily topic & homework, attendance, tests & marks, progress notes, student chat.',
    branchScope: 'own',
    ownBatchesOnly: true,
    permissions: {
      students: ['view'],
      batches: ['view', 'edit'],
      attendance: ['view', 'add', 'edit'],
      chat: ['view', 'add']
    }
  },
  {
    key: 'accountant',
    name: 'Finance',
    description: 'Fees, receipts, GST bills and expenses for all branches.',
    branchScope: 'all',
    permissions: {
      students: ['view'],
      admissions: ['view'],
      finance: ['view', 'add', 'edit'],
      analytics: ['view']
    }
  },
  {
    key: 'web_editor',
    name: 'Website Editor',
    description: 'Website banners, ads, team, placements and the course catalog.',
    branchScope: 'all',
    permissions: {
      website: ['view', 'add', 'edit', 'delete'],
      courses: ['view', 'add', 'edit', 'delete']
    }
  }
];
