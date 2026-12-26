# Tarefas

O que falta fazer, em ordem de prioridade. Cada tarefa passa pelos agentes do projeto (CLAUDE.md › Agents): `arquiteto` planeja, `dev` implementa, `qa-ui-ux` revisa as telas e `testador-documentador-versionador` testa, documenta e commita. Ao entregar, marque aqui o que ficou pronto e mova para o README o que a pessoa já pode usar.

## Roadmap concluído

Ordem definida em 13/11/2026 pelo dono: cada tarefa só depende das anteriores, e as pequenas vêm antes das que pedem mais contexto (uma tarefa por sessão, para caber no limite de tokens). As tarefas 14 (Maior gasto da semana) e 15 (Parcelas a terminar), de 13/11/2026, 16 (Comparado ao mês passado), 17 (Assinaturas do mês), 18 (Etiquetas), 19 (Gasto fora do padrão), 20 (Fechamento do mês) e 21 (Lançamento por texto), de 14/11/2026, a 23 (valor visível com o teclado) e a 24 (Prumo), de 15/11/2026, e a 25 (lançamento sem rolagem), de 20/12/2026, foram entregues (ver "Entregue"). Os blocos novos entram no Início personalizável (catálogo de blocos, flag `inicio_personalizavel`), cada um com skeleton e erro próprios.

## S. Segurança e lançamento

Da auditoria de 16/11/2026 (`docs/04-seguranca.md`), para o beta em dezembro de 2026 e o lançamento com planos. Em ordem:

- [ ] **S1 Backup fora da Neon** (A-2): workflow semanal com `pg_dump` (papel só de leitura) criptografado com `age`, guardado fora da Neon (doc 01 §11.7); conferir a janela de restauração do plano; testar uma restauração num branch descartável.
- [x] **S2 Termos de uso e política de privacidade** (A-3), 17/11/2026: páginas públicas `/termos` e `/privacidade`, versão única (`LEGAL_VERSION`), aceite obrigatório no primeiro acesso e no convite (conferido no servidor, gravado em `user.legal_version`/`legal_accepted_at` e na auditoria), `/aceitar-termos` para contas sem a versão atual (portão em `requireUser()`), links na homepage, nas telas de entrada e em Ajustes › Sobre; doc 01 §11.8 revisto (ADR-14). Fica: definir `PRIVACY_CONTACT_EMAIL` na Vercel antes do beta e pedir revisão jurídica dos textos antes dos planos pagos. A S3 deve citar as telas novas em `/privacidade` (`#direitos`) quando existirem, sem trocar `LEGAL_VERSION` se for só acréscimo de como exercer um direito já descrito.
- [x] ~~**S3 Exportar meus dados e excluir minha conta**~~ (A-3, v0.12.0): ZIP com JSON completo, CSV e LEIA-ME (download direto de `/api/export/data`) e exclusão pela própria pessoa, ambos com login recente de 15 min; a exclusão reusa a cascata do painel e sai dos grupos (ADR-13). Ficou de fora: **apagar todos os dados** (mantém o acesso e volta ao onboarding, doc 01 §11.8) e anexos no ZIP e na exclusão (não há comprovantes guardados; apagar os blobs quando existirem).
- [x] ~~**S4 Segundo fator para administradores** (M-1)~~: entregue em 17/11/2026 (ver "Entregue"). Fica para decidir: janela de recência curta para a confirmação (hoje vale pela sessão) e TOTP.
- [x] ~~**S5 Login mais duro** (M-2)~~: entregue em 17/11/2026. Limite de 10 tentativas por e-mail em 15 min (a passkey fica de fora) e recusa de senhas vazadas (Have I Been Pwned, k-anonimato, falha aberta, `PASSWORD_LEAK_CHECK`). O plugin `haveIBeenPwned` do Better Auth não foi registrado (falha fechada, só cobre endpoints do Better Auth e não tem tempo limite): módulo próprio em `src/server/security/leaked-passwords.ts`. Fica para depois: limpeza periódica das linhas antigas de `rate_limit` (uma por e-mail tentado) e, se um proxy (Cloudflare) for posto na frente, usar o cabeçalho de IP dele (`docs/04-seguranca.md`).
- [ ] **S6 Previews** (M-3): confirmar Vercel Authentication em todos os previews; trocar a cópia de produção por um banco de demonstração.
- [x] **S7 Limites por pessoa** (M-4): `throttle` em importar extrato, lançamento por texto e exportar CSV.
- [x] ~~**S8 Observabilidade** (M-5)~~: entregue em 17/11/2026 (ver "Entregue" e "S8. Observabilidade: o que ficou de fora").
- [x] ~~**S9 Cadastro público**~~: decidido pelo dono em 16/11/2026 que as contas **continuam só por convite**, também com planos. Fica para o beta: convites com limite por administrador e "esqueci minha senha" por e-mail (Resend, remetente Prumo) como alternativa ao link de redefinição do painel.
- [ ] **S10 Pagamentos** (contas por convite: o plano é escolhido depois de aceitar o convite): checkout hospedado com Pix e cartão, webhook assinado e idempotente, assinaturas e direitos por plano. Antes: Vercel Pro (o Hobby não permite uso comercial) e Neon pago.
- [ ] **S11 Limites por plano** no servidor: plano na resolução das flags (pessoa > plano > global > padrão).
- [x] ~~**S13 Bloqueio por inatividade** (M-7)~~: entregue em 03/12/2026 (ver "Entregue" e "S13. Bloqueio por inatividade: o que ficou de fora"). Falta ligar a flag para o dono e, depois de alguns dias, para todos.
- [ ] **S12 Defesa em profundidade**: RLS no Postgres por `user_id` (ou teste de catálogo), CSP sem `'unsafe-inline'` (SRI), pentest externo e `security.txt`.

## S13. Bloqueio por inatividade: o que ficou de fora

A tarefa foi entregue em 03/12/2026 (ver "Entregue"). Fica para depois:

- **Capa de privacidade** ao ir para o segundo plano (esconder a tela no seletor de apps, como os bancos).
- **Aviso antes de bloquear**.
- **Desbloqueio por biometria local** (WebAuthn sem criar sessão nova) e **PIN por aparelho** (hoje o PIN é da conta, vale em todos os aparelhos).
- **PIN com mais de 6 dígitos** ou alfanumérico.
- **`last_active_at` em "Sessões ativas"** (Ajustes) e na lista de Usuários da Administração.
- **Novidade** sobre o bloqueio, com `when: { flag: "bloqueio_inatividade" }`, ao ligar a flag para todos.
- **Google com reautenticação forçada** no desbloqueio (hoje "Sair" e entrar pelo Google não prova nada se o navegador está logado nele) e TOTP.
- **Bloqueio pela camada em `/aceitar-termos`**: a página não tem dado; o portão do servidor já cobre.
- **Camada e Nova transação**: o e2e `desbloquear pela camada mantém a Nova transação aberta…` passa desde a versão 0.28.0 (conferido com o PIN e com a senha); o bug anotado antes não se repete.

## S8. Observabilidade: o que ficou de fora

A tarefa foi entregue em 17/11/2026 (ver "Entregue"). Fica para depois:

- **Login na auditoria** (`audit_log`): não entrou. A auditoria é a trilha da administração e pede um ator; login vai para o log JSON da Vercel.
- **Source maps e release no Sentry**: sem `withSentryConfig` nem `SENTRY_AUTH_TOKEN`; os erros chegam com o código minificado.
- **Tunnel**: um bloqueador de anúncios pode barrar o envio do navegador; o servidor não é afetado.
- **Tracing e Session Replay**: ficam desligados (Speed Insights já cobre desempenho; o replay gravaria telas com valores).
- **Erros do navegador antes de o SDK carregar** se perdem (o SDK é carregado sob demanda, só com DSN).
- **`sendDefaultPii`**: não existe no SDK 11; o `scrubEvent` remove `user`, cookies, corpo e IP.
- **Alertas do Sentry** (e-mail em pico de erros e do monitor `daily-job`): configurados no painel pelo dono (README › Observabilidade).

## Entrar com Google: o que ficou de fora

A tarefa foi entregue em 18/11/2026 (ver "Entregue"). Fica para depois:

- [ ] **Entrar com a Apple**: tarefa à parte. Pede Apple Developer Program, Services ID, domínio verificado e `client_secret` em JWT assinado com a chave `.p8` (vale até 6 meses: rotação ou assinatura em tempo de execução); o retorno `form_post` e o e-mail de relay pedem teste em aparelho real (doc 01 ADR-15).
- [ ] **Conferir o login com Google no PWA instalado do iPhone**: no modo standalone o redirecionamento pode abrir um navegador interno e deixar o cookie fora do app. Se quebrar, esconder o botão no iOS instalado (depois da hidratação) com a nota "No app instalado, entre com passkey ou senha." Conferir também no Android.
- [ ] **Aceitar o convite com o Google** (o convite grava senha e termos na mesma transação).
- [ ] **Mostrar "Google vinculado" no painel de administração** e **incluir o vínculo no ZIP de exportação** (LGPD).
- [ ] **One Tap / ID token** (hoje recusado de propósito).
- [ ] **Ligar a flag em produção**: criar o cliente OAuth, definir as variáveis, ligar só para o dono, vincular e ligar para todos (README › Publicar, passo 7).

## 24b. Prumo: o que ficou de fora

A tarefa foi entregue em 15/11/2026 (ver "Entregue"). Fica para depois:

- **Domínio da Vercel**: o endereço continua o antigo (`meu-finan.vercel.app`); mudar exige trocar `BETTER_AUTH_URL` e recadastrar as passkeys, que ficam presas ao domínio (README › Trocar de domínio).
- **Remetente de e-mail**: quando houver envio de e-mail, usar o nome Prumo.
- **Busca no INPI** (classes 9, 36 e 42) e de domínio próprio, antes de divulgar fora da família (risco baixo para uso pessoal, médio como produto). Alternativas de nome: Lastro e Tento.
- **Indexação** da homepage (hoje `noindex` na meta, no cabeçalho `X-Robots-Tag` e no `robots.txt`): só depois do domínio novo e da busca no INPI. A imagem Open Graph e o splash do iOS foram entregues em 16/11/2026 (ver "Entregue").
- **Splash do iPad e na horizontal**, e **splash claro**: fora de escopo (o app abre escuro por padrão).
- **Continuam `meu-finan` de propósito**: pacote, chaves de `localStorage`, `user-agent` e contas do demo.
- **Passkeys antigas** podem ter o rótulo "Meu Finan" no gerenciador do aparelho; não há como renomear de fora.
- **Onboarding** mantém "Seu dinheiro, claro como deveria ser" (decisão do dono); a tagline da marca vale na homepage e no Entrar.

## 21. Lançamento por texto: o que ficou de fora

A tarefa foi entregue em 14/11/2026 (ver "Entregue"). Fica para depois:

- **Modelo de linguagem**: o parser é determinístico, sem serviço externo (custo, CSP e privacidade a avaliar).
- **Aprender em outros lugares**: hoje só o "Preencher" ensina. Faltam o autocomplete da Descrição, a mudança de categoria no Detalhe e a revisão da importação; regra por conta (`account_id` fica nulo); tela para ver e apagar regras; "Desfazer" não desaprende; o limite de 500 regras pode passar por 1 com salvamentos simultâneos.
- **Tipo pelas palavras** (receita, transferência): o tipo vem do seletor, e o campo some em Transferência.
- **Parcelas ("3x"), repetição ("todo mês") e nota** no texto; "semana passada", "mês passado", "2 mil" e contas como "12+3".
- **Apelido de conta**: a conta casa por palavras do nome ("no nubank"); não há apelido salvo.
- **Etiqueta criada sem salvar**: o campo cria a etiqueta na hora; se a pessoa fechar a folha sem salvar, ela fica (como no Enter do seletor de etiquetas).
- **Voz** e **dia da semana no futuro** ("sexta" é sempre a mais recente que já passou).

## 25. Lançamento sem rolagem: o que ficou de fora

A tarefa foi entregue em 20/12/2026, v0.38.0 (ver "Entregue"). Fica para depois:

- **Duplicar** (está no doc 02 §6.6, não existe no código), **Anexo** (câmera ou galeria) e **editar De e Para** de uma transferência (hoje: excluir e criar de novo).
- **Preferência por aparelho**: o layout vale na conta e em todos os aparelhos; no desktop é ignorado.
- **Chave do "Adicionar outra"** no `localStorage` por pessoa (`meu-finan:quick-add:keep-adding`): continua sem o id da pessoa (regra de um aparelho, várias contas).
- **Aparelho iOS real**: o teclado do sistema na Nota da mini-folha e na Descrição segue simulado nos testes.

## 23. Modal de lançamento: valor visível com o teclado

A tarefa foi entregue em 15/11/2026 (ver "Entregue"). Fica para depois:

- [x] ~~**Nova transação a 100% em 360 px, depois de "Preencher"**: entre o valor e o teclado só aparecem ~40 px do formulário.~~ Resolvido na 25 (v0.38.0): o formulário cabe numa tela, o teclado divide o espaço com ele e "Preencher" não o empurra.
- [x] ~~**Nova transação a 200% em 360 px de largura**: o teclado próprio pede rolagem, e "Salvar" continua no fim da rolagem.~~ Resolvido na 25: a 200% a folha rola com sombra e "Salvar" fica fixo no rodapé (o valor se repete acima do teclado). Segue sem teste em aparelho iOS real.
- **Teste em aparelho iOS real**: o teclado do iOS é simulado nos testes por um `visualViewport` falso.

## 20b. Retrospectiva do mês: o que ficou de fora

A tarefa foi entregue em 14/11/2026 (ver "Entregue"). Fica para depois:

- **Avanço automático** com temporizador e pausa (o dono escolheu só manual).
- **Compartilhar** a retrospectiva como imagem ou story; música ou som; confete.
- **"Visto" entre aparelhos**: hoje fica no aparelho, por pessoa; sincronizar pede coluna em `user_settings` e migração.
- **Retrospectiva do ano**, comparação de receitas e caixinha compartilhada no "Guardar a sobra" (ADR-13).
- **Assinaturas e parcelas** de meses antigos: só no último mês fechado, como no Fechamento.
- **Teste de componente do convite e do player** (sem jsdom no projeto): a regra do "visto" está em `model.test.ts` e o player no e2e; o convite do Início (dias 1 a 7) não tem e2e, porque a data do servidor não é simulável: o setup do e2e marca a retrospectiva como vista (`markRecapSeen`) para que ele não cubra o Início nesses dias.
- **Feature flag**: entrou sem flag (só leitura).

