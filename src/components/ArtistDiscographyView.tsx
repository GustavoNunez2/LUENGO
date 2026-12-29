import React, { useMemo, useState } from 'react';
import {
  ArrowDownAZ,
  ArrowLeft,
  CalendarDays,
  Disc3,
  Download,
  ExternalLink,
  ListMusic,
  Loader2,
  Music2,
  Search,
  Settings,
  Users,
} from 'lucide-react';
import {
  AppSettings,
  AlbumDownloadContext,
  SpotifyAlbum,
  SpotifyAlbumDetail,
  SpotifyAlbumType,
  SpotifyArtist,
  UnifiedTrackResult,
} from '@shared/types';
import { formatDuration } from '../constants/formats';

interface ArtistDiscographyViewProps {
  settings: AppSettings;
  onQuickDownload: (track: UnifiedTrackResult) => void;
  onQuickDownloadAlbum: (
    tracks: UnifiedTrackResult[],
    outputSubdir: string,
    albumContext: Omit<AlbumDownloadContext, 'batchId'>
  ) => Promise<void>;
  onOpenSettings?: () => void;
}

type AlbumTypeFilter = 'all' | SpotifyAlbumType;
type AlbumSort = 'recent' | 'oldest' | 'name';

const ALBUM_TYPES: Array<{ id: AlbumTypeFilter; label: string }> = [
  { id: 'all', label: 'Todos' },
  { id: 'album', label: 'Álbumes' },
  { id: 'single', label: 'Singles' },
  { id: 'compilation', label: 'Compilaciones' },
];

