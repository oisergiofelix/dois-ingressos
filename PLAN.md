# Plano de evolução do Dois Ingressos

Atualizado em 5 de dezembro de 2026.

## Primeira entrega publicada no DEV

O primeiro ciclo funcional foi publicado na versão 2 para validação no DEV. Perfis Sérgio e Alissa, nova navegação, resenhas individuais, revelação, conflitos por registro e comparação anotada. A seleção editorial inicial cobre Parasita com três fontes verificadas. As caixas abaixo indicam implementação no DEV, não aprovação do casal nem migração de produção.


## Objetivo

Um app para duas pessoas escolherem um filme, assistirem, escreverem resenhas independentes e compararem suas leituras com críticas assinadas. A experiência não terá cadastro, senha, e-mail, criação de sala ou convites. Cada pessoa terá um perfil com autoria visível.

O site publicado continua separado do desenvolvimento. Aprovar o diagnóstico não significa que o redesenho já foi implementado. Este plano define a sequência e os critérios para executar e revisar cada entrega.

## Etapa 0. Ambiente de desenvolvimento

- [x] Recuperar código original e criar repositório com histórico limpo.
- [x] Instalar dependências para desenvolvimento com Node 22.
- [x] Criar modo de teste explícito, separado dos dados de produção.
- [ ] Confirmar acesso pelo celular e o primeiro salvamento de teste.
- [x] Publicar endereço persistente para teste sem o Mac ligado ou fora do Wi-Fi.

DEV externo publicado em projeto Sites e banco próprios, com proteção de acesso da plataforma. Endereço e identificação da versão em DEVELOPMENT.md.

Entregável: interface atual acessível no celular, com faixa DEV, catálogo e histórico de teste persistente. O adaptador local simula as APIs usadas pela interface e não acessa D1 nem Supabase. Não representa validação das APIs de produção. Instruções em DEVELOPMENT.md.

## Etapa 1. Contrato do produto e protótipo do fluxo

- [x] Definir os nomes dos dois perfis e o comportamento em celular compartilhado e em dois aparelhos.
- [ ] Definir a privacidade de leitura/escrita sem login. Seletor de pessoa define autoria declarada; não controla acesso à URL.
- [ ] Definir nota opcional e escala, spoilers, entrega, edição posterior e revelação antecipada.
- [x] Desenhar os estados: sem escolha, filme escolhido, assistido, resenhas pendentes, prontas, reveladas e comparação.
- [x] Prototipar Sessão, Filmes e Nosso arquivo em mobile e desktop.
- [ ] Revisar o protótipo no celular antes de polir componentes.

Aceite: cada estado tem uma próxima ação clara. As duas pessoas podem usar o mesmo aparelho sem trocar autoria acidentalmente. Pular ou adiar a escrita não bloqueia a sessão. O catálogo continua acessível.

## Etapa 2. Dados confiáveis e migração

- [ ] Fazer backup privado antes de qualquer migração de dados reais e verificar a restauração em ambiente isolado.
- [x] Separar filmes, sessões, perfis e resenhas. Unicidade da resenha por sessão e pessoa.
- [x] Preservar anotações antigas como registros conjuntos, sem atribuir autor automaticamente.
- [x] Implementar revisão por registro, operações idempotentes e conflitos explícitos.
- [x] Manter fila local de alterações e sinalizar erro, offline e recuperação sem falso sucesso.
- [x] Separar desfazer, editar data, registrar sessão e reassistir.
- [ ] Unificar o contrato de filtros, incluindo clima e múltiplos serviços.
- [ ] Retirar a exigência de exatamente 174 filmes e versionar atualizações do catálogo por conteúdo. A nova interface já aceita catálogos de tamanho variável; atualização automática de fornecedores continua pendente.
- [ ] Testar migração, duas edições concorrentes, nova tentativa, recarga e reassistida.

Aceite: uma pessoa nunca sobrescreve a resenha da outra. Reassistir preserva a sessão anterior. Recarga não perde alterações já confirmadas. Migração preserva contagens e conteúdo. Rollback documentado.

## Etapa 3. Uso exclusivo do casal

- [x] Implementar dois perfis fixos e lembrar a seleção por aparelho.
- [x] Exibir autor atual no cabeçalho e no editor, com troca em um toque.
- [ ] Implementar a decisão de acesso da etapa 1 no servidor/hospedagem.
- [ ] Remover onboarding de e-mail, sala, convite e fluxos legados de autenticação. A interface nova já remove essas etapas; limpeza definitiva dos módulos legados aguarda migração de produção.
- [ ] Remover dependências e variáveis obsoletas após confirmar que não participam da migração.
- [ ] Atualizar README e arquitetura para refletirem o funcionamento real.

Aceite: abrir o produto não exige cadastro ou senha. Trocar perfil não transfere rascunhos. Não existe segredo embutido no frontend para simular proteção.

## Etapa 4. Escolha e continuidade da sessão

