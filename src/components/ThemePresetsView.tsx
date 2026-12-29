import React, { CSSProperties, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Eye,
  Layers,
  Moon,
  Palette,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import { UiPresetId, UiThemeMode } from '@shared/types';
import {
  getPresetDefinition,
  UI_PRESETS,
  UiPresetDefinition,
  PresetModePalette,
} from '../constants/themes';

interface ThemePresetsViewProps {
  currentPreset: UiPresetId;
  currentMode: UiThemeMode;
  onApplyPresetAndMode: (preset: UiPresetId, mode: UiThemeMode) => Promise<void>;
}

interface PendingSelection {
  preset: UiPresetDefinition;
  mode: UiThemeMode;
}

function getPreviewStyle(
  preset: UiPresetDefinition,
  mode: UiThemeMode,
  palette: PresetModePalette
): CSSProperties {
  const radius =
    preset.id === 'glassmorphism'
      ? '16px'
      : preset.id === 'neumorphism'
        ? '18px'
        : '0px';
  const shadow =
    preset.id === 'pixel'
      ? '4px 4px 0 #000000'
      : preset.id === 'brutalism'
        ? `6px 6px 0 ${palette.accentPrimary}`
        : preset.id === 'glassmorphism'
          ? '0 8px 24px rgba(15,23,42,0.25), inset 1px 1px 0 rgba(255,255,255,0.42)'
          : preset.id === 'retro-os'
            ? 'inset 1px 1px 0 #FFFFFF, inset -1px -1px 0 #404040'
            : mode === 'light'
              ? '-6px -6px 12px #FFFFFF, 6px 6px 12px #A3B1C6'
              : '-6px -6px 12px #32363D, 6px 6px 12px #1A1C20';

  return {
    '--preview-bg': palette.bgApp,
    '--preview-panel': palette.bgSurface,
    '--preview-card': palette.bgCard,
    '--preview-border': palette.border,
    '--preview-text': palette.textPrimary,
    '--preview-muted': palette.textMuted,
    '--preview-accent': palette.accentPrimary,
    '--preview-accent-2': palette.accentSecondary,
    '--preview-accent-3': palette.accentTertiary || palette.accentSecondary,
    '--preview-accent-ink': palette.textPrimary,
    '--preview-button-text': palette.accentTextOnPrimary,
    '--preview-bevel-light': mode === 'light' ? '#FFFFFF' : '#525760',
    '--preview-bevel-mid': mode === 'light' ? '#DFDFDF' : '#41454B',
    '--preview-bevel-dark': mode === 'light' ? '#808080' : '#111214',
    '--preview-bevel-deep': mode === 'light' ? '#000000' : '#08090A',
    '--preview-radius': radius,
    '--preview-control-radius': radius,
    '--preview-border-width':
      preset.id === 'pixel' || preset.id === 'brutalism'
        ? '3px'
        : preset.id === 'retro-os'
          ? '2px'
          : '1px',
    '--preview-border-style': 'solid',
    '--preview-shadow': shadow,
    '--preview-button-shadow':
      preset.id === 'pixel'
        ? '3px 3px 0 #000000'
        : preset.id === 'brutalism'
          ? '4px 4px 0 #000000'
          : preset.id === 'retro-os'
            ? 'inset 1px 1px 0 #FFFFFF, inset -1px -1px 0 #404040'
            : preset.id === 'neumorphism'
              ? mode === 'light'
                ? '-4px -4px 9px #FFFFFF, 4px 4px 9px #A3B1C6'
                : '-4px -4px 9px #32363D, 4px 4px 9px #1A1C20'
              : 'none',
    '--preview-display-bg':
      preset.id === 'retro-os'
        ? mode === 'light'
          ? '#FFFFFF'
          : '#17191C'
        : 'transparent',
    '--preview-neu-light': mode === 'light' ? '#FFFFFF' : '#32363D',
    '--preview-neu-shadow': mode === 'light' ? '#A3B1C6' : '#1A1C20',
  } as CSSProperties;
}

const PresetMiniMockup: React.FC<{
  preset: UiPresetDefinition;
  mode: UiThemeMode;
  large?: boolean;
}> = ({ preset, mode, large = false }) => {
  const palette = preset.modes[mode];

  return (
    <div
      data-preview-preset={preset.id}
      data-preview-mode={mode}
      style={getPreviewStyle(preset, mode, palette)}
      className={`preset-mockup w-full overflow-hidden select-none ${large ? 'p-4' : 'p-3'}`}
    >
      <div className="preset-mockup__topline mb-2.5 flex items-center justify-between gap-2 px-2.5 py-1.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="preset-mockup__led h-2.5 w-2.5 flex-shrink-0" />
          <span className="truncate text-[10px] font-bold">
            LUENGO MUSIC DOWNLOADER
          </span>
        </div>
        <span className="preset-mockup__badge flex-shrink-0 px-1.5 py-0.5 text-[9px] font-bold">
          {mode === 'dark' ? 'DARK' : 'LIGHT'}
        </span>
      </div>

      <div className="flex gap-2.5">
        <div className="preset-mockup__sidebar w-1/4 flex-shrink-0 space-y-1.5 p-2">
          <div className="preset-mockup__nav-active truncate px-1.5 py-1 text-[9px] font-bold">
            Explorar
          </div>
          <div className="preset-mockup__nav-idle truncate px-1.5 py-0.5 text-[9px]">
            Descargas
          </div>
          <div className="preset-mockup__nav-idle truncate px-1.5 py-0.5 text-[9px]">
            Biblioteca
          </div>
        </div>

        <div className="min-w-0 flex-1 space-y-2">
          <div className="preset-mockup__input flex items-center justify-between gap-2 px-2.5 py-1.5">
            <span className="truncate text-[9px]" style={{ color: palette.textMuted }}>
              Daft Punk - One More Time...
            </span>
            <button type="button" className="preset-mockup__button px-2 py-0.5 text-[9px] font-bold">
              Buscar
            </button>
          </div>

          <div className="preset-mockup__result flex items-center justify-between gap-2 p-2">
            <div className="min-w-0">
              <p className="truncate text-[10px] font-bold">One More Time</p>
              <div className="mt-0.5 flex items-center gap-1">
                <span className="truncate text-[9px]" style={{ color: palette.textMuted }}>
                  Daft Punk
                </span>
                <span className="preset-mockup__display whitespace-nowrap px-1 py-0.5 text-[8px] font-bold">
                  123.0 BPM · 10B
                </span>
              </div>
            </div>
            <span className="preset-mockup__badge preset-mockup__codec flex-shrink-0 px-2 py-1 text-[9px] font-bold">
              FLAC
            </span>
          </div>

          <div className="preset-mockup__progress">
            <div className="preset-mockup__progress-fill" />
          </div>
        </div>
      </div>
    </div>
  );
};

export const ThemePresetsView: React.FC<ThemePresetsViewProps> = ({
  currentPreset,
  currentMode,
  onApplyPresetAndMode,
}) => {
  const [previewModes, setPreviewModes] = useState<Record<UiPresetId, UiThemeMode>>({
    pixel: currentMode,
    brutalism: currentMode,
    glassmorphism: currentMode,
    'retro-os': currentMode,
    neumorphism: currentMode,
  });
  const [pendingConfirm, setPendingConfirm] = useState<PendingSelection | null>(null);
  const [applying, setApplying] = useState(false);

  const activeDef = getPresetDefinition(currentPreset);

  const setAllCardPreviewModes = (mode: UiThemeMode) => {
    setPreviewModes({
      pixel: mode,
      brutalism: mode,
      glassmorphism: mode,
      'retro-os': mode,
      neumorphism: mode,
    });
  };

  const handleConfirmApply = async () => {
    if (!pendingConfirm) return;
    setApplying(true);
    try {
      await onApplyPresetAndMode(pendingConfirm.preset.id, pendingConfirm.mode);
      setPendingConfirm(null);
    } finally {
      setApplying(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-studio-900 border border-studio-700 rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-bold text-white flex items-center gap-2">
            <Palette className="w-5 h-5 text-cyan-400" />
            Presets de apariencia
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Cinco sistemas visuales completos, cada uno en modo claro y oscuro.
          </p>
          <div className="flex flex-wrap items-center gap-2 mt-3">
            <span className="text-xs text-slate-400">Activo:</span>
            <span className="px-2.5 py-0.5 rounded-lg bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 text-xs font-bold">
              {activeDef.name} · {currentMode === 'dark' ? 'Dark' : 'Light'}
            </span>
          </div>
        </div>
        <div className="bg-studio-850 border border-studio-700 rounded-xl p-1 flex items-center gap-1">
          <button
            type="button"
            onClick={() => setAllCardPreviewModes('dark')}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 text-slate-300 hover:text-white hover:bg-studio-800 transition"
            title="Previsualizar todos los presets en modo oscuro"
          >
            <Moon className="w-3.5 h-3.5" /> Dark
          </button>
          <button
            type="button"
            onClick={() => setAllCardPreviewModes('light')}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 text-slate-300 hover:text-white hover:bg-studio-800 transition"
            title="Previsualizar todos los presets en modo claro"
          >
            <Sun className="w-3.5 h-3.5" /> Light
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {UI_PRESETS.map((preset) => {
          const cardMode = previewModes[preset.id] || currentMode;
          const isCurrentlyActive = currentPreset === preset.id && currentMode === cardMode;

          return (
            <section
              key={preset.id}
              className={`bg-studio-900 border rounded-2xl p-5 flex flex-col justify-between gap-4 transition ${
                currentPreset === preset.id
                  ? 'border-cyan-400 ring-1 ring-cyan-400/30'
                  : 'border-studio-800 hover:border-studio-700'
              }`}
            >
              <div className="space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-bold text-white">{preset.name}</h2>
                      <span className="px-2 py-0.5 text-[10px] font-mono font-bold rounded bg-studio-800 text-cyan-300 border border-studio-700">
                        {preset.badgeText}
                      </span>
                      {currentPreset === preset.id && (
                        <span className="px-2 py-0.5 text-[10px] font-mono font-bold rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" /> ACTIVO
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5">{preset.tagline}</p>
                  </div>

                  <div className="bg-studio-950 border border-studio-700 rounded-xl p-1 flex items-center gap-1">
                    {(['dark', 'light'] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setPreviewModes((previous) => ({ ...previous, [preset.id]: mode }))}
                        aria-pressed={cardMode === mode}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 transition ${
                          cardMode === mode
                            ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {mode === 'dark' ? <Moon className="w-3 h-3" /> : <Sun className="w-3 h-3" />}
                        {mode === 'dark' ? 'Dark' : 'Light'}
                      </button>
                    ))}
                  </div>
                </div>

                <PresetMiniMockup preset={preset} mode={cardMode} />
                <p className="text-xs text-slate-300 leading-relaxed">{preset.description}</p>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 text-[11px]">
                  {[['Geometría', preset.shapeLabel], ['Tipografía', preset.typographyLabel], ['Acabado', preset.effectLabel]].map(([label, value]) => (
                    <div key={label} className="bg-studio-850 border border-studio-800 rounded-lg px-2.5 py-1.5">
                      <span className="text-slate-400 block text-[10px]">{label}</span>
                      <span className="text-slate-200 font-medium">{value}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="pt-3 border-t border-studio-800 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1.5">
                  {[
                    preset.modes[cardMode].bgApp,
                    preset.modes[cardMode].bgCard,
                    preset.modes[cardMode].accentPrimary,
                    preset.modes[cardMode].accentSecondary,
                    ...(preset.modes[cardMode].accentTertiary ? [preset.modes[cardMode].accentTertiary] : []),
                  ].map((color, index) => (
                    <span
                      key={`${preset.id}-${index}`}
                      style={{ backgroundColor: color }}
                      className="w-4 h-4 rounded-full border border-white/20 allow-round"
                      title={color}
                    />
                  ))}
                  <span className="text-[11px] font-mono text-slate-400 ml-1">
                    {cardMode === 'dark' ? 'Dark palette' : 'Light palette'}
                  </span>
                </div>
                {isCurrentlyActive ? (
                  <span className="px-4 py-2 rounded-xl bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-xs font-bold flex items-center gap-1.5">
                    <Check className="w-4 h-4" /> Aplicado
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setPendingConfirm({ preset, mode: cardMode })}
                    className="px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 hover:from-cyan-400 hover:to-emerald-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 shadow-md transition"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Vista previa y aplicar
                  </button>
                )}
              </div>
            </section>
          );
        })}
      </div>

      {pendingConfirm && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-md z-50 flex items-center justify-center p-4">
          <div className="bg-studio-900 border border-studio-700 rounded-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="sticky top-0 px-6 py-4 bg-studio-850 border-b border-studio-700 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Layers className="w-5 h-5 text-cyan-400" />
                <div>
                  <h3 className="text-base font-bold text-white">Confirmar apariencia</h3>
                  <p className="text-xs text-slate-400">{pendingConfirm.preset.name}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPendingConfirm(null)}
                aria-label="Cerrar confirmación"
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-studio-800 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-sm font-bold text-white">Modo de color</span>
                <div className="bg-studio-950 border border-studio-700 rounded-xl p-1 flex items-center gap-1">
                  {(['dark', 'light'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setPendingConfirm((pending) => pending ? { ...pending, mode } : pending)}
                      aria-pressed={pendingConfirm.mode === mode}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
                        pendingConfirm.mode === mode ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {mode === 'dark' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
                      {mode === 'dark' ? 'Dark' : 'Light'}
                    </button>
                  ))}
                </div>
              </div>

              <PresetMiniMockup preset={pendingConfirm.preset} mode={pendingConfirm.mode} large />
              <div className="bg-studio-850 border border-studio-700 rounded-xl p-3.5 text-xs text-slate-300 space-y-1">
                <p><strong>Geometría:</strong> {pendingConfirm.preset.shapeLabel}</p>
                <p><strong>Tipografía:</strong> {pendingConfirm.preset.typographyLabel}</p>
                <p><strong>Acabado:</strong> {pendingConfirm.preset.effectLabel}</p>
              </div>
            </div>

            <div className="px-6 py-4 bg-studio-850 border-t border-studio-700 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setPendingConfirm(null)}
                className="px-4 py-2 rounded-xl text-xs font-medium text-slate-300 hover:bg-studio-800 transition"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={applying}
                onClick={handleConfirmApply}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 hover:from-cyan-400 hover:to-emerald-400 text-slate-950 font-bold text-xs flex items-center gap-2 shadow-lg transition disabled:opacity-50"
              >
                <Sparkles className="w-4 h-4" />
                {applying ? 'Aplicando...' : 'Confirmar y aplicar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};