## 20. Fechamento do mês: o que ficou de fora

A tarefa foi entregue em 14/11/2026 (ver "Entregue"). Fica para depois:

- **Card ou insight no Início** nos primeiros dias do mês ("Outubro fechou · Ver fechamento"): o Início está em mudança em outra frente.
- **Marcar o fechamento como "revisto"** (e esconder o aviso).
- **Guardar a sobra numa caixinha compartilhada** (ADR-13): hoje só caixinhas próprias.
- **Comparar receitas** no fechamento.
- **Assinaturas e parcelas "históricas"** de meses antigos: os dois blocos só aparecem no último mês fechado, sempre a partir de hoje.
- **PDF ou CSV do fechamento** e **e-mail** do resumo.
- **Texto "Toque para ver o fechamento"** no corpo do push do Resumo mensal.
- **Aviso de aumento de assinatura** (tarefa 17) no fechamento.
- **Feature flag**: o fechamento entrou sem flag (é só leitura sobre dados que já existem). Se o dono pedir, ver o plano: entrada no registro, `isFlagEnabled` na página, aba filtrada e URL do Resumo mensal condicionada.

## 19. Gasto fora do padrão: o que ficou de fora

A tarefa foi entregue em 14/11/2026 (ver "Entregue"). Fica para depois:

- **Aviso de "abaixo da média"** (gasto bem menor que o normal): só o lado de cima avisa.
- **Limiares configuráveis pela pessoa** (hoje fixos: +40%, +R$ 100,00, média de R$ 50,00, a partir do 7º dia, 3 meses de histórico).
- **Categoria "Sem categoria"**, **receitas** e **subcategoria** (a subcategoria soma na categoria principal).
- **Ação "Criar orçamento"** no aviso e no sino.
- **Novo bloco ou insight no Início**: não foi criado; o insight que já existe (+25%) passou a ler as mesmas janelas.
- **Menos de 3 meses de uso**: quem tem menos histórico não recebe o aviso (sem padrão para comparar).

## 18. Etiquetas: o que ficou de fora

A tarefa foi entregue em 14/11/2026 (ver "Entregue"). Fica para depois:

- **Etiquetas em transferências e ajustes de saldo**: só despesa e receita levam etiqueta (evita contar as duas pernas).
- **Importação de extrato** não aplica etiquetas; **ações em lote** além de marcar como pago (ver "Melhorias do dia a dia") e **etiquetas na linha do Extrato** também ficam fora.
- **Filtro por várias etiquetas** (hoje é uma só) e **divisão por categoria** no detalhe da etiqueta.
- **Cor ou ícone** por etiqueta e **apagar de vez** (hoje só arquiva).
- **Compartilhado**: etiquetas nunca vão para o grupo (ADR-13).
- **`#etiqueta` no texto**: tarefa 21.
- **Limite de 100 ativas** conta sem trava: duas criações ao mesmo tempo podem passar de 100 por 1 ou 2.
- **Node 22 x 24**: no ambiente de testes com Node 22, `money.test.ts` (`formatCompactBRL`, "R$ 1,0 mil") falha; o projeto pede Node 24.

## 17. Assinaturas do mês: o que ficou de fora

A tarefa foi entregue em 14/11/2026 (ver "Entregue"). Fica para depois:

- **Rodapé "e mais N" sem destino**: não há filtro de recorrentes no Extrato; quando houver, o rodapé vira link.
- **Marcar uma recorrência como assinatura**: pede coluna (`is_subscription`), migração e uma tela de recorrências.
- **Recorrências anuais, semanais e a cada N meses**: ficam fora. Depois, as anuais podem entrar como 1/12 no "por mês", com "anual" no subtítulo.
- **Aviso de aumento** (sino e push); o Fechamento do mês (tarefa 20) já reaproveita `monthlySubscriptions`.
- **`aria-label` da linha no modo discreto**: lê os valores por extenso mesmo com os valores ocultos.
- **Para o dono decidir**: aluguel e curso contam como assinatura (inferência pela repetição mensal); se incomodar, marcar à mão. Anuais (Prime, domínio) ficam fora por enquanto.

## 16. Comparado ao mês passado: o que ficou de fora

A tarefa foi entregue em 14/11/2026 (ver "Entregue"). Fica para depois:

- **Comparar receitas** e **escolher o mês de referência** (hoje é sempre o mês anterior).
- **Aviso de "fora do padrão"**: entregue na tarefa 19 (ver "Entregue"), com o ajuste do `categoryInsight`.
- **Skeleton com menos categorias**: a altura é a do bloco com 3 categorias; sem base de comparação, com 1 ou 2 categorias ou no convite, o bloco carregado fica mais baixo e o salto é aceito.
- **Tela de fechamento**: entregue na tarefa 20 (Relatórios › Fechamento).

## 15. Parcelas a terminar: o que ficou de fora

A tarefa foi entregue em 13/11/2026 (ver "Entregue"). Fica para depois:

- **Botão do estado vazio**: é "Adicionar gasto", porque o `QuickAddButton` não abre já em "Mais opções › Parcelar".
- **Skeleton 16 px maior que o bloco a 430 px** quando a descrição cabe em 1 linha (`h-89` foi medido com a legenda em 2 linhas).
- **Filtro "parcelados" no Extrato**: o bloco não tem link no cabeçalho nem no rodapé "e mais N" por isso.
- **Antecipar parcelas** e linha do tempo da compra.

## 14. Maior gasto da semana: o que ficou de fora

A tarefa foi entregue em 13/11/2026 (ver "Entregue"). Fica para depois:

- **`?abrir=<id>` no Extrato**: a linha do bloco leva ao mês, à conta, ao tipo e ao começo da descrição, mas não abre o lançamento.
- **Filtro `desde`/`ate` no Extrato**: para o "Ver no Extrato" mostrar só os 7 dias (hoje mostra as despesas do mês).
- **`aria-label` do `TransactionRow` no modo discreto**: lê o valor por extenso mesmo com os valores ocultos.

## 5. Categorias — pendências pequenas

Mesclar, ordenar, arquivar com mover e o detalhe da categoria estão em **Entregue** (06/11/2026). Ficou:

- A origem mesclada fica em "Arquivadas" sem indicação de que foi mesclada (a linha diz só "Despesa"): mostrar "Mesclada" ou "Mesclada com {destino}" exige guardar o destino ou um marcador no modelo.
- O detalhe de uma categoria com id inválido ou que não é da pessoa responde 200 com a tela "Categoria não encontrada", não 404 (a rota é dinâmica dentro de `<Suspense>`, e o status sai antes de o servidor saber).
- A 200% de texto em 360 px, o botão destrutivo das folhas de arquivar e de mesclar fica logo abaixo da dobra: é alcançável rolando (a folha inteira rola, `flowFooter`), mas pede um gesto.
- O e2e "lança uma despesa pelo +" (`e2e/smoke.spec.ts`) falhou uma vez por tempo sob carga e passou ao repetir: observar se volta a falhar.
- **E2e estáveis** (03/12/2026): falhas que dependiam do dia (convite da retrospectiva nos dias 1 a 7, nome do mês fixo, Condomínio no mês seguinte, avisos do job às segundas e no início do período) e de estado deixado por outro teste (bloco de gasto por dia, 429 de login) foram corrigidas na causa; "Ver todas" das Próximas contas abre o mês da primeira conta. Ficam para observar: `e2e/rotina.spec.ts` ("Rodar agora") falhou uma vez sem trace, a mensagem agora traz os segundos esperados (se for a rede, `JOBS_EXTERNAL=off` só no `playwright.config.ts`); e a virada da meia-noite (BRT) durante a suíte, que muda o "hoje" em relação ao do demo (humor, hábitos, sino).

## 6. Caixinha: o que ficou de fora

A tarefa foi entregue em 06/11/2026 (ver "Entregue"). Fica para depois:

- **Transferência recorrente** ("guardar todo mês"): `RECURRENCE_KINDS` só tem receita e despesa.
- **Rendimento configurado** da caixinha (`account_yield`): hoje o caminho é "Ajustar saldo".
- **Linha "Para as caixinhas" no "(i)"** do previsto: uma transferência agendada para a caixinha entra em "Despesas agendadas".
- **Pagar fatura a partir de uma caixinha**: não foi tratado nem testado.
- **Chip de variação do mês** (Saldo): a transferência para a caixinha aparece como queda. Avaliar com o dono se o chip deve ignorá-la.
- **Texto vazio do bloco Fluxo** ("Nenhuma conta para o dia a dia") não foi verificado visualmente.
- Renomear `liquidPendingFlows` e `liquidIds` (hoje significam "para gastar").

## 12. Quanto dá para gastar, por conta: o que ficou de fora

A tarefa foi entregue em 12/11/2026 (ver "Entregue"). Fica para depois:

- **Campo "Conta que paga a fatura" no cartão novo** (hoje só na edição).
- **Linhas por conta no estado "não sobra"** do total.
- **Avisos por conta** ("Próxima receita" e "Resumo do dia" seguem com o total).
- **Fatura paga por caixinha**: entra só no total, com a nota.
- **Renomear `liquidPendingFlows` e `liquidIds`** (hoje significam "para gastar").
- **"Paga com {conta}"** no detalhe do cartão.
- **Cor das contas novas**: todas recebem a mesma cor padrão, e os pontos do bloco ficam iguais; variar a cor ao criar.
- **"Não sobra" por conta no modo discreto**: continua visível (o total e os valores são mascarados). Perguntar ao dono se deve mascarar.

## 13. Conta de benefício: o que ficou de fora

A tarefa foi entregue em 12/11/2026 (ver "Entregue"). Fica para depois:

- **Texto do Fluxo** citando benefícios (hoje diz "sem cartões e caixinhas").
- **Avisos por conta**: os valores "por dia" dos avisos seguem sem o benefício.
- **Série do benefício no relatório Fluxo.**
- **Cartão cujo pagador virou benefício**: limpar `payment_account_id` ao converter a conta (o `invoicePayer` já ignora; a fatura entra só no total, com a nota).
- **Nova transação**: tirar os cartões do destino da transferência quando a origem é benefício (o servidor já recusa).
- **"Vale-alimentação" cortado** nos cartões do dia a 100% (aparece inteiro a 200% e para o leitor de tela).
- **"Benefício · fora do patrimônio"** cortado na linha de /contas a 360 px.
- **Saldo atual negativo**: o campo ignora o sinal de menos, então "Benefício não fica com saldo negativo." não aparece pelo formulário.
- **Salto de ~52 px** quando o bloco chega com benefício (aceito).

## Rotina diária: a confirmar

- **Confirmar o `User-Agent` da Vercel no primeiro cron real** (`vercel-cron/1.0` é suposição): ver em Administração › Rotina se a execução das 06:00 aparece como "Automática (Vercel)". Se aparecer "Manual (curl)", ajustar o prefixo em `src/app/api/cron/daily/route.ts`.
- ~~Definir o `CRON_SECRET` em Production~~: feito pelo dono em 10/11/2026; o "Rodar agora" funcionou. Falta só a confirmação da execução automática (item acima).

## Testes e2e: o que ficou de fora

- [ ] `edicao-por-linha.spec.ts:94` falhou uma vez: depois de escolher a conta, a folha "Nova transação" não foi encontrada. Não se repetiu em cerca de 200 tentativas; causa desconhecida.

## Acessibilidade — depois

Sobrou da tarefa "Acessibilidade e textos" (entregue em 06/11/2026), medido a 200% de texto em 360 px:

- **Gráfico de poupança** (Relatórios › Visão geral) a 200%: perde o rótulo do mínimo e o do eixo, e "Ver como tabela" quebra em 3 linhas.
- **Chip de variação do Saldo** a 200%: quebra em 3 linhas, não em 2.
- **Skeleton de "Próximas contas"** tem uma conta só.
- **Termo único**: "Admin" na lista de usuários e "Administrador" na folha. Escolher um (doc 02 §10.4).
- **Desktop a 200%**: só se garante a ausência de rolagem lateral a 1280 px; o resto do layout não foi revisto.

## Desempenho: o que ficou de fora

A tarefa foi entregue em 18/11/2026 (ver "Entregue"). Fica para depois:

- **Feriados com `'use cache'`** (P14): `storedHolidays` é global e a tag `holidays` já está reservada no doc 01 §8; não entrou nesta etapa.
- **`LazyMotion` só nos layouts do `(app)` e da homepage**: hoje está em `Providers`, que envolve tudo, e `/entrar` e as telas de convite carregam o runtime de movimento sem usá-lo. Mover para os dois layouts tira esse peso dessas telas.
- **Cache de finanças por pessoa** (`'use cache'` com tags `u:{id}:…`): descartado (doc 01 §8); só `rates` tem cache.
- **Troca de mês** mostra o skeleton por um instante (aceito pelo dono, doc 02 §5.17).

## Economizar e Tipo de gasto: o que ficou de fora

A tarefa foi entregue (ver "Entregue"). Ficou de fora, por decisão do plano:

- Corrigir o tipo por categoria ou em lote; mudar o tipo de uma parcela.
- Percentuais ideais (50/30/20); sugestão automática de cancelar assinatura.
- Recalcular o alvo da reserva sozinho; mais de uma reserva; reserva em caixinha compartilhada.
- Mudar a regra de "gasto pequeno" (`impulse.ts`); regime Caixa; Economizar de um mês passado.
- Tela para listar as regras por nome.

## Ideias para o futuro

Registradas para decidir depois; ainda sem plano nem prioridade.

- [ ] **Veículos: custos além do combustível** (pedido do dono em 06/12/2026; a parte do combustível foi entregue na versão 0.30.0, ver "Entregue"): manutenção, seguro, IPVA, estacionamento etc., por mês e por quilômetro, a partir de lançamentos ligados ao veículo. Também ficam para decidir: GNV e elétrico, arquivar um veículo, gráficos de consumo (o de gasto por mês foi entregue na 0.35.0), mostrar o vínculo no detalhe do lançamento do Extrato, bloco no Início e lembretes (revisão, IPVA).

### Módulo de acompanhamento de preços de produtos desejados (tarefa futura, não iniciada)

Lista de desejos com preço-alvo e alerta de queda. Pedido do dono em 08/12/2026.

