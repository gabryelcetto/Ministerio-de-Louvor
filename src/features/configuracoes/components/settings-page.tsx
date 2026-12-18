import { useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Button } from '@/components/ui/button';
import { ErrorState, LoadingState } from '@/components/common/states';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ScreenHeader } from '@/components/layout/screen-header';
import { ThemeOptions } from '@/components/theme/theme-options';
import { PasswordForm, useMyProfile, useSession } from '@/features/auth';
import { StorageUsageCard } from '@/features/audio';
import {
  AccessCard,
  AvatarCard,
  DeleteAccountCard,
  EmailCard,
  ExportDataCard,
  NotificationPrefsCard,
  RequireMfaCard,
  TransferOwnershipCard,
  TwoFactorCard,
} from '@/features/conta';
import { InstallButton } from '@/features/instalar';
import { ROLE_LABEL, useMyFunctions, useMyPhone } from '@/features/integrantes';
import { WhatsappSettingCard } from '@/features/suporte';
import { MyAccountForm } from './my-account-form';
import { PlanUsageCard } from './plan-usage-card';
import { PushSettings } from './push-settings';
import { useScrollToHash } from '@/hooks/use-scroll-to-hash';
import { useTheme } from '@/hooks/use-theme';
import { cn } from '@/lib/utils';

const TABS = [
  ['perfil', 'Perfil'],
  ['seguranca', 'Segurança'],
  ['avisos', 'Avisos'],
  ['dados', 'Meus dados'],
] as const;
type Tab = (typeof TABS)[number][0];

/**
 * Configurações pessoais em abas (`?aba=`): Perfil (foto, aparência, conta, app e, para a
 * administração, suporte e uso do plano), Segurança, Avisos e Meus dados. Sair fica só em Mais.
 */
export function SettingsPage() {
  useScrollToHash();
  const [params] = useSearchParams();
  const tab: Tab = TABS.find(([key]) => key === params.get('aba'))?.[0] ?? 'perfil';
  const { session } = useSession();
  const profile = useMyProfile();
  const userId = session?.user.id ?? '';
  const isOwner = profile.data?.is_owner === true;

  return (
    <>
      <ScreenHeader title="Configurações" back="/mais" />
      <section className="mx-auto flex max-w-2xl flex-col gap-5">
        <nav aria-label="Seções das configurações" className="flex gap-1 overflow-x-auto border-b">
          {TABS.map(([key, label]) => (
            <Link
              key={key}
              to={key === 'perfil' ? '/configuracoes' : `/configuracoes?aba=${key}`}
              replace
              aria-current={tab === key ? 'page' : undefined}
              className={cn(
                'flex min-h-11 shrink-0 items-center border-b-2 px-3 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                tab === key
                  ? 'border-brand text-brand-text'
                  : 'border-transparent text-muted-foreground',
              )}
            >
              {label}
            </Link>
          ))}
        </nav>
        {tab === 'perfil' && (
          <>
            {profile.data && (
              <AvatarCard
                userId={userId}
                name={profile.data.display_name || profile.data.full_name}
              />
            )}
            <ThemeCard />
            <ProfileCard />
            <Section title="Aplicativo">
              <p className="text-sm text-muted-foreground">
                Instale para abrir pelo ícone na tela inicial, em tela cheia.
              </p>
              <InstallButton variant="outline" className="self-start" />
            </Section>
            <WhatsappSettingCard />
            <StorageUsageCard />
            <PlanUsageCard />
          </>
        )}
        {tab === 'seguranca' && (
          <>
            {session?.user.email && <EmailCard email={session.user.email} />}
            <Section title="Trocar senha">
              <PasswordForm askCurrent submitLabel="Trocar senha" />
            </Section>
            <TwoFactorCard />
            <AccessCard userId={userId} />
            {isOwner && (
              <>
                <RequireMfaCard />
                <TransferOwnershipCard userId={userId} />
              </>
            )}
          </>
        )}
        {tab === 'avisos' && (
          <>
            <PushSettings />
            <NotificationPrefsCard userId={userId} />
          </>
        )}
        {tab === 'dados' && (
          <>
            <ExportDataCard />
            <DeleteAccountCard isOwner={isOwner} />
          </>
        )}
      </section>
    </>
  );
}