- [x] Fazer a home representar a sessão atual e as pendências de cada pessoa.
- [x] Preservar escolha manual, busca e sorteio.
- [x] Atualizar o número de candidatos conforme os filtros e explicar resultados vazios.
- [x] Excluir recusados da rodada e permitir reiniciar a seleção.
- [x] Encurtar a animação, permitir pular e respeitar redução de movimento.
- [x] Persistir escolha e sorteio pendente para retomada após recarga.
- [x] Mostrar disponibilidade por país, modalidade e data de verificação.
- [x] Diferenciar dado ausente de filme indisponível. Não apresentar data antiga como consulta atual.
- [ ] Rever os climas por curadoria ou rotular claramente a heurística.

Aceite: escolher, recusar, aceitar e voltar funciona após recarregar. Um recusado não reaparece na mesma rodada. Assistir conduz diretamente à escrita.

## Etapa 5. Duas resenhas e revelação

- [x] Criar editor confortável com texto livre, nota opcional e prompts dispensáveis.
- [x] Separar autosave e entrega da resenha.
- [x] Exibir status real de salvamento e retomar rascunhos.
- [x] Ocultar por padrão opinião do parceiro e indicadores externos antes da conclusão.
- [x] Permitir revelar antes, pular e escrever depois com escolha explícita.
- [x] Apresentar ambas as opiniões com igual importância.
- [x] Abrir a sessão histórica exata e preservar mudanças de opinião em reassistidas.
- [x] Definir como edições posteriores aparecem e como impactam a comparação.

Aceite: duas pessoas concluem o fluxo em aparelhos separados e no mesmo aparelho. Autosave não revela texto. A revelação não depende de animação. Testar rascunho, entrega e edição com conexão instável.

## Etapa 6. Comparação crítica com fontes

- [ ] Montar amostra inicial de filmes de épocas, países e níveis de cobertura diferentes.
- [ ] Selecionar três a cinco críticas por filme, quando houver cobertura, com autoria, veículo, data, idioma e URL.
- [ ] Incluir perspectivas distintas e crítica brasileira/do país de origem quando pertinente.
- [ ] Verificar termos, atribuição e acesso de cada fornecedor antes de integrar.
- [ ] Separar crítica profissional, opinião de público e indicadores agregados, mantendo as escalas originais.
- [x] Organizar comparação por argumentos com referências. Não calcular uma média universal ou julgar quem acertou.
- [ ] Se houver síntese por IA, usar apenas fontes acessíveis, identificar a síntese e não inventar citações.
- [x] Controlar spoilers e mostrar estado sem cobertura ou fonte indisponível.
- [ ] Expandir além da amostra só depois de validar utilidade e custo editorial.

Aceite: cada afirmação atribuída pode ser conferida na fonte. Falta de cobertura não bloqueia a sessão. Tomatometer não vira nota de 0 a 10. O app não promete consenso global sem base representativa.

## Etapa 7. Forma, função e microinterações

- [x] Consolidar tokens de cor, tipografia, espaçamento, controles e estados.
- [x] Preservar identidade cinematográfica e tornar resenhas/conteúdo pessoal protagonistas.
- [ ] Revisar todos os textos e remover metáforas repetitivas e promessas genéricas.
- [ ] Aumentar legibilidade mobile e área de escrita; conferir contraste sobre pôsteres.
- [x] Implementar feedback de autoria, filtro, escolha, salvamento, entrega e revelação.
- [ ] Preservar contexto ao voltar para o catálogo e o arquivo.
- [ ] Validar foco, teclado, leitor de tela, zoom de 200%, reflow de 320 CSS px e teclado virtual.
- [ ] Garantir equivalência funcional com redução de movimento e sem som.

Aceite: hierarquia e leitura funcionam no celular real. Controles principais confortáveis, sem ações escondidas por hover. Animações comunicam mudança de estado e não impõem espera. Estados vazios e erros têm saída clara.

## Etapa 8. Teste do casal e publicação

- [ ] Realizar duas ou três sessões completas no ambiente de teste.
- [ ] Registrar atritos: escolha, recusas, resenhas concluídas, retomada e comparação útil.
- [ ] Corrigir o que atrapalhar o ritual, sem adicionar streaks, feed social ou gamificação desnecessária.
- [ ] Executar testes de dados e integração, build e verificação visual dos fluxos finais.
- [ ] Revisar diff, migração, configuração e ausência de segredos/dados privados no Git.
- [x] Publicar uma versão de validação separada e conferir em largura de celular no navegador. Falta a validação do casal nos aparelhos reais.
- [ ] Aplicar migração e publicar em produção com backup e rollback preparados.
- [ ] Confirmar leitura, escrita e sincronização em dois aparelhos.

Aceite: uso real concluído sem perda de dados, fontes verificáveis e rollback viável. Desenvolvimento não deve receber dados reais por padrão.

## Organização das entregas

Cada etapa vira uma entrega pequena, revisável no Dev, com critérios de aceite e testes proporcionais ao risco. O protótipo visual acompanha a definição do fluxo; o polimento final depende do ritual funcionar. Alterações devem chegar por branches e PRs para tornar o resultado revisável. Não é necessário trocar o stack inteiro.

Decisões ainda abertas não impedem ambiente, protótipo e correções de contrato: nomes, privacidade, escala de nota, preferências de crítica e inclusão de novos filmes. As escolhas que afetam dados precisam ser fechadas antes da migração real.