- Cada item: nome, link da loja, preço-alvo, meta opcional ligada (a economia para comprá-lo) e histórico de preço.
- Alerta (sino e push) quando o preço cai até o alvo ou cai de forma relevante.
- Começar pela API do Mercado Livre e pelo preço informado à mão, atrás de uma flag (a registrar em `src/lib/flags/registry.ts`, desligada por padrão, só para o dono no início).
- Riscos: (1) mais um cron para consultar os preços; o plano Hobby da Vercel já está com 7 crons no `vercel.json`, no limite que a Vercel aceitou, então talvez seja preciso juntar a consulta num cron existente; (2) ler preço de outras lojas por scraping fere termos de uso e quebra com facilidade, então só fontes com API oficial ou preço manual; (3) o preço de um link é dado público, mas a lista de desejos é da pessoa: isolar por conta como o resto.

## Entregue

### Onboarding redesenhado (versão 0.41.0) — 26/12/2026

- [x] Palco ilustrado em cada passo (o fio de prumo), duas colunas no desktop, tela de resumo no fim e movimento só em CSS (doc 02 §6.2 e §3.8). Mesmas gravações; sem migração, flag, variável de ambiente nem CSP novos.
- [x] Corrigido: categoria desligada sumia da grade ao voltar; falha no meio reenviava o que já tinha sido salvo; saldo ilegível gravava zero.
- [x] Testes: `model.test.ts`, `e2e/onboarding.spec.ts` (sem gravar) e ajustes em `smoke`, `admin` e `texto-grande`.

Ficou de fora:

- Se a resposta de `createAccountAction` se perder, tentar de novo pode duplicar a conta.

### Economizar e reserva de emergência (versão 0.40.0) — 22/12/2026

- [x] Planejar › Economizar: oportunidades pela própria média, limite com Desfazer (orçamento e aporte), reserva de emergência, assinaturas, parcelas e "Para onde foi". Bloco no Início, entradas em Planejar e Ajustes, novidade.
- [x] Tipo de gasto (fixa, parcela, variável) com correção no detalhe, e Relatórios › Fixas e variáveis.
- [x] Aviso "Dia de guardar para a reserva" no cron diário. Migração 0038, sem flag. Doc 02 §6.22 e doc 03 §16.

### Melhorias do dia a dia (versão 0.39.0) — 22/12/2026

- [x] **Marcar pago em lote** nos Agendados, com uma data só e Desfazer (doc 02 §6.4).
- [x] **Categorias de estabelecimentos brasileiros** na importação e no lançamento por texto.
- [x] **Transferência entre contas próprias** na importação, sempre confirmada, com "Desfazer importação" coerente.
- [x] **Primeiros passos** no Início, nos primeiros 30 dias.
- [x] **Isso parece mensal** depois de importar. Migração `0037` (`imports.converted` e `recurrence_dismissals`, também no ZIP de exportação).
- [x] Novidades `pagar-varios-de-uma-vez` e `importacao-mais-esperta`. E2e `pagar-em-lote`, `importar-dia-a-dia` e `primeiros-passos`. Sem flag, variável de ambiente nem CSP novos.

Ficou de fora:

- Categoria e Excluir em lote, seleção de lançamentos pagos e total dos selecionados.
- "Separar transferência": confirmada por engano, só "Desfazer importação" (24 h) ou excluir e lançar de novo.
- A próxima cobrança real com data ou valor diferentes da agendada pode não cair em "Talvez já exista".
- "99" sozinho no texto do lançamento é lido como valor.
- Se a pessoa editar "Este e os próximos" numa sugestão aceita e depois desfizer a importação, a série nova continua.
- Duas ações ao mesmo tempo nas pernas opostas de uma transferência podem dar deadlock (o Postgres aborta uma).

### Testes e2e estáveis (versão 0.38.2) — 21/12/2026

- [x] `e2e/test.ts`: `goto` e `reload` esperam a hidratação (`e2e/ready.ts`), sem aumentar tempos nem repetir testes; datas "ontem" no dia 1 e frase de aprendizado sem colisão com outros specs.
- [x] Correções no app: o aviso "Despesa salva" não cobre mais "Salvar" e "Adicionar outra"; em "Comparar autonomia", o erro do campo focado aparece depois de salvar; os dias futuros da revisão semanal usam `--text-3` em vez de opacidade (contraste).

### Lançamento sem rolagem (versão 0.38.0) — 20/12/2026

A Nova transação cabe numa tela no celular, em dois layouts à escolha da pessoa (Ajustes › Preferências › Nova transação, `user_settings.entry_layout`): "Tudo numa tela" (padrão, com painéis Data e Mais no lugar do teclado e o botão + de "Adicionar outra") e "Duas etapas". Desktop sempre numa tela só. O detalhe do lançamento perdeu o "Editar": cada linha abre uma mini-folha, salva ao confirmar e oferece Desfazer. `ScrollShadow` em todas as folhas. Testes: unidade (`keypadFits`, `ScrollShadow`, `fieldPatch`, `moreSummary`), integração (`preferences`, `getQuickAddData`, `updateTransaction` com conta) e e2e (`lancamento-layouts`, `edicao-por-linha` e os specs de teclado, texto grande, texto, etiquetas, data do pagamento, extrato e smoke atualizados). Doc 02 §5.14, §5.21, §6.5, §6.6, §6.14 e §6.16; doc 01 `user_settings`. O que ficou: "25. Lançamento sem rolagem".

### Data do pagamento (versão 0.37.0) — 18/12/2026

- [x] Marcar como pago pergunta quando foi o pagamento quando a data do lançamento não é hoje (Extrato, Início, sino): Dia do registro, Hoje ou Outra data até hoje; conta fixa (recorrência) sugere o dia do registro, variável sugere hoje (`src/lib/transactions/payment-date.ts`). `setTransactionPaid(ctx, id, paid, { paidOn?, restoreOccurredOn? })` move `occurred_on` e `paid_at`, recusa futuro, cartão, aporte e parcela, checa colisão na série (apagadas incluídas) e devolve `{ previousOccurredOn }` para o Desfazer. Docs/01 (`markAsPaid`) e docs/02 §6.4 e §10.3. Sem migração, flag, variável de ambiente nem CSP novos.
- Fica para depois: a regra de qual escolha sugerir é um ponto só, se o dono quiser outra. ("Marcar pago" em lote foi entregue na versão 0.39.0, com a mesma pergunta.)

### Veículo: gráfico da precisão (versão 0.36.0) — 17/12/2026

- [x] Card "Precisão da autonomia": linha "Precisão a cada leitura" (0–100%, scrub, tabela Leitura · Odômetro · Precisão) com 2 ou mais leituras salvas; `readingPrecisionSeries` calcula cada ponto como a folha "Comparar autonomia" mostraria na hora (só dados anteriores, consumo médio atual). Docs/02 §6.21. A tela carrega as 24 leituras mais recentes (o gráfico vai até 24 pontos); a folha continua listando as 5 últimas.

### Gráficos nos resumos (versão 0.35.0) — 17/12/2026

- [x] Toda tela de resumo ganhou ao menos um gráfico (doc 02 §9.1, §9.6): rosca de até 6 fatias com legenda de valor e % e "Ver como tabela" (`DonutChart`, `DonutBreakdown`, `foldSlices`), barras de comparação (`CompareBars`) e a barra ranqueada extraída (`RankBar`). Sem schema, migração, `'use cache'`, variável de ambiente nem CSP novos, e sem flag nem novidade.
- [x] Fechamento: rosca "Para onde foi o dinheiro". Início e Fechamento: barras no "Comparado ao mês passado". Contas: rosca dos ativos por grupo e, no detalhe, "Saldo nos últimos 6 meses" (`accountBalanceSeries`). Cartão: colunas "Faturas" (a coluna só seleciona; as abas navegam). Relatórios › Etiquetas: barra por linha e, no detalhe, rosca "Por categoria" (`tagDetail.categories`). Veículo: colunas "Gasto por mês" no lugar da lista. Extrato: barras de Entradas e Saídas. Assistente: "Quando acontecem os gastos pequenos" em Gatilhos e "Humor nos últimos 14 dias" na revisão da semana.
- [x] Fora do pedido, de propósito: Admin, Ajustes, Importar, o bloco "Receitas e despesas" do Início e as barras ranqueadas de "Para onde foi o dinheiro" (Início, Categorias, Visão geral) ficam como estavam.
- [x] Testes: unidade (`slices`, `donut-model`, `charts`, `privacy-charts`, modelos de cada tela, `impulse-patterns` com fast-check, `moodDaySeries`), integração no PGlite (`accountBalanceSeries`, `tagDetail.categories`) e e2e com axe nos dois temas a 360 px (`e2e/graficos-resumos.spec.ts`, `fechamento`, `inicio-personalizavel`, `skeleton-200`).

### Precisão do computador de bordo (versão 0.34.0) — 16/12/2026

- [x] "Comparar autonomia" passa a dar a precisão do computador de bordo em % com uma só leitura: a autonomia do painel contra o que o combustível restante rende pelo consumo médio (com os abastecimentos parciais desde o último tanque cheio). O trecho desde a leitura anterior vira detalhe, ou a medida quando faltam tanque ou consumo médio. O card mostra a precisão média em vez do erro médio (docs/02 §6.21, docs/03 §15.4.1).

### Abastecimento dentro da Nova transação (versão 0.31.2) — 14/12/2026

- [x] "Abastecer" na Nova transação mostra o formulário completo do abastecimento dentro da folha (o mesmo da folha "Novo abastecimento", agora um componente reutilizável), com os dados carregados ao escolher (`fillUpFormDataAction`, flag e sessão no servidor) e **Salvar abastecimento** no rodapé; sem veículo, "Cadastre um veículo para registrar abastecimentos." com **Cadastrar veículo**. O item "Abastecer" do menu do "+" e `/veiculos?abastecer=1` continuam.
- [x] Testes: `src/server/vehicles-actions.integration.test.ts` (flag e dados só da pessoa) e `e2e/veiculos.spec.ts` (preenche e salva dentro da Nova, a 360 px e a 200%, e confere no detalhe do veículo).

### Abastecer na Nova transação (versão 0.31.1) — 14/12/2026

- [x] Com a flag `veiculos`, a Nova transação ganha a opção "Abastecer" depois de Transferência. Escolher mostra "Abastecimento tem litros, odômetro e consumo do carro." e o botão "Registrar abastecimento", que fecha a folha e abre o novo abastecimento (`/veiculos?abastecer=1`); nada muda sem a flag.
- [x] Teste: `e2e/veiculos.spec.ts` (escolher Abastecer, sem rolagem lateral a 360 px, botão abre a folha de abastecimento).

### Comparativo de autonomia e campo de data no iPhone (versão 0.31.0) — 14/12/2026

- [x] "Comparar autonomia" no detalhe do veículo (botão "Comparar agora" no card "Precisão da autonomia"): odômetro e autonomia do painel agora contra a leitura anterior, ao vivo e sem salvar; "Salvar leitura" guarda (tabela `range_readings`, migração 0035, no "Exportar todos os dados" e apagada com o veículo), com Desfazer, e as 5 últimas leituras ficam listadas, cada uma com excluir. Fórmula em docs/03 §15.4.1 (`rangeReference`, `compareRange`, `estimateFuelLeft`); tela em docs/02 §6.21.
- [x] Correção: no iPhone, os campos nativos de data e hora alargavam as folhas ("Novo abastecimento" e outras) e causavam rolagem para o lado; regra de base em `globals.css`.
- [x] Testes: `fuel.test.ts` e `model.test.ts` (puros), `vehicles.integration.test.ts` e `vehicles-actions.integration.test.ts` (leituras, replay, odômetro, isolamento Ana × Bruno, flag desligada) e `e2e/veiculos.spec.ts` (comparar sem salvar, salvar e comparar de novo; folha sem rolagem lateral a 360 px). A demo cria 2 leituras para o Onix.

### Veículos e combustível (versão 0.30.0) — 14/12/2026

- [x] Flag `veiculos` (desligada por padrão; a demo liga só para a Ana): área `/veiculos` e `/veiculos/[veiculo]`, separada do Assistente e sem depender dele. Entradas: barra lateral, Ajustes › Organização e o "Abastecer" do menu ao segurar o "+" (grupo "Veículos"; abre a folha de novo abastecimento sobre `/veiculos?abastecer=1`).
- [x] Veículos (carro ou moto; flex, gasolina, etanol ou diesel; tanque e odômetro inicial opcionais; até 10) e abastecimentos (data, odômetro, litros, preço por litro ou total, tanque cheio, "faltou registrar o anterior", autonomia do painel). "No extrato": lançar a despesa na hora (na mesma transação, na fatura do cartão quando for o caso), ligar uma já existente ou não lançar; Desfazer no salvar (descarta também o lançamento criado) e na exclusão (`restoreFillUp`).
- [x] Consumo em km/l entre dois tanques cheios, custo por km, gasto por mês, preço médio e precisão da autonomia do painel, em `src/lib/finance/fuel.ts` (docs/03 §15); calculadoras de viagem e de etanol ou gasolina, só no cliente.
- [x] Tabelas `vehicles` e `fuel_fill_ups` (migração `0034`), "Exportar todos os dados" (`vehicles`, com os abastecimentos dentro) e exclusão de conta por cascade; novidade `novidade-veiculos`.
- [x] Testes: `fuel.test.ts` (com fast-check), `format/fuel`, `vehicles/form`, `components/vehicles/model`, `nav-items`, `tips/registry`, paridade do schema, integração (`vehicles.integration.test.ts`, `vehicles-actions.integration.test.ts`, `account-data.integration.test.ts`) e e2e (`e2e/veiculos.spec.ts`; `assistente-atalhos` ganhou o "Abastecer" no menu da Ana). Docs: 01 §6.2, §6.3, §7.2, §11.8 e §11.10; 02 §4.1, §6.14, §6.16, nova §6.21, §7, §10.1 e §10.4; 03 §15.
- Fica de fora: ver "Ideias para o futuro › Veículos: custos além do combustível".

### Tela de desbloqueio redesenhada (versão 0.28.1) — 09/12/2026

- [x] `/desbloquear` e a camada: coluna cheia sem cartão no celular, teclado na metade de baixo, marca, avatar com selo de cadeado, área de status de altura fixa (o erro não move os botões), vibração de 40 ms no PIN errado e rodapé compacto. Doc 02 §6.1 atualizado. Testes: `pin-pad`, `unlock-panel` e e2e `bloqueio-pin`.

### Bloqueio com PIN (versão 0.28.0) — 08/12/2026

