import { zodResolver } from '@hookform/resolvers/zod';
import { ChevronDown, Wand2 } from 'lucide-react';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Link, useNavigate } from 'react-router';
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
import { baseKeyDoubt } from '../tone/base-key';
import { BaseKeyDialog } from './tone-dialogs';
import { readDraft, useDraftSaver } from '../new-song-draft';
import { newSongSchema, useCreateSong } from '../song-data';
import { chordSearchUrl } from '../song-lookup';
import { CHORD_FIELD_PROPS } from '../chord-paste-texts';
import { CifraClubButton, useChordPaste } from './chord-paste';
import { ChordSheet } from './chord-sheet';
import { NewSongActionBar, SheetTabs, Step, type SheetTab } from './new-song-parts';
import { LinkSuggestions } from './link-suggestions';
import { ListenSearchButtons } from './listen-search-buttons';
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

const EMPTY_VALUES: FormValues = {
  title: '',
  artist: '',
  category: '',
  originalKey: '',
  notes: '',
};

/** "save" abre a música salva; "another" limpa o formulário (menos a categoria) para a próxima. */
type Intent = 'save' | 'another';

/**
 * Nova música (songs.manage), em 3 blocos numerados numa tela só:
 * 1 Qual música? (busca por nome ou link, opcional: preenche título, artista, link e letra, e o
 * título) → 2 Letra e cifra (abas; conversão automática, prévia e tom sugerido pelo primeiro
 * acorde) → 3 Onde ouvir; "Mais detalhes" recolhido. Só o título é obrigatório; letra e cifra são
 * independentes. A barra fixa de baixo salva e abre a música, ou salva e deixa tudo pronto para a
 * próxima.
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
  const once = useSingleFlight();
  // Salvou e vai abrir a música: nenhum outro toque grava de novo (vale já no mesmo instante).
  const leaving = useRef(false);
  // O que o iOS apagaria ao recarregar o app na volta de outro site.
  const [draft] = useState(readDraft);
  const [chords, setChords] = useState(draft?.chords ?? '');
  const [lyrics, setLyrics] = useState(draft?.lyrics ?? '');
  const [sheetTab, setSheetTab] = useState<SheetTab>(draft?.sheetTab ?? 'letra');
  // O que acabou de ser colado na cifra (para preencher a letra vazia).
  const justPasted = useRef(false);
  const [officialKey, setOfficialKey] = useState(draft?.officialKey ?? '');
  const [keyTouched, setKeyTouched] = useState(draft?.keyTouched ?? false);

  const [links, setLinks] = useState<string[]>(draft?.links ?? []);
  const [linkDraft, setLinkDraft] = useState(draft?.linkDraft ?? '');
  // Link que a busca pôs na lista (null = nenhum); os que a pessoa adicionou nunca são trocados.
  // `deezer`: veio da sugestão escolhida, e não de um link colado.
  const [autoLink, setAutoLink] = useState<{ url: string; deezer: boolean } | null>(null);
  const [videoQuery, setVideoQuery] = useState('');
  // Música escolhida na busca: a duração melhora a pontuação das sugestões do YouTube.
  const [chosenSong, setChosenSong] = useState<{
    title: string;
    artist: string;
    durationSec: number;
  } | null>(null);

  // "Salvar e adicionar outra": a música salva (aviso com link), a categoria que continua e o
  // recomeço da caixa de busca (nova `key`) com o foco de volta nela.
  const [justSaved, setJustSaved] = useState<{ id: string; title: string } | null>(null);
  const [carriedCategory, setCarriedCategory] = useState('');
  const [searchKey, setSearchKey] = useState(0);
  const searchRef = useRef<HTMLInputElement>(null);

  const {
    register,
    handleSubmit,
    setValue,
    setFocus,
    reset,
    control,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(newSongSchema),
    defaultValues: draft?.values ?? EMPTY_VALUES,
  });
  const fields = useWatch({ control });

  const converted = useMemo(() => convertPastedChords(chords), [chords]);
  // Tom sugerido pelo primeiro acorde; a pessoa pode trocar (aí vale a escolha dela).
  const suggestedKey = useMemo(
    () => (converted.chordpro ? firstChordKey(converted.chordpro) : null),
    [converted.chordpro],
  );
  const chosenKey = keyTouched ? (fields.originalKey ?? '') : (suggestedKey ?? '');
  // Os acordes apontam outro tom que não o escolhido: pergunta ao salvar.
  const doubt = converted.chordpro ? baseKeyDoubt(converted.chordpro, chosenKey || null) : null;
  const [asking, setAsking] = useState<Intent | null>(null);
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

  // Colou (ou tocou em "Colar cifra copiada") e o app converteu: a letra vazia também ganha.
  const chordsRef = useRef<HTMLTextAreaElement>(null);
  const paste = useChordPaste(chordsRef, chords, (sheet) => {
    setChords(sheet);
    fillLyricsFrom(sheet);
  });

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
  const fillFromSearch = (song: {
    title: string;
    artist: string;
    deezerUrl: string;
    durationSec: number;
  }) => {
    setValue('title', song.title, { shouldValidate: Boolean(errors.title) });
    setValue('artist', song.artist);
    setChosenSong({ title: song.title, artist: song.artist, durationSec: song.durationSec });
    // O Deezer só entra em lista vazia (ou no lugar do que a própria busca pôs).
    if (links.every((link) => autoLink?.deezer && link === autoLink.url)) {
      putAutoLink(song.deezerUrl, true);
    }
  };
  const formQuery = [fields.title, fields.artist]
    .map((value) => value?.trim())
    .filter(Boolean)
    .join(' ');
  const onVideoQuery = useCallback((query: string) => setVideoQuery(query), []);

  // Algo digitado/colado? Voltar do navegador ou sair pelo menu pede confirmação. Só o link
  // colado na busca não conta (dá para abrir a música que já existe sem aviso), nem a categoria
  // que ficou de uma música salva (senão abrir a música recém-salva pediria confirmação).
  const typed =
    Object.entries(fields).some(
      ([name, value]) =>
        typeof value === 'string' &&
        value.trim() !== '' &&
        !(name === 'category' && value.trim() === carriedCategory),
    ) ||
    links.some((link) => link !== autoLink?.url) ||
    Boolean(chords.trim() || lyrics.trim() || linkDraft.trim() || officialKey);
  // Salvou: guarda o id e só navega depois (no efeito abaixo), quando o guarda já liberou.
  const [savedId, setSavedId] = useState<string | null>(null);
  const guard = useUnsavedGuard(typed && !savedId);
  useDraftSaver(
    typed && !savedId
      ? {
          values: { ...EMPTY_VALUES, ...fields },
          chords,
          lyrics,
          sheetTab,
          officialKey,
          keyTouched,
          links,
          linkDraft,
        }
      : null,
  );
  useEffect(() => {
    if (savedId) void navigate(`/repertorio/${savedId}`);
  }, [savedId, navigate]);

  // Depois de "Salvar e adicionar outra": rola ao topo e põe o foco na caixa de busca nova.
  useEffect(() => {
    if (searchKey === 0) return;
    window.scrollTo?.({ top: 0, behavior: 'instant' });
    searchRef.current?.focus();
  }, [searchKey]);

  const resetForNext = (category: string) => {
    reset({ ...EMPTY_VALUES, category });
    setCarriedCategory(category.trim());
    setChords('');
    setLyrics('');
    setSheetTab('letra');
    setOfficialKey('');
    setKeyTouched(false);
    setLinks([]);
    setLinkDraft('');
    setAutoLink(null);
    setChosenSong(null);
    setVideoQuery('');
    create.reset();
    setSearchKey((key) => key + 1);
  };

  /** `sheetKey`: resposta da pergunta sobre o tom em que a cifra está escrita. */
  const submit = (intent: Intent, sheetKey?: string) =>
    handleSubmit((values) => {
      if (leaving.current) return;
      if (doubt && !sheetKey) {
        setAsking(intent);
        return;
      }
      // Link digitado e não adicionado também vale, se der.
      const pending = checkNewLink(linkDraft, links);
      // Duplo toque: o segundo não grava de novo (a trava vale já no instante do clique).
      void once(async () => {
        const songId = await create.mutateAsync({
          ...values,
          originalKey: chosenKey,
          officialKey: canSetKey ? officialKey : '',
          // Texto sem acordes no campo da cifra, com a letra vazia, é a letra.
          lyrics: lyrics.trim() || (converted.format === 'lyrics-only' ? chords.trim() : ''),
          chords: sheetKey ? withDeclaredKey(converted.chordpro, sheetKey) : chordpro,
          links: 'url' in pending ? [...links, pending.url] : links,
        });
        // Travado antes de a trava do duplo toque soltar: nada grava de novo até abrir a música.
        if (intent === 'save') leaving.current = true;
        return songId;
      })
        .then((songId) => {
          if (!songId) return;
          if (intent === 'save') {
            setSavedId(songId);
          } else {
            setJustSaved({ id: songId, title: values.title.trim() });
            resetForNext(values.category);
          }
        })
        .catch(() => undefined); // o erro aparece pelo create.error e nada é limpo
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

  const busy = create.isPending;
  const lockedForSave = busy || savedId !== null;

  return (
    <form
      noValidate
      onSubmit={(event) => void submit('save')(event)}
      className="mx-auto flex max-w-[45rem] flex-col gap-6"
    >
      {/* Sempre na tela (vazio até salvar): o leitor de tela anuncia quando o texto aparece. */}
      <p
        role="status"
        aria-live="polite"
        className="rounded-lg bg-brand-soft p-3 text-sm font-semibold text-brand-text empty:hidden"
      >
        {justSaved && (
          <>
            Música salva:{' '}
            <Link
              to={`/repertorio/${justSaved.id}`}
              className="underline underline-offset-2 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              {justSaved.title}
            </Link>
            . Pode cadastrar a próxima.
          </>
        )}
      </p>

      <Step number={1} title="Qual música?" headingId={`${id}-passo-1`}>
        <SongLookupBox
          key={searchKey}
          inputRef={searchRef}
          lyrics={lyrics}
          formQuery={formQuery}
          linkNote={autoLink?.deezer ? 'O link do Deezer foi guardado em “Onde ouvir”.' : ''}
          onSearchEdit={onSearchEdit}
          onChoose={fillFromSearch}
          onUseLyrics={setLyrics}
          onVideoQuery={onVideoQuery}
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
      </Step>

      <Step number={2} title="Letra e cifra" headingId={`${id}-passo-2`}>
        <SheetTabs
          tab={sheetTab}
          onChange={setSheetTab}
          filled={{ letra: lyrics.trim() !== '', cifra: chords.trim() !== '' }}
          panels={{
            letra: (
              <>
                <Label htmlFor={`${id}-letra`} className="sr-only">
                  Letra
                </Label>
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
                    onClick={() => {
                      setChords(lyrics);
                      setSheetTab('cifra');
                    }}
                  >
                    <Wand2 aria-hidden="true" />
                    Usar a letra como base da cifra
                  </Button>
                )}
              </>
            ),
            cifra: (
              <>
                <div className="flex flex-wrap gap-2">
                  <CifraClubButton title={fields.title ?? ''} artist={fields.artist ?? ''} />
                  {paste.button}
                </div>
                {paste.notice}
                <Label htmlFor={`${id}-cifra`} className="sr-only">
                  Cifra (acordes)
                </Label>
                <Textarea
                  id={`${id}-cifra`}
                  ref={chordsRef}
                  aria-describedby={`${id}-cifra-dica`}
                  value={chords}
                  onPaste={(e) => {
                    // Não convertido (ChordPro ou letra): a colagem segue normal.
                    if (!paste.onPaste(e)) justPasted.current = true;
                  }}
                  onChange={(e) => {
                    setChords(e.target.value);
                    if (justPasted.current) fillLyricsFrom(e.target.value);
                    justPasted.current = false;
                  }}
                  onBlur={() => fillLyricsFrom(chords)}
                  rows={12}
                  {...CHORD_FIELD_PROPS}
                  className="font-mono text-base md:text-sm"
                  placeholder={'G          D\nQuão grande és Tu…'}
                />
                <p id={`${id}-cifra-dica`} className="text-caption text-muted-foreground">
                  Do jeito que vem do site ou do caderno: acordes em cima da letra. Partes como
                  [Refrão] e [Intro] G D são reconhecidas. Se a Letra estiver vazia, ela é
                  preenchida daqui.
                </p>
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
                  <ul
                    aria-label="Avisos da cifra"
                    className="list-disc pl-5 text-sm text-destructive"
                  >
                    {warnings.map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                  </ul>
                )}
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
                {chordpro && (
                  <section aria-label="Pré-visualização" className="rounded-xl border bg-card p-4">
                    <h3 className="section-label mb-2">Como vai ficar</h3>
                    <ChordSheet content={chordpro} style={{ fontSize: '17px' }} />
                  </section>
                )}
              </>
            ),
          }}
        />
        {formQuery && (
          <SearchShortcut
            href={chordSearchUrl(formQuery)}
            label="Procurar a cifra na internet"
            help="Copie a cifra e cole no campo “Cifra (acordes)”."
          />
        )}
      </Step>

      <Step number={3} title="Onde ouvir" headingId={`${id}-passo-3`}>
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
        <LinkSuggestions
          title={fields.title ?? ''}
          artist={fields.artist ?? ''}
          // Só vale enquanto título e artista continuam os da música escolhida.
          durationSec={
            chosenSong && chosenSong.title === fields.title && chosenSong.artist === fields.artist
              ? chosenSong.durationSec || undefined
              : undefined
          }
          links={links}
          onAdd={(url) => setLinks([...links, url])}
        />
        <ListenSearchButtons
          query={videoQuery}
          help="Copie o link do vídeo ou da música e cole no campo de link, aqui em “Onde ouvir”."
        />
      </Step>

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
      {asking && doubt && (
        <BaseKeyDialog
          guess={doubt}
          original={chosenKey}
          onCancel={() => setAsking(null)}
          onPick={(key) => {
            setAsking(null);
            void submit(asking, key)();
          }}
        />
      )}
      {/* Espaço para a barra fixa não cobrir o fim do formulário. */}
      <div aria-hidden="true" className="h-24" />
      <NewSongActionBar
        busy={busy}
        disabled={lockedForSave}
        onSaveAndAddAnother={() => void submit('another')()}
      />
      {guard}
    </form>
  );
}
