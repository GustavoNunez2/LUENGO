export type SourcePlatform =
  | 'deezer'
  | 'itunes'
  | 'musicbrainz'
  | 'spotify'
  | 'apple_music'
  | 'youtube'
  | 'youtube_music'
  | 'soundcloud'
  | 'bandcamp'
  | 'mixcloud'
  | 'direct_url'
  | 'local';

export type SearchMode = 'unified' | 'catalog' | 'extractors';

export interface TrackMetadata {
  title: string;
  artist: string;
  artists?: string[];
  album?: string;
  albumArtist?: string;
  year?: string;
  releaseDate?: string;
  genre?: string;
  trackNumber?: number;
  totalTracks?: number;
  discNumber?: number;
  totalDiscs?: number;
  label?: string;
  isrc?: string;
  sourceUrl?: string;
  spotifyUrl?: string;
  coverUrl?: string;
  onlineBpm?: number;
  onlineGain?: number;
  durationSec?: number;
}

export interface DspAnalysisResult {
  bpm: number;
  bpmConfidence: number;
  keyStandard: string; // e.g. "Am", "C#m", "F"
  keyCamelot: string; // e.g. "8A", "4A", "7B"
  keyConfidence: number;
  compatibleCamelot: string[];
  integratedLufs: number;
  loudnessRangeLu: number;
  truePeakDbtp: number;
  verifiedDurationSec: number;
  sampleRateHz: number;
  bitrateKbps: number;
  channels: number;
  codec: string;
  analyzedAt: string;
}

export interface LyricsResult {
  found: boolean;
  provider: 'lrclib' | 'embedded' | 'manual';
  trackName?: string;
  artistName?: string;
  plainLyrics?: string;
  syncedLyrics?: string; // .lrc format
  instrumental?: boolean;
}

export interface StreamSourceCandidate {
  id: string;
  platform: SourcePlatform;
  title: string;
  uploader: string;
  url: string;
  webpageUrl: string;
  durationSec: number;
  thumbnailUrl?: string;
  abrKbps?: number;
  acodec?: string;
  ext?: string;
  matchScore: number; // 0..100 Smart Match confidence
  durationDeltaSec?: number;
  isLosslessSource?: boolean;
}

export interface UnifiedTrackResult {
  id: string;
  kind: 'catalog' | 'direct_stream' | 'smart_match';
  originPlatform: SourcePlatform;
  metadata: TrackMetadata;
  previewUrl?: string;
  directStreamUrl?: string; // Populated if result itself is downloadable via yt-dlp
  matchedCandidates?: StreamSourceCandidate[];
  providerBadges: SourcePlatform[];
}

export interface SearchResponse {
  query: string;
  detectedUrlPlatform?: SourcePlatform;
  isSmartMatchUrl: boolean;
  resolvedTarget?: TrackMetadata;
  results: UnifiedTrackResult[];
  providerStatus: Record<string, { ok: boolean; count: number; latencyMs: number; error?: string }>;
  nextOffset?: number;
  hasMoreResults?: boolean;
}

export interface SpotifyArtist {
  id: string;
  name: string;
  followers: number;
  genres: string[];
  imageUrl?: string;
  spotifyUrl: string;
}

export type SpotifyAlbumType = 'album' | 'single' | 'compilation';

export interface SpotifyAlbum {
  id: string;
  name: string;
  type: SpotifyAlbumType;
  releaseDate?: string;
  totalTracks: number;
  imageUrl?: string;
  spotifyUrl: string;
}

export interface SpotifyAlbumPage {
  items: SpotifyAlbum[];
  nextOffset: number;
  hasMore: boolean;
}

export interface SpotifyAlbumDetail extends SpotifyAlbum {
  artistNames: string[];
  tracks: UnifiedTrackResult[];
}

export interface AlbumDownloadContext {
  batchId: string;
  albumName: string;
  artist: string;
  totalTracks: number;
}

export interface QueueRecoveryStatus {
  pendingCount: number;
  paused: boolean;
}

export interface NativeStreamFormat {
  formatId: string;
  ext: string;
  acodec: string;
  vcodec: string;
  abrKbps: number;
  asrHz?: number;
  filesizeBytes?: number;
  formatNote?: string;
  isAudioOnly: boolean;
  isLossless: boolean;
  label: string;
}

export type ConversionPresetId =
  | 'native_best'
  | 'native_specific'
  | 'mp3_320'
  | 'mp3_256'
  | 'mp3_v0'
  | 'flac_lossless'
  | 'wav_cdj'
  | 'm4a_256'
  | 'opus_192'
  | 'ogg_q8';

