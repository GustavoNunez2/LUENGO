# 🎛️ LUENGO MUSIC DOWNLOADER `v1.0.0.0` — Manual Completo
**Owner / Autor:** **Gustavo Nuñez**

*(Este archivo es una copia sincronizada de `README.md`, preparado para visualizarse directamente en la vista Preview principal del repositorio de GitHub y en el visor Markdown de Visual Studio / VS Code).*

---

## 📖 Índice del Manual Completo

1. [Arquitectura del Sistema y Mapa de Pantallas](#sec-1)
2. [Guía Práctica de Botones, Opciones y Variables de Plantilla de Nombres](#sec-2)
3. [Streams Nativos (Copia Directa) vs. Recodificación FFmpeg y Qué Formato Elegir](#sec-3)
4. [Motor DSP Local (BPM, Key/Camelot y LUFS) e Incrustación de Portadas y Letras](#sec-4)
5. [Actualización de Motores (`yt-dlp`, `FFmpeg`, `FFprobe`) y Error HTTP 403 de GitHub](#sec-5)
6. [Guía Paso a Paso para el Administrador (`GustavoNunez2`) y Versionado `v1.0.0.0`](#sec-6)
7. [Solución de Problemas Frecuentes (Troubleshooting)](#sec-7)

---

<a id="sec-1"></a>
## 1. Arquitectura del Sistema y Mapa de Pantallas

### 1.1 Arquitectura Interna Real

**Luengo Audio Suite** está dividida en tres capas aisladas para garantizar seguridad, máxima velocidad y que la interfaz nunca se congele durante conversiones o análisis matemáticos de audio:

- **Frontend (`src/`):** React 18 + TypeScript + TailwindCSS + Lucide Icons.
- **Puente IPC (`electron/preload.ts`):** `contextBridge` seguro (`window.luengoApi`).
- **Core Backend (`electron/`):**
  - `MetaSearchService` y proveedores desacoplados (`Deezer`, `iTunes`, `MusicBrainz`, `Spotify/Songlink`, `LRCLIB`).
  - `YtDlpProvider` multi-extractor (`YouTube`, `YouTube Music`, `SoundCloud`, `Bandcamp`) + inspector `yt-dlp -J`.
  - `DownloadManager` concurrente (1 a 5 descargas) con mutex anti-colisión y failover automático entre hasta 5 fuentes candidatas.
  - `DspAnalyzer` + `dspWorker.ts` (`worker_threads`): FFT de flujo espectral multibanda (`0.1 BPM`), Cromagrama de 4096 muestras (Key estándar + Rueda Camelot) y medición EBU R128 (`LUFS` / `dBTP`).
  - `AudioTagger`: `node-id3` (MP3) + contenedores FFmpeg (`FLAC`, `WAV CDJ`, `M4A`, `OPUS`, `OGG`), normalizador de portadas JPEG RGB Baseline y letras `.lrc`.
  - `BinaryManager` (`%APPDATA%\luengo-audio-suite\bin`) + `AppUpdaterService` (`electron-updater` vía GitHub Releases `GustavoNunez2/LUENGO`).

#### Carpetas Reales en Windows

| Ruta en Windows | Función exacta |
| :--- | :--- |
| `%APPDATA%\luengo-audio-suite\bin\` | Almacena `yt-dlp.exe`, `ffmpeg.exe`, `ffprobe.exe` y `engines-meta.json`. |
| `%APPDATA%\luengo-audio-suite\config\settings.json` | Guarda ajustes de carpeta, plantilla, formato, concurrencia y APIs opcionales. |
| `%APPDATA%\luengo-audio-suite\data\library.json` | Historial persistente y biblioteca local analizada con DSP. |
| `%APPDATA%\luengo-audio-suite\staging\` | Carpetas temporales únicas por intento de descarga/conversión. |
| `%USERPROFILE%\Music\Luengo Audio\` | Carpeta predeterminada donde se guardan tus canciones finales y `.lrc`. |

### 1.2 Mapa de Pantallas

1. **Explorar & Buscar (`SearchView.tsx`):** Búsqueda por texto o URL pegada, orden por relevancia/álbum/título/artista/año y carga de más resultados en proveedores compatibles. La pestaña **Discografía de artista** permite elegir entre coincidencias de Spotify, filtrar/ordenar álbumes, consultar el tracklist completo y encolar una canción o el álbum entero. El álbum completo se guarda en una subcarpeta `<Álbum> - <Artista>`; la descarga individual conserva la carpeta de salida normal. También incluye **Smart Match** para links de Spotify/Apple Music/Deezer y pestañas de filtro por plataforma (`Todos`, `Spotify`, `Deezer`, `iTunes`, `YouTube`, `Bandcamp`, `SoundCloud`, `MusicBrainz`).
2. **Modal Formatos / Metadata / Letras (`FormatInspectorModal.tsx`):** Selector de fuentes Smart Match, streams nativos (`yt-dlp -J`) vs. 8 presets FFmpeg, editor completo de metadata HD y visor/editor de letras sincronizadas `LRCLIB`.
3. **Cola de Descargas (`DownloadsView.tsx`):** Seguimiento por etapas en tiempo real con failover automático, reintento desde hasta tres fuentes alternativas y recuperación de trabajos pendientes al reiniciar.
4. **Biblioteca & Historial (`LibraryView.tsx`):** Filtro instantáneo por texto/ISRC/BPM/Camelot (`8A`, `10B`), reproducción completa local (`luengo-media://`), importación de archivos del disco y `Re-Tag / DSP`.
5. **Centro Actualizaciones y Ajustes (`UpdatesAndSettingsView.tsx`):** Control de motores sidecar (`Stable`/`Nightly` + SHA-256), actualizador seguro y dedicado de `yt-dlp.exe`, actualizador del `.exe` y preferencias generales.
6. **MiniPlayer (`MiniPlayer.tsx`):** Reproductor inferior persistente con waveform y seek para archivos locales; usa un control de progreso de respaldo mientras genera la forma de onda o si el archivo no está disponible.
7. **Bandeja del sistema:** En Windows permite mostrar Luengo, pausar/reanudar la cola y salir. El cierre puede minimizar a la bandeja siempre o solo cuando hay descargas activas; las notificaciones de álbumes están activadas por defecto.

---

<a id="sec-2"></a>
## 2. Guía Práctica de Botones, Opciones y Variables de Plantilla de Nombres

### Variables Soportadas en Plantilla (`shared/filenameTemplate.ts`)

| Variable | Qué inserta | Ejemplo |
| :--- | :--- | :--- |
| `{artist}` | Artista principal | `Daft Punk` |
| `{title}` | Título de la pista | `One More Time` |
| `{album}` | Álbum o EP | `Discovery` |
| `{albumArtist}` | Artista del álbum | `Daft Punk` |
| `{bpm}` | BPM exacto (1 decimal) | `123.0` |
| `{camelot}` | Clave armónica Camelot | `10B` |
| `{key}` | Tonalidad musical estándar | `D` |
| `{year}` | Año (4 dígitos) | `2001` |
| `{isrc}` | Código ISRC | `GBDUW0000053` |
| `{label}` | Sello discográfico | `Virgin Records` |
| `{genre}` | Género musical | `Electronic` |
| `{track}` | Número de pista (2 dígitos) | `01` |
| `{ext}` | Extensión final | `mp3` / `flac` / `wav` |

---

<a id="sec-3"></a>
## 3. Streams Nativos (Copia Directa) vs. Recodificación FFmpeg y Qué Formato Elegir

- **Streams Nativos (`COPIA DIRECTA`):** Copia 1:1 del stream original (`-c:a copy`) sin recodificar muestras de audio.
- **Conversión FFmpeg:** Recodifica desde el mejor stream disponible hacia `MP3 320/256/V0`, `FLAC 16-bit`, `WAV 16-bit / 44.1 kHz PCM`, `M4A 256`, `OPUS 192` u `OGG Q8`.
- **Recomendación rápida:**
  - **Pioneer CDJ / XDJ por USB:** `WAV 16-bit / 44.1 kHz PCM` o `MP3 320 kbps CBR`.
  - **Rekordbox / Serato / Traktor en Laptop:** `MP3 320 kbps CBR` o `FLAC Lossless`.
  - **Colección sin pérdida generacional:** `Mejor Stream Nativo Original` o `FLAC` (en fuentes lossless como Bandcamp).

---

<a id="sec-4"></a>
## 4. Motor DSP Local (BPM, Key/Camelot y LUFS) e Incrustación de Portadas y Letras

- **DSP Local:** `ffprobe` + FFT de flujo espectral multibanda con peine armónico interpolado a `0.1 BPM` + Cromagrama armónico de 4096 muestras correlacionado contra perfiles Krumhansl-Kessler / Sha'ath (notación estándar + Rueda Camelot en `TKEY`/`INITIALKEY`) + medición EBU R128 (`LUFS` y `dBTP`).
- **Portadas y Letras:** Conversión automática de portadas HD a JPEG RGB Baseline (`yuvj420p`) y escritura de letras `LRCLIB` en `USLT`, `SYLT` (sincronizado en milisegundos) y archivo `.lrc` opcional.

---

<a id="sec-5"></a>
## 5. Actualización de Motores (`yt-dlp`, `FFmpeg`, `FFprobe`) y Error HTTP 403 de GitHub

- Los binarios viven en `%APPDATA%\luengo-audio-suite\bin` con validación `SHA2-256SUMS` y reemplazo atómico.
- **Error `HTTP 403` de GitHub API:** Ocurre cuando se supera el límite gratuito de 60 consultas/hora por IP hacia `api.github.com`. Si los motores ya figuran como `ACTIVO`, las descargas siguen funcionando normalmente. La tarjeta **Actualizador de yt-dlp** permite verificar e instalar la release oficial; la comprobación silenciosa al iniciar es opcional y está desactivada por defecto.
- **Si falla un extractor:** En *Centro Actualizaciones*, cambiar al canal **`Nightly`** y pulsar **`Instalar / Actualizar Ahora`**.

---

<a id="sec-6"></a>
## 6. Guía Paso a Paso para el Administrador (`GustavoNunez2`) y Versionado `v1.0.0.0`

- **Versionado `v1.0.0.0` activo:**
  - `package.json`: `"version": "1.0.0"` (SemVer para `electron-updater`) + `"displayVersion": "1.0.0.0"`.
  - `electron-builder.yml`: `buildVersion: "1.0.0.0"`, instalador `Luengo-Music-Downloader-Setup-v1.0.0.0.exe`, `owner: GustavoNunez2`, `repo: LUENGO`.
  - `settingsStore.ts`: preconfigurado de fábrica con `githubOwner: 'GustavoNunez2'`.
- **Compilar instalador local:**
  ```powershell
  npm.cmd run dist:win
  ```
- **Publicar release automática en GitHub Actions:**
  Activar `Read and write permissions` en *Settings → Actions → General* del repo `GustavoNunez2/LUENGO`, hacer push del código y subir el tag:
  ```powershell
  git tag v1.0.0.0
  git push origin main --tags
  ```

---

<a id="sec-7"></a>
## 7. Solución de Problemas Frecuentes (Troubleshooting)

- **SmartScreen de Windows:** Clic en *Más información* → *Ejecutar de todas formas*.
- **Error `HTTP 403` GitHub:** Esperar reset horario o actualizar directo con `yt-dlp.exe -U`.
- **Fallo de descarga puntual:** Pasar `yt-dlp` a canal `Nightly` o elegir otra fuente desde *Formatos & Metadata*.
- **Permisos de carpeta:** Si Windows Defender protege la carpeta *Música*, elegir una carpeta dedicada como `C:\Luengo Audio\`.
- **Tags tras `Re-Tag` en software DJ:** Clic derecho en Rekordbox/Serato → `Reload Tags`.
