# Dois Ingressos

Um app para Sérgio e Alissa escolherem um filme, assistirem, escreverem suas próprias resenhas e conversarem com outras leituras críticas.

## Testar

DEV externo: https://dois-ingressos-dev.parasergiofelix.chatgpt.site

O acesso ao DEV é privado pelo ChatGPT Sites. Dentro do app, a pessoa seleciona um dos dois perfis. Não há cadastro, e-mail, senha ou convite no novo fluxo. O seletor declara autoria, não é uma barreira de acesso.

O site original e seu banco permanecem separados. Esta entrega deve ser publicada apenas no DEV, com `DOIS_INGRESSOS_HOSTED_DEV=1`. As rotas legadas ainda existem no código para apoiar migração e rollback. Elas não participam do fluxo novo, e serão removidas depois da migração de produção.

## O ciclo

1. Escolher no catálogo ou sortear com filtros.
2. Aceitar o filme e registrar quando assistiram.
3. Cada perfil escreve um rascunho, com nota opcional de 0 a 5.
4. Concluir a resenha é uma ação separada do salvamento.
5. Revelar as opiniões quando quiserem, inclusive antes de ambas estarem prontas.
6. Ler críticas identificadas e registrar concordância, divergência ou o que acrescentaram.
7. Revisitar a sessão exata em Nosso arquivo. Reassistir cria outra sessão.

## Persistência

A tabela `ritual_records` guarda perfis, sessões, resenhas, sorteios e fontes adicionadas. Cada registro tem revisão própria. A resenha tem identificador único por sessão e perfil. A API rejeita revisões antigas e o frontend mantém a versão local até resolução do conflito. Repetir a última operação confirmada não incrementa a revisão.

A API não entrega o texto ou a nota do outro perfil antes da revelação. Como o casal pode trocar de perfil, isso evita revelação acidental, sem prometer isolamento de segurança entre os dois.

O histórico v1 do banco DEV é preservado. Anotações compartilhadas antigas viram anotações conjuntas, sem autor inventado. Sorteios e a escolha pendente também são mantidos. A migração usa IDs determinísticos e marcador para evitar duplicatas. Nenhuma migração de produção foi feita.

## Crítica e disponibilidade

A seleção editorial inicial contém três críticas de Parasita, verificadas em 5 de dezembro de 2026, com autor, veículo, data, idioma e link. Os textos curtos são sínteses identificadas, não cópias das resenhas. Os demais filmes indicam ausência de seleção e aceitam fontes adicionadas pelo casal. Não há geração automática de resenhas nem promessa de cobertura global de todos os filmes.

TMDB é recepção do público e só aparece depois da revelação. Não é convertido em uma média com notas de críticos. Streaming vem do catálogo público, com data da consulta e modalidade. A disponibilidade não é consultada em tempo real.

## Desenvolvimento

Requer Node 22.13 ou superior.

```sh
npm ci
npm run dev:mobile
npm test
npx tsc --noEmit
```

O servidor local usa SQLite em `.sites-runtime/dev/ritual.sqlite`, ignorado pelo Git, e aplica as mesmas migrações. O DEV hospedado usa seu próprio D1. Instruções de acesso e publicação em [DEVELOPMENT.md](DEVELOPMENT.md). Etapas e pendências em [PLAN.md](PLAN.md).

O build do Sites requer `.openai/hosting.json` com o ID do ambiente correto. O checkout público contém somente um exemplo. Segredos e dados pessoais nunca devem ser incluídos no Git.

## Origem e créditos

Código original recuperado da versão 18 do ChatGPT Sites, commit `f0dee1b83f5edc80470620f46487f2c6b42541a7`. O GitHub começou com histórico novo. As migrações SQL descrevem estrutura, sem registros de usuários.

Metadados e imagens de filmes: TMDB. Disponibilidade: JustWatch via TMDB. Preserve as condições de uso dos fornecedores e os avisos das fontes tipográficas em `public/assets/OFL.txt`.