- [x] Tempos do Bloqueio automático: 1 min, 5 min, 15 min, 30 min, 1 hora, 4 horas e Nunca (chips; "Nunca" desliga o bloqueio só para a pessoa). Migração `0033` (`user_pin` e o `check` de `idle_lock_minutes`, com 0 = Nunca).
- [x] PIN de 6 números por conta (scrypt, sal e pepper do `BETTER_AUTH_SECRET`; PINs óbvios recusados). Desbloquear com o PIN mantém a mesma sessão e não renova o frescor do login. 5 erros por pessoa bloqueiam o PIN até um login; "Esqueci o PIN" leva à passkey ou à senha e a "Crie um PIN novo". Redefinição de acesso e `/recuperar` apagam o PIN.
- [x] Ajustes › Segurança: criar, trocar (PIN atual conferido no 1º passo) e remover; criar sem o atual exige login nas últimas 24 horas. Dica `seguranca-pin-desbloqueio`.
- [x] Testes: unitários (`pin`, `pin-hash`, `idle-lock`, `recent-sign-in`, `pin-pad`, `unlock-panel`), integração (`idle-lock-pin.integration.test.ts`; `admin.integration.test.ts` para o PIN apagado) e e2e (`e2e/bloqueio-pin.spec.ts`; `bloqueio-inatividade.spec.ts` adaptado). A Lia da demo tem o PIN 731946.
- Fica de fora: ver "S13. Bloqueio por inatividade: o que ficou de fora" (biometria local, PIN por aparelho, PIN longo, novidade ao ligar para todos).

### Bloqueio por inatividade (versão 0.18.0) — 03/12/2026

- [x] Flag `bloqueio_inatividade` (desligada por padrão): sem uso pelo tempo escolhido (5, 15, 30 min ou 1 hora; Ajustes › Segurança › Bloqueio automático), o servidor trata a sessão como bloqueada: páginas vão a `/desbloquear?voltar=`, actions respondem `SESSION_LOCKED`, rotas 401 e o Better Auth 403 (menos entrar e sair). Desbloquear é entrar de novo (senha ou passkey) e cria uma sessão nova.
- [x] Camada de tela cheia (`<dialog>` modal) sobre o app aberto, sincronizada entre abas; migração `0025` (`session.last_active_at`, `user_settings.idle_lock_minutes`).
- [x] Passkey passa a exigir verificação do usuário (Face ID, digital ou PIN) em todo login.
- [x] `IDLE_LOCK_SECONDS` (só encurta o tempo, para os testes e2e).
- [x] Testes: unitários (`idle-lock`, `passkey-uv`), integração (`idle-lock.integration.test.ts`: portão no DAL, actions, rotas, Better Auth, isolamento) e e2e (`e2e/bloqueio-inatividade.spec.ts`, caso de UV em `e2e/admin-passkey.spec.ts`, conta Lia na demo).

### Aporte de meta saindo de uma conta (versão 0.14.0) — 30/11/2026

- [x] Na meta sem conta vinculada, "Aportar" oferece "De qual conta sai" (padrão "Não sai de conta"). Com conta: lançamento `adjustment` com `goal_id` (sem categoria, pago, "Aporte · meta") e soma ao guardado, numa transação; idempotente por `requestId`. Meta vinculada não mudou.
- [x] Excluir, descartar ou Desfazer o aporte tira o valor do guardado; restaurar devolve. Aporte de meta não aceita data futura, cartão, benefício nem "pendente" (também na edição).
- [x] Extrato, conta e detalhe mostram "Aporte em meta" (ícone `piggy-bank`); novidade "Aporte saindo de uma conta" (`since` 2026-11-30).
- [x] Testes: integração (`goals.integration.test.ts`), unitários e e2e (`e2e/metas-aporte-conta.spec.ts`).
- Decisões: sem flag; o aporte é ajuste, não despesa (fora de Entradas, Saídas e Saldo do mês do Extrato; sai do saldo da conta e do patrimônio).
- Fica para depois: histórico de "aportes realizados" de meta sem conta a partir dos lançamentos com `goal_id`; marcar `goal_id` nas pernas da transferência da meta vinculada; aporte agendado em meta sem conta; patrimônio contar o guardado de metas sem conta (hoje: vincular a meta a uma caixinha); aviso `goal_reached`.

### Entrar com Google (versão 0.13.0) — 18/11/2026

- [x] **Google só por vínculo explícito** (doc 01 §11.2 e ADR-15): "Continuar com o Google" em `/entrar` e card "Conta Google" em Ajustes › Segurança (vincular e desvincular). Sem cadastro pelo Google, sem vínculo pelo e-mail, sem tokens guardados; índice único em `account` (migração 0020).
- [x] **Flag `entrar_com_google`** (desligada por padrão) e variáveis `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET`; guardas no servidor, eventos de log e novidade com `when: { flag }`.
- [x] Redefinição e `/recuperar` com "remover passkeys" apagam o vínculo; `/privacidade` cita o Google.
- [x] Testes: unitários, integração contra o PGlite (`social-login.integration.test.ts`) e e2e com `accounts.google.com` interceptado (`e2e/entrar-google.spec.ts`).

### Desempenho (versão 0.12.3) — 18/11/2026

- [x] **Primeiro carregamento menor**: zod só no servidor (esquemas de push e de notificações em `src/server/actions/schemas.ts`); movimento com `LazyMotion` e `m.*` e o alias `motion/react` → `framer-motion` no `next.config.ts` (o Biome recusa `motion.*` e `zod` em `src/lib` e `src/components`); o formulário da Nova transação sai do primeiro carregamento (pré-carga no ocioso e no toque).
- [x] **Menos leituras por requisição**: contas da Nova transação (`listAccountOptions`) e categorias por uso só com `user_id`; `user_settings`, contas e dicas lidos uma vez por requisição; Metas, Meta e Cartão sem leitura dupla; Patrimônio, Início, relatórios, Ajustes e Extrato com leituras em paralelo; sessão e usuário numa query (`advanced.database.joins`).
- [x] **Taxas com `'use cache'`** (`rates`, `cacheLife('hours')`, invalidada pelo cron diário).
- [x] **Índices** (migração 0019): `txn_import`, `txn_installment_plan` e `txn_user_expense_created`.
- [x] Doc 01 §8 corrigido (sem cache de finanças por pessoa); doc 02 §3.8, §5.17 e §9.6 atualizados.

### Texto a 200% em 360 px (versão 0.12.2) — 18/11/2026

- [x] **Nova transação**: o rodapé com "Salvar" fica fixo no fim da folha a 200% (`stickyFooter` em `sheet.tsx`); se cobriria o tipo e o valor ao abrir, volta a rolar com o conteúdo: fixo a partir de 390 × 844, ainda no fim da rolagem a 360 px de largura.
- [x] **Chip de variação do Saldo**: ícone, valor e mês no mesmo fluxo de texto, em vez de três linhas.
- [x] **Telas de entrada** (`/entrar`, `/primeiro-acesso`, `/recuperar`, `/convite`): textos em `rem`; `e2e/entrada-texto-grande.spec.ts`.
- [x] **Gráfico de poupança**: rótulos do gráfico de linha com margem em `rem` e `data-fit-obstacle`.
- [x] **Skeletons**: alturas do admin em `rem` e degraus em `rem` dos blocos do Início para 200% em 360 px; `e2e/skeleton-200.spec.ts` compara cada skeleton com o bloco carregado.
- [x] **Chip "sugerida"**: o leitor de tela lê "Mercado, sugerida"; **404**: título hifenizado, sem quebrar no meio da palavra.
- O que ficou: "23. Modal de lançamento" e "Acessibilidade — depois".

### Observabilidade (versão 0.10.0) — 17/11/2026

Sentry opcional e log estruturado de acesso (docs/04 M-5). Sem migração. Variáveis novas: `SENTRY_DSN` e `NEXT_PUBLIC_SENTRY_DSN` (opcionais).

- [x] **Sentry opcional** (`@sentry/nextjs` 11.13.0), carregado só com DSN: sem DSN, nenhum byte no navegador e nada muda em dev, testes e build. Sem tracing, replay, source maps nem `sendDefaultPii`.
- [x] **Scrubber** (`src/lib/observability/scrub.ts`): `beforeSend` e `beforeBreadcrumb` sem valores, descrições, observações, e-mails, tokens, cookies, corpos nem query strings; `/convite/<token>` vira `/convite/[token]`. Origem do Sentry na CSP (`connect-src`), derivada do DSN público.
- [x] **Log JSON de acesso**: login (sucesso e falha), troca de senha, bloqueio do limitador, primeiro acesso, recuperação e convite, com e-mail e IP só como HMAC e o país da Vercel.
- [x] **Cron diário** no Sentry Crons (monitor `daily-job`: falha e execução perdida) e captura dos passos que falharam; erros de Server Action e das telas de erro também vão ao Sentry.
- [x] Testes: unidade (DSN, scrubber, linha de log, eventos de auth, monitor do cron), integração (`auth.integration.test.ts`) e rota do cron (`route.test.ts`). O que ficou: "S8. Observabilidade: o que ficou de fora".

### Passkey obrigatória para administradores (versão 0.9.0) — 17/11/2026

Tarefa S4 (M-1 da auditoria). Migração `0017_session_passkey_verified`; sem flag nem variável nova.

- [x] **Sessão**: `session.passkey_verified_at`, carimbado só por `/passkey/verify-authentication`; `/update-session` desligado; reconfirmar encerra a sessão de senha anterior do aparelho.
- [x] **Servidor**: `requireAdmin(rota)` e `adminAction` (`getAdmin()`) exigem o carimbo; administrador com passkey e sessão de senha não cadastra nem remove passkeys.
- [x] **Telas**: `/ajustes/seguranca/admin` (cadastrar ou confirmar), linha em Ajustes › Administração e aviso em Segurança. Quem não é administrador continua com 404.
- [x] Testes: unidade (`second-factor.test.ts`), integração (`admin-second-factor.integration.test.ts`) e e2e (`admin-passkey.spec.ts`, com autenticador virtual no `auth.setup.ts`).
- [x] Docs: README (inclusive Trocar de domínio), doc 01 §11, doc 02 §6.17, `docs/04-seguranca.md`.

### Login mais duro (versão 0.8.0) — 17/11/2026

Achado M-2 da auditoria (`docs/04-seguranca.md`). Sem migração; sem flag (endurecimento sempre ligado).

- [x] **Limite por e-mail**: 10 tentativas em 15 min por e-mail (hash em `rate_limit`), zerado por um login bem-sucedido, convite, redefinição ou recuperação; a passkey não conta. 429 `LOGIN_LOCKED` com `retryAfter`.
- [x] **Senhas vazadas**: Pwned Passwords por k-anonimato, tempo limite de 2,5 s, falha aberta, `PASSWORD_LEAK_CHECK` (`on` por padrão, `off` em testes e e2e). Vale no primeiro acesso, no convite e na redefinição, na recuperação e na troca em Ajustes › Segurança.
- [x] **Textos**: erro no campo Senha, apoio nos campos de senha nova, mensagem do bloqueio com o tempo de espera.
- [ ] **Depois**: limpar periodicamente as linhas antigas de `rate_limit`; testes das actions de convite e recuperação com senha vazada (hoje cobertas pelo domínio, pelo hook e pelo e2e do convite com a checagem desligada).

### Lançamento por texto: aprender regras e selo “sugerida” (versão 0.7.0) — 16/11/2026

Salvar uma despesa ou receita cuja categoria veio do "Preencher" ensina `categorization_rules`. Atrás da flag `lancamento_por_texto`. Sem migração.

- [x] **Domínio**: `learnCategoryRule` (`category-rules.ts`) em `createTransaction`, na mesma transação; correção troca a regra, aceite soma `hits`, limite de 500 por pessoa.
- [x] **Sugestor** (também na importação): regra exata, histórico igual, regra contida, parecido; `learnablePattern` e `ruleLearning` puros.
- [x] **Tela**: selo "sugerida" no chip da categoria, derivado do que o "Preencher" pôs.
- [x] Testes: unidade, integração (`entry-text.integration.test.ts`) e e2e (`lancamento-por-texto.spec.ts`, inclusive a 200% em 360 px). O que ficou: "21. Lançamento por texto: o que ficou de fora".

### Imagem de pré-visualização e splash do iOS (versão 0.6.0) — 16/11/2026

Sem migração, flag ou variável nova. Parte da tarefa 24b.

- [x] **Imagem Open Graph e Twitter** (`/opengraph-image`, `/twitter-image`, 1200x630, escura, com a marca e "Seu dinheiro no prumo."); `metadataBase` vem de `appOrigin()` e `openGraph` na layout e na homepage.
- [x] **Splash do iOS** (`/splash/dark-{largura}x{altura}.png`, 10 tamanhos de iPhone em retrato, só escuro) ligado por `apple-touch-startup-image`.
- [x] `proxy.ts` deixa as três rotas passarem sem sessão (crawlers e o iOS vão sem cookie). Testes em Vitest e em `e2e/homepage.spec.ts`.

### Lançamento por texto: aviso de conta só quando parece conta (versão 0.5.6) — 16/11/2026

- [x] "Não achei a conta “X”" só quando “X” é um meio de pagamento (pix, débito, carteira, bancos conhecidos) ou fica a uma letra de uma palavra do nome de uma conta; "na praia" e "no shopping" ficam na descrição, sem aviso (`parse.ts`, `parse.test.ts`).
- [x] Campo "Escrever o lançamento" a 200%: já tinha largura útil (`e2e/teclado-folha.spec.ts` passa); item tirado das pendências da 23.

### Login e recuperação em produção (versão 0.5.2) — 15/11/2026

Sem migração ou flag. Variáveis novas, opcionais: `PASSKEY_RP_ID`, `BETTER_AUTH_TRUSTED_ORIGINS`.

- [x] **Origem e rpID por env** (`auth-origins.ts`): `BETTER_AUTH_URL`, ou o domínio de produção da Vercel, ou localhost; origens confiáveis e rpID das passkeys normalizados.
- [x] **Login** distingue senha errada de falha de origem, rede ou servidor ("Não foi possível entrar agora. Tente de novo em instantes."); passkey cancelada fica quieta.
- [x] **Token com menos de 32 caracteres** fecha `/recuperar` e `/primeiro-acesso` (404, motivo no log) em vez de quebrar a página.
- [x] Testes: `auth-origins`, `env`, `login-errors`, `proxy` (Vitest). Fica de fora: teste de integração das actions de recuperação e primeiro acesso com token curto.

### Crédito do autor (versão 0.5.4) — 16/11/2026

Pedido do dono: "Feito por Victor Gabriel", com link para o GitHub dele (nova aba), no rodapé da homepage e em Ajustes › Sobre (`src/components/brand/author-credit.tsx`). No roadmap de segurança, S9 fechada: as contas continuam só por convite.

### Auditoria de segurança (versão 0.5.3) — 16/11/2026

