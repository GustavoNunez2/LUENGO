# Luengo Audio Suite — Windows Desktop DJ, DSP & Meta-Search

Suite de escritorio completa para Windows construida con **Electron + Node.js + React + TypeScript + TailwindCSS**, con gestión automática de motores sidecar (`yt-dlp.exe` + `ffmpeg.exe` / `ffprobe.exe`), análisis DSP local de **BPM, Tonalidad Musical (Estándar y Camelot) y Loudness EBU R128 (LUFS / dBTP)**, letras sincronizadas **LRCLIB** y sistema perpetuo de auto-actualización vía **GitHub Releases**.

---

## 1. Arquitectura del Proyecto

```text
g:\LUENGO
├── electron/
│   ├── main.ts                        # Ventana principal, protocolo luengo-media:// y arranque
│   ├── preload.ts                     # contextBridge tipado y seguro
│   ├── ipc.ts                         # Handlers IPC para búsqueda, descargas, DSP y updates
│   └── services/
│       ├── binaryManager.ts           # Auto-instalador/actualizador atómico (yt-dlp Stable/Nightly + FFmpeg) con SHA256
│       ├── zipExtractor.ts            # Extractor ZIP64 puro en Node.js sin dependencias externas
│       ├── dspWorker.ts               # Worker Thread FFT: BPM (flujo espectral + peine) y Key/Camelot (cromagrama)
│       ├── dspAnalyzer.ts             # Orquestador DSP: ffprobe + FFmpeg EBU R128 (LUFS/dBTP) + Worker FFT
│       ├── tagger.ts                  # Escritor ID3v2.4/v2.3 (MP3/WAV), Vorbis/Picture (FLAC/Opus/Ogg), MP4 (M4A) + .LRC
│       ├── downloadManager.ts         # Cola concurrente (1..5), Smart Match, remux nativo o conversión FFmpeg
│       ├── appUpdater.ts              # Integración electron-updater conectada a GitHub Releases
│       ├── settingsStore.ts           # Persistencia atómica de configuración en userData/config
│       ├── libraryStore.ts            # Historial/Biblioteca local en userData/data
│       └── providers/                 # Adaptadores desacoplados con fallback automático
│           ├── deezerProvider.ts      # Deezer Public API (BPM online, Gain, ISRC, Portada XL 1000px, Preview)
│           ├── itunesProvider.ts      # iTunes Search & Lookup API (Portada HD 1200px, Género, Track/Disc)
│           ├── musicBrainzProvider.ts # MusicBrainz + Cover Art Archive (ISRC, Sello Discográfico/Label)
│           ├── lyricsProvider.ts      # LRCLIB API (Letras sincronizadas .lrc y planas)
│           ├── ytdlpProvider.ts       # Multi-extractor (YT/YTM/SoundCloud/Bandcamp) + Inspector `yt-dlp -J`
│           └── metaSearchService.ts   # Meta-buscador unificado + Smart Match para links de Spotify/Apple Music/Deezer
├── shared/
│   ├── types.ts                       # Contratos de dominio e interfaz IPC compartida
│   ├── camelot.ts                     # Rueda Camelot completa (24 tonalidades + mezcla armónica compatible)
│   └── filenameTemplate.ts            # Sanitizador Windows y motor de plantillas `{artist} - {title} [{bpm} BPM - {camelot}]`
├── src/                               # Interfaz React estilo suite DJ oscura
│   ├── App.tsx
│   └── components/
│       ├── SearchView.tsx             # Meta-buscador universal + detección automática de URLs
│       ├── FormatInspectorModal.tsx   # Selector de Streams Nativos vs FFmpeg + Ficha Metadata/DSP + Letras .LRC
│       ├── DownloadsView.tsx          # Cola concurrente en tiempo real
│       ├── LibraryView.tsx            # Biblioteca filtrable por Camelot/BPM + Importación y Re-Tagging local
│       ├── UpdatesAndSettingsView.tsx # Centro Perpetuo de Actualizaciones (App + Motores) y Ajustes
│       └── MiniPlayer.tsx             # Reproductor integrado para previews y archivos locales completos
├── electron-builder.yml               # Configuración del instalador NSIS (.exe) y GitHub Releases
└── .github/workflows/release.yml      # CI/CD automático para compilar y publicar .exe + latest.yml al subir tags
```

---

## 2. Desarrollo y Compilación Local del Instalador `.exe`

1. **Instalar dependencias:**
   ```powershell
   npm install
   ```
2. **Ejecutar en modo desarrollo (Hot-Reload):**
   ```powershell
   npm run dev
   ```
   *(En el primer arranque, la app descargará automáticamente `yt-dlp.exe`, `ffmpeg.exe` y `ffprobe.exe` dentro de `%APPDATA%\luengo-audio-suite\bin` sin que tengas que instalar Python ni tocar el PATH).*
3. **Verificar tipado y pruebas DSP:**
   ```powershell
   npm run typecheck
   npm run test:core
   ```
4. **Compilar tu primer instalador `.exe` (NSIS) localmente:**
   ```powershell
   npm run dist:win
   ```
   El instalador listo para compartir quedará generado en:
   `release\Luengo-Audio-Suite-Setup-1.0.0.exe`
   *(Incluye asistente NSIS con elección de carpeta de instalación, acceso directo en Escritorio y Menú Inicio).*

---

## 3. Cómo Conectar GitHub Releases para Auto-Actualizaciones Perpetuas con Amigos

1. Creá un repositorio en GitHub (por ejemplo `tu-usuario/luengo-audio-suite`).
2. Abrí `electron-builder.yml` y reemplazá `owner: TU_USUARIO_GITHUB` por tu usuario real de GitHub (también podés configurarlo desde la pestaña **Ajustes del Estudio** dentro de la app).
3. Subí el código a GitHub:
   ```powershell
   git init
   git add .
   git commit -m "feat: initial release Luengo Audio Suite v1.0.0"
   git branch -M main
   git remote add origin https://github.com/TU_USUARIO_GITHUB/luengo-audio-suite.git
   git push -u origin main
   ```
4. **Publicar una nueva versión para todos tus amigos:**
   Cada vez que hagas mejoras:
   - Subí el número `"version"` en `package.json` (ej. `"1.0.1"`).
   - Creá y subí el tag:
     ```powershell
     git commit -am "release: v1.0.1"
     git tag v1.0.1
     git push origin main --tags
     ```
   - El workflow `.github/workflows/release.yml` se ejecutará automáticamente en los servidores Windows de GitHub Actions, compilará el nuevo instalador NSIS `.exe` junto con `latest.yml` y `.blockmap`, y los publicará en **GitHub Releases**.
   - Cuando tus amigos abran la app (o toquen **"Buscar actualización de la App"**), `electron-updater` detectará la versión nueva, mostrará las notas de la versión, descargará el parche y ofrecerá el botón **"Reiniciar e instalar"**.
   - Independientemente de las actualizaciones de la App, el módulo de **Motores Multimedia** actualizará `yt-dlp.exe` (canal **Stable** o **Nightly**) y `ffmpeg.exe` directamente desde sus repositorios oficiales cada vez que YouTube/SoundCloud/Bandcamp cambien sus APIs.
