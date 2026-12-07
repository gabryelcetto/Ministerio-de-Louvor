import { ChevronDown } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { ScreenHeader } from '@/components/layout/screen-header';
import { Button } from '@/components/ui/button';
import { TutorialsSection } from '@/features/tour';

const link = 'font-semibold text-brand-text underline underline-offset-2';

/** Perguntas frequentes (texto fixo). Mudou um botão ou um nome de tela? Atualize aqui. */
const QUESTIONS: { question: string; answer: ReactNode }[] = [
  {
    question: 'Como instalar o app no Android e no iPhone?',
    answer: (
      <>
        <p>
          <strong>Android (Chrome):</strong> toque em Mais → Instalar o app. Se o botão não
          aparecer, abra o menu do navegador e toque em “Instalar app” ou “Adicionar à tela
          inicial”.
        </p>
        <p>
          <strong>iPhone (Safari):</strong> toque em Compartilhar → “Adicionar à Tela de Início” →
          Adicionar.
        </p>
        <p>
          <Link to="/instalar" className={link}>
            Ver o passo a passo
          </Link>
        </p>
      </>
    ),
  },
  {
    question: 'Esqueci minha senha. E agora?',
    answer: (
      <p>
        Peça a um administrador do ministério para redefinir a sua senha. Você recebe uma senha
        provisória, que vale 7 dias. Ao entrar com ela, você cria a sua.
      </p>
    ),
  },
  {
    question: 'Como confirmar ou recusar presença?',
    answer: (
      <>
        <p>
          No Início, em Escalas ou na tela do evento, toque em “Confirmo” ou “Não posso”. Ao
          recusar, você pode escrever o motivo e sugerir quem pode ir no seu lugar. Depois que o
          evento começa, a resposta não muda mais.
        </p>
        <p>
          Já sabe os dias em que não pode?{' '}
          <Link to="/indisponibilidades" className={link}>
            Marque suas indisponibilidades
          </Link>
          .
        </p>
      </>
    ),
  },
  {
    question: 'Como mudar o tom de uma música?',
    answer: (
      <p>
        Abra a música no Repertório e use os botões − e + (meio tom) ou escolha o tom na lista. O
        botão “Tom oficial” volta ao tom do ministério. Mudar assim vale só para a sua tela.
      </p>
    ),
  },
  {
    question: 'A gravação parou no iPhone. O que fazer?',
    answer: (
      <p>
        No iPhone, bloquear a tela ou trocar de app interrompe a gravação. O que já foi gravado fica
        salvo e aparece como “Gravação não enviada”, no mesmo lugar, para você enviar. Para gravar
        tudo, deixe a tela ligada e o app aberto.
      </p>
    ),
  },
  {
    question: 'Não consigo ouvir o áudio.',
    answer: (
      <p>
        Confira o volume e, no iPhone, a chave de silencioso. O áudio precisa de internet: ele não
        fica salvo no aparelho. Se ainda assim não tocar, feche e abra o app. Gravações de ensaio
        são apagadas depois de 90 dias.
      </p>
    ),
  },
  {
    question: 'Não recebo avisos.',
    answer: (
      <>
        <p>Dentro do app, os avisos ficam sempre no sino, no alto da tela inicial.</p>
        <p>
          Para receber no celular, abra Configurações e procure “Receber avisos no celular”. Se essa
          opção não aparecer, o ministério ainda não ligou os avisos no celular. No iPhone, eles só
          funcionam com o app instalado (iOS 16.4 ou mais novo). Confira também se as notificações
          estão liberadas nos ajustes do aparelho.
        </p>
      </>
    ),
  },
  {
    question: 'Como pedir uma música nova?',
    answer: (
      <p>
        Você pode cadastrar: Repertório → “Nova música”. Se preferir pedir, envie uma Ideia pelo
        Fale com a gente com o nome da música e de quem canta.
      </p>
    ),
  },
];

export function HelpPage() {
  return (
    <>
      <ScreenHeader title="Ajuda" subtitle="Tutoriais e perguntas frequentes" back="/mais" />
      <section className="mx-auto flex max-w-[45rem] flex-col gap-3">
        <TutorialsSection />
        <h2 className="section-label mt-3 px-1">Perguntas frequentes</h2>
        {QUESTIONS.map(({ question, answer }) => (
          <details key={question} className="group rounded-2xl border bg-card">
            <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 rounded-2xl px-4 py-2 font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
              {question}
              <ChevronDown
                aria-hidden="true"
                className="size-5 shrink-0 text-muted-foreground group-open:rotate-180"
              />
            </summary>
            <div className="flex flex-col gap-2 px-4 pb-4 text-[0.9375rem] leading-relaxed">
              {answer}
            </div>
          </details>
        ))}
        <Button asChild size="lg" className="mt-3 self-center">
          <Link to="/fale-com-a-gente">Não achou? Fale com a gente</Link>
        </Button>
      </section>
    </>
  );
}
