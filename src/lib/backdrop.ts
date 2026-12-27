import {MEDIA_ASSETS} from '../data/mockData';

export interface BackdropOption {
  id: string;
  label: string;
  imageUrl: string | null;
  isCustomPhoto: boolean;
}

export const DEFAULT_BACKDROP_ID = 'default-glass';

export const BACKDROP_OPTIONS: BackdropOption[] = [
  {
    id: DEFAULT_BACKDROP_ID,
    label: 'Default Glass',
    imageUrl: MEDIA_ASSETS.ambientLight,
    isCustomPhoto: false,
  },
  {
    id: 'minimal-gradient',
    label: 'Soft Gradient',
    imageUrl: null,
    isCustomPhoto: false,
  },
  {
    id: 'balloon',
    label: 'Hot Air Balloon',
    imageUrl: '/assets/aistudio/Balloon_289ed85f.jpg',
    isCustomPhoto: true,
  },
  {
    id: 'aeroplane-wing',
    label: 'Above the Clouds',
    imageUrl: '/assets/aistudio/Aeroplane_wing_2c2727a1.jpg',
    isCustomPhoto: true,
  },
  {
    id: 'flower',
    label: 'Petal Dewdrop',
    imageUrl: '/assets/aistudio/Flower_e546dcbd.jpg',
    isCustomPhoto: true,
  },
  {
    id: 'iris',
    label: 'Iris Blossom',
    imageUrl: '/assets/aistudio/Iris_6e6b374a.jpg',
    isCustomPhoto: true,
  },
  {
    id: 'leaves',
    label: 'Sunlit Canopy',
    imageUrl: '/assets/aistudio/Leaves_3a80f76a.jpg',
    isCustomPhoto: true,
  },
  {
    id: 'leaves-autumn',
    label: 'Autumn Leaves',
    imageUrl: '/assets/aistudio/Leaves2_bab693e1.jpg',
    isCustomPhoto: true,
  },
  {
    id: 'bluesky-sun',
    label: 'Blue Sky Sun',
    imageUrl: '/assets/aistudio/Bluesky3_2550575a.jpg',
    isCustomPhoto: true,
  },
  {
    id: 'balloons',
    label: 'Sky Balloons',
    imageUrl: '/assets/aistudio/Balloons_fb9ff796.jpg',
    isCustomPhoto: true,
  },
  {
    id: 'bluesky-minimal',
    label: 'Azure Glow',
    imageUrl: '/assets/aistudio/Bluesky2_7ef067a6.png',
    isCustomPhoto: true,
  },
  {
    id: 'balloons-boy',
    label: 'Meadow Flight',
    imageUrl: '/assets/aistudio/Balloons_boy_f1ae5095.png',
    isCustomPhoto: true,
  },
];

const STORAGE_KEY = 'lms_backdrop_preference_v1';

export function getBackdropById(id: string): BackdropOption {
  return BACKDROP_OPTIONS.find((item) => item.id === id) || BACKDROP_OPTIONS[0];
}

export function loadBackdropPreference(): string {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored && BACKDROP_OPTIONS.some((item) => item.id === stored)) {
      return stored;
    }
  } catch {
    // Ignore storage access errors in restricted browsers
  }
  return DEFAULT_BACKDROP_ID;
}

export function saveBackdropPreference(id: string): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, id);
  } catch {
    // Ignore storage access errors in restricted browsers
  }
}