Pedido do dono para o beta e os planos. Relatório e roadmap em `docs/04-seguranca.md`: nenhum achado crítico; corrigidos a dependência de produção com vulnerabilidade alta (`@vercel/functions` 3.11.3, pelo lockfile), o Dependabot (`.github/dependabot.yml`) e a auditoria de dependências no CI; o resto virou as tarefas S1 a S12.

### Nova transação com o teclado (tarefa 23, versão 0.5.1) — 15/11/2026

Só cliente. Sem migração, flag ou variável nova.

- [x] **Folha acompanha o teclado do iOS** pelo `visualViewport` (`useKeyboardInset`, `keyboardInset`): `--sheet-kb`, `--sheet-vvh` e `data-keyboard` só com teclado; campo focado 24 px acima dele (`scroll-padding`). Vale para todas as folhas; no Android nada muda.
- [x] **Tipo e valor fixos no topo** da Nova transação (`top` e `pinTop` do `SheetContent`), teclado próprio no rodapé (encaixado) ou logo abaixo do valor (empilhado: texto grande, tela curta), `useKeypadDock`/`keypadFits`. O campo de texto e o "Rascunho restaurado" desceram para abaixo do valor.
- [x] Testes: unidade (`viewport-inset.test.ts`, com fast-check) e `e2e/teclado-folha.spec.ts` (360 × 560, 360 × 640 e 430 × 932, 100% e 200%; teclado do iOS falso e do Android por viewport menor; outra folha; axe a 200% nos dois temas). Detalhes: doc 02 §5.14, §6.5 e §7.4. O que ficou: "23. Modal de lançamento" e "Acessibilidade — depois".

### Rebranding e homepage (tarefa 24, versão 0.5.0) — 15/11/2026

Sem migração, flag ou variável nova.

- [x] **Marca Prumo**: nome, tagline "Seu dinheiro no prumo.", símbolo (o "p" que é fio de prumo) no selo, nos ícones do app (`any`, `maskable`, `apple`), no ícone monocromático do manifesto e no badge do push; textos, metadados, convite, push, CSV (`prumo-lancamentos-…`) e novidade `novidade-prumo`. Regras de uso da marca em doc 02 §1.
- [x] **Homepage pública** em `/` (doc 02 §6.19): estática, sete partes, cartões de exemplo, fio ligado à rolagem, movimento reduzido e sem JavaScript; `proxy.ts` e `safeRedirectPath` mandam quem tem sessão para `/inicio`; controle Escuro/Claro só do aparelho (`useDeviceTheme`).
- [x] Testes: `model.test.ts` e `manifest.test.ts` (Vitest), `guards.test.ts`, e `e2e/homepage.spec.ts` (conteúdo, só Entrar, movimento normal e reduzido, sem JavaScript, tema, ícones e manifesto, axe em dois temas e dois tamanhos, texto a 200%, redirect com sessão). Specs antigos ajustados ao nome novo.
- Fica de fora: ver "24b. Prumo: o que ficou de fora".

### Retrospectiva: animações que se vejam (tarefa 22) — 15/11/2026

Diagnóstico: a Abertura nascia parada (`AnimatePresence initial={false}` bloqueava os filhos), o número contava enquanto a parte ainda estava invisível e `useCountUp` reiniciava a cada render (cauda longa), e os tempos eram discretos demais. Sem migração, flag ou variável nova.

- [x] **Abertura anima** (a parte monta depois da hidratação), troca de parte de 360/200 ms com 48 px, `Reveal` de 480 ms, stagger de 100 ms, contagem de 1 s que começa com o número visível, barras de 800 ms, anéis de 1 s e pulsos únicos; tempos só em `motion.ts`.
- [x] **`countUpAt`** (puro, `src/components/money/count-up.ts`) e `useCountUp` com `delayMs` e `ease` fora das dependências do efeito.
- [x] Testes: `count-up.test.ts` (fast-check), `motion.test.ts` e e2e em `retrospectiva.spec.ts` (Abertura anima, contagem termina no valor exato, nada se move com movimento reduzido, axe só depois de as animações terminarem, sem esperas fixas entre cliques). Doc 02 §3.8 e §6.12.
- Fica de fora: quem usa "Remover animações" (Android) ou "Reduzir movimento" (iOS) continua sem ver movimento, por desenho (só o fade de 120 ms); não há opção para forçar a animação.

### Retrospectiva do mês (tarefa 20b) — 15/11/2026

Nova tela `/retrospectiva?mes=AAAA-MM`, fora do shell: o mês que fechou contado em até 10 partes animadas, de avanço manual. Sem flag, sem migração, nada é gravado.

- [x] **Domínio** `src/server/domain/month-recap.ts` (`monthRecap`, `recapInvite`); `biggestExpenses` aceita uma janela.
- [x] **Telas**: player com teclado, toque e deslizar, modo discreto e movimento reduzido; convite no Início (dias 1 a 7, uma vez por pessoa no aparelho); botão "Ver a retrospectiva" no Fechamento; o Resumo mensal abre a retrospectiva; novidade `novidade-retrospectiva-do-mes`.
- [x] Testes: unidade (`model.test.ts`, `views.test.ts`), integração (`month-recap.integration.test.ts`, `reminders.integration.test.ts`) e e2e (`retrospectiva.spec.ts`, com axe nos dois temas; `/retrospectiva` entrou em `texto-grande.spec.ts`). Detalhes: README, doc 01, doc 02 §3.8, §6.3, §6.12 e §6.16, doc 03 §12. O que ficou: "20b. Retrospectiva: o que ficou de fora".

### Lançamento por texto (tarefa 21) — 14/11/2026

Um campo na Nova transação entende "café 12 no nubank ontem #viagem". Atrás da flag `lancamento_por_texto` (desligada por padrão). Sem migração.

- [x] **Parser puro** (`src/lib/entry-text`): etiquetas, conta, data, valor e descrição; testes de unidade e fast-check.
- [x] **Servidor**: `interpretEntryText` e `interpretEntryTextAction` (`flaggedAction`), categoria pelo sugestor extraído da importação (`category-suggest.ts`), etiquetas por `ensureTag`.
- [x] **Tela**: campo "Preencher" acima do valor (Despesa e Receita), mescla no rascunho (`text-entry.ts`), avisos em linhas de apoio.
- [x] **Novidade** `novidade-lancamento-por-texto` e flag no registro; a demo liga para a Ana.
- [x] **Testes**: unidade, fast-check, integração (`entry-text.integration.test.ts`) e e2e (`lancamento-por-texto.spec.ts`).

### Fechamento do mês (tarefa 20) — 14/11/2026

Nova aba **Fechamento** em Relatórios (`/relatorios/fechamento?mes=AAAA-MM`): a revisão do período financeiro que acabou, calculada na hora (nada é gravado). Sem feature flag, sem migração.

- [x] **Domínio** `src/server/domain/month-closing.ts` (`closingRange`, `monthClosing`): receitas e despesas pagas, a sobra, a sobra do mês anterior, orçamentos cumpridos e estourados, comparação com o mês anterior (tarefa 16), e, no último mês fechado, médias de 3 meses, o que já foi para caixinhas, assinaturas (17) e parcelas (15).
- [x] **Telas**: "Como foi {mês}", "Guardar a sobra" (abre Nova transação como transferência, preenchida), "Orçamentos de {mês}" com "Usar em {mês}" (grava o orçamento do mês atual), comparado ao mês passado, assinaturas e parcelas; seletor de mês sem "próximo mês" (`maxMonth`) e chip "Ver o último fechamento" (`currentLabel`).
- [x] **Avisos**: o Resumo mensal (sino e push) abre o fechamento do mês que fechou; novidade `novidade-fechamento-do-mes`.
- [x] Testes: unidade (`closing-model.test.ts` com fast-check, `closing.test.tsx`, `views.test.ts`, `month-switcher.test.tsx`), integração (`month-closing.integration.test.ts`) e e2e (`fechamento.spec.ts`; a demo ganhou o lançamento "Bônus" no último dia do mês anterior, para sobrar o que guardar). Detalhes: README, doc 01 §5, doc 02 §6.12 e §6.14, doc 03 §12. O que ficou: "20. Fechamento do mês: o que ficou de fora".

### Etiquetas (tarefa 18) — 14/11/2026

Etiquetas para juntar lançamentos de categorias diferentes, como os de uma viagem. Sem feature flag.

- [x] **Dados**: migração `0016_etiquetas` (`tags` com `archived_at`, `created_at`, nome de 1 a 30 caracteres e índice único sem caixa e sem acento; `transaction_tags_tag_id`; `recurrence_tags`).
- [x] **Domínio** `src/server/domain/tags.ts` (criar com restauração, renomear, arquivar, `findTagByName`, vínculos) e `tag-report.ts`; `src/lib/tags/name.ts` (puro); actions em `src/server/actions/tags.ts`.
- [x] **Lançamentos**: até 10 por despesa ou receita; parcelas e ocorrências herdam; a regra da recorrência guarda e o cron copia; edição com escopo ("Todos" numa recorrência muda só este e os pendentes).
- [x] **Telas**: Ajustes › Etiquetas, seletor em Nova transação e no detalhe, chip no Extrato (`?etiqueta=`), aba Etiquetas e detalhe em Relatórios, coluna no CSV.
- [x] **Dicas**: novidade `novidade-etiquetas`; dados de demo com etiquetas.
- [x] Testes: unidade (`name.test.ts` com fast-check, `tag-picker.test.tsx`, `messages.test.ts`, `statement.test.ts`, `entry.test.ts`, `quick-add.test.ts`, `views.test.ts`, `export.test.ts`), integração (`tags.integration.test.ts`, `tag-report.integration.test.ts`, `imports.integration.test.ts`, `admin.integration.test.ts`) e e2e (`etiquetas.spec.ts`). Detalhes: README, doc 01 §6, §7.2 e §8, doc 02 §6.4 a §6.6, §6.12, §6.14 e §10, doc 03 §12. O que ficou: "18. Etiquetas: o que ficou de fora".

### Correção: fatura atual do novo cartão — 14/11/2026

A "Fatura atual" informada ao criar um cartão ficava no saldo inicial, que nenhuma fatura somava: o limite caía e a fatura mostrava R$ 0.

- [x] `createAccount` grava o valor como lançamento de ajuste "Valor inicial da fatura" na fatura que recebe uma compra de hoje; o saldo inicial do cartão fica 0. `ensureInvoice` passou para `src/server/domain/invoices.ts`.
- [x] Migração `0015_card_opening_invoice` move o saldo inicial dos cartões existentes para esse lançamento, na fatura do dia da criação do cartão.
- [x] "Ajustar saldo" de cartão liga o ajuste à fatura atual.
- [x] Testes: integração (`card-opening.integration.test.ts`, com a migração) e e2e (`cartao-fatura-inicial.spec.ts`). Detalhes: doc 03 §9.4, doc 02 §6.7 e §6.8.

### Aviso "Gasto fora do padrão" (tarefa 19) — 14/11/2026

Aviso novo do cron diário, no sino e no push, ligado por padrão em Ajustes › Notificações: uma categoria principal que passa bem da média dos 3 meses anteriores até o mesmo ponto do mês ("Mercado está 40% acima da média"), uma vez por categoria e mês.

- [x] **Função pura** `categoryTrend`, `isUnusualSpending` e `findUnusualSpending` (`src/lib/finance/category-trend.ts`): +40% e +R$ 100,00 sobre a média, média de pelo menos R$ 50,00, do 7º dia em diante, com gasto nos 3 períodos anteriores.
- [x] **Consulta** `categorySpendingTrend` (`src/server/domain/category-trend.ts`): uma consulta, com as janelas de `comparisonWindows`, só da pessoa, sem cache, sem migração.
- [x] **Correção do `categoryInsight`** (Início): passou a usar `categorySpendingTrend`; antes, com o período anterior mais curto (início dia 1, 30/mar), a janela de fevereiro invadia março.
- [x] **Aviso** `unusual_spending` (`src/server/reminders.ts`, `loadUnusualSpending`): um por dia, com todas as categorias novas; `itemKeys` `{categoria}:{mês}` nos últimos 45 dias; sem R$ sem "Mostrar valores"; toque no Extrato da categoria ou em Relatórios › Categorias; prévia dos administradores; contagem na Rotina diária.
- [x] **Ajustes › Notificações**: linha "Gasto fora do padrão" (ícone `trending-up`), entre Próxima receita e Resumo semanal; skeleton dos Avisos com 7 linhas (189,5 px, 150 px a partir de `sm`). **Sino**: ícone `trending-up` em `cat-6`, ação "Ver gastos".
- [x] **Dicas**: novidade `novidade-aviso-gasto-fora-do-padrao` (`since` 14/11/2026, atrás de `notificacoes_push`). A demo dá à Ana um aviso lido no sino.
- [x] Testes: unidade (`category-trend.test.ts`, `messages`, `preferences`, `kinds`, `schedule`, `routine`, `reminder-settings`), integração (`category-trend.integration.test.ts`, `category-rollup.integration.test.ts`, `reminders-unusual-spending.integration.test.ts`, `reminders*.integration.test.ts`, `preferences`, `job-runs`) e e2e (`notificacoes`, `sino`, `tips`, `novidades-flags`).
- Decisões do dono: ligado por padrão; +40% e +R$ 100,00; média de pelo menos R$ 50,00; do dia 7; gasto nos 3 meses anteriores; sem insight novo no Início; várias categorias no mesmo aviso. O que ficou de fora está na seção 19, acima.

### Bloco "Assinaturas do mês" (tarefa 17) — 14/11/2026

Bloco novo do catálogo do Início (estreito, fora do padrão, com "Novo", atrás de `inicio_personalizavel`): as despesas que se repetem todo mês, quanto somam por mês, o próximo débito de cada uma e o selo "subiu R$ X".

- [x] **Consulta** `monthlySubscriptions` (`src/server/domain/subscriptions.ts`) e redução pura `summarizeSubscriptions` (`src/lib/home/subscriptions.ts`): sem cache, sem migração; infere pela recorrência de despesa mensal ativa; o aumento segue a regra dividida por "Este e os próximos".
- [x] **Bloco** `subscriptions-block.tsx` (até 5 linhas, selo, rodapé "e mais N", convite, modo discreto), skeleton medido e loader em `blocks.tsx`.
- [x] **Dicas**: novidade `novidade-inicio-assinaturas` (`since` 14/11/2026).
- [x] Testes: unidade (`subscriptions.test.ts` com fast-check, `subscriptions-block.test.tsx`, `blocks.test.ts`, `layout.test.ts`, `customize-sheet.test.tsx`, `home-skeleton.test.tsx`), integração (`subscriptions.integration.test.ts`, `blocks.integration.test.tsx`, `preferences.integration.test.ts`) e e2e (`inicio-personalizavel.spec.ts`, `tips.spec.ts`, `novidades-flags.spec.ts`). Detalhes: README, doc 01 §8, doc 02 §6.3 e §6.16, doc 03 §10.1. O que ficou: "17. Assinaturas do mês: o que ficou de fora".

