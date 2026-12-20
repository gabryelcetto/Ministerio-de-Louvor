/** API pública da feature audio (outras features importam só daqui). */
export { ReferenceAudios } from './components/reference-audios';
export { RehearsalRecordings } from './components/rehearsal-recordings';
export { StorageUsageCard } from './components/storage-usage-card';
export { SongAudioBar } from './components/song-audio-bar';
export { SongAudioProvider } from './components/song-audio-provider';
export { AudioToneStatus } from './components/audio-tone-status';
export { AudioDiagnostics } from './components/audio-diagnostics';
export { useSongAudio } from './song-audio';
export { SpeedControl } from './components/speed-control';
export { removeAudioFiles } from './api';
export { useAudioEngine } from './use-audio-engine';
export { mediaTitle, type MediaItem } from './api';
export { analyzeInBackground, KEY_FAILURE_MESSAGES } from './use-key-analysis';
export { UploadProgress } from './components/audio-recorder';
export { StorageNotice } from './components/storage-notice';
export { readAudioDuration, setMediaKey, uploadAudio } from './api';