function Section({ title, id, children }: { title: string; id?: string; children: ReactNode }) {
  return (
    <Card id={id} className="scroll-mt-20">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">{children}</CardContent>
    </Card>
  );
}

function ProfileCard() {
  const { session } = useSession();
  const profile = useMyProfile();
  const myFunctions = useMyFunctions();
  const functionNames = myFunctions.data?.map((f) => f.name) ?? [];
  const phone = useMyPhone();
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);

  return (
    <Section title="Minha conta" id="minha-conta">
      {profile.isPending ? (
        <LoadingState label="Carregando perfil…" />
      ) : profile.isError ? (
        <ErrorState onRetry={() => void profile.refetch()} />
      ) : editing ? (
        <MyAccountForm
          initial={{
            fullName: profile.data.full_name,
            displayName: profile.data.display_name ?? '',
            phone: phone.data ?? '',
          }}
          onDone={() => {
            setEditing(false);
            setSaved(true);
          }}
        />
      ) : (
        <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-[10rem_1fr]">
          <dt className="text-muted-foreground">Nome</dt>
          <dd className="font-medium">{profile.data.full_name || '—'}</dd>
          {profile.data.display_name && (
            <>
              <dt className="text-muted-foreground">Como aparece</dt>
              <dd className="font-medium">{profile.data.display_name}</dd>
            </>
          )}
          <dt className="text-muted-foreground">Telefone</dt>
          <dd className="font-medium">{phone.data || '—'}</dd>
          {session?.user.email && (
            <>
              <dt className="text-muted-foreground">E-mail</dt>
              <dd className="font-medium break-all">{session.user.email}</dd>
            </>
          )}
          {ROLE_LABEL[profile.data.access_role] && (
            <>
              <dt className="text-muted-foreground">Papel</dt>
              <dd className="font-medium">{ROLE_LABEL[profile.data.access_role]}</dd>
            </>
          )}
          <dt className="text-muted-foreground">Funções</dt>
          <dd>
            {myFunctions.isPending ? (
              <span className="text-muted-foreground">Carregando…</span>
            ) : myFunctions.isError ? (
              <button
                type="button"
                onClick={() => void myFunctions.refetch()}
                className="rounded text-destructive underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Não foi possível carregar. Tentar de novo
              </button>
            ) : functionNames.length === 0 ? (
              <span className="text-muted-foreground">Nenhuma função definida</span>
            ) : (
              <span className="flex flex-wrap gap-1.5">
                {functionNames.map((fn) => (
                  <span
                    key={fn}
                    className="rounded-md bg-secondary px-2 py-0.5 text-[0.8125rem] font-medium text-secondary-foreground"
                  >
                    {fn}
                  </span>
                ))}
              </span>
            )}
          </dd>
        </dl>
      )}
      {!editing && profile.data && (
        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setSaved(false);
              setEditing(true);
            }}
          >
            Editar meus dados
          </Button>
          <p role="status" aria-live="polite" className="text-sm font-medium text-brand-text">
            {saved ? 'Dados salvos.' : ''}
          </p>
        </div>
      )}
      <p className="text-[0.8125rem] text-muted-foreground">
        Funções e perfil de acesso: fale com um administrador.
      </p>
    </Section>
  );
}

function ThemeCard() {
  const { pref, setPref } = useTheme();
  return (
    <Section title="Aparência" id="aparencia">
      <ThemeOptions value={pref} onChange={setPref} name="tema" />
      <p className="text-caption text-muted-foreground">
        "Automático" segue o tema do celular. A escolha vale para este aparelho.
      </p>
    </Section>
  );
}