### Bloco "Comparado ao mês passado" (tarefa 16) — 14/11/2026

Bloco novo do catálogo do Início (estreito, fora do padrão, com "Novo", atrás de `inicio_personalizavel`): o gasto pago do mês até hoje contra o mesmo ponto do mês anterior, no total e nas até 3 categorias que mais mudaram.

- [x] **Função pura** `comparisonWindows`, `compareAmounts` e `compareBreakdown` (`src/lib/finance/comparison.ts`, com Vitest e fast-check); reutilizável pelas tarefas 19 e 20.
- [x] **Consulta** `monthComparison` (`src/server/domain/month-comparison.ts`): sem cache, sem migração; uma consulta agrupada pela categoria principal, só da pessoa.
- [x] **Bloco** `month-comparison-block.tsx` e `month-comparison-model.ts` (textos puros), convites (nada para comparar, mês futuro), modo discreto, skeleton medido (`weight` 480) e loader em `blocks.tsx`.
- [x] **Dicas**: novidade `novidade-inicio-comparado-mes-passado` (`since` 14/11/2026).
- [x] Testes: unidade (`comparison.test.ts`, `month-comparison-model.test.ts`, `month-comparison-block.test.tsx`, `blocks.test.ts`, `layout.test.ts`, `customize-sheet.test.tsx`, `home-skeleton.test.tsx`), integração (`month-comparison.integration.test.ts`, `blocks.integration.test.tsx`, `preferences.integration.test.ts`) e e2e (`inicio-personalizavel.spec.ts`, `tips.spec.ts`, `novidades-flags.spec.ts`). Detalhes: README, doc 01 §8, doc 02 §6.3 e doc 03 §12. O que ficou: "16. Comparado ao mês passado: o que ficou de fora".

### Bloco "Parcelas a terminar" (tarefa 15) — 13/11/2026

Bloco novo do catálogo do Início (estreito, fora do padrão, com "Novo", atrás de `inicio_personalizavel`): as 3 compras parceladas que acabam primeiro, com o que falta pagar, as parcelas que restam, o mês em que acaba e quanto sai por mês.

- [x] **Consulta** `installmentsEnding` (`src/server/domain/dashboard.ts`) e função pura `summarizeInstallmentPlans` (`src/lib/home/installments-ending.ts`): lê as parcelas pendentes, não o plano; sem cache, sem migração.
- [x] **Bloco** `installments-ending-block.tsx` (linhas-link, rodapé "e mais N", convite, modo discreto), skeleton `h-89` (`weight` 280) e loader em `blocks.tsx`.
- [x] **Dicas**: novidade `novidade-inicio-parcelas-a-terminar` (`since` 13/11/2026).
- [x] Testes: unidade (`installments-ending.test.ts`, `installments-ending-block.test.tsx`, `blocks.test.ts`, `layout.test.ts`, `customize-sheet.test.tsx`, `home-skeleton.test.tsx`), integração (`installments-ending.integration.test.ts`, `blocks.integration.test.tsx`, `preferences.integration.test.ts`) e e2e (`inicio-personalizavel.spec.ts`, `tips.spec.ts`, `novidades-flags.spec.ts`). Detalhes: README, doc 01 §8 e doc 02 §6.3. O que ficou: "15. Parcelas a terminar: o que ficou de fora".

### Bloco "Maior gasto da semana" (tarefa 14) — 13/11/2026

Bloco novo do catálogo do Início (estreito, fora do padrão, com "Novo", atrás de `inicio_personalizavel`): as 3 maiores despesas pagas dos últimos 7 dias, com atalho para o Extrato.

- [x] **Consulta** `biggestExpenses` / `topExpensesWindow` (`src/server/domain/dashboard.ts`): sem cache, sem migração; fatura, transferências, ajustes, receitas, pendentes e apagados ficam fora.
- [x] **Bloco** `top-expenses-block.tsx` (linhas de `TransactionRow`, convite, modo discreto), skeleton medido (`weight` 270) e loader em `blocks.tsx`.
- [x] **`TransactionRow`**: o nome acessível não repete o dia quando o `subtitle` já o traz.
- [x] **Dicas**: novidade `novidade-inicio-maior-gasto-semana` (`since` 13/11/2026).
- [x] Testes: unidade (`blocks.test.ts`, `layout.test.ts`, `top-expenses-block.test.tsx`, `transaction-row.test.tsx`, `home-skeleton.test.tsx`), integração (`top-expenses.integration.test.ts`, `blocks.integration.test.tsx`, `preferences.integration.test.ts`) e e2e (`inicio-personalizavel.spec.ts`, `tips.spec.ts`, `novidades-flags.spec.ts`). Detalhes: README, doc 01 §8 e doc 02 §6.3. O que ficou: "14. Maior gasto da semana: o que ficou de fora".

### Conta de benefício (vale-refeição e vale-alimentação) — 12/11/2026

Pedido do dono (12/11/2026): tipo novo "Benefício", fora do patrimônio por padrão, com linha própria no "Quanto dá para gastar por dia", fora do total.

- [x] **Tipo `benefit`** (migração `0014_conta_beneficio`, só o `ADD VALUE`; ícone `utensils-crossed`, cor `cat-4`, grupo "Benefícios", `?tipo=beneficio`). D1: "Incluir no patrimônio" começa desligado e é editável; Mudar o tipo não mexe nele.
- [x] **Regra única**: `benefit` em `NON_SPENDABLE_ACCOUNT_TYPES`; `isBenefitAccount`, `canPayInvoice`, `isDefaultEntryType` e `benefitPerDay` em `src/lib/finance`. Doc 03 §12.
- [x] **D2** nunca é a conta padrão da Nova transação; **D3** nunca paga fatura (`payInvoice`, `checkPaymentAccount`, `insertTransfer` e as listas de pagador); **D4** os avisos "Ontem você gastou", "Contas que vencem hoje" e Próximas contas incluem as despesas dele.
- [x] **Início**: linha por benefício em "Fora do total" (**D5** só benefício mantém o convite; **D6** total zerado com dinheiro no benefício mostra "Não sobra" e a faixa; **D7** sem linha "Em benefícios" no Saldo), "Contas no bloco" lista o benefício, skeleton com `BENEFITS_AFTER_ACCOUNTS_PX` = 33 e `BENEFITS_ALONE_PX` = 22 (24 dava 2 px a menos) e rodapé em `--daily-spend-foot`. Descrição da folha encurtada: "Escolha as contas que aparecem em cada dia. Esconder uma não muda o total."
- [x] **Contas**: nota no formulário e em Editar, "Criar benefício", selo no carrossel, legenda no detalhe, "Benefício · fora do patrimônio". **D8** a demo ganha "Vale-refeição" na Ana (R$ 480,00, fora do patrimônio).
- [x] **Dicas**: novidade `novidade-conta-beneficio` (`since` 12/11/2026).
- [x] Testes: unidade e fast-check (`spendable`, `spendable-by-account`, `block-settings`), componentes, integração (`benefit.integration.test.ts`, `blocks.integration.test.tsx`) e e2e (`beneficio.spec.ts`, `texto-grande.spec.ts`, `inicio-personalizavel.spec.ts`, `tips.spec.ts`). Corrigido de passagem: `sharing-actions.integration.test.ts` usava a data em UTC e falhava depois das 21h em Brasília.

Sem a flag: vale para todos. O que ficou de fora está na seção 13 acima.

### Quanto dá para gastar, por conta (tarefa 12) — 12/11/2026

Pedido do dono (12/11/2026). Decisões: uma linha por conta em cada cartão do dia (o total continua), a escolha de quais contas aparecem fica salva na conta (todos os aparelhos), os avisos seguem com o total.

- [x] **Cálculo puro** (`src/lib/finance/spendable-by-account.ts`): série por conta, fatura atribuída a quem paga (agendados da fatura, conta escolhida no cartão, último pagamento, sem conta), valor por dia por conta. Doc 03 §12 e §13.2.
- [x] **Conta que paga a fatura**: `credit_card_details.payment_account_id` passa a ser gravado e lido (edição do cartão); "Pagar fatura" abre nela. Corrige "No values to set" ao editar um cartão só com os campos do cartão (`updateAccount`).
- [x] **Dados** (migração `0013_gasto_por_conta`): `user_settings.home_block_settings`, `setDailySpendHidden` com checagem de posse e merge atômico.
- [x] **Leituras**: `paidByAccountDaySince` e `invoicePayersOf` uma vez por requisição; `cashFlowReport` usa a mesma leitura (resultado idêntico).
- [x] **Início**: linhas por conta, rótulo "Total", nota das faturas que entram só no total, folha "Contas no bloco" (`saveDailySpendAccountsAction`, atrás de `inicio_personalizavel`), skeleton (`HomeBlockFrame` › `dailySpend`, `--daily-spend-extra`).
- [x] **Dicas**: novidade `novidade-gasto-por-dia-por-conta`; demo com o cartão da Ana pago pela Conta principal.
- [x] **Ajustes de acessibilidade da revisão**: item do sino na barra lateral nomeado pelo texto visível (axe `label-content-name-mismatch`).

Detalhes que valem lembrar: uma conta mostra "Não sobra" sempre que o valor por dia dela é 0; pagamentos de fatura agendados para depois do fim do mês não são lidos (a fatura vai para o pagador do cartão); a nota das faturas sem conta só aparece com linhas visíveis; a 200% de texto um cartão do dia pode passar da largura da faixa e a faixa rola (aceito).

Testes: unidade e fast-check (`spendable-by-account.test.ts`, `block-settings.test.ts`), componentes (bloco, folha, edição do cartão, Pagar fatura, skeleton), integração (`blocks.integration.test.tsx`, `card-payer.integration.test.ts`, `preferences.integration.test.ts`) e e2e (`inicio-personalizavel.spec.ts`, `texto-grande.spec.ts` com uma quarta conta, `cartao-conta-pagamento.spec.ts`, `tips.spec.ts`, `novidades-flags.spec.ts`). Detalhes: README, doc 01 (`home_block_settings`, `payment_account_id`), doc 02 §5.17, §6.3, §6.8 e §6.16, doc 03 §12 e §13.2. O que ficou: "12. Quanto dá para gastar, por conta: o que ficou de fora".

### Caixinha compartilhada (tarefa 9) — 12/11/2026

Pedido do dono (10/11/2026), etapa C do compartilhado; decisões aprovadas em 12/11/2026: a caixinha é do grupo, cada pessoa resgata no máximo o que guardou, a parte no objetivo é igual por padrão e ajustável em percentual, e o lançamento nas contas de cada um é opcional ("Lançar no meu extrato").

- [x] **Lib** `src/lib/finance/shared-box.ts` (`projectSharedBox`, doc 03 §8.1) com fast-check: a soma das partes é o objetivo, quem não planeja fica sem data, coerência com `projectGoal` para uma pessoa só. Correção em `projectGoal`: a previsão além do ano 9999 virou "sem data" em vez de erro (planos de centavos quebravam a tela; vale para as metas próprias).
- [x] **Dados** (migração `0012_caixinha_compartilhada`): `shared_boxes` (com `target_split`), `shared_box_members`, `shared_box_entries`; avisos `box_activity` e `box_reached`.
- [x] **Domínio** `src/server/domain/sharing/boxes.ts` e `insertTransfer` extraído de `createTransfer`: criar, editar, arquivar, plano próprio, partes (criadora do grupo), guardar e resgatar com transferência opcional para a caixinha própria, Desfazer (as duas pernas) e limite do resgate sob trava.
- [x] **Telas**: abas Despesas · Caixinhas, `/compartilhado/[grupo]/caixinhas` e a caixinha (anel, projeção no plural, "Quem guarda", histórico), folhas Nova caixinha, Guardar, Resgatar, Mudar meu plano, Partes do objetivo e Desfazer; seção "Caixinhas compartilhadas" em Planejar › Metas; avisos no sino e no push; novidade "Guardem dinheiro juntos"; demo com "Viagem para Salvador" na Casa.
- [x] Testes: unidade e fast-check, componente (modelo de textos), integração (isolamento com a Carla, contas alheias recusadas, resgate acima do guardado, dois resgates ao mesmo tempo, Desfazer, `box_reached` uma vez, saída e conta excluída com dinheiro na caixinha, actions e push) e e2e (`e2e/caixinha-compartilhada.spec.ts`: criar com objetivo e prazo, plano, guardar com e sem transferência, o Bruno sem caixinha própria, limite do resgate, percentual, Desfazer pelo aviso e pela linha, arquivar e desarquivar, Metas, flag desligada, axe nos dois temas, 360 px a 200%).

Decisões além do plano: `target_split` (`equal` | `percent`) na caixinha; quem sai mantém o histórico ("Bruno (saiu)") mas deixa de contar no total e na projeção; não dá para desfazer um aporte já resgatado em parte; sem datas no futuro; "Chegou ao objetivo" no sino de todos e push só para os outros; a caixinha arquivada ainda abre, com Desarquivar; sem auditoria e sem tags de cache (as actions terminam com `refresh()`).

**Ficou para depois:** o campo de rendimento esperado (a coluna `expected_rate` existe, sem uso na tela); "guardar todo mês" automático (depende da recorrência de transferência); desfazer um aporte não corrige o aviso agregado do dia que os outros já receberam; dinheiro guardado na conta de outra pessoa.

### Despesas compartilhadas (grupos, ADR-13) — 12/11/2026

Tarefa 8 (etapa B). Decisões do dono (12/11/2026): grupo de até 6 pessoas com convite pelo e-mail e resposta neutra, o outro vê só o que alguém pôs no grupo, formas de divisão Iguais · Valores · Percentual · Cotas, saída livre com aviso, conta excluída vira "conta excluída" no grupo.

