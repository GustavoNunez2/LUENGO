# 🎛️ LUENGO MUSIC DOWNLOADER `v1.0.0.0`

**Owner / Autor:** **Gustavo Nuñez**

[![Version](https://img.shields.io/badge/version-v1.0.0.0-06b6d4?style=for-the-badge)](https://github.com/GustavoNunez2/LUENGO/releases)
[![Owner](https://img.shields.io/badge/owner-Gustavo%20Nu%C3%B1ez-ec4899?style=for-the-badge)](https://github.com/GustavoNunez2)
[![Platform](https://img.shields.io/badge/Windows-10%20%2F%2011%20(x64)-8b5cf6?style=for-the-badge)](https://github.com/GustavoNunez2/LUENGO/releases)
[![DSP Engine](https://img.shields.io/badge/DSP-FFT%20BPM%20%2B%20Camelot%20%2B%20EBU%20R128-10b981?style=for-the-badge)](#sec-4)
[![Auto Update](https://img.shields.io/badge/Auto--Update-GitHub%20Releases%20%2B%20Sidecars-f59e0b?style=for-the-badge)](#sec-5)

**Luengo Music Downloader** es una suite de escritorio profesional para Windows creada por **Gustavo Nuñez**, orientada a DJs, productores y coleccionistas musicales: meta-buscador universal multi-catálogo con **Smart Match**, inspección real de streams nativos vs. conversión **FFmpeg**, análisis **DSP local 100% garantizado** (**BPM exacto**, tonalidad estándar y **Rueda Camelot**, sonoridad **LUFS / True Peak EBU R128**), letras sincronizadas **`.LRC`** e incrustación completa de portadas HD con **sistema perpetuo de auto-actualización**.

> [!TIP]
> **¿Querés instalar Luengo Music Downloader en tu PC?** No necesitás instalar Python, FFmpeg ni configurar variables `PATH` en Windows. Ejecutá únicamente el instalador **`Luengo-Music-Downloader-Setup-v1.0.0.0.exe`**, abrí el programa desde el acceso directo del Escritorio y él solo descargará y mantendrá al día sus motores internos.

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

```mermaid
flowchart TD
    UI["Frontend React 18 + TypeScript + TailwindCSS<br/>(SearchView, FormatInspectorModal, DownloadsView, LibraryView, UpdatesAndSettingsView, MiniPlayer)"]
    IPC["Puente IPC Seguro y Tipado (contextBridge)<br/>window.luengoApi (electron/preload.ts)"]
    MAIN["Core Backend — Electron Main Process (Node.js)"]
    PROVIDERS["MetaSearchService & Adaptadores Desacoplados<br/>Deezer • iTunes • MusicBrainz • Spotify / Songlink • LRCLIB"]
    QUEUE["DownloadManager Concurrente (1 a 5 hilos)<br/>Smart Match + Failover Automático Multi-Fuente"]
    DSP["DspAnalyzer + Worker Thread (dspWorker.ts)<br/>STFT Flujo Espectral (BPM) • Cromagrama 4096-FFT (Camelot) • EBU R128 (LUFS)"]
    TAGGER["AudioTagger Multi-Contenedor<br/>node-id3 (MP3) • FFmpeg Stream Copy (FLAC / WAV CDJ / M4A / OPUS / OGG) + .LRC"]
    UPDATER["Centro Perpetuo de Actualización<br/>BinaryManager (SHA-256) + electron-updater (GitHub Releases)"]
    BINS["Motores Sidecar Portables (%APPDATA%/luengo-audio-suite/bin)<br/>yt-dlp.exe (Stable / Nightly) • ffmpeg.exe • ffprobe.exe"]

    UI <--> IPC <--> MAIN
    MAIN --> PROVIDERS
    MAIN --> QUEUE
    MAIN --> DSP
    MAIN --> TAGGER
    MAIN --> UPDATER
    QUEUE --> BINS
    DSP --> BINS
    TAGGER --> BINS
    UPDATER --> BINS
```

#### Estructura del Código Fuente

```text
luengo-audio-suite/
├── electron/
│   ├── main.ts                        # Ventana principal, protocolo luengo-media:// y ciclo de vida
│   ├── preload.ts                     # Puente seguro contextBridge (window.luengoApi)
│   ├── ipc.ts                         # Controladores IPC tipados
│   └── services/
│       ├── binaryManager.ts           # Auto-instalador/actualizador atómico (yt-dlp + FFmpeg) con SHA-256
│       ├── zipExtractor.ts            # Descompresor ZIP64 puro en Node.js sin herramientas externas
│       ├── dspWorker.ts               # Worker Thread FFT: cálculo de BPM (0.1) y Key/Camelot
│       ├── dspAnalyzer.ts             # Orquestador DSP: ffprobe + FFmpeg EBU R128 (LUFS/dBTP) + Worker
│       ├── tagger.ts                  # Escritor ID3v2, Vorbis Comments, átomos MP4, portadas JPEG HD y .LRC
│       ├── downloadManager.ts         # Cola concurrente (1..5) con mutex y failover automático de fuentes
│       ├── appUpdater.ts              # Auto-actualizador del .exe vía GitHub Releases (v1.0.0.0)
│       ├── settingsStore.ts           # Persistencia atómica de configuración JSON
│       ├── libraryStore.ts            # Base de datos local del historial/biblioteca
│       └── providers/                 # Proveedores independientes con tolerancia a fallos
│           ├── deezerProvider.ts      # Deezer Public API (BPM online, Gain, ISRC, Portada XL 1000px)
│           ├── itunesProvider.ts      # iTunes Search/Lookup API (Portada HD 1200px, Género, Track/Disc)
│           ├── musicBrainzProvider.ts # MusicBrainz + Cover Art Archive (ISRC, Sello Discográfico/Label)
│           ├── spotifyProvider.ts     # Cruce público Songlink/Odesli + Spotify Web API Oficial opcional
│           ├── lyricsProvider.ts      # LRCLIB API (Letras sincronizadas .lrc y letras planas)
│           ├── ytdlpProvider.ts       # Multi-extractor (YT/YTM/SoundCloud/Bandcamp) + Inspector yt-dlp -J
│           └── metaSearchService.ts   # Orquestador universal de texto, URLs y Smart Match
├── shared/
│   ├── types.ts                       # Contratos TypeScript compartidos entre Electron y React
│   ├── camelot.ts                     # Rueda Camelot de 24 tonalidades y cálculo de mezcla armónica
│   └── filenameTemplate.ts            # Sanitizador Windows y motor de plantillas de nombres de archivo
├── src/                               # Interfaz gráfica estilo suite DJ oscura
│   ├── App.tsx
│   └── components/                    # SearchView, FormatInspectorModal, DownloadsView, LibraryView, etc.
├── electron-builder.yml               # Configuración del instalador Windows NSIS (v1.0.0.0) y GitHub Releases
└── .github/workflows/release.yml      # Publicación automática de .exe + latest.yml al subir tags Git
```

#### Carpetas Reales que Usa la App en Windows

| Ruta en Windows | Función exacta |
| :--- | :--- |
| `%APPDATA%\luengo-audio-suite\bin\` | Almacena `yt-dlp.exe`, `ffmpeg.exe`, `ffprobe.exe` y `engines-meta.json`. |
| `%APPDATA%\luengo-audio-suite\config\settings.json` | Guarda tus ajustes de carpeta, plantilla, formato, concurrencia y APIs opcionales. |
| `%APPDATA%\luengo-audio-suite\data\library.json` | Historial persistente y biblioteca local analizada con DSP. |
| `%APPDATA%\luengo-audio-suite\staging\` | Carpetas temporales únicas por intento de descarga/conversión (se limpian solas). |
| `%USERPROFILE%\Music\Luengo Audio\` | Carpeta predeterminada donde se guardan tus canciones finales y `.lrc`. |

---

### 1.2 Mapa Completo de Pantallas

1. **Barra Superior y Menú Lateral:**
   - **Pastilla superior derecha (`yt-dlp & FFmpeg listos`):** Indica en tiempo real si los motores sidecar están operativos o actualizándose con porcentaje en vivo.
   - **Tarjeta inferior izquierda:** Muestra el canal activo de `yt-dlp` (`STABLE` o `NIGHTLY`), el motor DSP (`FFT + R128`) y la versión instalada (`v1.0.0.0`).
2. **Explorar & Buscar (`SearchView.tsx`):**
   - Acepta **texto libre** (canción, artista, álbum, remix) o **cualquier URL pegada** (Spotify, Apple Music, Deezer, YouTube, YouTube Music, SoundCloud, Bandcamp, Mixcloud).
   - **Smart Match automático:** Si pegás un link cerrado (ej. Spotify/Apple Music/Deezer) o descargás una ficha de catálogo, extrae la metadata oficial HD (Título, Artista, Álbum, Año, ISRC, BPM, Sello y Portada `1200x1200`) y localiza automáticamente el mejor audio completo en **Bandcamp**, **YouTube Official Audio / Topic** y **SoundCloud**, priorizando duración exacta (`Δ 0s–2s`) y filtrando previews cortos de 30 segundos.
   - **Ordenamiento y paginación:** Ordená por relevancia, álbum, título, artista o año; `Cargar más resultados` solicita páginas adicionales donde el proveedor lo permite.
   - **Discografía de artista:** Buscá y elegí el artista exacto de Spotify, filtrá/ordená su discografía, abrí un álbum para ver el tracklist completo y encolá una canción o el álbum entero con el formato y DSP configurados. El álbum completo se guarda en una subcarpeta `<Álbum> - <Artista>`; las canciones individuales siguen en la carpeta de salida normal.
   - **Pestañas de filtro rápido:** Filtrá resultados al instante por `Todos`, `Spotify`, `Deezer`, `iTunes`, `YouTube`, `Bandcamp`, `SoundCloud` o `MusicBrainz`.
3. **Modal de Formatos, Metadata HD y Letras (`FormatInspectorModal.tsx`):**
   - **Pestaña 1 (Formatos Reales & Calidades):** Permite alternar entre hasta 6 fuentes candidatas de Smart Match, inspecciona en vivo con `yt-dlp -J` todos los **Streams Nativos Originales (`COPIA DIRECTA`)** y ofrece los **8 Presets Master de FFmpeg (`RECODIFICADO VÍA FFMPEG`)**.
   - **Pestaña 2 (Metadata HD, BPM, Key & LUFS):** Permite editar todas las etiquetas antes de descargar (o re-etiquetar un archivo local) y pulsar *Auto-Completar desde Deezer + iTunes + MusicBrainz*.
   - **Pestaña 3 (Letras Sincronizadas `.LRC`):** Obtiene letras sincronizadas `[mm:ss.xx]` y planas desde `LRCLIB`, permite editarlas y elegir si incrustarlas en el audio (`USLT`/`SYLT`) y/o guardar archivo `.lrc`.
4. **Cola de Descargas (`DownloadsView.tsx`):**
   - Ejecuta de **1 a 5 descargas simultáneas** mostrando cada fase (`En Cola` → `Smart Match` → `Descargando` → `FFmpeg Audio` → `DSP BPM/Key/LUFS` → `Tags HD & .LRC` → `Completado`), velocidad `MiB/s`, `ETA` y **failover automático**. La cola se persiste al cerrar y permite recuperar trabajos interrumpidos; los fallos pueden reintentarse desde una de las tres mejores fuentes alternativas sin perder el destino del álbum.
5. **Biblioteca & Historial (`LibraryView.tsx`):**
   - Buscador instantáneo por título, artista, ISRC, BPM o clave **Camelot** (ej. escribir `8A` filtra todas tus pistas en `8A`), reproducción local completa (`luengo-media://`), botón **`Importar & Analizar Audio Local`** y editor **`Re-Tag / DSP`**.
6. **Centro Actualizaciones y Ajustes del Estudio (`UpdatesAndSettingsView.tsx`):**
   - Gestión de actualizaciones independientes para motores (`yt-dlp` Stable/Nightly + `FFmpeg`) y para el instalador `.exe` (`electron-updater`). Incluye verificación y actualización segura de `yt-dlp.exe`, preferencias de notificaciones de álbumes y cierre a la bandeja del sistema.
7. **MiniPlayer Inferior (`MiniPlayer.tsx`):**
   - Reproductor integrado para escuchar previews de 30s, streams completos inspeccionados o tus archivos descargados sin salir de la aplicación. La reproducción local muestra una waveform con seek por clic/arrastre y usa la barra simple como fallback.

---

<a id="sec-2"></a>
## 2. Guía Práctica de Botones, Opciones y Variables de Plantilla de Nombres

### 2.1 Referencia Rápida de Controles Clave

| Pantalla | Control / Botón | Función práctica |
| :--- | :--- | :--- |
| **Explorar & Buscar** | `Catálogo + Multi-Extractor` / `Solo Catálogo Oficial` / `Extractores Directos` | **Catálogo + Multi-Extractor** une fichas oficiales HD con streams directos intercalados. **Solo Catálogo** responde en ~1s con fichas puras. **Extractores Directos** consulta directo YT/SoundCloud/Bandcamp (ideal para sets largos, bootlegs o mashups). |
| **Resultado** | `Preview` (o clic sobre la portada) | Reproduce un adelanto inmediato en el MiniPlayer inferior antes de decidir la descarga. |
| **Resultado** | `Formatos & Metadata` | Abre el inspector `yt-dlp -J`, selector de fuente Smart Match, editor de etiquetas y visor de letras `.lrc`. |
| **Resultado** | Botón verde `[Formato Rápido]` | Descarga en 1 clic usando tu formato predeterminado de Ajustes + análisis DSP + etiquetado completo. |
| **Biblioteca** | `Importar & Analizar Audio Local` | Selecciona archivos `.mp3`, `.flac`, `.wav`, `.m4a`, `.opus`, `.ogg` o `.aac` de tu disco para medirles BPM, Camelot y LUFS. |
| **Biblioteca** | `Re-Tag / DSP` | Re-calcula DSP o edita tags/portada/letras grabándolos directamente sobre el archivo físico en disco. |
| **Ajustes** | `Escribir Notación Camelot en etiqueta TKEY / INITIALKEY` | Activado (recomendado DJ): guarda `8A` en el tag Key para ordenar mezclas armónicas en Rekordbox/Serato. Desactivado: guarda `Am`. |

---

### 2.2 Todas las Variables de la Plantilla de Nombre de Archivo

Configurables en **Ajustes del Estudio → Plantilla Personalizable de Nombre de Archivo** (`shared/filenameTemplate.ts`):

| Variable | Qué inserta | Ejemplo |
| :--- | :--- | :--- |
| `{artist}` | Artista principal | `Daft Punk` |
| `{title}` | Título de la pista / versión | `One More Time` |
| `{album}` | Nombre del álbum o single | `Discovery` |
| `{albumArtist}` | Artista del álbum *(escribiéndola manualmente)* | `Daft Punk` |
| `{bpm}` | BPM con 1 decimal (prioriza DSP local; fallback a catálogo) | `123.0` |
| `{camelot}` | Clave armónica Camelot detectada por DSP local | `10B` |
| `{key}` | Tonalidad musical estándar detectada por DSP local | `D` |
| `{year}` | Año de lanzamiento (4 dígitos) | `2001` |
| `{isrc}` | Código ISRC oficial de la grabación | `GBDUW0000053` |
| `{label}` | Sello discográfico / Publisher | `Virgin Records` |
| `{genre}` | Género musical *(escribiéndola manualmente)* | `Electronic` |
| `{track}` | Número de pista con 2 dígitos | `01` |
| `{ext}` | Extensión real del archivo final | `mp3` / `flac` / `wav` |

- **Sanitización automática para Windows:** Elimina caracteres ilegales (`< > : " / \ | ? *`), borra corchetes vacíos si algún dato opcional no existe y agrega sufijos `(1)`, `(2)` automáticamente para no pisar jamás archivos previos.
- **Ejemplos recomendados:**
  - **DJ Estándar (por defecto):** `{artist} - {title} [{bpm} BPM - {camelot}].{ext}` → `Daft Punk - One More Time [123.0 BPM - 10B].mp3`
  - **Orden Armónico en Pendrive:** `[{camelot} - {bpm}] {artist} - {title}.{ext}` → `[10B - 123.0] Daft Punk - One More Time.wav`
  - **Archivo por Álbum:** `{track} - {artist} - {title} ({year}) [{label}].{ext}` → `01 - Daft Punk - One More Time (2001) [Virgin Records].flac`

---

<a id="sec-3"></a>
## 3. Streams Nativos (Copia Directa) vs. Recodificación FFmpeg y Qué Formato Elegir

### 3.1 Diferencia Técnica

- **🟢 Streams Nativos Originales (`COPIA DIRECTA` — Sin Recodificar):**
  Descarga exactamente el stream de audio original alojado en el servidor (`M4A / AAC`, `OPUS`, `MP3`, `FLAC`). Si viene encapsulado en `.webm` o `.mp4`, hace un *remux* instantáneo con `ffmpeg -vn -c:a copy` hacia `.opus` o `.m4a` sin descomprimir ni recomprimir la señal (**0% pérdida generacional**).
- **🟣 Conversión / Exportación Master (`RECODIFICADO VÍA FFMPEG`):**
  Toma el mejor stream de origen (`bestaudio/best`) y lo exporta con parámetros de estudio: `MP3 320 CBR`, `MP3 256 CBR`, `MP3 V0 VBR`, `FLAC 16-bit (-sample_fmt s16)`, `WAV 16-bit / 44.1 kHz PCM`, `M4A AAC 256`, `OPUS 192` u `OGG Vorbis Q8`.

> [!NOTE]
> **Transparencia sobre calidad Lossless:** Cuando la fuente de origen es lossless (como **Bandcamp**), exportar en **FLAC** o **WAV** entrega calidad sin pérdida real de origen. Cuando la fuente de origen es comprimida con pérdida (ej. **YouTube** en Opus 160 kbps / AAC), convertir a **WAV** o **FLAC** no recupera frecuencias ya descartadas en origen, pero **evita aplicar una segunda compresión lossy** (evita degradar `Opus → MP3`) y asegura compatibilidad directa con hardware DJ físico.

### 3.2 Tabla de Recomendación por Caso de Uso

| Escenario / Equipamiento | Formato Recomendado | Motivo Técnico |
| :--- | :--- | :--- |
| **USB para Pioneer CDJ / XDJ** *(CDJ-2000, NXS2, CDJ-3000, XDJ-XZ/RX y modelos clásicos)* | **`WAV 16-bit / 44.1 kHz PCM`** o **`MP3 320 kbps CBR`** | Compatibilidad universal garantizada en cualquier generación de CDJ. El WAV incluye cabecera `ID3v2.3` embebida para mostrar tags y BPM en Rekordbox/Serato. |
| **Controladora + Laptop** *(Rekordbox, Serato DJ Pro, Traktor, VirtualDJ)* | **`MP3 320 kbps CBR`** o **`FLAC Lossless`** | `MP3 320 CBR` soporta la totalidad de frames ID3 (`TBPM`, `TKEY` Camelot, `APIC`, `SYLT`) con tamaño equilibrado (~9 MB). `FLAC` evita recodificación con pérdida y soporta portada HD + Vorbis Comments. |
| **Fidelidad Pura / Archivo Digital** | **`Mejor Stream Nativo Original`** o **`FLAC`** (en Bandcamp) | Preserva intactos los bits exactos entregados por la plataforma sin tocar el codificador. |
| **Escucha Móvil / Ahorro de Espacio** | **`OPUS 192 kbps`** o **`M4A / AAC 256 kbps`** | Mayor fidelidad psicoacústica por megabyte que MP3, manteniendo portada y letras embebidas. |

---

<a id="sec-4"></a>
## 4. Motor DSP Local (BPM, Key/Camelot y LUFS) e Incrustación de Portadas y Letras

### 4.1 Análisis Musical Local en 4 Etapas (`DspAnalyzer` + `dspWorker.ts`)

1. **Verificación de stream con `ffprobe`:** Obtiene duración real, `sampleRateHz`, `bitrateKbps`, canales y códec verdadero del archivo final.
2. **Cálculo de BPM (`0.1 BPM` de resolución):**
   - Decodifica hasta 90 segundos de la sección central energética de la canción a PCM mono `32-bit float` (`22050 Hz`).
   - En un `Worker Thread` dedicado ejecuta **STFT de 1024 muestras** (ventana Hann, hop 256) midiendo flujo espectral positivo en 3 bandas ponderadas: **bombo/subgraves** (`40–180 Hz`, peso `1.65`), **medios/percusión** (`180–2200 Hz`, peso `1.10`) y **agudos/hi-hats** (`2200–8000 Hz`, peso `0.75`).
   - Evalúa autocorrelación + **peine armónico (1x, 2x, 3x, 4x)** interpolado en grilla continua de `0.1 BPM` (`65.0` a `195.0 BPM`) con prior log-gaussiano centrado en `124 BPM` para evitar errores de octava rítmica.
3. **Detección de Tonalidad (Key) y Rueda Camelot (`shared/camelot.ts`):**
   - Ejecuta **STFT de 4096 muestras** (`~5.38 Hz`/bin) con selección de picos armónicos e interpolación parabólica entre `55 Hz` y `2100 Hz`.
   - Correlaciona el **Cromagrama de 12 notas** contra perfiles tonales híbridos **Krumhansl-Kessler + Sha'ath EDM** (24 tonalidades mayores/menores), obteniendo nota estándar (`Am`, `C#m`, `D`), clave **Camelot** (`8A`, `12A`, `10B`) y las 4 claves compatibles para mezcla armónica.
4. **Sonoridad Broadcast EBU R128:**
   - Ejecuta el filtro `ebur128=peak=true` de FFmpeg calculando **Integrated Loudness (`LUFS`)**, **Loudness Range (`LU`)** y **True Peak (`dBTP`)**.

### 4.2 Escritura de Portadas HD, Tags y Letras (`AudioTagger`)

- **Portadas HD compatibles con CDJs y Windows:** Descarga el arte en máxima resolución (`1000x1000` / `1200x1200`) y lo normaliza siempre a **JPEG RGB Baseline (`yuvj420p`)**, evitando el clásico problema de portadas `.webp` invisibles en software DJ.
- **Mapeo completo por formato:**
  - **MP3 (`node-id3`):** `TIT2`, `TPE1`, `TALB`, `TPE2`, `TYER`/`TDAT`, `TCON`, `TRCK`, `TPOS`, `TPUB` (Label), `TSRC` (ISRC), `WOAS`, `TBPM`, `TKEY` (Camelot o estándar), `COMM` (resumen DJ con Camelot, BPM, LUFS y dBTP), `APIC` (portada), `USLT` (letra plana) y **`SYLT`** (letra sincronizada línea por línea en milisegundos).
  - **FLAC / M4A:** Copia de stream `-c:a copy -c:v copy -disposition:v:0 attached_pic` + etiquetas completas (`bpm`/`tmpo`, `initialkey`, `camelot`, `isrc`, `publisher`, `lyrics`).
  - **WAV:** Escritura de chunk `ID3v2.3` (`-write_id3v2 1`) dentro del contenedor PCM.
  - **OPUS / OGG:** Bloque binario RFC `METADATA_BLOCK_PICTURE` en Base64 + comentarios Vorbis completos.
  - **Sidecar `.LRC`:** Creación opcional del archivo `.lrc` sincronizado junto al archivo de audio.

---

<a id="sec-5"></a>
## 5. Actualización de Motores (`yt-dlp`, `FFmpeg`, `FFprobe`) y Error HTTP 403 de GitHub

### 5.1 Funcionamiento del Gestor Sidecar (`userData/bin`)

- Al iniciar la app por primera vez, si no encuentra `yt-dlp.exe`, `ffmpeg.exe` o `ffprobe.exe` en `%APPDATA%\luengo-audio-suite\bin`, los descarga e instala automáticamente desde los GitHub Releases oficiales.
- Verifica firmas **`SHA2-256SUMS`**, comprueba la cabecera ejecutable Windows PE (`MZ`) y reemplaza los binarios de forma **atómica** mediante archivos temporales `.tmp` y respaldo `.old` para no corromper descargas activas.
- Permite alternar en un clic entre el canal **Stable** (`yt-dlp/yt-dlp`) y el canal **Nightly** (`yt-dlp/yt-dlp-nightly-builds`).

### 5.2 Qué Significa el Error `HTTP 403` de GitHub API y Cómo Mitigarlo

> [!IMPORTANT]
> La API JSON pública de GitHub (`https://api.github.com/...`) tiene un límite de **60 consultas por hora por dirección IP pública** sin autenticar. Si compartís IP pública (CGNAT de tu proveedor de internet, VPN) o pulsás repetidamente *"Buscar actualizaciones"*, GitHub puede responder temporalmente `HTTP 403 (API rate limit exceeded)`.

1. **No bloquea tus descargas:** Si los motores ya figuran como **`ACTIVO`**, podés seguir buscando y descargando música normalmente (la cola usa los binarios locales sin consultar `api.github.com`).
2. **Actualizador dedicado de `yt-dlp.exe`:** En *Centro Actualizaciones*, consultá la versión instalada y la release oficial del canal elegido. La app descarga a un temporal, verifica el ejecutable y el checksum oficial cuando está disponible, y reemplaza el binario solo cuando no hay descargas activas. La verificación silenciosa al iniciar es opcional y viene desactivada.

### 5.3 ¿Qué Debe Hacer un Usuario Final si YouTube o SoundCloud Deja de Funcionar?

1. Abrir **`Centro Actualizaciones`** en la barra lateral izquierda.
2. Cambiar el desplegable a **`Canal yt-dlp: Nightly (Fixes urgentes de APIs)`**.
3. Pulsar **`Buscar actualizaciones de motores y extractores`** → **`Instalar / Actualizar Ahora`**.
4. Una vez actualizado (con insignia `SHA256 Verificado`), regresar a **`Cola de Descargas`** y pulsar **`Reintentar`**.

---

<a id="sec-6"></a>
## 6. Guía Paso a Paso para el Administrador (`GustavoNunez2`) y Versionado `v1.0.0.0`

### 6.1 Esquema de Versionado `v1.0.0.0`

El proyecto ya viene configurado con versionado Windows de 4 segmentos **`v1.0.0.0`** manteniendo compatibilidad estricta con SemVer (`electron-updater`):

- **`package.json`:**
  - `"version": "1.0.0"` (3 dígitos SemVer requeridos por `npm` y por el comparador `semver` de `electron-updater` en `latest.yml`).
  - `"displayVersion": "1.0.0.0"` (versión mostrada en la interfaz de la app).
- **`electron-builder.yml`:**
  - `buildVersion: "1.0.0.0"` (graba `1.0.0.0` en los metadatos internos PE del `.exe` de Windows).
  - `artifactName: "Luengo-Music-Downloader-Setup-v${buildVersion}.${ext}"` (genera el instalador **`Luengo-Music-Downloader-Setup-v1.0.0.0.exe`**).
  - `publish`: preconfigurado de fábrica hacia **`owner: GustavoNunez2`** y **`repo: LUENGO`** (tanto en `electron-builder.yml` como en `settingsStore.ts`).

---

### 6.2 Configurar Spotify Web API Oficial (Opcional)

Sin llaves, la app ya resuelve cualquier URL pegada de `open.spotify.com/track/...` y cruza resultados de texto mediante **Songlink**. Para habilitar además consulta directa en ~180 ms sobre el catálogo oficial de Spotify:

1. Ingresar a `https://developer.spotify.com/dashboard` y crear una app (*Redirect URI:* `http://127.0.0.1:8888/callback`, API: *Web API*).
2. Copiar **`Client ID`** y **`Client Secret`**.
3. Pegarlos dentro de la app en **`Ajustes del Estudio → Spotify Web API Oficial`**.

---

### 6.3 Compilar el Instalador `.exe` Localmente

En una terminal PowerShell ubicada en la raíz del proyecto (`G:\LUENGO`):

```powershell
# 1. Instalar dependencias (solo la primera vez)
npm.cmd install

# 2. Verificar tipado TypeScript y pruebas del motor DSP / Cola / ZIP / Camelot
npm.cmd run typecheck
npm.cmd run test:core

# 3. Generar el instalador NSIS (.exe) para Windows x64
npm.cmd run dist:win
```

El instalador quedará listo para compartir en:  
`release\Luengo-Music-Downloader-Setup-v1.0.0.0.exe`

---

### 6.4 Subir a GitHub desde Visual Studio / VS Code y Publicar Nuevas Versiones Automáticas

1. Creá el repositorio **Público** `luengo-audio-suite` en tu cuenta `https://github.com/GustavoNunez2/LUENGO`.
2. En GitHub, entrá a **`Settings → Actions → General → Workflow permissions`**, elegí **`Read and write permissions`** y guardá.
3. Hacé el commit y push inicial desde Visual Studio / VS Code (o por terminal a la rama `main`).
4. **Cómo lanzar la release `v1.0.0.0` (y futuras actualizaciones como `v1.0.1.0`) para tus amigos:**
   - Para cada nueva versión, actualizá en `package.json` (`"version": "1.0.1"`, `"displayVersion": "1.0.1.0"`) y en `electron-builder.yml` (`buildVersion: "1.0.1.0"`).
   - Creá y subí el tag (admite tags de 4 dígitos `v1.0.0.0` / `v1.0.1.0` o de 3 dígitos `v1.0.1`):
     ```powershell
     git tag v1.0.0.0
     git push origin main --tags
     ```
   - El workflow `.github/workflows/release.yml` compilará automáticamente en GitHub Actions el instalador `Luengo-Music-Downloader-Setup-v1.0.0.0.exe` junto con `latest.yml` y `.blockmap`, publicándolos en **GitHub Releases**.
   - Tus amigos recibirán el aviso en el **Centro de Actualizaciones** con el botón **`Reiniciar e instalar`**.

---

<a id="sec-7"></a>
## 7. Solución de Problemas Frecuentes (Troubleshooting)

| Síntoma / Mensaje | Causa | Solución Rápida |
| :--- | :--- | :--- |
| **Aviso de Windows SmartScreen** (*"Windows protegió su PC"*) al abrir el `.exe` | Instalador independiente sin certificado EV comercial pago. | Hacer clic en **`Más información`** → **`Ejecutar de todas formas`**. |
| **`HTTP 403`** en Centro de Actualizaciones | Límite horario de 60 requests sin token por IP hacia `api.github.com`. | Si los motores dicen **`ACTIVO`**, seguí descargando normal. Esperá ~60 min o ejecutá `& "$env:APPDATA\luengo-audio-suite\bin\yt-dlp.exe" -U`. |
| **Error al descargar de YouTube / SoundCloud** | Cambio reciente en la plataforma de origen o pista restringida por región. | Pasá `yt-dlp` al canal **`Nightly`** en *Centro Actualizaciones* y actualizá, o elegí otra fuente alternativa desde **`Formatos & Metadata`**. |
| **Error de permisos al guardar (`EPERM` / `EACCES`)** | *Acceso controlado a carpetas* de Windows Defender protegiendo `Música`, o archivo abierto en un deck DJ. | Elegí en *Ajustes* una carpeta dedicada (ej. `C:\Luengo Audio\`) o descargá la pista del deck activo antes de usar `Re-Tag`. |
| **Rekordbox / Serato no muestra los nuevos tags tras un `Re-Tag`** | El software DJ muestra su propia caché interna de base de datos. | En Rekordbox/Serato: clic derecho sobre la pista → **`Reload Tags` (Recargar etiquetas)**. |
