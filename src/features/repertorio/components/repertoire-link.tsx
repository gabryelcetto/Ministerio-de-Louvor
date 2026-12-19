import { ExternalLink, Link2, Pencil } from 'lucide-react';
import { useId, useState, type KeyboardEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useMyProfile } from '@/features/auth';
import { friendlyError } from '@/lib/errors';
import {
  useRepertoireLink,
  useSaveRepertoireLink,
  type RepertoireLink as Link,
} from '../repertoire-link';

/**
 * Atalho do ministério: todos abrem; só o admin põe, troca ou tira. Fica dentro do formulário de
 * nova música, por isso não usa <form> (o Enter é tratado aqui).
 */
export function RepertoireLink() {
  const profile = useMyProfile().data;
  const isAdmin = Boolean(profile?.is_owner) || profile?.access_role === 'admin';
  const link = useRepertoireLink().data ?? null;
  const [editing, setEditing] = useState(false);
  if (!link && !isAdmin) return null;

  return (
    <div className="flex min-w-0 flex-col items-start gap-2">
      <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
        {link && (
          <Button
            asChild
            variant="outline"
            className="h-auto min-h-11 max-w-full whitespace-normal"
          >
            <a href={link.url} target="_blank" rel="noopener noreferrer">
              <ExternalLink aria-hidden="true" />
              <span className="min-w-0 break-words">{link.title}</span>
              <span className="sr-only">(abre em nova aba)</span>
            </a>
          </Button>
        )}
        {isAdmin && !editing && (
          <Button type="button" variant="ghost" onClick={() => setEditing(true)}>
            {link ? <Pencil aria-hidden="true" /> : <Link2 aria-hidden="true" />}
            {link ? 'Editar atalho' : 'Adicionar atalho'}
          </Button>
        )}
      </div>
      {isAdmin && editing && <Editor link={link} onClose={() => setEditing(false)} />}
    </div>
  );
}

function Editor({ link, onClose }: { link: Link | null; onClose: () => void }) {
  const id = useId();
  const save = useSaveRepertoireLink();
  const [title, setTitle] = useState(link?.title ?? '');
  const [url, setUrl] = useState(link?.url ?? '');
  const [problem, setProblem] = useState('');

  const submit = () => {
    const value = { title: title.trim(), url: url.trim() };
    if (!value.title) return setProblem('Escreva o título do botão.');
    if (!/^https:\/\/[^\s]+\.[^\s]+$/.test(value.url)) {
      return setProblem('Cole um endereço completo, começando com https://.');
    }
    setProblem('');
    save.mutate(value, { onSuccess: onClose });
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    submit();
  };

  return (
    <fieldset className="flex w-full flex-col gap-2 rounded-xl border bg-card p-3">
      <legend className="sr-only">Link do repertório</legend>
      <label htmlFor={`${id}-titulo`} className="text-sm font-semibold">
        Título do botão
      </label>
      <Input
        id={`${id}-titulo`}
        value={title}
        maxLength={40}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={onKeyDown}
      />
      <label htmlFor={`${id}-url`} className="text-sm font-semibold">
        Endereço (link)
      </label>
      <Input
        id={`${id}-url`}
        type="url"
        inputMode="url"
        value={url}
        maxLength={500}
        placeholder="https://"
        onChange={(e) => setUrl(e.target.value)}
        onKeyDown={onKeyDown}
      />
      <p className="text-caption text-muted-foreground">
        Todos do ministério veem este botão. Não use sites que baixam ou extraem áudio do YouTube,
        Spotify ou Deezer.
      </p>
      {(problem || save.error) && (
        <p role="alert" className="text-sm text-destructive">
          {problem || friendlyError(save.error, 'Não foi possível salvar o atalho.')}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="button" needsNetwork disabled={save.isPending} onClick={submit}>
          Salvar atalho
        </Button>
        <Button type="button" variant="ghost" onClick={onClose}>
          Cancelar
        </Button>
        {link && (
          <Button
            type="button"
            variant="ghost"
            className="text-destructive"
            disabled={save.isPending}
            onClick={() => save.mutate(null, { onSuccess: onClose })}
          >
            Tirar atalho
          </Button>
        )}
      </div>
    </fieldset>
  );
}