- [x] **ADR-13** (doc 01 §17 e §11.11) e a regra nova do CLAUDE.md: as tabelas compartilhadas são a única exceção ao isolamento, lidas só por membros ativos.
- [x] **Flag `financas_compartilhadas`** (desligada por padrão; a demo liga para a Ana e o Bruno) e a novidade "Divida despesas com outra pessoa".
- [x] **Dados** (migração `0011_compartilhado`): `share_groups`, `share_members` (`user_id` com `ON DELETE SET NULL`, a única FK sem cascade), `shared_expenses`, `shared_expense_shares` e `share_settlements`; auditoria `share.*` e sete tipos de aviso.
- [x] **Motor** (doc 03 §14): divisão pelo maior resto (`split.ts`) e saldo e plano de acerto (`settle.ts`), com fast-check.
- [x] **Domínio e actions**: grupos, convites (limites por pessoa e por par, 6 pessoas), aceitar e recusar, sair e tirar, despesas (retrato do lançamento próprio, edição, tirar e desfazer, "Atualizar"), acertos (conferidos na transação, parciais valem, Desfazer) e `deliverPushes` depois do commit.
- [x] **Telas**: `/compartilhado` (convites, grupos, vazio, Novo grupo), `/compartilhado/[grupo]` (saldo, mês, lista por dia, Pessoas, Adicionar despesas do extrato em lote ou nova, detalhe, editor de divisão, Marcar como acertado, Acertar contas), "Dividir" no detalhe do lançamento, bloco "Compartilhado" no Início, item na barra lateral e linha em Ajustes › Organização; avisos de grupo no sino (Aceitar e Recusar) e no push.
- [x] Testes: unidade e fast-check (`split`, `settle`, rótulos e textos, editor de divisão, frase do saldo), integração contra o PGlite (isolamento com uma terceira conta em toda função, convites neutros e vencidos, concorrência de aceites e de acertos, saída e exclusão de conta, notificações agregadas; `sharing-actions.integration.test.ts` com a flag, os limites de convite e `deliverPushes`; rota `/api/notificacoes` com avisos de grupo) e e2e (`e2e/compartilhado.spec.ts`: Ana e Bruno, cada forma de dividir, lote com busca de categoria, o que o Bruno não vê, aviso ao sair, acerto, flag desligada, axe nos dois temas, 360 px a 200%).

**Ficou para depois:** dividir **por renda** (percentual sugerido pela renda que cada um digita no grupo) e **por item**; **regra automática** ("toda despesa de Mercado entra"); **compra parcelada inteira** de uma vez (hoje cada parcela entra como lançamento); sincronizar a despesa do grupo quando o lançamento muda (hoje só a nota "Desatualizada" com "Atualizar"); moedas e anexos; tempo real (a caixinha compartilhada, tarefa 9, foi entregue em 12/11/2026).

### Sino de notificações — 12/11/2026

Etapa A das tarefas 8 e 9 (central de avisos antes dos convites para dividir despesas). Decisões do dono (12/11/2026): avisos do cron gravados no sino mesmo sem aparelho, número do ícone pelas não lidas do sino, dispensar sem apagar a linha, tempo real fica para depois.

- [x] **Flag `central_notificacoes`** (desligada por padrão; a demo liga para a Ana e o Bruno) e a novidade "Notificações num lugar só" (só em Ajustes › Novidades).
- [x] **Tabela `notifications`**: `dismissed_at` e índice `(user_id, created_at)` (migração `0010_central_notificacoes`); `payload.amounts` para o modo discreto.
- [x] **Domínio e rota**: listar, contar, marcar como lido (por ids ou até uma data), dispensar e restaurar (`src/server/domain/notifications.ts`), `GET /api/notificacoes` (sessão, flag, cursor, `limite=0`) e registro de tipos `src/lib/notifications/kinds.ts` (ações por tipo, modo discreto, tipos por flag, espaço para convites das tarefas 8 e 9).
- [x] **Sino**: botão no Início (com selo, "9+"), item na barra lateral, folha com Hoje / Esta semana / Antes, ação direta, "Marcar como pago", marcar uma ou todas como lidas, dispensar (X ou deslizar) com Desfazer, estados vazio, carregando e erro; toque no aviso do celular marca como lido (`?aviso=`).
- [x] **Avisos do cron no sino sem aparelho** (`bellOnly` na Rotina) e **número do ícone** pelas não lidas do sino: abrir o app não o zera com a flag ligada.
- [x] Testes: unidade (`center`, `kinds`, `withNoticeParam`, componentes do sino, do item da barra e da folha), integração contra o PGlite (domínio com isolamento entre contas, rota, avisos do cron, sync do aparelho, flag) e e2e (`e2e/sino.spec.ts`, `tips.spec.ts`, `novidades-flags.spec.ts`; axe nos dois temas, 360 px a 200%, desktop, flag desligada).

- [x] **Correções da verificação**: tocar num aviso abre o destino depois que a folha fecha (`afterSheetsClose`, Voltar desfaz); o "Desfazer" de um toast recebe o toque com qualquer folha aberta (Sino, Flags, Personalizar o Início) sem fechar a folha.

**Ficou para depois:** tempo real (a contagem atualiza ao voltar ao app); avisos de orçamento 80%/100%, meta atingida e fatura fechando; os convites das tarefas 8 e 9 (o registro de tipos já tem o espaço); o "Marcar como pago" não tem teste de e2e que clica (pagar o Condomínio mudaria as telas dos testes seguintes); só unidade e integração.
### Alerta de conta que vence em dia não útil — 12/11/2026

Tarefa 11, com as decisões do dono (12/11/2026): dias não úteis pelo calendário bancário; "Venceu" só depois do próximo dia útil (D2); aviso push com interruptor próprio, ligado por padrão, no último dia útil antes, uma vez por conta; só feriados nacionais por enquanto.

- [x] **Calendário de dias úteis** puro (`src/lib/finance/business-days.ts`): Páscoa, feriados nacionais fixos e móveis, Carnaval (segunda e terça), Sexta-feira Santa, Corpus Christi, 31/12 sem expediente bancário; Quarta-feira de Cinzas e 24/12 são úteis. Próximo e anterior dia útil, `nonBusinessDue`, `isInGrace` (doc 03 §10.3).
- [x] **Feriados da BrasilAPI** no cron diário (passo `syncHolidays`, tabela `holidays`, migração `0009_feriados`): anos atual e seguinte, a cada 30 dias, tempo limite de 5 s e uma nova tentativa, mínimo de 9 feriados válidos, nada é apagado com resposta ruim. O calendário efetivo é sempre o cálculo próprio somado ao que a API trouxe; nenhuma chamada externa em render.
- [x] **Flag `alerta_dia_nao_util`** (desligada por padrão; a demo liga para a Ana, com um "Condomínio" no próximo sábado) e a novidade "Vencimento em dia não útil".
- [x] **Nota no app**: Início › Próximas contas, Extrato (linha, nome acessível e folha de detalhe) e fatura do cartão, em texto de informação (`fg-3`), sem valores. A texto grande ou em linha estreita a nota desce para baixo da linha toda (`placement`, container query `@max-tight`).
- [x] **"Prazo até seg, 16 nov"** (âmbar) no lugar de "Venceu" entre o vencimento e o próximo dia útil: Início, Extrato, detalhe e fatura ("Fechada"); o aviso de conta vencida espera esse dia. Só apresentação.
- [x] **Aviso "Vencimento em dia não útil"** (interruptor com ícone `CalendarX` em Ajustes › Notificações, só com a flag): no último dia útil antes, uma vez por conta; o "Contas a vencer" do mesmo dia leva a nota e o aviso novo não repete a conta. Conta na Rotina, na prévia dos administradores e no número do ícone. Com a flag desligada, o valor salvo do interruptor fica guardado.
- [x] Testes: unidade e fast-check (`business-days`, `due-day`, `brasilapi-holidays`, seleção e mensagens dos avisos, preferências, Rotina, dicas, componentes), integração contra o PGlite (`holidays`, `reminders-non-business`, Início, preferências, `job-runs`) e e2e (`e2e/dia-nao-util.spec.ts`, `notificacoes.spec.ts`, `novidades-flags.spec.ts`, axe nos dois temas, 360 px a 200%). O estado âmbar "Prazo até …" só nos testes de unidade e integração, com data fixa (o relógio do e2e é o real).

**Ficou para depois:**

- **Feriados estaduais e municipais** (os bancos fecham neles): escolher a cidade dos pagamentos em Ajustes e usar uma API com token (Invertexto ou Feriados API), com variável de ambiente nova e `scope` "BR-UF-IBGE" na mesma tabela `holidays`. Nager.Date cobre alguns estaduais.
- A nota no **detalhe da conta** (`/contas/[id]`) e nos lançamentos da fatura: o campo opcional já serve, só falta anotar na página.
- **Receita (salário) em dia não útil** e "Próxima receita" ajustada.
- O **status gravado da fatura** e a previsão por dia útil: hoje só a apresentação muda.
- O aviso na central do sino já existe (entregue em 12/11/2026, abaixo).

### Bloco "Quanto dá para gastar por dia" — 10/11/2026

