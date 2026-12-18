import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { ScreenHeader } from '@/components/layout/screen-header';
import { brand } from '@/config/brand';
import { PRIVACY_CONTROLLER, PRIVACY_VERSION } from '@/lib/privacy';

/** Política de privacidade (LGPD) em linguagem simples. Aberta para todos, até sem login. */
export function PrivacyPage() {
  return (
    <div className="mx-auto max-w-[45rem] p-4">
      <ScreenHeader title="Privacidade" subtitle={`Versão ${PRIVACY_VERSION}`} back="/" />
      <article className="flex flex-col gap-4 text-[0.9375rem] leading-relaxed">
        <Block title="Quem cuida dos seus dados">
          {PRIVACY_CONTROLLER}, que usa o app {brand.shortName} para organizar o ministério de
          louvor. Os dados ficam em servidores de serviços contratados para hospedar o app (banco de
          dados e site), localizados nos Estados Unidos.
        </Block>
        <Block title="Que dados guardamos">
          Nome, apelido, e-mail de acesso, telefone, as funções que você faz (voz, instrumento…), as
          escalas em que você está, a sua resposta de presença (e a observação, se escrever), os
          dias em que você marcou que não pode (e o motivo, se escrever), as músicas e cifras que
          você edita, as gravações de áudio que você envia e quais tutoriais do app você já viu. Se
          você ligar os avisos no celular, guardamos também o código que permite entregá-los no seu
          aparelho. Guardamos também a sua foto de perfil, se você enviar uma (só os integrantes
          ativos veem), e um registro das entradas na conta: data, tipo de navegador e de sistema,
          sem o endereço de internet.
        </Block>
        <Block title="Fale com a gente">
          Guardamos o texto da mensagem que você enviar, quem enviou e a resposta. Se você deixar
          marcado, guardamos também as informações do aparelho (página, versão do app, navegador,
          tema e se havia internet). Quem vê é a administração do ministério. As mensagens ficam
          guardadas até o ministério apagar; para pedir a exclusão, fale com o administrador. O
          botão do WhatsApp, quando aparece, abre uma conversa fora do app.
        </Block>
        <Block title="Busca de músicas">
          Na tela “Nova música”, o nome ou o link que você digita na busca passa pelo nosso servidor
          e vai para serviços de fora, sem o seu nome nem o seu e-mail: o Deezer (para sugerir
          músicas), o LRCLIB (título e artista, para procurar a letra) e, se você colar um link, o
          YouTube, o Spotify ou o Deezer. As capas dos álbuns são carregadas direto do Deezer, que
          por isso recebe o endereço de internet do seu aparelho.
        </Block>
        <Block title="Ouvir a música">
          Na página de uma música com link, o player só é carregado depois que você toca em “Ouvir”.
          Aí o YouTube, o Spotify ou o Deezer recebem dados do seu aparelho, como o endereço de
          internet, e podem usar cookies, conforme as regras de cada um.
        </Block>
        <Block title="Para quê">
          Os dados servem só para organizar o ministério: montar as escalas, avisar você das
          mudanças, cuidar do repertório e dos ensaios. Nada é vendido nem usado para propaganda.
        </Block>
        <Block title="Quem vê">
          Os integrantes ativos veem nomes, funções, escalas e o repertório. O telefone só aparece
          para quem a liderança autorizou. Os dias em que você não pode, só você e quem monta as
          escalas veem. Os administradores veem o histórico de alterações.
        </Block>
        <Block title="Por quanto tempo">
          Gravações de ensaio: 90 dias. Registro de entradas na conta: 90 dias. Cópias de segurança
          (backup): 30 dias. O resto fica enquanto você faz parte do ministério.
        </Block>
        <Block title="Baixar, corrigir ou excluir">
          Em Mais → Configurações você corrige nome, apelido, telefone, foto e e-mail, baixa um
          arquivo com os seus dados (aba “Meus dados”) e exclui a sua conta. A exclusão apaga nome,
          apelido, telefone, foto e avisos e encerra o acesso; o histórico de escalas fica como
          “Conta excluída”. Para qualquer outra coisa, fale com o administrador do ministério.
        </Block>
        <p>
          <Link to="/" className="font-semibold text-brand-text underline underline-offset-2">
            Voltar ao app
          </Link>
        </p>
      </article>
    </div>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-1 rounded-2xl border bg-card p-4">
      <h2 className="text-card-title">{title}</h2>
      <p>{children}</p>
    </section>
  );
}
