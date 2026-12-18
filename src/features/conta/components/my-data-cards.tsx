import { useMutation } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { DELETE_CONFIRMATION } from '../../../../supabase/functions/_shared/account';
import { deleteMyAccount, downloadMyData } from '../api';
import { Field, hint, Panel, Problem } from './parts';

export function ExportDataCard() {
  const download = useMutation({ mutationFn: downloadMyData });
  return (
    <Panel title="Baixar meus dados">
      <p className={hint}>
        Um arquivo com o que o app guarda sobre você. <Link to="/privacidade">Privacidade</Link>
      </p>
      <Button
        type="button"
        variant="outline"
        className="self-start"
        needsNetwork
        disabled={download.isPending}
        onClick={() => download.mutate()}
      >
        {download.isPending ? 'Preparando…' : 'Baixar meus dados'}
      </Button>
      <Problem error={download.error} />
    </Panel>
  );
}

export function DeleteAccountCard({ isOwner }: { isOwner: boolean }) {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const remove = useMutation({ mutationFn: () => deleteMyAccount(password, confirm) });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    remove.mutate();
  };
  return (
    <Panel title="Excluir minha conta">
      <p className={hint}>
        Apaga seu nome, apelido, telefone, foto e avisos, e encerra o acesso. O histórico de escalas
        fica como “Conta excluída”. Não dá para desfazer.
      </p>
      {isOwner ? (
        <p className="text-sm">Para excluir, transfira antes a posse do ministério.</p>
      ) : open ? (
        <form onSubmit={submit} aria-label="Excluir minha conta" className="flex flex-col gap-3">
          <Field
            label="Sua senha"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <Field
            label={`Digite ${DELETE_CONFIRMATION} para confirmar`}
            required
            autoComplete="off"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
          />
          <Problem error={remove.error} />
          <div className="flex gap-2">
            <Button
              type="submit"
              variant="destructive"
              disabled={remove.isPending || confirm !== DELETE_CONFIRMATION}
            >
              Excluir para sempre
            </Button>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
          </div>
        </form>
      ) : (
        <Button type="button" variant="ghost" className="self-start" onClick={() => setOpen(true)}>
          Excluir minha conta
        </Button>
      )}
    </Panel>
  );
}
