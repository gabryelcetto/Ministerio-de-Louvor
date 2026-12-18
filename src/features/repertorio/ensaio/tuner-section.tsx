import { Mic, MicOff } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  MICROPHONE_MESSAGES,
  MicrophoneError,
  openMicrophone,
  stopMicrophone,
} from '@/lib/audio/microphone';
import {
  clampA4,
  DEFAULT_A4,
  detectPitch,
  IN_TUNE_CENTS,
  noteFromHz,
  tunerHint,
  type NoteReading,
} from '@/lib/audio/yin';
import { cn } from '@/lib/utils';

/** De quanto em quanto tempo o afinador lê o microfone (ms). */
const READ_EVERY_MS = 60;
const FFT_SIZE = 4096;

type AudioContextCtor = typeof AudioContext;
const audioContextCtor = (): AudioContextCtor | null =>
  window.AudioContext ??
  (window as unknown as { webkitAudioContext?: AudioContextCtor }).webkitAudioContext ??
  null;

/**
 * Afinador: o microfone abre só depois do toque, sem eco/ruído/ganho automáticos, e o som passa
 * por um analisador no próprio aparelho (YIN) — nada é gravado, guardado nem enviado, e o som não
 * volta para o alto-falante. Fechar a tela ou tocar em "Desligar" fecha o microfone.
 */
export function TunerSection() {
  const [on, setOn] = useState(false);
  const [reading, setReading] = useState<NoteReading | null>(null);
  const [a4, setA4State] = useState(DEFAULT_A4);
  const [problem, setProblem] = useState<string | null>(null);
  const a4Ref = useRef(DEFAULT_A4);
  const session = useRef<{ stream: MediaStream; ctx: AudioContext; timer: number } | null>(null);

  const stop = () => {
    const current = session.current;
    session.current = null;
    if (current) {
      window.clearInterval(current.timer);
      stopMicrophone(current.stream);
      void current.ctx.close();
    }
    setOn(false);
    setReading(null);
  };
  const stopRef = useRef(stop);
  useEffect(() => {
    stopRef.current = stop;
  });
  useEffect(() => () => stopRef.current(), []);

  const start = async () => {
    const Ctor = audioContextCtor();
    if (!Ctor) {
      setProblem('Este navegador não consegue analisar o som.');
      return;
    }
    try {
      const stream = await openMicrophone();
      const ctx = new Ctor();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = FFT_SIZE;
      // Só analisa: NÃO liga ao destino, então não há retorno de som no alto-falante.
      ctx.createMediaStreamSource(stream).connect(analyser);
      const samples = new Float32Array(analyser.fftSize);
      const timer = window.setInterval(() => {
        analyser.getFloatTimeDomainData(samples);
        const pitch = detectPitch(samples, ctx.sampleRate);
        setReading(pitch ? noteFromHz(pitch.hz, a4Ref.current) : null);
      }, READ_EVERY_MS);
      session.current = { stream, ctx, timer };
      setProblem(null);
      setOn(true);
    } catch (error) {
      setProblem(
        error instanceof MicrophoneError
          ? MICROPHONE_MESSAGES[error.problem]
          : 'Não foi possível abrir o microfone.',
      );
    }
  };

  const setA4 = (value: number) => {
    const next = clampA4(value);
    a4Ref.current = next;
    setA4State(next);
  };

  const cents = reading?.cents ?? 0;
  const inTune = reading !== null && Math.abs(cents) <= IN_TUNE_CENTS;

  return (
    <div className="flex flex-col gap-4">
      <p className="text-[0.8125rem] text-muted-foreground">
        O microfone só fica aberto enquanto o afinador está ligado. O som é analisado no seu
        aparelho: nada é gravado nem enviado.
      </p>

      <div
        role="status"
        aria-live="polite"
        className="flex flex-col items-center gap-3 rounded-[1rem] border bg-raised p-4"
      >
        <p className="text-5xl font-bold tabular-nums" aria-label="Nota ouvida">
          {reading ? (
            <>
              {reading.note}
              <span className="text-xl text-muted-foreground">{reading.octave}</span>
            </>
          ) : (
            <span className="text-muted-foreground">{on ? '…' : '—'}</span>
          )}
        </p>
        <div className="relative h-3 w-full max-w-xs overflow-hidden rounded-full bg-muted">
          <span
            aria-hidden="true"
            className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-foreground/40"
          />
          {reading && (
            <span
              aria-hidden="true"
              className="absolute inset-0 transition-transform duration-150 ease-out"
              style={{ transform: `translateX(${cents}%)` }}
            >
              <span
                className={cn(
                  'absolute inset-y-0 left-1/2 w-1.5 -translate-x-1/2 rounded-full',
                  inTune ? 'bg-foreground' : 'bg-chord',
                )}
              />
            </span>
          )}
        </div>
        <p className="text-sm font-semibold">
          {reading
            ? `${tunerHint(cents)} (${cents > 0 ? '+' : ''}${cents} cents)`
            : on
              ? 'Toque uma nota…'
              : 'Desligado'}
        </p>
      </div>

      <label className="flex items-center gap-3 text-sm">
        <span className="font-semibold">Lá de referência</span>
        <input
          type="number"
          inputMode="numeric"
          min={415}
          max={466}
          value={a4}
          aria-label="Lá de referência em Hz"
          onChange={(e) => setA4(Number(e.target.value))}
          className="h-11 w-24 rounded-lg border bg-card text-center tabular-nums"
        />
        <span className="text-muted-foreground">Hz</span>
        {a4 !== DEFAULT_A4 && (
          <Button type="button" variant="ghost" size="sm" onClick={() => setA4(DEFAULT_A4)}>
            440
          </Button>
        )}
      </label>

      {on ? (
        <Button type="button" variant="outline" size="lg" onClick={stop}>
          <MicOff aria-hidden="true" />
          Desligar afinador
        </Button>
      ) : (
        <Button type="button" variant="outline" size="lg" onClick={() => void start()}>
          <Mic aria-hidden="true" />
          Ligar afinador
        </Button>
      )}
      {problem && (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      )}
    </div>
  );
}
