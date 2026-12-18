import type { ReactNode } from 'react';
import type { SongDetail } from '../api';
import type { SongLink } from '../song-links';
import { LoopSection } from './loop-section';
import { MetronomeSection } from './metronome-section';
import { TunerSection } from './tuner-section';

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section
      aria-label={title}
      className="flex flex-col gap-3 rounded-[1.25rem] border bg-card p-4"
    >
      <h3 className="section-label">{title}</h3>
      {children}
    </section>
  );
}

/**
 * Ferramentas de ensaio: metrônomo, repetir trecho (A–B) e afinador. Fica fora do pacote inicial:
 * a aba "Ouvir" só carrega este arquivo (e o resto) quando a pessoa abre as ferramentas.
 */
export default function EnsaioPanel({
  song,
  links,
}: {
  song: SongDetail;
  links: readonly SongLink[];
}) {
  return (
    <div className="flex flex-col gap-4">
      <Block title="Metrônomo">
        <MetronomeSection />
      </Block>
      <Block title="Repetir trecho">
        <LoopSection song={song} links={links} />
      </Block>
      <Block title="Afinador">
        <TunerSection />
      </Block>
    </div>
  );
}
