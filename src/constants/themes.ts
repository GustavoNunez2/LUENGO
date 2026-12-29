import { UiPresetId, UiThemeMode } from '@shared/types';

export interface PresetModePalette {
  bgApp: string;
  bgSurface: string;
  bgCard: string;
  border: string;
  textPrimary: string;
  textMuted: string;
  accentPrimary: string;
  accentSecondary: string;
  accentTertiary?: string;
  accentTextOnPrimary: string;
  titleBarColor: string;
  titleBarSymbolColor: string;
}

export interface UiPresetDefinition {
  id: UiPresetId;
  name: string;
  tagline: string;
  description: string;
  shapeLabel: string;
  typographyLabel: string;
  effectLabel: string;
  badgeText: string;
  modes: Record<UiThemeMode, PresetModePalette>;
}

export const UI_PRESETS: UiPresetDefinition[] = [
  {
    id: 'pixel',
    name: 'Pixel Art / 8-Bit',
    tagline: 'Arcade de bolsillo, bloques nítidos y píxeles sin blur',
    description:
      'Una consola arcade completa: esquinas a cero, marcos gruesos, sombras pixeladas, scanlines discretas, medidores segmentados y acentos de alto voltaje.',
    shapeLabel: 'Cuadrícula 0px + bordes de 3px',
    typographyLabel: 'Pixelify Sans + Courier New',
    effectLabel: 'Sombra dura en bloques y scanlines CRT',
    badgeText: 'INSERT COIN',
    modes: {
      dark: {
        bgApp: '#1A1C2C',
        bgSurface: '#29366F',
        bgCard: '#354A91',
        border: '#090A12',
        textPrimary: '#F4F4F4',
        textMuted: '#C4CAE0',
        accentPrimary: '#FF004D',
        accentSecondary: '#00E436',
        accentTertiary: '#29ADFF',
        accentTextOnPrimary: '#000000',
        titleBarColor: '#29366F',
        titleBarSymbolColor: '#F4F4F4',
      },
      light: {
        bgApp: '#F4F4F4',
        bgSurface: '#FFFFFF',
        bgCard: '#FFFFFF',
        border: '#000000',
        textPrimary: '#1A1C2C',
        textMuted: '#414458',
        accentPrimary: '#FF004D',
        accentSecondary: '#00A82A',
        accentTertiary: '#0077CC',
        accentTextOnPrimary: '#000000',
        titleBarColor: '#FFFFFF',
        titleBarSymbolColor: '#1A1C2C',
      },
    },
  },
  {
    id: 'brutalism',
    name: 'Neobrutalismo',
    tagline: 'Tinta negra, color eléctrico y sombras de imprenta',
    description:
      'Una portada bootleg de alto impacto: rectángulos pesados, titulares contundentes, bordes uniformes y sombras opacas que parecen impresas.',
    shapeLabel: '0px + borde negro/blanco de 3px',
    typographyLabel: 'Space Grotesk / Archivo Black, pesos pesados',
    effectLabel: 'Sombra sólida 6px, sin desenfoque',
    badgeText: 'ZINE PRESS',
    modes: {
      dark: {
        bgApp: '#0E0E0E',
        bgSurface: '#171717',
        bgCard: '#1A1A1A',
        border: '#F5F5F0',
        textPrimary: '#FFFFFF',
        textMuted: '#D1D1CC',
        accentPrimary: '#FFDE00',
        accentSecondary: '#00E5FF',
        accentTertiary: '#FF4D8D',
        accentTextOnPrimary: '#000000',
        titleBarColor: '#171717',
        titleBarSymbolColor: '#FFDE00',
      },
      light: {
        bgApp: '#F5F5F0',
        bgSurface: '#FFFDF7',
        bgCard: '#FFFFFF',
        border: '#000000',
        textPrimary: '#000000',
        textMuted: '#343434',
        accentPrimary: '#FFDE00',
        accentSecondary: '#FF4D8D',
        accentTertiary: '#00BFD4',
        accentTextOnPrimary: '#000000',
        titleBarColor: '#FFFDF7',
        titleBarSymbolColor: '#000000',
      },
    },
  },
  {
    id: 'glassmorphism',
    name: 'Glassmorphism',
    tagline: 'Capas de cristal, refracción y luz ambiental',
    description:
      'Paneles translúcidos sobre atmósfera azul-violeta, bordes de vidrio iluminados arriba a la izquierda y profundidad desenfocada en toda la suite.',
    shapeLabel: 'Cristal suave de 16px',
    typographyLabel: 'Inter / Segoe UI, regular y medium',
    effectLabel: 'Blur 12px + sombra ambiental',
    badgeText: 'GLASS / LIVE',
    modes: {
      dark: {
        bgApp: '#0F172A',
        bgSurface: 'rgba(255,255,255,0.12)',
        bgCard: 'rgba(255,255,255,0.16)',
        border: 'rgba(255,255,255,0.25)',
        textPrimary: '#F8FAFC',
        textMuted: '#CBD5E1',
        accentPrimary: '#38BDF8',
        accentSecondary: '#818CF8',
        accentTertiary: '#A5F3FC',
        accentTextOnPrimary: '#07111F',
        titleBarColor: '#17213B',
        titleBarSymbolColor: '#E0F2FE',
      },
      light: {
        bgApp: '#DBEAFE',
        bgSurface: 'rgba(255,255,255,0.55)',
        bgCard: 'rgba(255,255,255,0.68)',
        border: 'rgba(255,255,255,0.75)',
        textPrimary: '#0F172A',
        textMuted: '#334155',
        accentPrimary: '#0369A1',
        accentSecondary: '#4F46E5',
        accentTertiary: '#0E7490',
        accentTextOnPrimary: '#FFFFFF',
        titleBarColor: '#EAF3FF',
        titleBarSymbolColor: '#0F172A',
      },
    },
  },
  {
    id: 'retro-os',
    name: 'Retro OS / Windows 95',
    tagline: 'Ventanas, titlebars navy y biseles de sistema',
    description:
      'Una workstation de otra época: bordes cuadrados, titlebar azul, bevel elevado en botones y ventanas, bevel hundido en campos y contenedores.',
    shapeLabel: '0px + bisel elevado/hundido',
    typographyLabel: 'Tahoma / MS Sans Serif / Arial',
    effectLabel: 'Profundidad por bordes, cero blur',
    badgeText: 'SYSTEM READY',
    modes: {
      dark: {
        bgApp: '#202328',
        bgSurface: '#2B2E33',
        bgCard: '#34383F',
        border: '#525760',
        textPrimary: '#F1F5F9',
        textMuted: '#CBD5E1',
        accentPrimary: '#1D4ED8',
        accentSecondary: '#60A5FA',
        accentTertiary: '#FACC15',
        accentTextOnPrimary: '#FFFFFF',
        titleBarColor: '#1D4ED8',
        titleBarSymbolColor: '#FFFFFF',
      },
      light: {
        bgApp: '#C0C0C0',
        bgSurface: '#D4D0C8',
        bgCard: '#C0C0C0',
        border: '#808080',
        textPrimary: '#000000',
        textMuted: '#333333',
        accentPrimary: '#000080',
        accentSecondary: '#0000AA',
        accentTertiary: '#008080',
        accentTextOnPrimary: '#FFFFFF',
        titleBarColor: '#000080',
        titleBarSymbolColor: '#FFFFFF',
      },
    },
  },
  {
    id: 'neumorphism',
    name: 'Neumorphism / Soft UI',
    tagline: 'Volumen suave tallado en una superficie continua',
    description:
      'La interfaz emerge del mismo material: luz difusa arriba a la izquierda, sombra profunda abajo a la derecha y controles hundidos al interactuar.',
    shapeLabel: 'Radios suaves de 16-20px',
    typographyLabel: 'Nunito / Poppins / Segoe UI',
    effectLabel: 'Sombras duales elevadas e inset',
    badgeText: 'SOFT CONTROL',
    modes: {
      dark: {
        bgApp: '#26292E',
        bgSurface: '#2A2D32',
        bgCard: '#2A2D32',
        border: 'transparent',
        textPrimary: '#E2E8F0',
        textMuted: '#AAB4C2',
        accentPrimary: '#60A5FA',
        accentSecondary: '#38BDF8',
        accentTertiary: '#A78BFA',
        accentTextOnPrimary: '#0F172A',
        titleBarColor: '#2A2D32',
        titleBarSymbolColor: '#E2E8F0',
      },
      light: {
        bgApp: '#E0E5EC',
        bgSurface: '#E0E5EC',
        bgCard: '#E0E5EC',
        border: 'transparent',
        textPrimary: '#4A5568',
        textMuted: '#596579',
        accentPrimary: '#5E81AC',
        accentSecondary: '#3B82F6',
        accentTertiary: '#7C3AED',
        accentTextOnPrimary: '#000000',
        titleBarColor: '#E0E5EC',
        titleBarSymbolColor: '#4A5568',
      },
    },
  },
];

export function getPresetDefinition(presetId: UiPresetId): UiPresetDefinition {
  return UI_PRESETS.find((preset) => preset.id === presetId) || UI_PRESETS[0];
}