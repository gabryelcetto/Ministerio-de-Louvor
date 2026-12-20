import { ExternalLink } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { youtubeSearchUrl } from '../song-lookup';

/**
 * "Procurar no YouTube": abre a busca em outra aba. O app não faz requisição nenhuma a esse
 * endereço (só a pessoa, ao tocar).
 */
export function ListenSearchButtons({ query, help }: { query: string; help: string }) {
  if (!query.trim()) return null;
  return (
    <div className="flex flex-col gap-1">
      <Button asChild variant="outline" className="self-start">
        <a href={youtubeSearchUrl(query)} target="_blank" rel="noopener noreferrer">
          <ExternalLink aria-hidden="true" />
          Procurar no YouTube
          <span className="sr-only">(abre em nova aba)</span>
        </a>
      </Button>
      <p className="text-caption text-muted-foreground">{help}</p>
    </div>
  );
}