Bloco novo do catálogo do Início (largo, fora do padrão, com "Novo"): para cada um dos próximos 14 dias (até o fim do mês financeiro), o menor saldo previsto das contas para gastar dividido pelos dias que faltam, em cartões lado a lado numa faixa que rola dentro do bloco (hoje primeiro, com destaque e `aria-current="date"`; região focusável para o teclado). O orçamento não entra na conta: vale o saldo de hoje mais as despesas e receitas agendadas, com as faturas de cartão como despesa agendada. Estados: não sobra (com a falta, ou sem saldo), sem contas para gastar, último dia do mês (1 cartão). Decisões do dono: dias até o fim do mês financeiro, 14 dias; em 11/11/2026, sem o teto do orçamento (a nota do card Orçamento "O saldo previsto não cobre o mês" também saiu) e na horizontal em vez da lista com barras (tarefa 10, mesma branch e PR #12). Novidade "Quanto dá para gastar por dia" (`when: { flag: "inicio_personalizavel" }`).

Testes de unidade e fast-check (`src/lib/finance/spendable-by-day.test.ts`), integração (`src/app/(app)/inicio/blocks.integration.test.tsx`), componentes e skeleton, e2e (`e2e/inicio-personalizavel.spec.ts`, `texto-grande.spec.ts`, `tips.spec.ts`, `novidades-flags.spec.ts`). Detalhes: README, doc 02 §5.17 e §6.3, doc 03 §11 e §12.

**Ficou para depois:** marcar a próxima receita na lista do bloco.

### Administração › Rotina diária — 10/11/2026

Em produção o `CRON_SECRET` não estava definido e o cron respondia sempre 401, sem rastro. Agora:

- [x] **Origem da execução** no `job_runs.report` (`trigger`: cron, manual, admin) e **linha "Recusada (segredo)"** quando a Vercel chama e a rota recusa (no máximo uma por hora).
- [x] **Tela Administração › Rotina** (`/admin/rotina`, item em Ajustes › Administração): aviso de saúde do cron, configuração sem segredos, 14 últimas execuções com os passos em português e o botão **Rodar agora** (uma por vez, uma a cada 2 minutos, auditado como `job.run_manual` na Atividade).
- [x] Texto do passo pulado sem "fase F2/F3"; `SegmentedLinks` quebra de linha a 200% em vez de sobrepor as abas.

Testes de unidade (`src/lib/admin/routine.test.ts`, `activity.test.ts`, `runner.test.ts`), integração contra o PGlite (`src/server/domain/job-runs.integration.test.ts`: lista, configuração, Rodar agora, rota do cron) e e2e (`e2e/rotina.spec.ts` com axe no escuro e no claro). Detalhes: README (Cron diário), doc 01 §9 e §11.9, doc 02 §6.17.

### Caixinha: novo tipo de conta — 06/11/2026

Decisões do dono (06/11/2026): **D1** linha "Guardado em caixinhas" no Saldo e nota no "(i)"; **D2** Poupança e Investimento continuam como hoje; **D3** meta ligada à caixinha; **D4** despesa ou receita direto na caixinha permitida, mas ela nunca é a conta padrão (Nova transação e importação); **D5** mudar o tipo de uma conta que não é cartão; **D6** "Guardar" e "Resgatar" no detalhe; **D7** sem flag; **D8** grupo "Caixinhas" em Contas; **D9** saldo inicial sem negativo.

- [x] **Tipo `savings_box`** ("Caixinha", ícone `vault`, cor `cat-6`): migração `0008_caixinha` só com o `ADD VALUE`, formulário (`?tipo=caixinha`), grupo e selo, detalhe com legenda.
- [x] **Regra única** `isSpendableAccount` (`src/lib/finance/spendable.ts`): os três `isLiquid` e o SQL da variação do mês saíram; `spendableAccountsOf` lê uma vez por requisição. Saldo, previsto, Fluxo (relatório e bloco), Resumo do dia e Próxima receita deixam a caixinha de fora; o patrimônio a soma.
- [x] **Saldo**: "Guardado em caixinhas" e nota no "(i)"; textos do Fluxo dizem "sem cartões e caixinhas".
- [x] **Mudar o tipo** em Editar (sem cartão), **Guardar** e **Resgatar** (`openQuickAdd(kind, preset)`) e a novidade `novidade-caixinhas`.
- [x] Testes: unidade (regra com fast-check, metadados, `defaultAccountFor`, store), integração (`savings-box.integration.test.ts`, bloco Saldo, avisos com caixinha) e e2e (`e2e/caixinha.spec.ts`: criar, guardar, resgatar, axe nos dois temas, arquivar).

### Categorias: mesclar, arquivar com mover, ordenar e detalhe — 06/11/2026

Tarefas 5 e 7, com as decisões do dono (06/11/2026):

- [x] **Mesclar categorias**: lançamentos (pagos, agendados, excluídos e parcelas), recorrências, regras de importação e orçamentos vão para o destino; a origem fica **arquivada e vazia**, não apagada. Uma mãe leva as subcategorias para dentro da principal escolhida; mãe em subcategoria e nome de subcategoria repetido são recusados com o motivo. Sem Desfazer: a folha diz a contagem.
- [x] **Arquivar passando os lançamentos** ("Quer passar as despesas desta categoria para outra?"): "Não" mantém os lançamentos na arquivada, com Desfazer (e o toast do Desfazer agora confirma a restauração); "Sim" move tudo da categoria e das subcategorias ativas para um destino só, sem Desfazer. O orçamento da origem se soma ao da principal do destino em todos os meses.
- [x] **Mudar a ordem** (Despesas e Receitas): "Subir" e "Descer" na árvore, a mãe com as filhas, Desfazer; vale nas listas de escolha, nos orçamentos, no extrato e na lista "Todas" da Nova transação.
- [x] **Detalhe da categoria** em Relatórios › Categorias: divisão por subcategoria (arquivada e "Sem subcategoria"), mês a mês, o que mais pesou e atalho para o Extrato; o ranking de Categorias, a Visão geral e o bloco do Início abrem o detalhe.
- [x] **Folha que rola por inteiro** a texto grande (`flowFooter`), "Mais ações" na folha de edição e novidade `novidade-categorias-organizar`.

Testes: unidade (`order`, `hierarchy`, `messages`, `views`), integração (`category-moves.integration.test.ts`: mover, mesclar, arquivar com mover, ordem, contagens e detalhe, com isolamento entre contas) e e2e (`categorias.spec.ts`, `relatorios-categoria.spec.ts`, `texto-grande.spec.ts`).

### Acessibilidade e textos — 06/11/2026

Achados do `qa-ui-ux` nas Notificações (05/11/2026) e as decisões do dono:

- [x] **Texto a 200% em 360 px**: nenhuma tela rola para o lado, nenhum valor sai do cartão, nada fica sob um interruptor. `Money` encolhe até 50% (valor sempre exato); linhas de lista quebram em até 2 linhas abaixo de 16 rem de contêiner; botões, selos e segmented crescem em vez de cortar; cabeçalhos, `MonthSwitcher`, grades, carrossel, simulador e gráficos se ajustam. Tetos para o que não é texto: `--target`, `--tab-bar-h`, `--tab-icon`, `--fab`, `--switch-*`, `--row-icon`, `--avatar`.
- [x] **Barra inferior só com ícones** (rótulo `sr-only`) quando não cabe; barra até 80 px e "+" até 60 px.
- [x] **`Switch` único** (`src/components/ui/switch.tsx`) com trilha desligada de 3:1 nos dois temas (`--switch-off`) e `SettingRow` para as linhas de ajuste.
- [x] **Toast**: ação ("Desfazer") com 44 px.
- [x] **Concordância do toast das flags** pelo `grammar` do registro ("Notificações ligadas para Bruno.").
- [x] **Resumo "Agendados"** do Extrato: o "·" fica com a palavra anterior.
- [x] **Patrimônio** começa no primeiro registro (`trimToFirstRecord`), com "Seus registros começam em {mês}."
- [x] **CLS no Início a 1280 px**: item "Administração" em lista própria e skeleton de Próximas contas na forma do conteúdo.
- [x] **Valores a partir de R$ 1 mi** inteiros nos cartões.

Testes: unidade (`fit`, `title-fit`, `labels`, `coverage`, `switch`, `setting-row`, resumo, botão, gráficos), integração (`blocks.integration.test.tsx`) e `e2e/texto-grande.spec.ts` (telas a 360 e 430 px, 100% e 200%; barra inferior; axe a 200% nos dois temas), mais o CLS e a concordância em `e2e/admin.spec.ts`. `e2e/layout.ts` compara a rolagem com a largura pedida do viewport: com `isMobile` o `innerWidth` cresce até o conteúdo e escondia o problema. Detalhes: doc 02 §3.1, §3.4, §3.5, §3.10, §4.2, §4.3, §5.1, §5.4, §5.13, §5.14, §5.15, §6.12, §6.17, §8 e §11. O que ficou: "Acessibilidade — depois".

### Início e Relatórios: melhorias — 05/11/2026

Pendências da etapa 2 do Início personalizável, com as decisões do dono (05/11/2026):

- [x] **`?mes=` nos relatórios por período** (Visão geral, Categorias, Patrimônio): chips e abas mantêm o mês; nota "Até {mês}" com "Voltar para hoje"; os blocos do Início e o aviso Resumo mensal abrem o relatório no mês certo. "Para onde foi o dinheiro" em outro mês leva a "Ver relatório" (`/relatorios/categorias?periodo=1&mes=…`), não mais ao extrato.
- [x] **"Sem registros em {mês}"** nos quatro blocos dos relatórios e nas telas de Fluxo e Patrimônio, para um mês que termina antes do primeiro lançamento não excluído ou da conta mais antiga, com "Ir para {mês}" (`firstRecordOn` em `src/server/domain/request-reads.ts`, regra pura em `src/lib/reports/coverage.ts`).
- [x] **Contraste das colunas em repouso** de Receitas × despesas (≥ 3:1 nos dois temas): tokens `--chart-3-rest` e `--chart-2-rest`; a seleção também aparece num traço sob o mês.
- [x] **Resumo do Patrimônio** sem variação: "ficou estável em R$ …".
- [x] **Rótulos do Fluxo** não terminam mais em preposição ("Mensalidade…").
- [x] **Skeleton por fase** em Receitas e Despesas, Orçamento, Para onde foi o dinheiro e Receitas × despesas por mês.
- [x] **axe no tema claro** (`e2e/inicio-personalizavel.spec.ts`): Início com os blocos dos relatórios, Fluxo em tabela, os relatórios e meses sem registros e futuro; o tema volta ao escuro no fim. `chooseTheme` agora é um só, em `e2e/theme.ts`.
- [x] **Barra inferior opaca** (`bg-surface`, sem desfoque) para o item ativo manter o contraste: desvio do doc 02 §3.7, documentado lá.

Testes de unidade (`views`, `coverage`, `model`, `cash-flow-model`, `home-skeleton`, `chart-tokens`, gráficos), integração contra o PGlite (`request-reads.integration.test.ts`, `blocks.integration.test.tsx`, `reminders.integration.test.ts`) e e2e. Detalhes: doc 02 §3.1, §3.7, §6.3, §6.12 e §9.4.

Ficou para depois, em "Acessibilidade — depois" (e entregue em "Acessibilidade e textos").

### Extrato: melhorias e subcategorias — 05/11/2026

Pendências do Extrato (04/11/2026) e o pedido do dono de criar subcategorias pelo app:

- [x] **"Limpar" à vista**: fora da linha rolável, no fim da linha de chips, a 360 e 430 px com os quatro filtros, a 100% e a 200%.
- [x] **Busca nas folhas de conta e de categoria** (mais de 8 opções, doc 02 §4.4), sem acento e pelo nome inteiro; o código da busca é compartilhado com a folha de categorias da Nova transação (`src/lib/format/search.ts`, `SheetSearch`).
- [x] **Valores inteiros a 200%**: resumo (nos três modos), linhas e total do dia quebram de linha em vez de cortar.
- [x] **Subcategoria arquivada** entra no filtro da mãe; categoria arquivada filtra pela URL (o link do ranking e o do insight, que caíam no Extrato sem filtro) e a folha tem o grupo "Arquivadas". O detalhe e o select de edição mostram "Mercado › Padaria (arquivada)", em vez de "Sem categoria".
- [x] **Subcategorias** (decisões do dono, 05/11/2026): um nível só, mesma pessoa e mesmo tipo da mãe; criar e mover em Ajustes › Categorias ("Subcategoria de"); arquivar a mãe arquiva as filhas, e o Desfazer restaura em par; categoria com orçamento neste mês ou nos próximos não vira subcategoria. **D1**: o orçamento fica só em categoria principal e soma as subcategorias. **D2**: relatórios, resumos e insights somam as subcategorias na mãe. Novidade "Subcategorias" (`novidade-subcategorias`, sem flag). Demo: Mercado › Feira e Mercado › Padaria (arquivada) para a Ana.
- [x] **Toque rápido numa folha reaberta enquanto a anterior sai**: o toque que começou antes da reabertura não fecha mais a folha nova (`src/components/ui/sheet.tsx`, para todas as folhas). O defeito real estava só no **detalhe do lançamento do Extrato** e na **Nova transação**; as telas que usam `useSheetTarget` (Categorias, Orçamentos, Metas, Flags, Usuários) não tinham, porque remontam o conteúdo com `key`.

Testes de unidade (`search`, `hierarchy`, `statementCategoryIds`, `filterOptionGroups`, mensagens de Categorias), integração contra o PGlite (`categories.integration.test.ts`: regras da mãe, concorrência, arquivar e restaurar em par, isolamento entre contas; `category-rollup.integration.test.ts`: orçamento e relatórios; filtro da mãe em `domain.integration.test.ts`) e e2e (`e2e/extrato-filtros.spec.ts`, `e2e/categorias.spec.ts` com axe no escuro e no claro, `tips.spec.ts`, `novidades-flags.spec.ts`). Detalhes: README, doc 01 (modelo de categorias), doc 02 §5.7, §5.8, §6.4, §6.5, §6.6, §6.14 e §6.16, doc 03 §11 e §12.

Ficou para depois, nas pendências abaixo: mesclar e reordenar categorias, o detalhe da categoria com subcategorias, valores a partir de R$ 1 mi a 200% e o "·" do resumo "Agendados".

### Notificações: avisos pelo cron diário — 05/11/2026

Pedido do dono (04/11/2026), conteúdo aprovado em 05/11/2026. O passo `sendReminders` envia, uma vez por dia entre 06:00 e 06:59 de Brasília, os avisos que cada pessoa ligou em Ajustes › Notificações › Avisos:

- [x] **Resumo do dia** (desligado por padrão): saldo em contas, o que vence hoje, quanto dá para gastar hoje pelo orçamento e quanto saiu ontem.
- [x] **Contas a vencer** (ligado; 1 dia antes): pendentes e faturas, com a antecedência escolhida (No dia · 1 dia · 3 dias); cada conta avisada uma vez antes e uma vez vencida (até 7 dias).
- [x] **Próxima receita** (desligado): todo dia nos 7 dias antes, com quanto dá para gastar por dia até lá (o menor entre a previsão e o "pode gastar por dia" do orçamento).
- [x] **Resumo semanal** (ligado): na segunda, a semana anterior, as categorias que mais pesaram e a comparação com a média das 4 semanas anteriores (só semanas com despesa).
- [x] **Resumo mensal** (ligado): no 1º dia do mês financeiro (`month_start_day`), o mês fechado e os orçamentos cumpridos e estourados.

Também entraram: "Mostrar valores nas notificações" (desligado por padrão: sem R$ na tela bloqueada), "Enviar prévia dos avisos" para administradores, o número no ícone que zera ao abrir o app, a limpeza dos avisos lidos há mais de 90 dias, a novidade "Avisos todo dia pela manhã" (`when: { flag: "notificacoes_push" }`) e a correção da nota "Vale só para este aparelho", que nunca aparecia. Tudo atrás da flag `notificacoes_push`; `job_runs` só com contagens.

Testes de unidade (`src/lib/notifications`, `spendablePerDay`, `compareToAverage`, datas), integração contra o PGlite (`src/server/reminders.integration.test.ts`: quem recebe, isolamento, execuções simultâneas, push com erro e aparelho removido, contas de uma semana inteira, prazo, `runDailyJob`, fuso do Havaí, número no ícone e prévia; preferências e action em `src/server/domain/preferences.integration.test.ts`) e e2e (`e2e/notificacoes.spec.ts` com axe no escuro e no claro, `tips.spec.ts`, `novidades-flags.spec.ts`). Detalhes: README (Notificações, Notificações no celular, Cron diário), doc 01 §6.3, §9, §10 e §11.10, doc 02 §6.14 e §10.3, doc 03 §12.

### Início personalizável (etapa 2): blocos dos relatórios — 05/11/2026

Quatro blocos novos no catálogo, fora do padrão e com "Novo" por 30 dias: **Fluxo de caixa** (largo, só o menor saldo previsto, skeleton pela fase do mês), **Para onde foi o dinheiro**, **Receitas × despesas por mês** e **Patrimônio**. Cada um segue `?mes=`, leva ao relatório e mostra um convite quando não há o que mostrar. Novidade "Mais blocos para o Início" (`when: { flag: "inicio_personalizavel" }`). Títulos dos blocos com o nome da folha ("Calendário de gastos", "Patrimônio").

Também entraram:

- Gráficos sem falar valores no modo discreto (resumos, percorrer e colunas dizem "valor oculto").
- O Fluxo de caixa e o Saldo leem contas, faturas e pendentes uma vez por requisição (`request-reads.ts`).
- Tabelas com rolagem recebem foco pelo teclado.

Pendências pequenas da etapa 1, resolvidas:

- Skeletons de Contas (156 px) e Metas (188 px) com a altura do cabeçalho.
- O breakpoint solto `min-[26.25rem]` saiu: os skeletons medem pela largura do bloco (container queries).
- axe no e2e (`@axe-core/playwright`, `e2e/axe.ts`): `/inicio` com os 4 blocos, a folha aberta e a tabela do Fluxo, e `/ajustes/preferencias`, no tema escuro, sem violações.
- A dispensa do Destaque passou a ser por pessoa no aparelho (chave com o id da pessoa).
- Mantido, por decisão do dono: quando o Saldo divide a linha com um bloco largo (`hero-wide`), a tela segue a ordem da folha.

Testes de unidade, integração dos carregadores (`src/app/(app)/inicio/blocks.integration.test.tsx`) e e2e (`e2e/inicio-personalizavel.spec.ts`, `tips.spec.ts`, `novidades-flags.spec.ts`). Detalhes: README, doc 02 §5.17, §5.20, §6.3 e §9.5, doc 01 §8.

### Extrato: filtros de conta, categoria e tipo — 04/11/2026

Bug relatado pelo dono: escolher conta ou categoria na folha não filtrava, e o Tipo também estava quebrado. O servidor estava certo; a folha, ao fechar, voltava um passo no histórico e desfazia a troca de URL. Agora a URL muda depois que a folha fecha (`afterSheetsClose` em `use-back-to-close.ts`), Voltar desfaz o filtro, filtrar a categoria mãe traz as filhas, id inválido na URL não acende chip e limpar um filtro deixa o foco num chip. Também corrigido (05/11/2026), e já existia antes: no toque, tocar no próximo chip enquanto a folha anterior ainda saía abria e fechava a nova na hora; agora cada filtro tem a sua folha. Testes de unidade, integração de cada filtro (`listTransactions`, `periodTotals`) e e2e (`e2e/extrato-filtros.spec.ts`, que falhava antes da correção). Detalhes: doc 02 §6.4.

### Início personalizável (etapa 1) — 04/11/2026

Atrás da flag `inicio_personalizavel` (desligada por padrão; a demo liga para a Ana). Catálogo tipado de blocos com o **Calendário de gastos**, escolha na conta (`user_settings.home_layout`) lida a cada requisição, folha "Personalizar o Início" (no Início e em Preferências) com Subir/Descer, interruptor, "Restaurar padrão" com desfazer, `<Suspense>` e erro por bloco, desktop num fluxo que segue a ordem, dica e novidade. De quebra: próximas contas sempre a partir de hoje e o calendário sem ler valores no modo discreto. Testes de unidade, integração e e2e (`e2e/inicio-personalizavel.spec.ts`). Detalhes: README, doc 02 §6.3 e doc 01 §8 e §11.10.