export interface ExportFormatSelection {
  mode: 'native' | 'convert';
  presetId: ConversionPresetId;
  nativeFormatId?: string; // when mode === 'native'
  nativeExt?: string;
  targetExt: string;
  label: string;
}

export interface InspectedMediaFormats {
  sourceUrl: string;
  extractor: string;
  title: string;
  uploader?: string;
  durationSec: number;
  thumbnailUrl?: string;
  directPreviewAudioUrl?: string;
  nativeAudioFormats: NativeStreamFormat[];
}

export type DownloadStage =
  | 'queued'
  | 'resolving'
  | 'downloading'
  | 'converting'
  | 'analyzing'
  | 'tagging'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface DownloadRequest {
  track: UnifiedTrackResult;
  selectedSourceUrl?: string; // Override stream candidate URL if user picked a specific candidate
  outputSubdir?: string;
  albumContext?: AlbumDownloadContext;
  format: ExportFormatSelection;
  customMetadata?: Partial<TrackMetadata>;
  lyricsOverride?: LyricsResult;
  embedLyrics?: boolean;
  saveLrcSidecar?: boolean;
  runLocalDsp?: boolean;
}

export interface DownloadTask {
  id: string;
  createdAt: string;
  completedAt?: string;
  stage: DownloadStage;
  stageDetail: string;
  progressPercent: number; // 0..100
  speedText?: string;
  etaText?: string;
  downloadedBytes?: number;
  totalBytes?: number;
  sourceUrl: string;
  sourcePlatform: SourcePlatform;
  format: ExportFormatSelection;
  metadata: TrackMetadata;
  targetFolder?: string;
  outputSubdir?: string;
  albumContext?: AlbumDownloadContext;
  embedLyrics?: boolean;
  saveLrcSidecar?: boolean;
  runLocalDsp?: boolean;
  dsp?: DspAnalysisResult;
  lyrics?: LyricsResult;
  outputFilePath?: string;
  lrcFilePath?: string;
  error?: string;
}

export interface LibraryItem {
  id: string;
  addedAt: string;
  filePath: string;
  lrcFilePath?: string;
  fileSizeBytes: number;
  formatLabel: string;
  isNativeStream: boolean;
  sourcePlatform: SourcePlatform;
  sourceUrl?: string;
  metadata: TrackMetadata;
  dsp?: DspAnalysisResult;
  lyrics?: LyricsResult;
}

export type YtDlpChannel = 'stable' | 'nightly';

export type UiPresetId =
  | 'pixel'
  | 'brutalism'
  | 'glassmorphism'
  | 'retro-os'
  | 'neumorphism';

export type UiThemeMode = 'dark' | 'light';
export type MinimizeToTrayMode = 'never' | 'when-active' | 'always';

export interface AppSettings {
  downloadDir: string;
  maxConcurrentDownloads: number; // 1..5
  filenameTemplate: string;
  defaultConversionPreset: ConversionPresetId;
  ytDlpChannel: YtDlpChannel;
  autoCheckEngineUpdatesOnStartup: boolean;
  autoCheckYtDlpUpdatesOnStartup: boolean;
  autoCheckAppUpdatesOnStartup: boolean;
  embedLyricsInTags: boolean;
  saveLrcSidecar: boolean;
  runLocalDspOnDownload: boolean;
  writeCamelotToKeyTag: boolean;
  githubOwner: string;
  githubRepo: string;
  spotifyClientId: string;
  spotifyClientSecret: string;
  notifyOnAlbumComplete: boolean;
  minimizeToTrayMode: MinimizeToTrayMode;
  uiPreset: UiPresetId;
  uiThemeMode: UiThemeMode;
}

export interface SingleBinaryInfo {
  name: 'yt-dlp' | 'ffmpeg' | 'ffprobe';
  installed: boolean;
  executablePath: string;
  version?: string;
  channel?: YtDlpChannel;
  latestVersion?: string;
  updateAvailable?: boolean;
  lastCheckedAt?: string;
  sha256Verified?: boolean;
}

export interface BinarySuiteStatus {
  binDir: string;
  ready: boolean;
  busy: boolean;
  currentAction?: string;
  progressPercent?: number;
  ytDlp: SingleBinaryInfo;
  ffmpeg: SingleBinaryInfo;
  ffprobe: SingleBinaryInfo;
  lastError?: string;
}

