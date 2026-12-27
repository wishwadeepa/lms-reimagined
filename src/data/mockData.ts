import type {LmsStateSnapshot, LmsUser} from '../types/lms';

export const MEDIA_ASSETS = {
  ambientLight: '/src/assets/images/ambient_glass_light_1798351682949.jpg',
  campusHero: '/src/assets/images/campus_hero_banner_1798351684916.jpg',
  ictStudio: '/src/assets/images/course_ict_studio_1798351684323.jpg',
  iatLab: '/src/assets/images/course_iat_lab_1798351685708.jpg',
  etAtLab: '/src/assets/images/course_et_at_lab_1798351685666.jpg',
};

export const GUEST_USER: LmsUser = {
  id: 0,
  fullname: 'Guest',
  username: '',
  department: 'Faculty of Technology',
  isLive: false,
};

export const EMPTY_SNAPSHOT: LmsStateSnapshot = {
  courses: [],
  categories: [],
  assignments: [],
  quizzes: [],
  announcements: [],
  events: [],
  grades: [],
  courseGrades: [],
  badges: [],
  notifications: [],
  conversations: [],
  recentItems: [],
  privateFiles: [],
};

const CATEGORY_STYLE_BY_ID: Record<
  number,
  {shortLabel: string; accentTint: string; coverImage?: string}
> = {
  63: {
    shortLabel: 'ICT',
    accentTint: 'from-sky-500/20 to-indigo-500/10',
    coverImage: MEDIA_ASSETS.ictStudio,
  },
  4: {
    shortLabel: 'IAT',
    accentTint: 'from-amber-500/20 to-orange-500/10',
    coverImage: MEDIA_ASSETS.iatLab,
  },
  6: {
    shortLabel: 'ET',
    accentTint: 'from-emerald-500/20 to-teal-500/10',
    coverImage: MEDIA_ASSETS.etAtLab,
  },
  7: {
    shortLabel: 'AT',
    accentTint: 'from-lime-500/20 to-emerald-500/10',
    coverImage: MEDIA_ASSETS.etAtLab,
  },
  8: {
    shortLabel: 'FOT',
    accentTint: 'from-slate-500/20 to-sky-500/10',
    coverImage: MEDIA_ASSETS.campusHero,
  },
  3: {
    shortLabel: 'Intensive',
    accentTint: 'from-cyan-500/20 to-blue-500/10',
  },
  101: {
    shortLabel: 'Examination',
    accentTint: 'from-rose-500/15 to-amber-500/10',
  },
  132: {
    shortLabel: 'Exam 2022',
    accentTint: 'from-slate-500/15 to-slate-400/10',
  },
  230: {
    shortLabel: 'Past Papers',
    accentTint: 'from-blue-500/15 to-cyan-500/10',
  },
};

export function getCategoryPresentation(id: number, name: string) {
  const known = CATEGORY_STYLE_BY_ID[id];
  if (known) return known;
  return {
    shortLabel: name.length > 18 ? `${name.slice(0, 16).trim()}…` : name,
    accentTint: 'from-sky-500/15 to-slate-500/10',
  };
}
