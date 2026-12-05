# Desenvolvimento no celular

## Ambiente externo

O DEV hospedado tem projeto Sites e banco D1 separados. Ele não depende do Mac, de servidor local ou da rede Wi-Fi.

Endereço: https://dois-ingressos-dev.parasergiofelix.chatgpt.site

Projeto DEV: `appgprj_6b1458a1f89c8191ab079f57b5489e0c`. Publicação inicial confirmada em 5 de dezembro de 2026, versão 1, commit Sites `51c198d8f4d19becee12fbe3e4bb136eea3f5376`.

Versão 2 publicada com sucesso em 5 de dezembro de 2026. Commit Sites `e87b29fa8b431b7aea830174c2dbfbf9ee2211c6`, código GitHub `918a99e9d1d136ae733b51285da07f001d96aa46`. Inclui o novo ritual com Sérgio e Alissa. A tabela `ritual_records` foi adicionada pela migração 0002. O banco v1 do DEV foi copiado antes da mudança para um arquivo privado local ignorado pelo Git. O banco original não foi acessado nem migrado.

O acesso fica privado no ChatGPT Sites para o proprietário. O navegador do celular pode pedir a entrada na conta ChatGPT que é dona do projeto. Dentro do app não há cadastro ou senha de teste.

O Worker ativa as APIs de teste apenas quando o ambiente desse Site tem `DOIS_INGRESSOS_HOSTED_DEV=1`. Não configure essa variável no projeto original. Os registros ficam no banco do DEV, não no histórico real. O build usa a nova interface do projeto, com perfis, sessões, resenhas separadas, revelação e comparação anotada. A cobertura editorial inicial contém três críticas de Parasita.

Atualizações exigem build e publicação de uma nova versão nesse projeto DEV. Este ambiente ainda não é um pipeline automático de preview por PR. Nunca publique este checkout no projeto de produção.

## O que este modo oferece

O modo `dev:mobile` serve a nova interface com catálogo público e APIs locais de teste. Não usa credenciais, Supabase ou o banco do site publicado. Uma faixa DEV identifica a interface. A interface nova é a versão em validação.

O histórico atual fica em `.sites-runtime/dev/ritual.sqlite`, ignorado pelo Git. O arquivo v1 `.sites-runtime/dev/state.json` é preservado para migração. Os aparelhos conectados ao mesmo servidor compartilham esse histórico. Os perfis são Sérgio e Alissa. A seleção fica salva por aparelho. O novo fluxo usa a API de registros do ritual.

O adaptador é ativado somente com `DOIS_INGRESSOS_DEV=1`, somente no servidor de desenvolvimento. Ele não entra como API no build de produção. Simula o contrato usado pelo frontend, inclusive revisões/conflitos, mas não substitui testes das APIs reais, da hospedagem ou da autenticação legada.

## Iniciar

Requer Node 22.13 ou superior.

```sh
npm ci
npm run dev:mobile
```

No Mac, abra `http://localhost:4173`. No celular conectado ao mesmo Wi-Fi, use `http://IP_LOCAL_DO_MAC:4173`.

Descubra o IP atual no macOS com `ipconfig getifaddr en0`, ou consulte os detalhes do Wi-Fi. O IP pode mudar. A rede precisa permitir comunicação entre dispositivos. Redes de convidados podem bloquear esse acesso. Se o macOS pedir acesso à rede local para o processo, libere para o teste.

O Mac e o servidor devem permanecer ligados. O endereço local não funciona pelo 4G/5G. O servidor escuta na rede local sem login e serve arquivos de desenvolvimento; use em uma rede confiável e não encaminhe a porta no roteador. Para encerrar, pressione Ctrl+C no terminal do servidor.

Para testar fora da rede ou sem o Mac ligado, use uma implantação Dev separada com banco próprio. Um túnel temporário exige restrição adequada, pois um servidor Vite expõe recursos de desenvolvimento e não deve virar hospedagem pública permanente.

## Reiniciar os dados

Para começar uma base local descartável vazia, pare o servidor e faça uma cópia de segurança de `.sites-runtime/dev/` antes de substituir os arquivos. Limpe os dados do site de teste no navegador se houver alterações pendentes antigas. Não apague dados de produção nem importe o histórico real neste modo.

## Verificar

- A página deve mostrar a faixa DEV e carregar os filmes.
- `/api/ritual?profile=p1` entrega os registros de Sérgio, ocultando o texto de Alissa até a revelação.
- `/api/ritual/record?profile=p1` salva um registro com revisão própria.
- Uma gravação com revisão antiga retorna 409 sem sobrescrever a nova.
- Ao reiniciar o servidor, o estado confirmado deve permanecer.
- Nunca copie arquivos `.dev.vars`, `.env` ou dados de produção para o repositório.