export interface AppUpdateState {
  currentVersion: string;
  isPackaged: boolean;
  status:
    | 'idle'
    | 'checking'
    | 'available'
    | 'not-available'
    | 'downloading'
    | 'downloaded'
    | 'error'
    | 'dev-mode';
  latestVersion?: string;
  releaseDate?: string;
  releaseNotes?: string;
  downloadPercent?: number;
  bytesPerSecond?: number;
  error?: string;
  lastCheckedAt?: string;
}

export interface RetagRequest {
  libraryItemId?: string;
  filePath: string;
  metadata: TrackMetadata;
  reAnalyzeDsp?: boolean;
  fetchLyrics?: boolean;
  lyricsOverride?: LyricsResult;
  saveLrcSidecar?: boolean;
}

export interface LuengoIpcApi {
  // Search & Resolution
  searchUnified: (query: string, mode?: SearchMode, offset?: number) => Promise<SearchResponse>;
  searchSpotifyArtists: (query: string) => Promise<SpotifyArtist[]>;
  getSpotifyArtistAlbums: (artistId: string, offset?: number) => Promise<SpotifyAlbumPage>;
  getSpotifyAlbumDetail: (albumId: string) => Promise<SpotifyAlbumDetail>;
  getAudioWaveform: (filePath: string, bars?: number) => Promise<number[]>;
  resolveSmartCandidates: (track: UnifiedTrackResult) => Promise<StreamSourceCandidate[]>;
  inspectFormats: (sourceUrl: string) => Promise<InspectedMediaFormats>;
  enrichMetadata: (partial: TrackMetadata) => Promise<TrackMetadata>;
  fetchLyrics: (meta: TrackMetadata) => Promise<LyricsResult>;

  // Downloads
  enqueueDownload: (req: DownloadRequest) => Promise<DownloadTask>;
  getDownloads: () => Promise<DownloadTask[]>;
  cancelDownload: (taskId: string) => Promise<void>;
  retryDownload: (taskId: string) => Promise<void>;
  retryDownloadWithSource: (taskId: string, sourceUrl: string) => Promise<void>;
  removeDownload: (taskId: string) => Promise<void>;
  clearCompletedDownloads: () => Promise<void>;
  getQueueRecoveryStatus: () => Promise<QueueRecoveryStatus>;
  resumePersistedQueue: () => Promise<void>;
  discardPersistedQueue: () => Promise<void>;
  toggleQueuePaused: () => Promise<boolean>;

  // Local DSP & Library
  getLibrary: () => Promise<LibraryItem[]>;
  removeLibraryItem: (id: string, deleteFileFromDisk?: boolean) => Promise<void>;
  analyzeLocalFile: (filePath: string) => Promise<DspAnalysisResult>;
  retagLocalFile: (req: RetagRequest) => Promise<LibraryItem>;
  importLocalAudioFiles: () => Promise<LibraryItem[]>;
  openInFolder: (filePath: string) => Promise<void>;

  // Settings
  getSettings: () => Promise<AppSettings>;
  updateSettings: (patch: Partial<AppSettings>) => Promise<AppSettings>;
  pickDownloadDirectory: () => Promise<string | null>;

  // Managed Engines (yt-dlp + ffmpeg)
  getBinaryStatus: () => Promise<BinarySuiteStatus>;
  checkEngineUpdates: () => Promise<BinarySuiteStatus>;
  installOrUpdateEngines: (force?: boolean) => Promise<BinarySuiteStatus>;
  checkYtDlpUpdate: () => Promise<BinarySuiteStatus>;
  updateYtDlp: () => Promise<BinarySuiteStatus>;

  // App Auto-Updater (electron-updater)
  getAppUpdateState: () => Promise<AppUpdateState>;
  checkForAppUpdates: () => Promise<AppUpdateState>;
  downloadAppUpdate: () => Promise<void>;
  quitAndInstallAppUpdate: () => Promise<void>;

  // External link & window chrome helpers
  openExternalUrl: (url: string) => Promise<void>;
  setTitleBarOverlay: (color: string, symbolColor: string) => Promise<void>;

  // Event Subscriptions
  onDownloadsUpdated: (cb: (tasks: DownloadTask[]) => void) => () => void;
  onBinaryStatusUpdated: (cb: (status: BinarySuiteStatus) => void) => () => void;
  onAppUpdateStateChanged: (cb: (state: AppUpdateState) => void) => () => void;
}
