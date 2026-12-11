import { zodResolver } from '@hookform/resolvers/zod';
import { ChevronDown, Music, Wand2 } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { useNavigate } from 'react-router';
import { FormError } from '@/components/common/form-error';
import { LoadingState } from '@/components/common/states';
import { useUnsavedGuard } from '@/components/common/use-unsaved-guard';
import { ScreenHeader } from '@/components/layout/screen-header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useMyPermissions } from '@/features/auth';
import { useSingleFlight } from '@/hooks/use-single-flight';
import { checkNewLink, MAX_SONG_LINKS } from '@/lib/song-links';
import {
  convertPastedChords,
  firstChordKey,
  lyricsFromChordPro,
  withDeclaredKey,
} from '@/lib/chords';
import { useSongCategories } from '../api';
import { chordSheetWarnings } from '../editor-checks';
import { newSongSchema, useCreateSong } from '../song-data';
import { chordSearchUrl } from '../song-lookup';
import { ChordSheet } from './chord-sheet';
import { SearchShortcut } from './search-shortcut';
import { KeyOptions, selectClass } from './song-data-fields';
import { SongLinksField } from './song-links-field';
import { SongLookupBox } from './song-lookup-box';

/** O que o app entendeu do texto colado, em linguagem simples. */
const FORMAT_LABEL = {
  chordpro: 'cifra com os acordes entre colchetes',
  'chords-over-lyrics': 'acordes em cima da letra (como nos sites de cifra)',
  'lyrics-only': 'só a letra, sem acordes',
  empty: '',
} as const;

type FormValues = {
  title: string;
  artist: string;
  category: string;
  originalKey: string;
  notes: string;
};

/**
 * Nova música (songs.manage), numa tela só:
 * busca por nome ou link (opcional: preenche título, artista, link e letra) → Título → Letra →
 * Cifra (conversão automática e prévia) → Tom (sugerido pelo primeiro acorde) → Onde ouvir → "Mais
 * detalhes" (recolhido). Só o título é obrigatório; letra e cifra são independentes.
 */
export function NewSongPage() {
  const permissions = useMyPermissions();
  const canCreate = permissions.data?.includes('songs.manage') ?? false;
  const canSetKey = permissions.data?.includes('songs.set_official_key') ?? false;

  return (
    <>
      <ScreenHeader title="Nova música" back="/repertorio" />
      {permissions.isPending ? (
        <LoadingState />
      ) : !canCreate ? (
        <p role="alert" className="mx-auto max-w-[45rem] rounded-lg border p-4">
          Você não tem permissão para cadastrar músicas.
        </p>
      ) : (
        <NewSongForm canSetKey={canSetKey} />
      )}
    </>
  );
}

