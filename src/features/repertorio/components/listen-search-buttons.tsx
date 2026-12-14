import { ExternalLink } from 'lucide-react';
import { spotifySearchUrl, youtubeSearchUrl } from '../song-lookup';

const linkClass =
  'inline-flex min-h-11 items-center gap-1.5 rounded-lg text-sm font-semibold text-brand-text underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/**
 * "Procurar no YouTube" e "Procurar no Spotify": atalhos que abrem a busca do serviço em outra aba.
 * O app não faz requisição nenhuma a esses endereços (só a pessoa, ao tocar). O Spotify não tem
 * busca pública sem login, por isso é só um atalho.
 */
export function ListenSearchButtons({ query, help }: { query: string; help: string }) {
  if (!query.trim()) return null;
  return (
    <div className="flex flex-col">
      <div className="flex flex-wrap gap-x-5">
        <a
          href={youtubeSearchUrl(query)}
          target="_blank"
          rel="noopener noreferrer"
          className={linkClass}
        >
          <ExternalLink aria-hidden="true" className="size-4" />
          Procurar no YouTube
          <span className="sr-only">(abre em nova aba)</span>
        </a>
        <a
          href={spotifySearchUrl(query)}
          target="_blank"
          rel="noopener noreferrer"
          className={linkClass}
        >
          <ExternalLink aria-hidden="true" className="size-4" />
          Procurar no Spotify
          <span className="sr-only">(abre em nova aba)</span>
        </a>
      </div>
      <p className="text-caption text-muted-foreground">{help}</p>
    </div>
  );
}
