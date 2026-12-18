import { ClipboardPaste, ExternalLink } from 'lucide-react';
import { useState, type ClipboardEvent, type RefObject } from 'react';
import { Button } from '@/components/ui/button';
import { convertPastedChords, detectPastedFormat } from '@/lib/chords';
import { NO_CHORDS, PASTE_BY_HAND } from '../chord-paste-texts';
import { cifraClubSearchUrl } from '../song-lookup';

/**
 * Colagem no campo de cifra: "acordes em cima da letra" vira ChordPro na hora, com "Desfazer".
 * Vale para a colagem do próprio campo e para o botão "Colar cifra copiada", que só lê a área de
 * transferência quando a pessoa toca nele.
 */
export function useChordPaste(
  fieldRef: RefObject<HTMLTextAreaElement | null>,
  value: string,
  onChange: (next: string) => void,
) {
  const [done, setDone] = useState<{ original: string; result: string } | null>(null);
  const [message, setMessage] = useState('');

  /** Troca o trecho [start, end] de `current` pelo texto colado. */
  const insert = (raw: string, current: string, start: number, end: number) => {
    const around = (middle: string) => current.slice(0, start) + middle + current.slice(end);
    if (detectPastedFormat(raw) !== 'chords-over-lyrics') {
      setDone(null);
      onChange(around(raw));
      return;
    }
    const result = around(convertPastedChords(raw).chordpro);
    setDone({ original: around(raw), result });
    onChange(result);
  };

  /** `true` = o app converteu e tratou a colagem; senão o navegador cola como sempre. */
  const onPaste = (event: ClipboardEvent<HTMLTextAreaElement>): boolean => {
    setMessage('');
    const raw = event.clipboardData.getData('text/plain');
    if (detectPastedFormat(raw) !== 'chords-over-lyrics') return false;
    event.preventDefault();
    const field = event.currentTarget;
    insert(raw, field.value, field.selectionStart, field.selectionEnd);
    return true;
  };

  const readClipboard = async () => {
    setMessage('');
    let raw: string;
    try {
      raw = await navigator.clipboard.readText(); // sem a API também cai no catch
    } catch {
      fieldRef.current?.focus();
      setMessage(PASTE_BY_HAND);
      return;
    }
    const format = detectPastedFormat(raw);
    const field = fieldRef.current;
    if (format === 'lyrics-only' || format === 'empty' || !field) {
      setMessage(NO_CHORDS);
      return;
    }
    // Trecho selecionado é substituído; sem seleção, entra no fim, sem apagar o que já havia.
    const text = field.value;
    if (field.selectionStart !== field.selectionEnd) {
      insert(raw, text, field.selectionStart, field.selectionEnd);
    } else {
      const kept = text.trim() ? `${text.replace(/\n+$/, '')}\n\n` : '';
      insert(raw, kept, kept.length, kept.length);
    }
  };

  const button = (
    <Button type="button" variant="outline" onClick={() => void readClipboard()}>
      <ClipboardPaste aria-hidden="true" />
      Colar cifra copiada
    </Button>
  );

  // Editou depois de colar: "Desfazer" some, para não jogar fora o que foi mudado.
  const canUndo = done !== null && value === done.result;
  const notice = (
    <div role="status" className="text-sm empty:hidden">
      {canUndo ? (
        <p className="flex flex-wrap items-center gap-x-2 rounded-lg bg-brand-soft px-3 text-brand-text">
          Convertemos a cifra colada.
          <Button
            type="button"
            variant="link"
            className="px-1"
            onClick={() => {
              setDone(null);
              onChange(done.original);
            }}
          >
            Desfazer
          </Button>
        </p>
      ) : (
        message && <p className="font-semibold">{message}</p>
      )}
    </div>
  );

  return { onPaste, button, notice };
}

/** Abre a busca do Cifra Club em outra aba; precisa de um título (2 letras). */
export function CifraClubButton({ title, artist }: { title: string; artist: string }) {
  const label = (
    <>
      <ExternalLink aria-hidden="true" />
      Procurar no Cifra Club
    </>
  );
  if (title.trim().length < 2) {
    return (
      <Button type="button" variant="outline" disabled title="Escreva o título da música">
        {label}
      </Button>
    );
  }
  return (
    <Button asChild variant="outline">
      <a href={cifraClubSearchUrl(title, artist)} target="_blank" rel="noopener noreferrer">
        {label}
        <span className="sr-only">(abre em nova aba)</span>
      </a>
    </Button>
  );
}