function NewSongForm({ canSetKey }: { canSetKey: boolean }) {
  const id = useId();
  const navigate = useNavigate();
  const categories = useSongCategories();
  const create = useCreateSong();
  const once = useSingleFlight({ keepLockedOnSuccess: true });
  const [chords, setChords] = useState('');
  const [lyrics, setLyrics] = useState('');
  // O que acabou de ser colado na cifra (para preencher a letra vazia).
  const justPasted = useRef(false);
  const [officialKey, setOfficialKey] = useState('');
  const [keyTouched, setKeyTouched] = useState(false);

  const [links, setLinks] = useState<string[]>([]);
  const [linkDraft, setLinkDraft] = useState('');
  // Link que a busca pôs na lista (null = nenhum); os que a pessoa adicionou nunca são trocados.
  // `deezer`: veio da sugestão escolhida, e não de um link colado.
  const [autoLink, setAutoLink] = useState<{ url: string; deezer: boolean } | null>(null);

  const {
    register,
    handleSubmit,
    setValue,
    setFocus,
    control,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(newSongSchema),
    defaultValues: {
      title: '',
      artist: '',
      category: '',
      originalKey: '',
      notes: '',
    },
  });
  const fields = useWatch({ control });

  const converted = useMemo(() => convertPastedChords(chords), [chords]);
  // Tom sugerido pelo primeiro acorde; a pessoa pode trocar (aí vale a escolha dela).
  const suggestedKey = useMemo(
    () => (converted.chordpro ? firstChordKey(converted.chordpro) : null),
    [converted.chordpro],
  );
  const chosenKey = keyTouched ? (fields.originalKey ?? '') : (suggestedKey ?? '');
  const chordpro = converted.chordpro
    ? chosenKey
      ? withDeclaredKey(converted.chordpro, chosenKey)
      : converted.chordpro
    : '';
  const warnings = chordpro
    ? chordSheetWarnings(chordpro).filter((w) => !w.startsWith('Sem {key'))
    : [];

  /** Letra vazia ganha a letra da cifra; letra já preenchida nunca é trocada. */
  const fillLyricsFrom = (sheet: string) => {
    const { format, chordpro } = convertPastedChords(sheet);
    // Sem acordes, o texto colado já é a letra.
    const text = format === 'lyrics-only' ? sheet.trim() : lyricsFromChordPro(chordpro);
    if (text) setLyrics((now) => (now.trim() ? now : text));
  };

  /** Troca o link que a busca controla ('' = só tira). Sem lugar na lista, não entra. */
  const putAutoLink = (url: string, deezer = false) => {
    const kept = links.filter((link) => link !== autoLink?.url);
    const added = url !== '' && !kept.includes(url) && kept.length < MAX_SONG_LINKS;
    setLinks(added ? [...kept, url] : kept);
    setAutoLink(added ? { url, deezer } : null);
  };
  const onSearchEdit = (pasted: string | null, emptied: boolean) => {
    if (pasted !== null) {
      const result = checkNewLink(pasted, []);
      putAutoLink('url' in result ? result.url : '');
    }
    // Busca nova desfaz o link da sugestão anterior; esvaziar a caixa tira também o colado.
    else if (autoLink && (emptied || autoLink.deezer)) putAutoLink('');
  };
  const fillFromSearch = (song: { title: string; artist: string; deezerUrl: string }) => {
    setValue('title', song.title, { shouldValidate: Boolean(errors.title) });
    setValue('artist', song.artist);
    // O Deezer só entra em lista vazia (ou no lugar do que a própria busca pôs).
    if (links.every((link) => autoLink?.deezer && link === autoLink.url)) {
      putAutoLink(song.deezerUrl, true);
    }
  };
  const formQuery = [fields.title, fields.artist]
    .map((value) => value?.trim())
    .filter(Boolean)
    .join(' ');

  // Algo digitado/colado? Voltar do navegador ou sair pelo menu pede confirmação. Só o link
  // colado na busca não conta: dá para abrir a música que já existe sem aviso.
  const typed =
    Object.values(fields).some((v) => typeof v === 'string' && v.trim() !== '') ||
    links.some((link) => link !== autoLink?.url) ||
    Boolean(chords.trim() || lyrics.trim() || linkDraft.trim() || officialKey);
  // Salvou: guarda o id e só navega depois (no efeito abaixo), quando o guarda já liberou.
  const [savedId, setSavedId] = useState<string | null>(null);
  const guard = useUnsavedGuard(typed && !savedId);
  useEffect(() => {
    if (savedId) void navigate(`/repertorio/${savedId}`);
  }, [savedId, navigate]);

  const onSubmit = handleSubmit((values) => {
    // Link digitado e não adicionado também vale, se der.
    const pending = checkNewLink(linkDraft, links);
    // Duplo toque em "Salvar": o segundo não grava de novo — nem no instante entre salvar e navegar.
    void once(() =>
      create.mutateAsync({
        ...values,
        originalKey: chosenKey,
        officialKey: canSetKey ? officialKey : '',
        // Texto sem acordes no campo da cifra, com a letra vazia, é a letra.
        lyrics: lyrics.trim() || (converted.format === 'lyrics-only' ? chords.trim() : ''),
        chords: chordpro,
        links: 'url' in pending ? [...links, pending.url] : links,
      }),
    )
      .then((songId) => songId && setSavedId(songId))
      .catch(() => undefined); // o erro aparece pelo create.error
  });

  const textField = (name: 'artist' | 'category' | 'notes', label: string) => (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={`${id}-${name}`}>{label}</Label>
      {name === 'notes' ? (
        <Textarea id={`${id}-${name}`} rows={3} className="text-base" {...register(name)} />
      ) : (
        <Input
          id={`${id}-${name}`}
          className="text-base"
          list={name === 'category' ? `${id}-categorias` : undefined}
          placeholder={name === 'category' ? 'Ex.: Louvor, Adoração, Hino' : undefined}
          {...register(name)}
        />
      )}
    </div>
  );

  return (
    <form noValidate onSubmit={onSubmit} className="mx-auto flex max-w-[45rem] flex-col gap-5">
      <SongLookupBox
        lyrics={lyrics}
        formQuery={formQuery}
        linkNote={autoLink?.deezer ? 'O link do Deezer foi guardado em “Onde ouvir”.' : ''}
        onSearchEdit={onSearchEdit}
        onChoose={fillFromSearch}
        onUseLyrics={setLyrics}
        onManual={(title) => {
          // "Não achei": o link da sugestão era de outra música.
          if (autoLink?.deezer) putAutoLink('');
          if (title) setValue('title', title, { shouldValidate: Boolean(errors.title) });
          setFocus('title');
        }}
      />

      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-title`}>Título</Label>
        <Input
          id={`${id}-title`}
          className="text-base"
          autoComplete="off"
          aria-invalid={Boolean(errors.title)}
          aria-describedby={errors.title ? `${id}-title-erro` : undefined}
          {...register('title')}
        />
        {errors.title && (
          <p id={`${id}-title-erro`} className="text-sm text-destructive">
            {errors.title.message}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor={`${id}-letra`}>Letra</Label>
        <Textarea
          id={`${id}-letra`}
          value={lyrics}
          onChange={(e) => setLyrics(e.target.value)}
          rows={8}
          className="text-base"
        />
        {lyrics.trim() && !chords.trim() && (
          <Button
            type="button"
            variant="outline"
            className="h-11 self-start"
            onClick={() => setChords(lyrics)}
          >
            <Wand2 aria-hidden="true" />
            Usar a letra como base da cifra
          </Button>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor={`${id}-cifra`}>Cifra (acordes)</Label>
        <Textarea
          id={`${id}-cifra`}
          aria-describedby={`${id}-cifra-dica`}
          value={chords}
          onPaste={() => {
            justPasted.current = true;
          }}
          onChange={(e) => {
            setChords(e.target.value);
            if (justPasted.current) fillLyricsFrom(e.target.value);
            justPasted.current = false;
          }}
          onBlur={() => fillLyricsFrom(chords)}
          rows={12}
          spellCheck={false}
          className="font-mono text-sm"
          placeholder={'G          D\nQuão grande és Tu…'}
        />
        <p id={`${id}-cifra-dica`} className="text-caption text-muted-foreground">
          Do jeito que vem do site ou do caderno: acordes em cima da letra. Partes como [Refrão] e
          [Intro] G D são reconhecidas. Se a Letra estiver vazia, ela é preenchida daqui.
        </p>
        {formQuery && (
          <SearchShortcut
            href={chordSearchUrl(formQuery)}
            label="Procurar a cifra na internet"
            help="Copie a cifra e cole no campo “Cifra (acordes)”."
          />
        )}
        {converted.format !== 'empty' && (
          <p className="text-sm" aria-live="polite">
            O app entendeu: <strong>{FORMAT_LABEL[converted.format]}</strong>
          </p>
        )}
        {converted.format === 'lyrics-only' && (
          <p className="text-caption text-muted-foreground">
            Sem acordes, nada é salvo como cifra: o texto só vale como letra.
          </p>
        )}
        {warnings.length > 0 && (
          <ul aria-label="Avisos da cifra" className="list-disc pl-5 text-sm text-destructive">
            {warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        )}
        {chordpro && (
          <section aria-label="Pré-visualização" className="rounded-xl border bg-card p-4">
            <h2 className="section-label mb-2">Como vai ficar</h2>
            <ChordSheet content={chordpro} style={{ fontSize: '17px' }} />
          </section>
        )}
      </div>

      <div className="flex flex-col gap-1.5 sm:max-w-xs">
        <Label htmlFor={`${id}-tom`}>Tom</Label>
        <select
          id={`${id}-tom`}
          value={chosenKey}
          aria-describedby={`${id}-tom-dica`}
          onChange={(e) => {
            setKeyTouched(true);
            setValue('originalKey', e.target.value, { shouldDirty: true });
          }}
          className={selectClass}
        >
          <option value="">Não sei</option>
          <KeyOptions />
        </select>
        <p id={`${id}-tom-dica`} className="text-caption text-muted-foreground">
          {!keyTouched && suggestedKey
            ? `Sugerido pelo primeiro acorde (${suggestedKey}). Pode trocar.`
            : 'O tom em que a cifra foi escrita.'}
        </p>
      </div>

      <section aria-labelledby={`${id}-ouvir`} className="flex flex-col gap-2">
        <h2 id={`${id}-ouvir`} className="font-semibold">
          Onde ouvir
        </h2>
        <p className="text-caption text-muted-foreground">
          Links do YouTube, Spotify, Deezer ou outro (até {MAX_SONG_LINKS}).
        </p>
        <SongLinksField
          links={links.map((url) => ({ key: url, url }))}
          draft={linkDraft}
          onDraft={setLinkDraft}
          onAdd={(url) => {
            setLinks([...links, url]);
            setLinkDraft('');
          }}
          onRemove={(url) => {
            setLinks(links.filter((link) => link !== url));
            if (url === autoLink?.url) setAutoLink(null);
          }}
        />
      </section>

      <details className="group rounded-xl border bg-card">
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between rounded-xl px-4 font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
          Mais detalhes
          <ChevronDown
            aria-hidden="true"
            className="size-5 text-muted-foreground transition-transform group-open:rotate-180"
          />
        </summary>
        <div className="flex flex-col gap-4 border-t p-4">
          {textField('artist', 'Artista / autor')}
          {textField('category', 'Categoria')}
          <datalist id={`${id}-categorias`}>
            {(categories.data ?? []).map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
          {textField('notes', 'Observações')}
          {canSetKey && (
            <div className="flex flex-col gap-1.5 sm:max-w-xs">
              <Label htmlFor={`${id}-oficial`}>Tom oficial do ministério</Label>
              <select
                id={`${id}-oficial`}
                value={officialKey}
                onChange={(e) => setOfficialKey(e.target.value)}
                className={selectClass}
              >
                <option value="">Ainda não definido</option>
                <KeyOptions />
              </select>
            </div>
          )}
        </div>
      </details>

      <FormError error={create.error} fallback="Não foi possível cadastrar a música." />
      {/* Espaço para a barra fixa não cobrir o fim do formulário. */}
      <div aria-hidden="true" className="h-20" />
      <div className="fixed inset-x-0 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-30 border-t bg-card px-4 py-3 md:bottom-0 md:left-60 md:pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <div className="mx-auto max-w-[45rem]">
          <Button
            type="submit"
            size="lg"
            className="w-full"
            disabled={create.isPending || savedId !== null}
          >
            <Music aria-hidden="true" />
            {create.isPending ? 'Salvando…' : 'Salvar música'}
          </Button>
        </div>
      </div>
      {guard}
    </form>
  );
}
