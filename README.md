# Dois Ingressos

Catálogo público de 174 filmes, histórico online e um único login/senha compartilhado pelo casal. Não usa confirmação de e-mail, Google ou integração com Netflix.

## Primeiro acesso

No navegador do proprietário que já estava conectado, abrir **Conta e acesso**, escolher o login e definir a senha. Isso vincula a nova autenticação ao espaço existente sem alterar seus filmes, sorteios ou sessões. Depois, basta usar esse mesmo login nos dois celulares. Não há cadastro aberto ao público. A primeira configuração depende da identidade do proprietário já reconhecida pelo Sites, para que visitantes não possam assumir o espaço.

O acesso cotidiano usa usuário e senha, sem ChatGPT. A biblioteca Better Auth cuida do hash de senha, das sessões em cookie HttpOnly e da limitação de tentativas. A ponte de identidade anterior só existe para definir o primeiro login; depois disso, ela não dá acesso ao histórico. O identificador interno de e-mail exigido pela biblioteca é fictício e não recebe mensagens; o produto não pede e-mail.

## Histórico

Os dados continuam no D1 do Sites. Sessões, comentários e sorteios são salvos automaticamente e sincronizados a cada 15 segundos ou ao voltar para a página. O navegador só mantém preferências e alterações aguardando confirmação do servidor. Conflitos usam comparação de versão e preservam registros não relacionados. A migração de autenticação não substitui nem limpa o histórico.

O histórico da antiga versão local é aproveitado quando o proprietário entra no mesmo navegador. Exportação/restauração permanecem opcionais. Os dois dispositivos podem manter sessões independentes do mesmo login. Em **Conta e acesso → Trocar a senha do casal**, a senha atual é exigida e os outros aparelhos precisam entrar novamente.

## Estrutura

- `ui.html`, `public/`: interface.
- `app/server/password-auth.ts`: Better Auth, vínculo do login único com o espaço existente e ponte da primeira configuração.
- `app/api/auth/[...path]`: somente entrada, saída e troca de senha; cadastro público é bloqueado.
- `app/api/login/setup`: definição inicial, exclusiva do proprietário já conectado.
- `app/api/account`, `catalog` e `state`: conta, catálogo D1 e histórico compartilhado.
- `db/schema.ts`, `drizzle/`: esquema e migrações; migrações aplicadas são imutáveis.
- `public/cloud.js`: sincronização, conflitos e fila de recuperação.

As antigas rotas de convite respondem 410. As tabelas e os registros anteriores são preservados.

## Configuração

Segredos no Sites: `BETTER_AUTH_SECRET` e `OWNER_EMAIL`. Endereço público em `AUTH_BASE_URL`. Nunca colocar senhas ou segredos no frontend, no manifesto ou no Git. `.dev.vars` é ignorado e usa somente valores de teste no ambiente local.

Requer Node >=22.13.0. `npm run dev -- --hostname 127.0.0.1 --port 4173` inicia a prévia. Gerar migrações com `npm run db:generate`; a publicação no Sites aplica as migrações hospedadas. Banco local e banco publicado são separados.

## Verificação

- `node --test tests/state.test.mjs`: validação e preservação de sessões em conflitos.
- `npx tsc --noEmit`: tipos.
- `python3 tests/password-check.py`: executar em uma base local descartável com autenticação ainda não configurada. Testa definição pelo proprietário, bloqueio de cadastro público, cookie HttpOnly, acesso em outro navegador, histórico preservado, fim do acesso pelo login anterior e limite de tentativas.
- `python3 tests/password-change-check.py`: usa a conta fictícia do teste anterior para validar troca de senha, encerramento de outras sessões e preservação do histórico.

Os testes criam somente credenciais fictícias no banco local e nunca configuram a senha real do usuário.

## Origem desta cópia

Código recuperado da versão publicada 18 do ChatGPT Sites, commit `f0dee1b83f5edc80470620f46487f2c6b42541a7`. Este repositório começa com um histórico novo. A identificação do projeto hospedado foi substituída por um exemplo. O endereço de autenticação padrão aponta para localhost. Configure `AUTH_BASE_URL` para sua instalação.

O catálogo JSON contém metadados públicos de filmes. As migrações SQL e os snapshots do Drizzle descrevem a estrutura do banco. Registros de usuários, sessões e histórico do casal não fazem parte desta cópia. Os endereços e senhas nos testes são exemplos fictícios para uma base local descartável.

Para vincular outra instalação ao Sites, copie `.openai/hosting.example.json` para `.openai/hosting.json` e preencha o ID do seu próprio projeto. Configure os segredos no ambiente de execução. A primeira configuração de acesso depende da identidade fornecida pelo Sites. Executar fora dessa plataforma exige adaptar essa ponte de identidade e os bindings D1.

Instale as dependências com `npm ci`. Use `npm run build` para gerar o Worker. Este repositório não inclui automação de deploy. Preserve os avisos de licença das fontes e dependências. Dados e imagens de filmes continuam sujeitos às condições dos respectivos fornecedores.
