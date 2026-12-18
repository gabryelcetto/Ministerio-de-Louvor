/**
 * Microfone para medir o som (descobrir tom ouvindo, afinador): SEM cancelamento de eco, supressão
 * de ruído nem ganho automático — esses filtros foram feitos para voz e estragam música.
 * Nada é enviado: o som só passa pelo aparelho.
 */
export const MIC_CONSTRAINTS: MediaStreamConstraints = {
  audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  video: false,
};

export type MicrophoneProblem = 'negado' | 'sem-microfone' | 'indisponivel';

export class MicrophoneError extends Error {
  constructor(readonly problem: MicrophoneProblem) {
    super(problem);
    this.name = 'MicrophoneError';
  }
}

export const MICROPHONE_MESSAGES: Record<MicrophoneProblem, string> = {
  negado:
    'O microfone está bloqueado. Libere o microfone para este site nas permissões do navegador e tente de novo.',
  'sem-microfone': 'Não encontramos um microfone neste aparelho.',
  indisponivel: 'Este navegador não consegue usar o microfone aqui.',
};

/** Pede o microfone. Negação, falta de aparelho e navegador sem suporte viram `MicrophoneError`. */
export async function openMicrophone(): Promise<MediaStream> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    throw new MicrophoneError('indisponivel');
  }
  try {
    return await navigator.mediaDevices.getUserMedia(MIC_CONSTRAINTS);
  } catch (error) {
    const name = error instanceof DOMException ? error.name : '';
    if (
      name === 'NotAllowedError' ||
      name === 'SecurityError' ||
      name === 'PermissionDeniedError'
    ) {
      throw new MicrophoneError('negado');
    }
    if (name === 'NotFoundError' || name === 'OverconstrainedError') {
      throw new MicrophoneError('sem-microfone');
    }
    throw new MicrophoneError('indisponivel');
  }
}

export function stopMicrophone(stream: MediaStream | null): void {
  stream?.getTracks().forEach((track) => track.stop());
}

/**
 * Grava `seconds` do microfone na memória (nunca em arquivo nem na rede) e devolve o blob.
 * `signal` cancela; `onTick` recebe os segundos que faltam.
 */
export async function recordMicrophone(
  seconds: number,
  options: { signal?: AbortSignal; onTick?: (remaining: number) => void } = {},
): Promise<Blob> {
  const { signal, onTick } = options;
  const stream = await openMicrophone();
  try {
    if (typeof MediaRecorder === 'undefined') throw new MicrophoneError('indisponivel');
    const recorder = new MediaRecorder(stream);
    const chunks: Blob[] = [];
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    };
    const done = new Promise<Blob>((resolve, reject) => {
      recorder.onstop = () => resolve(new Blob(chunks, { type: recorder.mimeType }));
      recorder.onerror = () => reject(new MicrophoneError('indisponivel'));
    });
    recorder.start();
    let remaining = seconds;
    onTick?.(remaining);
    const timer = setInterval(() => {
      remaining -= 1;
      onTick?.(Math.max(0, remaining));
      if (remaining <= 0 && recorder.state !== 'inactive') recorder.stop();
    }, 1000);
    const abort = () => {
      if (recorder.state !== 'inactive') recorder.stop();
    };
    signal?.addEventListener('abort', abort, { once: true });
    try {
      const blob = await done;
      if (signal?.aborted) throw new DOMException('Cancelado', 'AbortError');
      return blob;
    } finally {
      clearInterval(timer);
      signal?.removeEventListener('abort', abort);
    }
  } finally {
    stopMicrophone(stream);
  }
}
