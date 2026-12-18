import { zodResolver } from '@hookform/resolvers/zod';
import { useId, useState, type FormEvent } from 'react';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { FlameLogo } from '@/components/brand/flame-logo';
import { brand } from '@/config/brand';
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { signIn } from '../api';
import { useSession } from '../session-context';
import { useSystemThemeWhileMounted } from '@/hooks/use-theme';
import { friendlyError } from '@/lib/errors';
import { shake } from '@/lib/motion';
import { formatDuration, MESSAGES } from '@/lib/messages';
import { EdgeFunctionError } from '@/services/edge-function';
import { useLoginWait } from '../hooks/use-login-wait';

const schema = z.object({
  email: z.string().trim().min(1, 'Informe o e-mail.').email('E-mail inválido.'),
  password: z.string().min(1, 'Informe a senha.'),
});
type FormValues = z.infer<typeof schema>;

export function LoginPage() {
  // Antes de entrar ainda não se sabe de quem é o aparelho: o login segue o tema do sistema.
  useSystemThemeWhileMounted();
  const { session, loading } = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  const [formError, setFormError] = useState<string | null>(null);
  const from = (location.state as { from?: string } | null)?.from ?? '/';

  const {
    register,
    handleSubmit,
    setFocus,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema) });
  // Espera imposta pelo servidor (nada é guardado no aparelho). `notice` só muda no começo e no
  // fim dela, para o leitor de tela não narrar a contagem.
  const [notice, setNotice] = useState<string | null>(null);
  const wait = useLoginWait(() => {
    setNotice(MESSAGES.loginWaitOver);
    setFocus('password');
  });
  const locked = wait.seconds > 0;

  if (!loading && session) return <Navigate to={from} replace />;

  const submit = async ({ email, password }: FormValues, form: HTMLFormElement) => {
    if (locked) return;
    setFormError(null);
    setNotice(null);
    try {
      await signIn(email, password);
      void navigate(from, { replace: true });
    } catch (error) {
      const message = friendlyError(error, 'Não foi possível entrar. Tente novamente.');
      if (error instanceof EdgeFunctionError && error.retryAfterSeconds) {
        setNotice(message);
        wait.start(error.retryAfterSeconds);
      } else {
        setFormError(message);
      }
      shake(form);
    }
  };
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    const form = event.currentTarget;
    void handleSubmit(
      (values) => submit(values, form),
      () => shake(form),
    )(event);
  };

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center p-4">
      <Card>
        <CardHeader className="items-center text-center">
          <FlameLogo tile className="size-14" />
          <h1 className="text-screen-title">{brand.shortName}</h1>
          <CardDescription>Entre com o e-mail e a senha recebidos da liderança.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="email">E-mail</Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                inputMode="email"
                aria-invalid={Boolean(errors.email)}
                aria-describedby={errors.email ? 'email-error' : undefined}
                {...register('email')}
              />
              {errors.email && (
                <p id="email-error" className="text-sm text-destructive">
                  {errors.email.message}
                </p>
              )}
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="password">Senha</Label>
              <Input
                id="password"
                type="password"
                autoComplete="current-password"
                aria-invalid={Boolean(errors.password)}
                aria-describedby={errors.password ? 'password-error' : undefined}
                {...register('password')}
              />
              {errors.password && (
                <p id="password-error" className="text-sm text-destructive">
                  {errors.password.message}
                </p>
              )}
            </div>
            {formError && (
              <p
                role="alert"
                className="entra rounded-md bg-destructive/10 p-3 text-sm text-destructive"
              >
                {formError}
              </p>
            )}
            {/* Sempre montado: o leitor de tela só anuncia mudanças numa região que já existe. */}
            <p role="status" className={notice ? 'rounded-md bg-muted p-3 text-sm' : 'sr-only'}>
              {notice}
            </p>
            <Button type="submit" size="lg" disabled={isSubmitting || locked}>
              {locked ? (
                <>
                  {/* A contagem é só visual; o nome do botão não muda. */}
                  <span aria-hidden="true">Aguarde {formatDuration(wait.seconds)}</span>
                  <span className="sr-only">Entrar</span>
                </>
              ) : isSubmitting ? (
                'Entrando…'
              ) : (
                'Entrar'
              )}
            </Button>
          </form>
          <ForgotPassword />
        </CardContent>
      </Card>
    </main>
  );
}

/** "Esqueci minha senha": sem e-mail (não há SMTP), quem redefine é um administrador. */
function ForgotPassword() {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="mt-4 flex flex-col items-center gap-2 text-center">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((v) => !v)}
        className="min-h-11 rounded-lg px-3 text-sm font-semibold text-brand-text underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        Esqueci minha senha
      </button>
      {open && (
        <p id={id} className="text-sm text-muted-foreground">
          Peça a um administrador do ministério para redefinir a sua senha. Ele gera uma senha
          provisória (vale 7 dias) e manda para você; no primeiro acesso, você cria a sua.
        </p>
      )}
      <Link
        to="/privacidade"
        className="min-h-11 rounded-lg px-3 py-2 text-sm text-muted-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        Privacidade
      </Link>
    </div>
  );
}
