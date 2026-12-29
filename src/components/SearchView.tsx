import React, { useEffect, useMemo, useState } from 'react';
import {
  Disc3,
  Download,
  ExternalLink,
  Headphones,
  Link2,
  Loader2,
  Search,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Zap,
} from 'lucide-react';
import {
  AppSettings,
  AlbumDownloadContext,
  SearchMode,
  SearchResponse,
  SourcePlatform,
  UnifiedTrackResult,
} from '@shared/types';
import {
  buildPresetSelection,
  formatDuration,
  PLATFORM_LABELS,
} from '../constants/formats';
import { ActivePlayerTrack } from './MiniPlayer';
import { ArtistDiscographyView } from './ArtistDiscographyView';

interface SearchViewProps {
  settings: AppSettings;
  searchState: SearchResponse | null;
  searching: boolean;
  searchError: string | null;
  onExecuteSearch: (query: string, mode: SearchMode, offset?: number) => void;
  onPlayPreview: (playerTrack: ActivePlayerTrack) => void;
  onOpenInspector: (track: UnifiedTrackResult) => void;
  onQuickDownload: (track: UnifiedTrackResult) => void;
  onQuickDownloadAlbum: (
    tracks: UnifiedTrackResult[],
    outputSubdir: string,
    albumContext: Omit<AlbumDownloadContext, 'batchId'>
  ) => Promise<void>;
  onOpenSettings?: () => void;
}

const FILTER_PLATFORMS: Array<{ id: 'all' | SourcePlatform; label: string }> = [
  { id: 'all', label: 'Todos' },
  { id: 'spotify', label: 'Spotify' },
  { id: 'deezer', label: 'Deezer' },
  { id: 'itunes', label: 'iTunes' },
  { id: 'youtube', label: 'YouTube' },
  { id: 'bandcamp', label: 'Bandcamp' },
  { id: 'soundcloud', label: 'SoundCloud' },
  { id: 'musicbrainz', label: 'MusicBrainz' },
];