export const ArtistDiscographyView: React.FC<ArtistDiscographyViewProps> = ({
  settings,
  onQuickDownload,
  onQuickDownloadAlbum,
  onOpenSettings,
}) => {
  const [query, setQuery] = useState('');
  const [artists, setArtists] = useState<SpotifyArtist[]>([]);
  const [selectedArtist, setSelectedArtist] = useState<SpotifyArtist | null>(null);
  const [albums, setAlbums] = useState<SpotifyAlbum[]>([]);
  const [selectedAlbum, setSelectedAlbum] = useState<SpotifyAlbum | null>(null);
  const [albumDetail, setAlbumDetail] = useState<SpotifyAlbumDetail | null>(null);
  const [albumType, setAlbumType] = useState<AlbumTypeFilter>('all');
  const [albumSort, setAlbumSort] = useState<AlbumSort>('recent');
  const [albumOffset, setAlbumOffset] = useState(0);
  const [albumsHaveMore, setAlbumsHaveMore] = useState(false);
  const [loading, setLoading] = useState<
    'artists' | 'albums' | 'album-detail' | null
  >(null);
  const [addingAlbum, setAddingAlbum] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hasSpotifyCredentials = Boolean(
    settings.spotifyClientId?.trim() && settings.spotifyClientSecret?.trim()
  );

  const visibleAlbums = useMemo(() => {
    const filtered =
      albumType === 'all' ? albums : albums.filter((album) => album.type === albumType);
    return [...filtered].sort((a, b) => {
      if (albumSort === 'name') return a.name.localeCompare(b.name, 'es');
      const dateA = a.releaseDate || '';
      const dateB = b.releaseDate || '';
      return albumSort === 'recent'
        ? dateB.localeCompare(dateA)
        : dateA.localeCompare(dateB);
    });
  }, [albums, albumSort, albumType]);

  const searchArtists = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;

    setLoading('artists');
    setError(null);
    setSelectedArtist(null);
    setAlbums([]);
    setSelectedAlbum(null);
    setAlbumDetail(null);
    setAlbumOffset(0);
    try {
      setArtists(await window.luengoApi.searchSpotifyArtists(trimmed));
    } catch (err) {
      setArtists([]);
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(null);
    }
  };

  const chooseArtist = async (artist: SpotifyArtist) => {
    setSelectedArtist(artist);
    setSelectedAlbum(null);
    setAlbumDetail(null);
    setAlbums([]);
    setAlbumOffset(0);
    setAlbumsHaveMore(false);
    setLoading('albums');
    setError(null);
    try {
      const page = await window.luengoApi.getSpotifyArtistAlbums(artist.id, 0);
      setAlbums(page.items);
      setAlbumOffset(page.nextOffset);
      setAlbumsHaveMore(page.hasMore);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(null);
    }
  };

  const loadMoreAlbums = async () => {
    if (!selectedArtist) return;
    setLoading('albums');
    setError(null);
    try {
      const page = await window.luengoApi.getSpotifyArtistAlbums(
        selectedArtist.id,
        albumOffset
      );
      setAlbums((current) => [...current, ...page.items]);
      setAlbumOffset(page.nextOffset);
      setAlbumsHaveMore(page.hasMore);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(null);
    }
  };

  const chooseAlbum = async (album: SpotifyAlbum) => {
    setSelectedAlbum(album);
    setAlbumDetail(null);
    setLoading('album-detail');
    setError(null);
    try {
      setAlbumDetail(await window.luengoApi.getSpotifyAlbumDetail(album.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(null);
    }
  };

  const backToAlbums = () => {
    setSelectedAlbum(null);
    setAlbumDetail(null);
    setError(null);
  };

  const downloadAlbum = async () => {
    if (!albumDetail) return;
    setAddingAlbum(true);
    setError(null);
    try {
      await onQuickDownloadAlbum(
        albumDetail.tracks,
        `${albumDetail.name} - ${selectedArtist?.name || albumDetail.artistNames[0] || 'Artista'}`,
        {
          albumName: albumDetail.name,
          artist: selectedArtist?.name || albumDetail.artistNames[0] || 'Artista',
          totalTracks: albumDetail.tracks.length,
        }
      );
    } catch (err) {
      setError(
        `No se pudo encolar el álbum: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setAddingAlbum(false);
    }
  };

  const selectedStep = selectedAlbum ? 3 : selectedArtist ? 2 : 1;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {[
          { step: 1, label: 'Elegir artista' },
          { step: 2, label: 'Álbumes' },
          { step: 3, label: 'Canciones y descarga' },
        ].map(({ step, label }) => (
          <div
            key={step}
            className={`px-3 py-1.5 rounded-lg border ${
              selectedStep === step
                ? 'bg-cyan-500/20 border-cyan-500/40 text-cyan-300'
                : 'bg-studio-900 border-studio-800 text-slate-400'
            }`}
          >
            <span className="font-mono mr-1.5">0{step}</span>
            {label}
          </div>
        ))}
      </div>

      <form
        onSubmit={searchArtists}
        className="bg-studio-900 border border-studio-800 rounded-2xl p-4 flex flex-col sm:flex-row gap-3"
      >
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            disabled={!hasSpotifyCredentials || loading === 'artists'}
            placeholder="Buscar artista por nombre..."
            aria-label="Buscar artista en Spotify"
            className="w-full bg-studio-950 border border-studio-700 rounded-xl pl-10 pr-3 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400 disabled:opacity-50"
          />
        </div>
        <button
          type="submit"
          disabled={!hasSpotifyCredentials || !query.trim() || loading === 'artists'}
          className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 text-slate-950 font-bold text-sm inline-flex items-center justify-center gap-2 disabled:opacity-50"
        >
          {loading === 'artists' ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Search className="w-4 h-4" />
          )}
          Buscar artista
        </button>
      </form>

      {!hasSpotifyCredentials && (
        <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-slate-200">
            La discografía oficial requiere Client ID y Client Secret de Spotify.
          </p>
          {onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="px-3 py-2 rounded-lg bg-studio-800 border border-studio-700 text-sm inline-flex items-center gap-2"
            >
              <Settings className="w-4 h-4" />
              Abrir ajustes
            </button>
          )}
        </div>
      )}

      {error && (
        <div role="alert" className="bg-rose-500/10 border border-rose-500/30 rounded-xl p-3 text-sm text-rose-300">
          {error}
        </div>
      )}

      {!selectedArtist && (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
          {artists.map((artist) => (
            <button
              type="button"
              key={artist.id}
              onClick={() => void chooseArtist(artist)}
              className="text-left bg-studio-900 hover:bg-studio-850 border border-studio-800 hover:border-studio-700 rounded-xl p-3 flex items-center gap-3 transition"
            >
              <div className="w-16 h-16 rounded-xl overflow-hidden bg-studio-800 border border-studio-700 flex items-center justify-center flex-shrink-0">
                {artist.imageUrl ? (
                  <img
                    src={artist.imageUrl}
                    alt=""
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <Users className="w-6 h-6 text-slate-400" />
                )}
              </div>
              <span className="min-w-0">
                <span className="block text-sm font-bold text-white truncate">
                  {artist.name}
                </span>
                <span className="block text-xs text-slate-400 mt-1">
                  {new Intl.NumberFormat('es').format(artist.followers)} seguidores
                </span>
                <span className="block text-[11px] text-slate-500 mt-1 truncate">
                  {artist.genres.length ? artist.genres.slice(0, 3).join(' · ') : 'Sin géneros informados'}
                </span>
              </span>
            </button>
          ))}
        </div>
      )}
      {!selectedArtist && query.trim() && artists.length === 0 && loading !== 'artists' && !error && (
        <p className="py-8 text-center text-sm text-slate-400">
          No se encontraron artistas para “{query.trim()}”.
        </p>
      )}

      {selectedArtist && (
        <div className="bg-studio-900 border border-studio-800 rounded-2xl p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {selectedArtist.imageUrl ? (
                <img
                  src={selectedArtist.imageUrl}
                  alt=""
                  className="w-12 h-12 rounded-xl object-cover"
                />
              ) : (
                <div className="w-12 h-12 rounded-xl bg-studio-800 flex items-center justify-center">
                  <Users className="w-5 h-5 text-slate-400" />
                </div>
              )}
              <div className="min-w-0">
                <h2 className="font-bold text-white truncate">{selectedArtist.name}</h2>
                <p className="text-xs text-slate-400">
                  {new Intl.NumberFormat('es').format(selectedArtist.followers)} seguidores
                  {selectedArtist.genres.length
                    ? ` · ${selectedArtist.genres.slice(0, 3).join(', ')}`
                    : ''}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => window.luengoApi.openExternalUrl(selectedArtist.spotifyUrl)}
                className="px-3 py-2 rounded-lg bg-studio-800 border border-studio-700 text-xs inline-flex items-center gap-1.5"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Spotify
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedArtist(null);
                  setAlbums([]);
                  backToAlbums();
                }}
                className="px-3 py-2 rounded-lg bg-studio-800 border border-studio-700 text-xs inline-flex items-center gap-1.5"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Elegir otro artista
              </button>
            </div>
          </div>
        </div>
      )}

      {selectedArtist && !selectedAlbum && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2" aria-label="Filtrar por tipo de álbum">
              {ALBUM_TYPES.map((type) => (
                <button
                  type="button"
                  key={type.id}
                  aria-pressed={albumType === type.id}
                  onClick={() => setAlbumType(type.id)}
                  className={`px-3 py-1.5 rounded-lg border text-xs ${
                    albumType === type.id
                      ? 'bg-cyan-500/20 border-cyan-500/40 text-cyan-300'
                      : 'bg-studio-900 border-studio-800 text-slate-400'
                  }`}
                >
                  {type.label}
                </button>
              ))}
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-400">
              <ArrowDownAZ className="w-4 h-4" />
              Ordenar
              <select
                value={albumSort}
                onChange={(event) => setAlbumSort(event.target.value as AlbumSort)}
                className="bg-studio-950 border border-studio-700 rounded-lg px-2 py-1.5 text-slate-200"
              >
                <option value="recent">Año (reciente)</option>
                <option value="oldest">Año (antiguo)</option>
                <option value="name">Nombre (A–Z)</option>
              </select>
            </label>
          </div>

          {loading === 'albums' && albums.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-400">
              <Loader2 className="w-5 h-5 animate-spin inline-block mr-2" />
              Cargando álbumes...
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
              {visibleAlbums.map((album) => (
                <button
                  type="button"
                  key={album.id}
                  onClick={() => void chooseAlbum(album)}
                  className="text-left bg-studio-900 hover:bg-studio-850 border border-studio-800 hover:border-studio-700 rounded-xl overflow-hidden transition"
                >
                  <div className="aspect-square bg-studio-800 flex items-center justify-center">
                    {album.imageUrl ? (
                      <img src={album.imageUrl} alt="" className="w-full h-full object-cover" />
                    ) : (
                      <Disc3 className="w-10 h-10 text-slate-500" />
                    )}
                  </div>
                  <span className="block p-3">
                    <span className="block text-sm font-semibold text-white truncate">
                      {album.name}
                    </span>
                    <span className="block text-xs text-slate-400 mt-1">
                      {album.type} · {album.releaseDate?.slice(0, 4) || 'Año desconocido'}
                    </span>
                    <span className="block text-[11px] text-slate-500 mt-1">
                      {album.totalTracks} canciones
                    </span>
                  </span>
                </button>
              ))}
            </div>
          )}
          {loading === 'albums' && albums.length > 0 && (
            <p className="text-center text-xs text-slate-400">Cargando más álbumes...</p>
          )}
          {albumsHaveMore && (
            <div className="text-center">
              <button
                type="button"
                disabled={loading === 'albums'}
                onClick={() => void loadMoreAlbums()}
                className="px-4 py-2 rounded-xl bg-studio-800 border border-studio-700 text-sm disabled:opacity-50"
              >
                {loading === 'albums' ? 'Cargando...' : 'Cargar más álbumes'}
              </button>
            </div>
          )}
        </>
      )}

      {selectedAlbum && (
        <div className="space-y-3">
          <button
            type="button"
            onClick={backToAlbums}
            className="px-3 py-2 rounded-lg bg-studio-900 border border-studio-800 text-xs inline-flex items-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Volver a álbumes
          </button>

          {loading === 'album-detail' && (
            <div className="py-12 text-center text-sm text-slate-400">
              <Loader2 className="w-5 h-5 animate-spin inline-block mr-2" />
              Cargando tracklist...
            </div>
          )}

          {albumDetail && (
            <>
              <div className="bg-studio-900 border border-studio-800 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center gap-4">
                <div className="w-24 h-24 rounded-xl overflow-hidden bg-studio-800 flex items-center justify-center flex-shrink-0">
                  {albumDetail.imageUrl ? (
                    <img src={albumDetail.imageUrl} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <Disc3 className="w-8 h-8 text-slate-500" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="text-lg font-bold text-white">{albumDetail.name}</h3>
                  <p className="text-sm text-slate-300">{albumDetail.artistNames.join(', ')}</p>
                  <p className="text-xs text-slate-400 mt-1 inline-flex items-center gap-1.5">
                    <CalendarDays className="w-3.5 h-3.5" />
                    {albumDetail.releaseDate || 'Fecha desconocida'} · {albumDetail.tracks.length} canciones
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => window.luengoApi.openExternalUrl(albumDetail.spotifyUrl)}
                    className="px-3 py-2 rounded-xl bg-studio-800 border border-studio-700 text-xs inline-flex items-center gap-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Abrir en Spotify
                  </button>
                  <button
                    type="button"
                    disabled={!albumDetail.tracks.length || addingAlbum}
                    onClick={() => void downloadAlbum()}
                    className="px-3 py-2 rounded-xl bg-emerald-500 text-slate-950 font-bold text-xs inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    {addingAlbum ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Download className="w-3.5 h-3.5" />
                    )}
                    {addingAlbum ? 'Encolando...' : 'Descargar álbum completo'}
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                {albumDetail.tracks.map((track) => (
                  <div
                    key={track.id}
                    className="bg-studio-900 border border-studio-800 rounded-xl p-3 flex items-center gap-3"
                  >
                    <span className="w-8 text-right text-xs font-mono text-slate-500">
                      {track.metadata.trackNumber ?? '—'}
                    </span>
                    <div className="w-10 h-10 rounded-lg overflow-hidden bg-studio-800 flex items-center justify-center flex-shrink-0">
                      {track.metadata.coverUrl ? (
                        <img src={track.metadata.coverUrl} alt="" className="w-full h-full object-cover" />
                      ) : (
                        <Music2 className="w-4 h-4 text-slate-500" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-white truncate">{track.metadata.title}</p>
                      <p className="text-xs text-slate-400 truncate">
                        {track.metadata.artists?.join(', ') || track.metadata.artist}
                        {track.metadata.releaseDate ? ` · ${track.metadata.releaseDate}` : ''}
                      </p>
                    </div>
                    <span className="text-[11px] font-mono text-slate-400 hidden sm:block">
                      {formatDuration(track.metadata.durationSec)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onQuickDownload(track)}
                      title={`Descargar ${track.metadata.title}`}
                      aria-label={`Descargar ${track.metadata.title}`}
                      className="px-3 py-2 rounded-lg bg-studio-800 border border-studio-700 text-xs inline-flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Descargar</span>
                    </button>
                  </div>
                ))}
              </div>
              {albumDetail.tracks.length === 0 && (
                <div className="py-8 text-center text-sm text-slate-400">
                  <ListMusic className="w-5 h-5 inline-block mr-2" />
                  Spotify no devolvió canciones para este álbum.
                </div>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
};
