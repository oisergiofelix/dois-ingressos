# Dois Ingressos — direção visual e experiência

O cinema particular do casal: pôsteres reais, decisões rápidas e lembranças das sessões. O catálogo continua alfabético; o destaque editorial não é um ranking. A coleção tem 174 filmes, sem categorias editoriais adicionadas à lista.

## Referências pesquisadas

- [Netflix: experiência mobile](https://about.netflix.com/en/news/introducing-exciting-new-ways-to-find-and-enjoy-your-next-favorite-on-mobile): navegação breve, descoberta visual e ação direta sobre o filme. Adaptado ao tamanho da coleção; sem feed de vídeo automático.
- [Letterboxd: funcionamento de listas e estados](https://letterboxd.com/faq/): pôsteres como entrada principal e distinção entre lista e assistidos. Sem reproduzir logotipo, interface ou marca.
- [Pesquisa sobre homogeneização no design gerado](https://arxiv.org/abs/2603.13036): referência para tomar decisões explícitas de composição, linguagem e interação. Nenhum estilo, fonte ou raio de borda isolado identifica autoria por IA.
- [W3C: animações de interação](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions): redução de movimento do sistema e opção própria; sorteio continua funcional sem animação.
- [W3C: tamanho dos alvos](https://www.w3.org/TR/WCAG21/): controles principais de 44px ou mais e extensão da área de toque nos botões de pôster.

## Linguagem escolhida

- Fundo preto de cinema, branco de ingresso e vermelho de bilheteria.
- Barlow Condensed local nos títulos; Helvetica Neue / Helvetica / Arial na leitura. Licença OFL junto aos arquivos.
- Recortes retos; divisão por linhas; ausência de painéis arredondados repetidos, decoração translúcida e gradientes ornamentais. Gradientes sobre imagens têm função de legibilidade.
- Pôsteres 2:3 preservados, grades de 2/3 colunas no celular e 5/6/7 no desktop, conforme espaço.
- Navegação inferior de três destinos no celular, navegação superior no desktop.
- A palavra, o estado e o ícone identificam assistidos; a cor não é a única informação.

## Movimento

- Respostas de foco, pressão e estado em aproximadamente 180–250 ms.
- Revelação do sorteio em 4,9 s, com desaceleração e textos curtos. Pode ser pulada.
- Resultado sorteado primeiro, usando crypto.getRandomValues e rejeição de valores fora da faixa uniforme; a animação apenas revela.
- Som opcional, desligado inicialmente; nenhuma reprodução automática de trailers.
- Respeito a prefers-reduced-motion e opção de reduzir movimentos no próprio site.

## Regras da versão online

- Apenas filmes não assistidos participam, a menos que “Vale repeteco” esteja ativo.
- Gênero, duração e serviço delimitam a seleção; as modalidades ficam claras na ficha.
- Aceitar um sorteio escolhe a próxima sessão, sem marcar assistido.
- Recorrer guarda a recusa e faz outro sorteio; o filme recusado continua elegível.
- Continuação não recebe bloqueio automático nesta versão; todos os filmes elegíveis têm a mesma chance.
- Assistidos têm data e comentário opcional, com opção de desfazer.
- O histórico fica no D1 do Sites, com salvamento automático e sincronização entre os dois celulares. O catálogo é público; o histórico exige o login e a senha do casal.
- O catálogo enriquecido é persistido no D1. O banco SQLite original é preservado como fonte de trabalho e não recebe as interações do site.

## Verificação

Teste em navegador de verdade: carregamento dos 174 filmes; busca por homônimos; filtro combinado (Romance + até 100 minutos = 22 filmes); estado vazio; bloqueio de sorteio com zero candidatos; seleção animada e aceitação; não marcação implícita de assistido; registro de data/comentário e persistência após recarga; desfazer; ficha sem oferta regional; proporções de imagens; ausência de rolagem horizontal em 390 e 1440 pixels. Sem declaração de certificação WCAG ou auditoria completa de acessibilidade.

## Verificação da versão online

Compilação Vinext e TypeScript concluídos; seis testes de validação/concorrência aprovados. Integração local com D1: 174 filmes persistidos, visitante e identidade forjada recusados, salvamento autorizado, bloqueio de origem externa, conflito de versões, persistência e desfazer. Duas identidades simuladas no Worker local: convite de uso único, limite de duas contas, histórico comum e bloqueio de terceiros. Na interface, comentário salvo automaticamente e recuperado após recarga. Testes são realizados no banco local, separado de produção.

## Acesso simplificado

Um único login e senha para os dois celulares, sem confirmação de e-mail e sem OAuth. A tela mantém a linguagem visual e concentra os dois campos e a ação principal. O proprietário define a senha diretamente no site. Após a definição, o login anterior deixa de conceder acesso ao histórico. Senhas não são guardadas no estado do frontend nem incluídas nas exportações; a autenticação usa Better Auth e cookies HttpOnly.