function detectUrlBadge(input: string): string | null {
  const t = input.trim().toLowerCase();
  if (!/^https?:\/\//.test(t)) return null;
  if (t.includes('spotify.com')) return 'Spotify Link → Smart Match';
  if (t.includes('music.apple.com') || t.includes('itunes.apple.com'))
    return 'Apple Music Link → Smart Match';
  if (t.includes('deezer.com') || t.includes('deezer.page.link'))
    return 'Deezer Link → Smart Match';
  if (t.includes('music.youtube.com')) return 'YouTube Music Direct';
  if (t.includes('youtube.com') || t.includes('youtu.be')) return 'YouTube Direct';
  if (t.includes('soundcloud.com')) return 'SoundCloud Direct';
  if (t.includes('bandcamp.com')) return 'Bandcamp Direct (Lossless Ready)';
  if (t.includes('mixcloud.com')) return 'Mixcloud Direct';
  return 'URL Directa Detectada';
}

export const SearchView: React.FC<SearchViewProps> = ({
  settings,
  searchState,
  searching,
  searchError,
  onExecuteSearch,
  onPlayPreview,
  onOpenInspector,
  onQuickDownload,
  onQuickDownloadAlbum,
  onOpenSettings,
}) => {
  const [query, setQuery] = useState(searchState?.query || '');
  const [mode, setMode] = useState<SearchMode>('unified');
  const [viewMode, setViewMode] = useState<SearchMode | 'discography'>('unified');
  const [sortBy, setSortBy] = useState<
    'relevance' | 'album' | 'title' | 'artist' | 'year'
  >('relevance');
  const [platformFilter, setPlatformFilter] = useState<'all' | SourcePlatform>('all');
  const [loadingPreviewId, setLoadingPreviewId] = useState<string | null>(null);

  useEffect(() => {
    setPlatformFilter('all');
  }, [searchState?.query]);

  const detectedBadge = useMemo(() => detectUrlBadge(query), [query]);
  const defaultFormatLabel = useMemo(
    () =>
      buildPresetSelection(settings.defaultConversionPreset).label.replace(
        ' (FFmpeg)',
        ''
      ),
    [settings.defaultConversionPreset]
  );

  const platformCounts = useMemo(() => {
    const counts: Record<string, number> = { all: searchState?.results.length || 0 };
    for (const item of searchState?.results || []) {
      for (const b of item.providerBadges) {
        counts[b] = (counts[b] || 0) + 1;
      }
    }
    return counts;
  }, [searchState]);

  const filteredResults = useMemo(() => {
    if (!searchState) return [];
    const filtered =
      platformFilter === 'all'
        ? searchState.results
        : searchState.results.filter((r) =>
            r.providerBadges.includes(platformFilter)
          );
    if (sortBy === 'relevance') return filtered;
    return [...filtered].sort((a, b) => {
      if (sortBy === 'year') {
        const yearA = Number(a.metadata.year) || 0;
        const yearB = Number(b.metadata.year) || 0;
        return yearB - yearA;
      }
      const field =
        sortBy === 'album'
          ? 'album'
          : sortBy === 'title'
            ? 'title'
            : 'artist';
      return (a.metadata[field] || '').localeCompare(
        b.metadata[field] || '',
        'es',
        { sensitivity: 'base' }
      );
    });
  }, [searchState, platformFilter, sortBy]);

  const hasSpotifyCredentials = Boolean(
    settings.spotifyClientId?.trim() && settings.spotifyClientSecret?.trim()
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    if (viewMode !== 'discography') onExecuteSearch(query.trim(), mode);
  };

  const handlePreviewClick = async (item: UnifiedTrackResult) => {
    if (item.previewUrl) {
      onPlayPreview({
        title: item.metadata.title,
        artist: item.metadata.artist,
        coverUrl: item.metadata.coverUrl,
        audioUrl: item.previewUrl,
        isPreview: true,
        bpm: item.metadata.onlineBpm,
        metadata: item.metadata,
        sourceTrack: item,
      });
      return;
    }

    const targetUrl =
      item.directStreamUrl || item.matchedCandidates?.[0]?.webpageUrl;
    if (!targetUrl) return;

    setLoadingPreviewId(item.id);
    try {
      const inspected = await window.luengoApi.inspectFormats(targetUrl);
      if (inspected.directPreviewAudioUrl) {
        onPlayPreview({
          title: item.metadata.title,
          artist: item.metadata.artist,
          coverUrl: item.metadata.coverUrl || inspected.thumbnailUrl,
          audioUrl: inspected.directPreviewAudioUrl,
          isPreview: false,
          bpm: item.metadata.onlineBpm,
          metadata: item.metadata,
          sourceTrack: item,
        });
      }
    } finally {
      setLoadingPreviewId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Universal Meta-Search Hero */}
      <div className="bg-gradient-to-br from-studio-850 via-studio-900 to-studio-850 border border-studio-700 rounded-2xl p-6 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h1 className="text-lg font-bold text-white flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-cyan-400" />
              Meta-Buscador Universal & Smart Match
            </h1>
            <p className="text-xs text-slate-400 mt-0.5">
              Buscá cualquier canción, artista, remix o pegá un enlace directo de Spotify, Apple Music, Deezer, YouTube, YT Music, SoundCloud, Bandcamp o Mixcloud.
            </p>
          </div>
          {viewMode !== 'discography' && detectedBadge && (
            <span className="px-3 py-1 rounded-full text-xs font-mono font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 flex items-center gap-1.5">
              <Link2 className="w-3.5 h-3.5" />
              {detectedBadge}
            </span>
          )}
        </div>

        {viewMode !== 'discography' && (
        <form onSubmit={handleSubmit} className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Ej: Bicep - Glue, Daft Punk One More Time, o pegá una URL de Spotify / YouTube / Bandcamp..."
              className="w-full bg-studio-950 border border-studio-700 focus:border-cyan-400 rounded-xl pl-11 pr-4 py-3 text-sm text-white placeholder-slate-500 focus:outline-none transition"
            />
          </div>
          <button
            type="submit"
            disabled={searching || !query.trim()}
            className="px-6 py-3 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 hover:from-cyan-400 hover:to-emerald-400 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-cyan-500/20 transition disabled:opacity-50"
          >
            {searching ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Buscando...
              </>
            ) : (
              <>
                <Search className="w-4 h-4" />
                Buscar / Resolver
              </>
            )}
          </button>
        </form>
        )}

        {/* Mode Switcher & Provider Health */}
        <div className="flex flex-wrap items-center justify-between gap-3 mt-4 pt-3 border-t border-studio-800">
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-slate-400 mr-1">Modo:</span>
            {(
              [
                { id: 'unified', label: 'Catálogo + Multi-Extractor' },
                { id: 'catalog', label: 'Solo Catálogo Oficial (HD Meta)' },
                { id: 'extractors', label: 'Extractores Directos (YT/SC/BC)' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setMode(opt.id);
                  setViewMode(opt.id);
                }}
                className={`px-3 py-1 rounded-lg text-xs font-medium transition ${
                  mode === opt.id
                    ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                    : 'bg-studio-800 text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                {opt.label}
              </button>
            ))}
            <button
              type="button"
              aria-pressed={viewMode === 'discography'}
              onClick={() => setViewMode('discography')}
              className={`px-3 py-1 rounded-lg text-xs font-medium transition ${
                viewMode === 'discography'
                  ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                  : 'bg-studio-800 text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              Discografía de artista
            </button>
          </div>

          {searchState && Object.keys(searchState.providerStatus).length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {Object.entries(searchState.providerStatus).map(([prov, st]) => (
                <span
                  key={prov}
                  title={st.error || `${st.count} resultados en ${st.latencyMs}ms`}
                  className={`text-[10px] font-mono px-2 py-0.5 rounded border ${
                    st.ok
                      ? 'bg-studio-800 border-studio-700 text-slate-300'
                      : 'bg-rose-950/30 border-rose-500/30 text-rose-300'
                  }`}
                >
                  {prov}: {st.ok ? `${st.count} (${st.latencyMs}ms)` : 'fallback'}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {viewMode === 'discography' ? (
        <ArtistDiscographyView
          settings={settings}
          onQuickDownload={onQuickDownload}
          onQuickDownloadAlbum={onQuickDownloadAlbum}
          onOpenSettings={onOpenSettings}
        />
      ) : (
      <>
      {/* Platform Filter Tabs */}
      {searchState && searchState.results.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
          {FILTER_PLATFORMS.map((fp) => {
            const count = platformCounts[fp.id] || 0;
            const isActive = platformFilter === fp.id;
            if (fp.id !== 'all' && fp.id !== 'spotify' && count === 0) return null;

            return (
              <button
                key={fp.id}
                onClick={() => setPlatformFilter(fp.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border flex items-center gap-1.5 transition ${
                  isActive
                    ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                    : 'bg-studio-900 border-studio-800 text-slate-400 hover:text-slate-200 hover:border-studio-700'
                }`}
              >
                <span>{fp.label}</span>
                <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono bg-studio-800 text-slate-300">
                  {count}
                </span>
              </button>
            );
          })}
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-400">
            Ordenar por
            <select
              value={sortBy}
              onChange={(event) =>
                setSortBy(
                  event.target.value as
                    | 'relevance'
                    | 'album'
                    | 'title'
                    | 'artist'
                    | 'year'
                )
              }
              className="bg-studio-900 border border-studio-800 rounded-lg px-2.5 py-1.5 text-slate-200"
            >
              <option value="relevance">Relevancia</option>
              <option value="album">Álbum (A–Z)</option>
              <option value="title">Título (A–Z)</option>
              <option value="artist">Artista (A–Z)</option>
              <option value="year">Año</option>
            </select>
          </label>
        </div>
      )}

      {/* Optional Spotify Direct API Tip when filtering by Spotify without keys */}
      {platformFilter === 'spotify' && !hasSpotifyCredentials && (
        <div className="bg-emerald-950/25 border border-emerald-500/30 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-emerald-200">
            💡 Pegar cualquier link de <code className="text-emerald-300">open.spotify.com/track/...</code> funciona directo sin llaves. Las canciones debajo se cruzaron vía Songlink público; si querés búsqueda nativa completa en la API oficial de Spotify, podés cargar tu Client ID gratuito en Ajustes.
          </p>
          {onOpenSettings && (
            <button
              onClick={onOpenSettings}
              className="px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 border border-emerald-500/30 text-xs font-semibold flex items-center gap-1.5 transition"
            >
              <Settings className="w-3.5 h-3.5" />
              Configurar Spotify API
            </button>
          )}
        </div>
      )}

      {/* Error Banner */}
      {searchError && (
        <div className="bg-rose-950/40 border border-rose-500/40 rounded-xl p-4 text-sm text-rose-200">
          {searchError}
        </div>
      )}

      {/* Smart Match Banner when closed URL was resolved */}
      {searchState?.isSmartMatchUrl && searchState.resolvedTarget && (
        <div className="bg-emerald-950/30 border border-emerald-500/30 rounded-xl p-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Zap className="w-5 h-5 text-emerald-400 flex-shrink-0" />
            <div>
              <p className="text-xs font-semibold text-emerald-300">
                Smart Match Activado — Metadatos Oficiales Extraídos + Fuentes de Audio Enlazadas
              </p>
              <p className="text-xs text-slate-300 mt-0.5">
                {searchState.resolvedTarget.artist} — {searchState.resolvedTarget.title}
                {searchState.resolvedTarget.isrc
                  ? ` • ISRC ${searchState.resolvedTarget.isrc}`
                  : ''}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Results List */}
      {searchState && filteredResults.length > 0 ? (
        <div className="space-y-2.5">
          {filteredResults.map((item) => {
            const m = item.metadata;
            const canPreview =
              Boolean(item.previewUrl) ||
              Boolean(item.directStreamUrl) ||
              Boolean(item.matchedCandidates?.length);

            return (
              <div
                key={item.id}
                className="bg-studio-900 hover:bg-studio-850 border border-studio-800 hover:border-studio-700 rounded-xl p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 transition group"
              >
                {/* Left: Artwork + Metadata */}
                <div className="flex items-center gap-3.5 min-w-0 flex-1">
                  <div className="relative w-14 h-14 rounded-xl bg-studio-800 border border-studio-700 overflow-hidden flex-shrink-0 flex items-center justify-center">
                    {m.coverUrl ? (
                      <img
                        src={m.coverUrl}
                        alt={m.title}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Disc3 className="w-6 h-6 text-slate-500" />
                    )}
                    {canPreview && (
                      <button
                        onClick={() => handlePreviewClick(item)}
                        className="absolute inset-0 bg-black/55 opacity-0 group-hover:opacity-100 flex items-center justify-center text-cyan-300 transition"
                        title="Escuchar previsualización"
                      >
                        {loadingPreviewId === item.id ? (
                          <Loader2 className="w-5 h-5 animate-spin" />
                        ) : (
                          <Headphones className="w-5 h-5" />
                        )}
                      </button>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className="text-sm font-bold text-white truncate">
                        {m.title}
                      </h3>
                      {item.providerBadges.map((prov) => {
                        const info =
                          PLATFORM_LABELS[prov] || PLATFORM_LABELS.direct_url;
                        return (
                          <span
                            key={prov}
                            className={`text-[10px] px-1.5 py-0.5 rounded border font-medium ${info.colorClass}`}
                          >
                            {info.label}
                          </span>
                        );
                      })}
                      {m.spotifyUrl && (
                        <button
                          onClick={() =>
                            window.luengoApi.openExternalUrl(m.spotifyUrl!)
                          }
                          className="text-[10px] text-emerald-400 hover:underline inline-flex items-center gap-0.5"
                          title="Abrir ficha en Spotify"
                        >
                          <ExternalLink className="w-2.5 h-2.5" />
                        </button>
                      )}
                    </div>

                    <p className="text-xs text-slate-300 truncate mt-0.5">
                      <span className="font-medium text-slate-200">
                        {m.artist}
                      </span>
                      {m.album ? ` • ${m.album}` : ''}
                      {m.year ? ` (${m.year})` : ''}
                      {m.genre ? ` • ${m.genre}` : ''}
                    </p>

                    <div className="flex flex-wrap items-center gap-2 mt-1.5">
                      <span className="text-[11px] font-mono text-slate-400">
                        ⏱ {formatDuration(m.durationSec)}
                      </span>
                      {m.onlineBpm && (
                        <span className="text-[11px] font-mono px-1.5 py-0.2 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                          {Number(m.onlineBpm).toFixed(1)} BPM
                        </span>
                      )}
                      {m.isrc && (
                        <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-studio-800 text-slate-400">
                          ISRC: {m.isrc}
                        </span>
                      )}
                      {m.label && (
                        <span className="text-[10px] px-1.5 py-0.2 rounded bg-studio-800 text-slate-400 truncate max-w-[180px]">
                          🏷 {m.label}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Right: Actions */}
                <div className="flex items-center gap-2 flex-shrink-0">
                  {canPreview && (
                    <button
                      onClick={() => handlePreviewClick(item)}
                      disabled={loadingPreviewId === item.id}
                      className="px-3 py-2 rounded-xl bg-studio-800 hover:bg-studio-700 text-slate-200 border border-studio-700 text-xs font-medium flex items-center gap-1.5 transition"
                      title="Previsualizar en reproductor integrado"
                    >
                      {loadingPreviewId === item.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-400" />
                      ) : (
                        <Headphones className="w-3.5 h-3.5 text-cyan-400" />
                      )}
                      Preview
                    </button>
                  )}

                  <button
                    onClick={() => onOpenInspector(item)}
                    className="px-3.5 py-2 rounded-xl bg-studio-800 hover:bg-studio-700 text-cyan-300 border border-cyan-500/30 text-xs font-semibold flex items-center gap-1.5 transition"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    Formatos & Metadata
                  </button>

                  <button
                    onClick={() => onQuickDownload(item)}
                    className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 shadow-md shadow-emerald-500/15 transition"
                    title={`Descarga rápida en ${defaultFormatLabel} con DSP + Tags`}
                  >
                    <Download className="w-3.5 h-3.5" />
                    {defaultFormatLabel}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : !searching && searchState ? (
        <div className="bg-studio-900 border border-studio-800 rounded-2xl p-12 text-center text-slate-400 text-sm">
          {platformFilter !== 'all'
            ? `No hay resultados filtrados bajo "${PLATFORM_LABELS[platformFilter]?.label || platformFilter}". Probá cambiar a la pestaña "Todos".`
            : `No se encontraron coincidencias para "${searchState.query}". Probá con otro término o pegá una URL directa.`}
        </div>
      ) : (
        !searching && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-studio-900/70 border border-studio-800 rounded-xl p-5">
              <span className="text-xs font-mono text-cyan-400 uppercase">
                01 • Multi-Catálogo + Links
              </span>
              <h3 className="text-sm font-bold text-white mt-1">
                Pegá cualquier URL o canción
              </h3>
              <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
                Acepta links de Spotify, Apple Music y Deezer (extrayendo ISRC, portada 1200px y duración exacta vía Smart Match) o links directos de YouTube, SoundCloud y Bandcamp.
              </p>
            </div>
            <div className="bg-studio-900/70 border border-studio-800 rounded-xl p-5">
              <span className="text-xs font-mono text-emerald-400 uppercase">
                02 • Streams Reales & CDJ Master
              </span>
              <h3 className="text-sm font-bold text-white mt-1">
                Nativo sin recodificar o FFmpeg
              </h3>
              <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
                Inspeccioná bitrates y codecs originales antes de bajar, o exportá directo a MP3 320 CBR, FLAC Lossless o WAV 16-bit/44.1kHz compatible con CDJs.
              </p>
            </div>
            <div className="bg-studio-900/70 border border-studio-800 rounded-xl p-5">
              <span className="text-xs font-mono text-violet-400 uppercase">
                03 • DSP Local 100% + Letras .LRC
              </span>
              <h3 className="text-sm font-bold text-white mt-1">
                BPM, Tonalidad Camelot y LUFS
              </h3>
              <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
                Cada descarga se analiza localmente por FFT + EBU R128 para grabar BPM exacto, Key estándar y Camelot (ej. 8A), LUFS/dBTP, portada HD y letras sincronizadas LRCLIB.
              </p>
            </div>
          </div>
        )
      )}
      {searchState?.hasMoreResults && !searchState.isSmartMatchUrl && (
        <div className="text-center">
          <button
            type="button"
            disabled={searching}
            onClick={() =>
              onExecuteSearch(
                searchState.query,
                mode,
                searchState.nextOffset ?? 10
              )
            }
            className="px-5 py-2.5 rounded-xl bg-studio-800 border border-studio-700 text-sm font-semibold text-slate-200 disabled:opacity-50"
          >
            {searching ? 'Cargando...' : 'Cargar más resultados'}
          </button>
        </div>
      )}
      </>
      )}
    </div>
  );
};
