# Prumo

Versão 0.12.1. Controle financeiro pessoal, mobile-first e instalável como app (PWA). Seu dinheiro no prumo. Registre um gasto em segundos, veja o mês inteiro em uma tela, planeje orçamentos e metas e simule quanto o dinheiro guardado pode render, já com IR e inflação.

> **Uso pessoal ou familiar.** A primeira conta é a sua, de administrador, e outras pessoas só entram por convite seu — cada uma com as próprias finanças, separadas das outras (a administração cuida dos acessos e não mostra o dinheiro de ninguém). Não existe cadastro público, e o login é obrigatório em tudo, porque o app fica em uma URL pública e guarda dados financeiros. As páginas abertas a quem não entrou são a **homepage** em `/` (estática, sem dado nenhum e sem cadastro, só o botão Entrar; quem já tem sessão vai direto para o Início) e os **termos de uso** e a **política de privacidade** (`/termos`, `/privacidade`).

> **Nome técnico.** O app se chamava Meu Finan. O pacote, as chaves locais do navegador, a pasta do repositório e as contas do demo (`@meu-finan.local`) continuam `meu-finan` de propósito, para não perder o que já está guardado nos aparelhos.

## O que já dá para fazer

- **Marca e homepage pública**: o app se chama Prumo (o "p" minúsculo é um fio de prumo: haste, anel e losango), com ícone novo no app instalado, nos avisos e no manifesto (inclusive o monocromático do Android). A homepage em `/` conta o app em sete partes, com cartões de exemplo (valores inventados, nunca de ninguém) e um fio que acompanha a rolagem. Com movimento reduzido ou sem JavaScript, tudo aparece já pronto. O controle Escuro/Claro da página troca só o tema do aparelho. Quem já usava o app recebe a novidade "Agora o app se chama Prumo". Os sites seguem sem indexação (`noindex`).
- **Termos de uso e política de privacidade** (LGPD): páginas públicas `/termos` e `/privacidade`, com links na homepage, nas telas de entrada e em Ajustes › Sobre. O primeiro acesso e o convite exigem a caixa "Li e aceito…", conferida no servidor; a conta guarda a versão aceita e o momento, e a Atividade da administração registra. Quem ainda não aceitou a versão atual (as contas de antes dos termos, ou depois de uma mudança relevante) é levado a `/aceitar-termos` na próxima página.
- **Início**: saldo em contas, previsão para o fim do mês (com agendados e faturas), receitas e despesas, orçamento do mês com ritmo, próximas contas (sempre os próximos 7 dias a partir de hoje), contas e metas. Cada bloco carrega sozinho, com o próprio skeleton e o próprio erro. Nos primeiros 30 dias de uso, o card **Primeiros passos** mostra o que já foi feito (conta, lançamento, orçamento, meta e, com a flag `financas_compartilhadas`, dividir despesas) e some quando tudo está pronto.
- **Conta de benefício**: um tipo de conta para vale-refeição e vale-alimentação (`/contas/nova?tipo=beneficio`, grupo "Benefícios" em Contas). Fica fora do Saldo em contas, do previsto, do Fluxo e dos avisos, e fora do patrimônio por padrão (dá para ligar em "Incluir no patrimônio"); não paga fatura de cartão e a Nova transação nunca começa nela. No bloco "Quanto dá para gastar por dia", ganha uma linha própria em "Fora do total". Quem já tem uma conta de vale muda o tipo em Editar.
- **Início personalizável** (atrás da flag `inicio_personalizavel`, desligada por padrão): em "Personalizar o Início" (no fim do Início e em Ajustes › Preferências), mostrar, esconder e reordenar os blocos com "Subir" e "Descer", e trazer blocos dos Relatórios: **Calendário de gastos** (toque no dia abre o relatório nesse dia), **Fluxo de caixa** (saldo dia a dia e o menor saldo previsto), **Para onde foi o dinheiro** (as 5 categorias com mais gasto), **Receitas × despesas por mês** (últimos 6 meses), **Patrimônio** (valor e variação em 6 meses) e **Quanto dá para gastar por dia** (o saldo previsto das contas para gastar, dividido pelos dias que faltam, em cartões lado a lado, um por dia, com hoje primeiro, para os próximos 14 dias até o fim do mês; o orçamento não entra na conta; com 2 ou mais contas para gastar, cada cartão traz também uma linha por conta, com o saldo e o agendado dela e a fatura na conta que a paga, e "Escolher contas" define quais linhas aparecem, na conta e em todos os aparelhos; o total continua com todas; cada conta de benefício tem a sua linha em "Fora do total"). Os blocos dos relatórios seguem o mês em tela e levam ao relatório desse mês ("Ver relatório"); o do gasto por dia parte sempre de hoje e leva ao Fluxo ("Ver fluxo"). **Maior gasto da semana** traz as 3 maiores despesas pagas dos últimos 7 dias (qualquer que seja o mês em tela; fatura, transferências e pendentes ficam fora), cada uma com atalho para o Extrato, e "Ver no Extrato" abre as despesas. **Parcelas a terminar** lista as 3 compras parceladas que acabam primeiro, com o que falta pagar, as parcelas que restam e o mês em que acaba, e diz quanto sai por mês (a próxima parcela de cada compra, atrasadas incluídas); cada linha abre o Extrato nas pendentes dessa compra. **Comparado ao mês passado** mostra o gasto pago do mês até hoje contra o mesmo ponto do mês anterior (os mesmos dias do mês financeiro), no total e nas até 3 categorias que mais mudaram (subcategorias somadas na mãe; só entram as que mudaram R$ 10,00 ou mais), com "Ver relatório"; segue o mês em tela (mês passado: mês inteiro contra o anterior inteiro). **Assinaturas do mês** lista as despesas que se repetem todo mês (até 5, pelo próximo débito), quanto somam por mês e o próximo débito de cada uma, com o selo "subiu" quando a próxima cobrança custa mais do que a última antes deste mês (também quando o valor mudou com "Este e os próximos"); com mais de 5, o rodapé diz "e mais N assinaturas"; cada linha abre o Extrato nas pendentes dessa conta. Nada marca uma recorrência como assinatura: vale toda despesa mensal ativa (aluguel e curso também), e as anuais e semanais ficam de fora. Antes do primeiro registro, os blocos dos relatórios mostram "Sem registros". O Saldo fica sempre no topo. A escolha fica na conta e vale em todos os aparelhos; "Restaurar padrão" volta ao Início do app, com desfazer.
- **Conta que vence em dia não útil** (atrás da flag `alerta_dia_nao_util`, desligada por padrão): quando uma despesa pendente ou uma fatura com saldo em aberto vence num sábado, domingo, feriado nacional ou dia sem expediente bancário, o Início (Próximas contas), o Extrato (linha e detalhe) e a fatura do cartão mostram "Dia não útil · passa para seg, 16 nov" e explicam quando pagar para não esperar. Entre o vencimento e o próximo dia útil, o selo diz "Prazo até seg, 16 nov" (âmbar) em vez de "Venceu", e o aviso de conta vencida espera esse dia. A nota não tem valores: o modo discreto não muda. Vale o calendário bancário (feriados nacionais, Carnaval segunda e terça, Sexta-feira Santa, Corpus Christi e 31/dez; Quarta-feira de Cinzas e 24/dez são úteis). Feriados estaduais e municipais não entram.
- **Lançamento rápido** ("+" em qualquer tela, atalhos N/R/T no desktop e no ícone do app instalado): despesa, receita ou transferência, com teclado de valor, parcelas, repetição e desfazer.
- **Data do pagamento**: ao marcar como pago um lançamento que não é de hoje (no detalhe do Extrato, em "Pagar" no Início e no sino), o app pergunta "Quando foi o pagamento?" com **Dia do registro**, **Hoje** e **Outra data** (até hoje). A conta fixa (de uma recorrência) sugere o dia do registro; a variável sugere hoje. O lançamento passa para o dia escolhido, e "Desfazer" devolve a data de antes. Num lançamento de recorrência, a data não pode cair num dia que a série já usa. Cartão, aporte de meta e parcela pagam direto, na própria data. Sem flag, sem migração.
- **Extrato** com busca sem acento, filtros na URL (conta, categoria, tipo e pendentes; Voltar desfaz), agendados à parte e detalhe para editar, pagar ou excluir — inclusive "este e os próximos" em parcelas e recorrências. As folhas de conta e de categoria têm busca; filtrar a categoria mãe traz as subcategorias, as arquivadas também, e uma categoria arquivada filtra pela URL. O "Limpar" fica sempre à vista, e valores e totais quebram de linha em vez de serem cortados com o texto a 200%. Nos **Agendados**, "Selecionar" (ou segurar uma linha) marca vários como pagos de uma vez, com uma data só: o dia do registro de cada um, hoje ou outra data. "Desfazer" devolve a data de cada um. Numa conta que se repete, a ocorrência que cairia numa data já ocupada fica pendente.
- **Contas e cartões**: saldos, ajuste de saldo, faturas por mês, pagamento de fatura e melhor dia de compra. O valor da fatura informado ao criar o cartão aparece na fatura aberta. Em Editar cartão, "Conta que paga a fatura": "Pagar fatura" abre nela e o bloco de gasto por dia põe a fatura nessa conta. Dá para mudar o tipo de uma conta que não é cartão, em Editar.
- **Caixinhas**: um tipo de conta para dinheiro guardado à parte (`/contas/nova?tipo=caixinha`). A caixinha conta no patrimônio, mas fica fora do que dá para gastar: Saldo em contas, previsto, Fluxo de caixa e os avisos Resumo do dia e Próxima receita não a incluem (a regra é uma só, `isSpendableAccount`). "Guardar" e "Resgatar" no detalhe da caixinha são transferências; o Saldo mostra "Guardado em caixinhas" e a Nova transação nunca começa numa caixinha. Poupança e Investimento continuam contando como dinheiro para gastar.
- **Etiquetas** (sem flag): em Ajustes › Etiquetas, criar, renomear, arquivar e restaurar (o nome vale sem caixa e sem acento, até 30 caracteres, com espaços; até 100 ativas). Um lançamento de despesa ou receita leva até 10, escolhidas em Nova transação (Mais opções) e no detalhe do Extrato, com criação na hora; as parcelas e as ocorrências de uma recorrência herdam as etiquetas (a regra as guarda e o cron as copia), e "Adicionar outra em seguida" mantém as escolhidas. Em "Todos" numa série recorrente, só este e os lançamentos pendentes mudam. O Extrato filtra por etiqueta (`?etiqueta=`), Relatórios ganha a aba **Etiquetas** (total por etiqueta no período, só lançamentos pagos, e o detalhe de cada uma) e o CSV exportado traz a coluna "Etiquetas".
- **Nova transação sem rolagem** (v0.38.0): no celular, valor, categoria, Data, Conta, Pago, Mais opções e Salvar cabem numa tela, sem rolar (a partir de 360 × 640; com texto a 200% a folha rola, com sombra nas bordas). Duas formas, à escolha em Ajustes › Preferências › Nova transação: **Tudo numa tela** (padrão; Data e Mais opções abrem um painel no lugar do teclado; "Adicionar outra em seguida" é o botão + ao lado de Salvar) e **Duas etapas** (primeiro o valor no teclado, depois os detalhes). No computador é sempre uma tela só. No detalhe do lançamento não há mais "Editar": cada linha (valor, descrição, categoria, conta, data, status, etiquetas, nota) abre uma mini-folha que salva ao confirmar, com **Desfazer**. Toda folha do app ganhou sombra de rolagem.
- **Lançamento por texto** (atrás da flag `lancamento_por_texto`, desligada por padrão): na Nova transação (Despesa e Receita), o botão ✦ da Descrição (ou um campo abaixo do valor, em "Duas etapas") entende uma frase como “café 12 no nubank ontem #viagem” e, ao tocar em **Preencher** (ou Enter), preenche o valor, a descrição, a conta, a data, a categoria e as etiquetas para a pessoa conferir. Nada é salvo pelo campo: o lançamento só é gravado pelo botão de sempre. Valor: “12”, “12,50”, “R$ 1.234,56”, “12 reais”. Data: hoje, ontem, anteontem, “dia 5” (se ainda não chegou, vale o mês anterior), “05/11”, “5/11/26”, dia da semana (“sexta passada”). Conta: depois de “no”, “na”, “em”, “pelo” ou “pela”, parte do nome (“no nubank”; o nome igual vence); se mais de uma combina, o aviso pede para escolher; palavra que não casa com conta (“no shopping”) fica na descrição, com um aviso. Etiquetas: `#viagem-chile` vira “viagem chile” (até 10; a arquivada volta; a nova é criada na hora, mesmo que o lançamento não seja salvo). A categoria vem das regras e do histórico, como na importação, com o selo “sugerida”; se a pessoa salvar com outra, o app aprende e a próxima frase igual já sugere a escolhida (também na importação). Até 500 regras por pessoa; as mais antigas saem. Sem valor, o campo avisa e o foco fica no valor. Não usa modelo de linguagem nem serviço externo.
- **Planejar**: orçamentos por categoria (com sugestão pela média), metas com projeção e "Aportar" (numa meta sem conta vinculada o aporte pode sair de uma das suas contas: vira o lançamento "Aporte em meta" no Extrato e, se for excluído, o valor volta do guardado), e o simulador de juros compostos com CDI, IPCA e IR regressivo.
- **Economizar** (Planejar › Economizar, sem flag; entradas: botão em Planejar, linha em Ajustes e bloco do Início): mostra as categorias que passaram da sua própria média de 3 meses, com o que mais pesou. "Aplicar" um limite cria o orçamento do mês e soma a economia ao aporte planejado da reserva, com Desfazer. A **reserva de emergência** (1, 3 ou 6 meses do seu custo) é uma meta comum marcada como reserva: mostra quantos meses cobre, quando fica pronta e os aportes dos últimos 6 meses.
- **Tipo de gasto** (fixa, parcela ou variável): o que se repete conta como fixa e o resto como variável. Dá para corrigir no detalhe do lançamento, para todos com o mesmo nome ou só um. Relatórios › **Fixas e variáveis** mostra a divisão do mês fechado e dos últimos 6 meses.
- **Relatórios**: visão geral, fechamento do mês, categorias, fluxo de caixa dia a dia, patrimônio e calendário de gastos. As visões por período aceitam `?mes=` (o mês onde a janela termina), com a nota "Até {mês}" e o caminho de volta para hoje; um mês anterior ao primeiro registro diz "Sem registros" e leva ao mês em que eles começam. Em Categorias, tocar numa categoria abre o **detalhe**: o total e a parte do período, a divisão por subcategoria (a arquivada e "Sem subcategoria" também), mês a mês e o que mais pesou, com o atalho para o Extrato. A aba **Fechamento** (`/relatorios/fechamento`, sem flag) revisa o período financeiro que acabou, calculado na hora: receitas e despesas pagas e o que sobrou (ou faltou), a sobra do mês anterior, os orçamentos cumpridos e estourados (pago acima do orçado) e a comparação com o mês anterior. No último mês fechado, ainda mostra **Guardar a sobra** (abre Nova transação como transferência para a primeira caixinha, com o valor que falta guardar: a sobra menos o que já foi para caixinhas desde o início do mês), **Usar em {mês}** nos orçamentos estourados (grava com um toque a média dos 3 últimos meses, arredondada para cima a R$ 10, como orçamento do mês atual) e as assinaturas e parcelas que continuam. Meses anteriores aparecem pelo seletor, só como histórico, e o seletor não passa do último fechamento. O card "Como foi {mês}" tem o botão **Ver a retrospectiva**. O aviso **Resumo mensal** (sino e push) abre a **retrospectiva** do mês que fechou.
- **Retrospectiva do mês** (`/retrospectiva?mes=AAAA-MM`, sem flag): a história do mês que fechou em tela cheia, parte por parte (Entrou e saiu, Sobrou ou Faltou, dia a dia, para onde foi o dinheiro, maior gasto, comparado ao mês passado, orçamentos, o que continua e "Guardar a sobra"); as partes sem dados somem. Avança por toque, deslizar, setas ou botões (nunca sozinha); Esc fecha e leva ao Fechamento. Respeita o modo discreto e o movimento reduzido. Nos 7 primeiros dias do mês financeiro, o Início oferece uma vez por pessoa, no aparelho, um convite para vê-la; também abre pelo botão do Fechamento. Não grava nada e não tem migração.
- **Dados**: importar extrato OFX/CSV (sem duplicar), exportar os lançamentos em CSV e **exportar todos os dados** em um ZIP (JSON completo, CSV e LEIA-ME), baixado na hora. **Excluir minha conta** apaga o acesso e todos os dados (pede o e-mail da conta). As duas pedem um login feito há menos de 15 minutos; a conta do dono e a do último administrador ativo não se excluem. Na importação (flag `importar_extrato`), estabelecimentos brasileiros conhecidos já vêm com categoria (o que a pessoa já escolheu antes vale mais); uma linha que parece transferência entre contas próprias (ou pagamento de fatura) pergunta "É transferência" e só assim entra, sem contar como receita nem despesa; "Desfazer importação" devolve o lançamento da outra conta. Depois de importar, **Isso parece mensal** oferece agendar (ou dispensar) as despesas que vieram nos últimos 3 meses; nada é agendado sem um toque e nada nasce pago.
- **Texto grande**: com o tamanho de fonte do sistema a 200%, nenhuma tela rola para o lado, os valores aparecem inteiros (o `Money` encolhe até caber), as linhas quebram em vez de cortar, a barra inferior fica só com ícones e o interruptor desligado tem contraste de 3:1 nos dois temas.
- **Tema escuro por padrão**, com Claro e Sistema: a escolha fica salva na conta e vale em todos os aparelhos (troca rápida no Início e na barra lateral).
- **Dicas e novidades**: balões que apontam o que fazer na primeira visita a cada tela (com "Pular dicas" e "Não mostrar mais") e uma lista do que chegou ao app, com aviso de não lidas; em Preferências, ligar, desligar e "Rever dicas".
- **Notificações** (atrás da flag `notificacoes_push`, desligada por padrão): ativar por aparelho em Ajustes › Notificações, com notificação de teste e o número de avisos não lidos no ícone do app (zera ao abrir o app; com a flag `central_notificacoes`, só ao ler os avisos no sino). No iPhone, só no app da Tela de Início (iOS 16.4+). **Avisos** todo dia entre 6h e 7h, cada um ligado ou desligado pela pessoa: Resumo do dia, Contas a vencer (no dia, 1 ou 3 dias antes, e as vencidas sem pagar; com a flag `alerta_dia_nao_util`, a conta que cai em dia não útil leva uma nota de quando o pagamento costuma passar), Vencimento em dia não útil (só com a flag `alerta_dia_nao_util`, ligado por padrão: no último dia útil antes, uma vez por conta, sem repetir o que o Contas a vencer do mesmo dia já disse), Próxima receita (nos 7 dias antes, com quanto dá para gastar por dia), Dia de guardar para a reserva (desligado por padrão, ligado na tela da reserva: no dia em que entra uma receita de pelo menos o aporte planejado, se ainda não guardou o planejado no mês; uma vez por mês), Gasto fora do padrão (ligado por padrão: quando uma categoria passa de 40% e R$ 100,00 acima da média dos 3 meses anteriores até o mesmo ponto do mês, uma vez por categoria e mês), Resumo semanal (segunda) e Resumo mensal (no 1º dia do mês financeiro). Valores na tela bloqueada só com "Mostrar valores nas notificações" (desligado por padrão). Administradores enviam uma prévia dos avisos ao próprio aparelho. Fatura fechando, orçamento 80%/100% e meta atingida chegam depois.
- **Sino de notificações** (atrás da flag `central_notificacoes`, desligada por padrão): o sino no cabeçalho do Início e "Notificações" na barra lateral abrem a central, com os avisos agrupados em Hoje, Esta semana e Antes. Cada aviso tem uma ação direta ("Ver contas", "Ver resumo", "Ver gastos", "Marcar como pago" na conta pendente), marca como lido ao tocar e se dispensa pelo X ou deslizando para a esquerda, com "Desfazer". "Marcar todas como lidas" fica no alto. Com o modo discreto ligado, os avisos com valores mostram "Valores ocultos. Toque para abrir.". Os avisos do cron diário são gravados no sino mesmo sem aparelho (basta a flag `notificacoes_push`), e o número no ícone do app passa a contar as não lidas do sino: abrir o app não o zera mais. A contagem atualiza ao voltar ao app (sem tempo real).
- **Compartilhado** (atrás da flag `financas_compartilhadas`, desligada por padrão): grupos de até 6 pessoas do app ("Casa", "Viagem") para dividir despesas. A pessoa cria o grupo e convida pelo e-mail; quem recebe aceita ou recusa no sino, na tela Compartilhado ou no bloco do Início, e a resposta ao convite é sempre a mesma, tenha o e-mail conta ou não. Cada despesa entra pelo **Dividir** do detalhe de um lançamento do Extrato, em lote (período e categoria, com busca) ou como despesa nova, e se divide em **Iguais**, **Valores**, **Percentual** ou **Cotas** (2 para 1), com "Quem pagou"; a conta fecha no centavo (maior resto). O grupo mostra o saldo ("Bruno te deve R$ 120,00", "Tudo acertado"), o total do mês por pessoa e "Marcar como acertado" (com "Lançar no meu extrato" se a pessoa quiser). O outro membro vê só descrição, valor, data, quem pagou e a divisão: nunca a conta, a categoria nem a observação, e nada é escrito no extrato de ninguém sem uma ação da própria pessoa. Sair do grupo é livre, com aviso se houver saldo em aberto; o histórico fica com "Bruno (saiu)". Cada grupo também tem **Caixinhas**: uma caixinha do grupo ("Viagem para Salvador"), com objetivo e prazo opcionais, onde cada pessoa guarda e resgata (no máximo o que guardou), define o próprio plano por mês e vê quanto cada um já guardou e quando chegam lá; a parte de cada um no objetivo é igual, ou em percentual se quem criou o grupo mudar. Guardar pode lançar a transferência da conta para uma caixinha da própria pessoa ("Lançar no meu extrato", opcional, com Desfazer); o grupo só vê o que foi guardado, nunca as contas. As caixinhas dos grupos também aparecem em Planejar › Metas, e o sino e o push avisam quando alguém guarda ou o grupo chega ao objetivo. Ficam para depois: dividir por renda ou por item, regra automática ("toda despesa de Mercado entra"), compra parcelada inteira, "guardar todo mês" automático e o rendimento esperado da caixinha.
- **Gráficos nos resumos**: as telas de resumo têm gráfico, sempre com legenda, valores e "Ver como tabela" e com os valores mascarados no modo discreto: rosca de até 6 fatias (Fechamento, ativos em Contas, etiqueta por categoria), barras de comparação (Comparado ao mês passado, Entradas e Saídas do Extrato), saldo dos últimos 6 meses (detalhe da conta), faturas do cartão, gasto por mês do veículo, barra por etiqueta, e no Assistente o humor dos últimos 14 dias e os gastos pequenos por faixa do dia.
- **Veículos** (atrás da flag `veiculos`, desligada por padrão): área à parte, como o Assistente, para carros e motos (nome, tipo, combustível flex, gasolina, etanol ou diesel, tanque e odômetro inicial). Cada abastecimento guarda data, odômetro, litros, preço por litro ou valor total (dois dos três; o outro é calculado), tanque cheio, "faltou registrar o anterior" e a autonomia do painel, e pode lançar a despesa no extrato ("Lançar agora", na fatura do cartão quando for o caso) ou ligar uma que já está lá ("Já está no extrato"), com Desfazer. O detalhe mostra o consumo em km/l entre dois tanques cheios, o custo por km, o gasto do mês, o preço médio, a precisão da autonomia do painel, "Comparar autonomia" (o odômetro e a autonomia do painel de agora contra a leitura anterior, ao vivo, com leituras salvas e Desfazer) e duas calculadoras (custo de uma viagem; etanol ou gasolina). Entradas: barra lateral, Ajustes › Organização e o "Abastecer" do menu ao segurar o "+" (a flag não depende do Assistente). Cálculos em `src/lib/finance/fuel.ts` (docs/03 §15); os veículos vão no "Exportar todos os dados".
- **Subcategorias**: em Ajustes › Categorias, "Subcategoria de" põe uma categoria dentro de outra, como Mercado › Feira (um nível só, do mesmo tipo da mãe). Arquivar a mãe arquiva as subcategorias, e o Desfazer traz todas de volta. O orçamento fica na categoria principal e soma as subcategorias; os relatórios, os resumos e os insights também somam as subcategorias na mãe.
- **Organizar categorias**: na folha de uma categoria, "Mais ações" tem **Mesclar com outra** (os lançamentos, as recorrências, as regras de importação e o orçamento vão para a escolhida, e a origem fica em "Arquivadas", vazia; uma mãe leva as subcategorias para dentro da principal escolhida) e **Arquivar categoria**, que pergunta se as despesas (ou receitas) vão para outra categoria. Passar ou mesclar não tem Desfazer: a folha diz quantos lançamentos vão. Arquivar sem passar mantém os lançamentos e o Desfazer. "Mudar a ordem" (abaixo de cada lista) sobe e desce as categorias na árvore, com Desfazer, e a ordem vale nas listas de escolha, nos orçamentos, no extrato e na lista "Todas" da Nova transação.
- **Observabilidade** (opcional): log JSON de acesso nos logs da Vercel e Sentry com scrubber, que avisa de erros e quando o cron diário falha (README › Observabilidade).
- **Entrar com Google** (atrás da flag `entrar_com_google`, desligada por padrão): quem já tem conta vincula o Google em Ajustes › Segurança (o e-mail do Google tem de ser o da conta) e passa a ter "Continuar com o Google" em `/entrar`. O Google nunca cria conta nem vincula sozinho; desvincular está no mesmo card. Precisa de `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET` (Publicar, passo 7).
- **Ajustes**: passkeys, senha, conta Google e sessões; aparência, layout da Nova transação, início do mês e dicas de uso; categorias e subcategorias; onboarding em 4 passos, com ilustração em cada um e um resumo no fim.
- **Administração** (só administradores): convidar pessoas por link, desativar e reativar, encerrar sessões, mudar o papel, gerar link de redefinição, excluir conta com todos os dados; feature flags para todos ou por pessoa; atividade (auditoria); rotina diária (se o cron roda, a configuração, as últimas execuções e o botão "Rodar agora").

## Stack

| Camada | Escolha |
|---|---|
| Framework | Next.js 16.4 (App Router, Cache Components, Turbopack) · React 19.3 · TypeScript strict |
| Interface | Tailwind CSS v4 · Radix UI · Motion · lucide-react · next-themes · Sonner · zustand |
| Formulários e ações | Zod 4 · next-safe-action · nuqs (filtros na URL) |
| Autenticação | Better Auth 1.7 com passkeys (sessão em banco) |
| Dados | Postgres: Neon em produção (WebSocket Pool) e PGlite embutido no desenvolvimento local · Drizzle ORM e drizzle-kit |
| Datas | motor próprio em `src/lib/finance` · @date-fns/tz (fuso `America/Sao_Paulo`) |
| Qualidade | Biome (lint e formatação) · Vitest · fast-check · Playwright (celular emulado) · axe-core (acessibilidade no e2e) |
| Hospedagem | Vercel (funções em `gru1`, São Paulo) · Vercel Cron |

## Requisitos

- Node.js 24 (com npm 11).
- Conta na Vercel. O plano Hobby atende: é gratuito e serve para uso pessoal, não comercial.
- Vercel CLI: `npm i -g vercel` (ou use `npx vercel` nos comandos abaixo).

## Ver o app agora (sem nenhuma conta)

O desenvolvimento local usa um **Postgres embutido (PGlite)** em `.data/pglite`: sem Docker, sem Neon, sem Vercel.

```bash
npm install
npm run demo   # cria o .env.local e um banco local com 13 meses de dados de exemplo
npm run dev    # http://localhost:3000
```

Entre com **demo@meu-finan.local** e a senha **meu-finan-demo** (Ana, a administradora). O demo também cria **dani@meu-finan.local** / **meu-finan-dani** (Dani, usuária comum de antes dos termos de uso: sem finanças e sem aceite, cai em `/aceitar-termos`), **bruno@meu-finan.local** / **meu-finan-bruno** (Bruno, usuário comum, com as próprias finanças e a importação de extrato desligada só para ele; as notificações e o Início personalizável ficam ligados só para a Ana, o sino e o compartilhamento para os dois) as subcategorias Mercado › Feira e Mercado › Padaria (arquivada) só na conta da Ana, e um convite pendente da Carla, cujo link aparece no fim da saída do `npm run demo`. As dicas de primeiro acesso e as novidades aparecem ligadas (a conta da Ana é anterior a todas as novidades); `npm run demo -- --sem-dicas` cria a mesma demo com os balões desligados. Para começar do zero (sem dados), rode `npm run db:local -- reset` e faça o primeiro acesso em `/primeiro-acesso` com o `SETUP_TOKEN` do seu `.env.local` (o `OWNER_EMAIL` dele é o e-mail aceito).

### No celular (mesma rede Wi‑Fi)

1. Descubra o IP do computador na rede (no Windows, `ipconfig` → "Endereço IPv4", por exemplo `192.168.0.10`).
2. No `.env.local`, troque `BETTER_AUTH_URL` por `http://192.168.0.10:3000` e reinicie o `npm run dev`. O login confere a origem, então use esse endereço também no computador enquanto ele estiver assim.
3. No celular, abra `http://192.168.0.10:3000` e entre com a senha. Se o Windows perguntar, libere o Node.js no firewall para redes privadas.

> Passkeys funcionam em `localhost` e no deploy (HTTPS). Pelo IP da rede o navegador não libera WebAuthn sem HTTPS: use a senha. Sem passkey, uma conta de administrador não abre a Administração (veja abaixo); no desenvolvimento local, use `localhost` e, sem aparelho com passkey, o autenticador virtual do Chrome (DevTools › Mais ferramentas › WebAuthn). No demo, a Ana (administradora) entra com a senha e, ao abrir a Administração, cadastra a passkey.

## Publicar (Vercel + Neon)

1. Instale as dependências e vincule a pasta a um projeto da Vercel:

   ```bash
   npm install
   npx vercel link
   ```

2. Crie o banco pela Vercel: **Storage → Create Database → Neon**, região **São Paulo (aws-sa-east-1)**, conectado ao projeto nos ambientes Development, Preview e Production. Ative os branches de preview: cada deploy de preview ganha um branch próprio do banco. A integração cria `DATABASE_URL` e `DATABASE_URL_UNPOOLED`.

3. Cadastre as demais variáveis em **Settings → Environment Variables**. O arquivo [`.env.example`](.env.example) explica cada uma e como gerar os segredos. Em produção, `BETTER_AUTH_URL` é o endereço público (ex.: `https://meu-finan.vercel.app`): as passkeys ficam presas a esse domínio.

4. Faça o deploy (`npx vercel --prod` ou um push na branch conectada). O build roda as migrações (`npm run build:vercel`) antes do `next build`.

5. Defina `PRIVACY_CONTACT_EMAIL` com um e-mail só de contato (não o de login, porque ele fica público em `/privacidade`). Sem ele, a política manda falar com quem administra o app. É lida no build: mudar exige novo deploy. Antes de abrir para pessoas de fora, peça a revisão jurídica dos textos.

6. Faça o primeiro acesso (seção abaixo) e cadastre sua passkey.

7. Opcional, **entrar com Google**: no Google Cloud, crie um ID do cliente OAuth do tipo **Aplicativo da Web**, com a origem `BETTER_AUTH_URL` e o URI de redirecionamento `BETTER_AUTH_URL/api/auth/callback/google`; na tela de consentimento, use os escopos `openid`, `email` e `profile` e publique o app. Defina `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET` só no ambiente **Production** da Vercel (o URI dos previews muda a cada deploy, então eles ficam sem Google) e faça redeploy. Só depois ligue a flag `entrar_com_google` (Feature flags): primeiro só para você, vincule em Ajustes › Segurança, depois para todos.

Para desenvolver contra a Neon em vez do banco embutido, crie um branch `dev` no console da Neon e coloque a connection string dele em `DATABASE_URL` e `DATABASE_URL_UNPOOLED` do `.env.local` (ou use `npx vercel env pull .env.local`). Com `DATABASE_URL` definida o app usa a Neon, e `npm run db:migrate` aplica as migrações.

## Primeiro acesso

Como não há cadastro público, a primeira conta — a sua, de **administrador** — é criada uma única vez, com um token temporário. As demais entram por convite (seção seguinte).

1. Gere um token:

   ```bash
   node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
   ```

2. Na Vercel (ambiente Production), defina `OWNER_EMAIL` com o seu e-mail e `SETUP_TOKEN` com o token. Faça um novo deploy: variáveis novas só valem depois dele.
3. Abra `https://seu-app/primeiro-acesso`, informe o token, aceite os termos de uso e a política de privacidade e cadastre uma passkey (Face ID, digital, Windows Hello ou chave de segurança).
4. Apague `SETUP_TOKEN` na Vercel e faça um novo deploy. Sem o token, `/primeiro-acesso` fica desativado.
5. Daqui em diante, entre por `/entrar` com a passkey.

No ambiente local, o caminho é o mesmo, com as variáveis no `.env.local` e o endereço `http://localhost:3000/primeiro-acesso`. Passkeys ficam vinculadas ao domínio: a criada em `localhost` não serve em produção, e vice-versa.

Se o app já estava em uso antes da administração existir, a migração `0005_first_account_admin` torna administradora a conta que já existia; nada a fazer.

## Contas, convites e administração

Em **Ajustes › Administração** (ou "Administração" na barra lateral, no computador), quem é administrador:

- **Convida pessoas**: nome, e-mail e papel (usuário ou administrador). A conta nasce sem senha e o app mostra um **link de convite** para copiar ou compartilhar — ele aparece uma única vez, vale por **72 horas** e funciona **uma vez**. A pessoa abre o link, cria a senha (12+ caracteres), entra, pode cadastrar uma passkey e faz o onboarding com as próprias finanças, vazias.
- **Gera link de redefinição** para quem perdeu o acesso: senha nova, todas as sessões encerradas e, se a pessoa marcar, passkeys removidas. Gerar um link novo invalida o anterior.
- **Desativa e reativa** (desativar encerra as sessões, invalida o link aberto e impede o login; os dados ficam), **encerra sessões**, **muda o papel** e **exclui a conta** com todos os dados (é preciso digitar o e-mail).
- Vê a **Atividade**: quem fez o quê, sobre quem e quando.

**Administrar exige passkey.** Uma senha vazada de administrador não basta: a Administração e as ações dela só abrem numa sessão iniciada (ou confirmada) com passkey. Quem entrou com a senha vê em Ajustes › Administração, no lugar das contagens, "Cadastre uma passkey para abrir" (sem passkey) ou "Confirme com sua passkey para abrir" (com passkey); `/admin/*` leva à tela `/ajustes/seguranca/admin`, e quem não é administrador continua recebendo 404. Confirmar com a passkey abre uma sessão nova no aparelho e encerra a de senha. Enquanto a sessão for de senha, um administrador que já tem passkey não cadastra nem remove passkeys (senão quem tem a senha cadastraria a própria passkey). A confirmação vale pela sessão (30 dias deslizantes). Se o administrador perde o aparelho com a passkey, outro administrador gera um link de redefinição com "Remover todas as passkeys"; para o dono, a saída é a recuperação de emergência.

O painel não mostra as finanças de ninguém e não há personificação. Um link de redefinição abre a conta para a qual foi gerado, por isso a Atividade registra quem o gerou e quando foi usado. A conta do dono (`OWNER_EMAIL` ou, sem ele, a do primeiro acesso) não pode ser excluída nem redefinida pelo painel: ela volta pela recuperação de emergência (seção seguinte). Ninguém se desativa, se rebaixa ou se exclui pelo painel, e sempre sobra um administrador ativo. Quem não é administrador vê a página 404 em `/admin`.

## Termos e privacidade

O texto está em `src/app/(legal)/termos/page.tsx` e `src/app/(legal)/privacidade/page.tsx` (rascunho técnico fiel ao app, não parecer jurídico). Os dois documentos têm uma versão só, `LEGAL_VERSION` em `src/lib/legal/version.ts` (a data de publicação). Correção de texto não muda a versão; mudança relevante, sim: troque a data e todas as contas aceitam de novo em `/aceitar-termos` na próxima página. O aceite fica em `user.legal_version` e `user.legal_accepted_at`, e a Atividade da administração mostra quem aceitou e quando. O canal do titular é o e-mail de `PRIVACY_CONTACT_EMAIL` (veja "Publicar").

## Recuperação de emergência

Para as outras pessoas, o caminho é o **link de redefinição** que um administrador gera (seção anterior). A conta do dono não recebe esse link: quando o dono perde o acesso — por exemplo, troca de celular sem sincronização da passkey —, o caminho é a recuperação de emergência:

1. Gere um token novo (mesmo comando do primeiro acesso) e defina `RECOVERY_TOKEN` na Vercel (Production). Faça um novo deploy.
2. Abra `https://seu-app/recuperar`, informe o token e uma senha nova (marque "Remover todas as passkeys" se perdeu o aparelho). Depois, entre com a senha nova e cadastre uma passkey em Ajustes › Segurança.
3. Apague `RECOVERY_TOKEN` e faça um novo deploy.

Ela vale para a conta do `OWNER_EMAIL` e a devolve como administradora ativa (mesmo que outro administrador tenha tirado o papel ou desativado a conta). Sem o `OWNER_EMAIL`, ela vale para a conta mais antiga (a do primeiro acesso); e, se ele estiver definido mas não for de nenhuma conta (um erro de digitação, por exemplo), a recuperação recusa em vez de assumir outra conta. Enquanto o token existir, quem o tiver consegue redefinir a sua senha. Por isso ele só deve existir durante a recuperação.

## Notificações no celular

As notificações usam Web Push, sem app de loja. No iPhone e no iPad elas só existem no app aberto pela Tela de Início (iOS 16.4 ou mais recente).

1. Gere o par de chaves:

   ```bash
   npx web-push generate-vapid-keys
   ```

2. Na Vercel, defina `VAPID_PUBLIC_KEY` e `VAPID_PRIVATE_KEY` com as chaves e faça um novo deploy.
3. Em **Administração › Flags**, ligue `notificacoes_push` para você (ou para todos).
4. No iPhone, abra o app no Safari, toque em **Compartilhar › Adicionar à Tela de Início** e abra o Prumo pelo ícone. Quem já tinha o app instalado com o nome antigo vê o ícone novo ao tirar o app da Tela de Início e adicionar de novo.
5. Em **Ajustes › Notificações**, ligue "Receber notificações", permita e toque em "Enviar notificação de teste". O número no ícone some quando você abre o app (com a flag `central_notificacoes`, quando você lê os avisos no sino).
6. Em **Avisos**, escolha o que receber (o padrão liga Contas a vencer, Gasto fora do padrão, Resumo semanal e Resumo mensal, e Vencimento em dia não útil para quem tem a flag `alerta_dia_nao_util`) e, em **Privacidade**, se os valores aparecem na tela bloqueada. Como administrador, "Enviar prévia dos avisos" mostra na hora, neste aparelho, como eles chegam com os dados de hoje.

Cada aparelho ativa as suas. Ao sair da conta num aparelho, as notificações dele são desligadas; trocar o par de chaves obriga todos a ativar de novo. Os avisos são da pessoa: valem para todos os aparelhos dela que recebem notificações.

Para os avisos chegarem sozinhos, a Vercel precisa ter, no deploy de **produção**: `CRON_SECRET` (o cron diário, abaixo), `VAPID_PUBLIC_KEY` e `VAPID_PRIVATE_KEY` (sem elas o passo `sendReminders` é pulado) e a flag `notificacoes_push` ligada para quem vai receber. No plano Hobby, o cron roda uma vez por dia: todos os avisos chegam entre 06:00 e 06:59 de Brasília, sem horário configurável. Cada aviso sai no máximo uma vez por dia por pessoa (rodar o cron de novo à mão só envia o que faltou).

## Trocar de domínio

Se o app passar a abrir em outro endereço (domínio novo na Vercel, por exemplo):

1. Troque `BETTER_AUTH_URL` pelo endereço novo (com `https://`, sem barra no fim) e faça um novo deploy.
2. Entre com e-mail e senha: as passkeys antigas ficam presas ao domínio antigo e não valem no novo.
3. Cadastre uma passkey nova em Ajustes › Segurança.
4. **Administradores**: as passkeys antigas continuam cadastradas, então a sessão de senha não consegue cadastrar outra nem confirmar (o app pede uma passkey que já vale). O dono usa a recuperação de emergência (`/recuperar`) com "Remover todas as passkeys"; os outros administradores recebem de outro administrador um link de redefinição com a mesma opção. Depois, cadastre a passkey nova e confirme para abrir a Administração.

Para o endereço antigo continuar entrando, deixe-o em `BETTER_AUTH_TRUSTED_ORIGINS` (separados por vírgula, sem espaços). `PASSKEY_RP_ID` só é preciso se o domínio das passkeys for diferente do de `BETTER_AUTH_URL`. Se `/recuperar` ou `/primeiro-acesso` responderem 404, confira se o token tem 32 caracteres ou mais.

## Feature flags

Funcionalidades podem ser ligadas e desligadas sem deploy, para todo mundo ou só para algumas pessoas, em **Administração › Flags** (Padrão · Ligado · Desligado). Vale o valor da pessoa; sem ele, o valor para todos; sem ele, o padrão do código. A mudança vale na próxima tela que cada pessoa abrir. A primeira flag é `importar_extrato` (ligada por padrão): desligada, a importação some de Ajustes e de Novidades e o servidor recusa `/importar` e as actions dela. `notificacoes_push` (desligada por padrão) libera Ajustes › Notificações, os avisos do cron e as novidades delas; desligada, a entrada e as novidades somem e o servidor não envia push nem avisos, não aceita inscrições e recusa salvar os avisos (a escolha já salva fica guardada). `inicio_personalizavel` (desligada por padrão) libera "Personalizar o Início", a dica em Preferências e a novidade; desligada, o Início fica no padrão do app, o botão e a seção somem e o servidor recusa salvar (a escolha já salva fica guardada). `alerta_dia_nao_util` (desligada por padrão) liga a nota de dia não útil no Início, no Extrato e na fatura, o "Prazo até …" no lugar de "Venceu", a nota no aviso Contas a vencer, o aviso Vencimento em dia não útil e a novidade; desligada, nada disso aparece, o servidor não envia o aviso novo, Ajustes › Notificações esconde a linha e a escolha dela já salva fica guardada. `central_notificacoes` (desligada por padrão) liga o sino no Início e na barra lateral, a rota `/api/notificacoes` e a novidade; desligada, o sino some, o servidor recusa as ações dele e abrir o app zera o número no ícone, como antes (os avisos já gravados ficam). `financas_compartilhadas` (desligada por padrão) liga a tela Compartilhado, o bloco no Início, o item na barra lateral, a linha em Ajustes › Organização, o "Dividir" do Extrato, os avisos de grupo no sino e no push e a novidade; desligada, a área some, os avisos dela não aparecem e o servidor recusa as ações (os grupos ficam guardados). `lancamento_por_texto` (desligada por padrão) mostra o campo de texto na Nova transação e a novidade; desligada, ambos somem, o servidor recusa o pedido e não aprende categorias (as regras já aprendidas continuam valendo). `entrar_com_google` (desligada por padrão) mostra "Continuar com o Google" em `/entrar`, o card Conta Google em Ajustes › Segurança e a novidade; só funciona com `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET` definidos (defina antes de ligar). Na entrada vale o valor para todos (sem sessão não há pessoa); para vincular, vale o da pessoa. Desligada, o botão e o card somem, o servidor recusa entrar e vincular pelo Google e os vínculos ficam guardados (desvincular continua possível). `assistente_pessoal` (desligada por padrão) libera a área `/assistente` (humor, sono e energia (aba própria com as horas por noite dos últimos 30 dias e médias, regularidade e comparações), o humor junto com o gasto variável, as receitas e o dia seguinte, quando você gasta, hábitos, metas pessoais, diário e revisão da semana, e as partes do Assistente na Retrospectiva do mês: humor, sono e energia, gastos pequenos, hábitos e metas), o item na barra lateral, a aba na barra inferior no lugar de Planejar (que passa para Ajustes › Organização), o menu ao segurar o "+", a linha em Ajustes e os cartões do Início, e pede uma autorização específica na primeira abertura (revogável em Ajustes › Autorização e dados, que apaga os registros; a tabela `assistant_consents` guarda a versão e as datas; o sono fica em `sleep_entries` e as marcações de gasto em `impulse_marks`); desligada, tudo some, as páginas respondem 404 e o servidor recusa as ações (os registros ficam guardados, vão no "Exportar todos os dados" e a revogação continua em Ajustes). A demo liga as três primeiras (e a `lancamento_por_texto` e a `assistente_pessoal`, com humor, sono e energia, gastos tarde da noite, hábitos, metas, diário e foco da semana da Ana, que já autorizou o Assistente) só para a Ana (a `assistente_pessoal` também para a Rafa, conta comum sem autorização, para ver `/assistente/autorizar`, e para o Teo, com a autorização de um texto anterior), e a central e o compartilhamento também para o Bruno (e cria o "Condomínio", pendente, no próximo sábado, para ver a nota, e 3 avisos no sino da Ana, mais 1 dispensado; e o grupo "Casa" da Ana com o Bruno, com 8 despesas em cada forma de dividir e um acerto, um convite da Ana para a Carla o grupo "Viagem" do Bruno convidando a Ana, e na Casa a caixinha "Viagem para Salvador", de R$ 8.000 até jun do ano que vem, com R$ 1.800 da Ana e R$ 1.100 do Bruno). Com a `notificacoes_push` também ligada, a `assistente_pessoal` libera os avisos do Assistente em Ajustes › Notificações (revisão da semana, humor, hábitos e diário, cada um com o seu horário; por padrão só a revisão, no fim de semana); sem uma das duas, nada é enviado nem aparece no sino, e revogar a autorização apaga as preferências e os avisos. Na demo, a Ana tem a revisão, o humor e o diário ligados e um aviso no sino; a Rafa tem a `notificacoes_push` ligada. `veiculos` (desligada por padrão) libera a área `/veiculos` (veículos, abastecimentos, consumo em km/l, custo por km, gasto por mês e precisão da autonomia do painel; calculadoras de viagem e de etanol ou gasolina), o item na barra lateral, a linha em Ajustes › Organização, o "Abastecer" do menu ao segurar o "+" e a novidade; independe de `assistente_pessoal`; desligada, tudo some, as páginas respondem 404 e o servidor recusa as ações (os veículos e abastecimentos ficam guardados e vão no "Exportar todos os dados"). A demo liga só para a Ana, com o "Onix" (flex, 44 l) e 10 abastecimentos dos últimos 4 meses. `bloqueio_inatividade` (desligada por padrão) liga o bloqueio por inatividade e o card "Bloqueio automático" em Ajustes › Segurança (tempos de 1 min a 4 horas, "Nunca" e o PIN de desbloqueio); desligada, a sessão segue aberta como antes e o servidor não bloqueia (a atividade continua sendo gravada, para ligar a flag sem bloquear todo mundo de uma vez).

### Como adicionar uma flag

1. Registre em [`src/lib/flags/registry.ts`](src/lib/flags/registry.ts): chave em `snake_case`, rótulo e descrição em pt-BR, `grammar` (gênero e número do rótulo, para o aviso "ligadas"/"desligado"), padrão, área dona e data. Não precisa de migração: o banco guarda só o que alguém mudar.
2. Aplique **no servidor**: `isFlagEnabled("minha_flag", user.id)` em páginas e Route Handlers (`notFound()` quando desligada), e `flaggedAction("minha_flag", "mensagem")` no lugar de `authAction` nas Server Actions.
3. Ajuste a interface: num Server Component, `getFlags(user.id)`; num Client Component, `useFlag("minha_flag")`, dentro de `<Suspense>`. Se uma dica ou novidade de [`src/lib/tips/registry.ts`](src/lib/tips/registry.ts) fala da funcionalidade, dê a ela `when: { flag: "minha_flag" }`.
4. Teste ligada e desligada (veja `src/server/flags.integration.test.ts`) e mude em Administração › Flags. Para aposentar uma flag, tire do registro: valores que sobrarem no banco são ignorados.

## Deploy

- **Produção:** push na `main`. **Preview:** cada pull request, com URL e branch do banco próprios.
- O build da Vercel roda `npm run build:vercel` (`drizzle-kit migrate && next build`): as migrações são aplicadas no banco do ambiente antes do build. Escreva migrações compatíveis com a versão anterior do código (expandir agora, remover colunas num deploy seguinte), para que o Instant Rollback da Vercel continue seguro.
- As funções rodam em `gru1` (São Paulo), perto do banco (`aws-sa-east-1`). A rota do cron tem até 300 s de execução.
- Se a integração da Neon não criar um branch por preview, o preview migra o **banco de produção**. Confira em **Storage → Neon** se os branches de preview estão ligados: sem eles, trocar uma migração já enviada num pull request quebra o deploy seguinte.
- O banco de cada preview é uma cópia do banco de produção. Mantenha a **Deployment Protection** da Vercel ligada (é o padrão) para que só você abra os previews. As passkeys de produção não funcionam na URL de preview, porque o domínio é outro.
- O CI do GitHub ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) roda lint, verificação de tipos, testes e build em cada pull request e em cada push na `main`. O build não depende do banco.

## Cron diário

O [`vercel.json`](vercel.json) agenda `GET /api/cron/daily` para as 09:00 UTC (06:00 em Brasília). O cron só roda no deploy de **produção** e, no plano Hobby, pode disparar em qualquer momento dentro dessa hora.

A rota só aceita `Authorization: Bearer <CRON_SECRET>`, com comparação em tempo constante. Sem `CRON_SECRET`, ela recusa tudo. Cada execução fica registrada na tabela `job_runs`, com o resultado e a duração de cada passo. A falha de um passo não impede os seguintes.

| Passo | O que faz |
|---|---|
| `materializeRecurrences` | Cria os lançamentos recorrentes até 60 dias à frente |
| `rollInvoices` | Fechamento e abertura de faturas (fase F2; por enquanto, pulado) |
| `syncMarketRates` | Busca CDI (SGS 4389), Selic (SGS 432) e IPCA (SGS 433) na API do Banco Central e atualiza `market_rates` |
| `syncHolidays` | Busca os feriados nacionais do ano atual e do seguinte na BrasilAPI (`/api/feriados/v1/{ano}`, sem chave) e atualiza `holidays`, cada ano no máximo a cada 30 dias (nos outros dias, "em dia", sem chamada). O calendário que o app usa é sempre o cálculo próprio (feriados fixos e a partir da Páscoa, sem rede) somado ao que a API trouxe: se ela cair, nada muda na tela. Resposta ruim (menos de 9 feriados, formato novo) não apaga nada |
| `snapshotBalances` | Saldo de fim de mês para o patrimônio (fase F3; por enquanto, pulado) |
| `sendReminders` | Envia por push os avisos que cada pessoa ligou (Resumo do dia, Contas a vencer, Próxima receita, Vencimento em dia não útil, Gasto fora do padrão, Resumo semanal, Resumo mensal, Dia de guardar para a reserva), uma vez por dia cada. Precisa das chaves VAPID (sem elas, pulado) e da flag `notificacoes_push`. No `job_runs`, só contagens: enviados por aviso, já enviados, nada a dizer, não entregues, aparelhos removidos, erros e quem ficou para a próxima execução (prazo de 200 s) |
| `purgeDeleted` | Apaga de vez os lançamentos excluídos há mais de 30 dias e os avisos lidos há mais de 90 dias |

Para rodar na hora (por exemplo, para carregar os índices logo após o primeiro deploy):

```bash
curl -H "Authorization: Bearer $CRON_SECRET" https://seu-app/api/cron/daily
```

### Tela Rotina diária

**Administração › Rotina** (`/admin/rotina`; no celular, também em Ajustes › Administração › Rotina diária) mostra, só para administradores:

- **O aviso do cron**: "Última execução automática: hoje, 06:12." quando está tudo certo. Em cartão de aviso: o cron não roda há 26 horas ou mais, nunca rodou, a última execução automática falhou ou a Vercel chamou e a rota recusou. Só conta a execução automática; a manual e a do botão não escondem o problema.
- **A configuração**: se o `CRON_SECRET` está definido, se as chaves VAPID estão definidas e quantas pessoas recebem avisos (flag `notificacoes_push`, aparelho inscrito e pelo menos um aviso ligado). Nunca mostra o valor de um segredo.
- **As últimas 14 execuções**: dia e hora, origem (Automática (Vercel), Manual (curl), Botão Rodar agora, ou Origem não registrada para as antigas), duração e resultado (Ok, Parcial, Falhou, Em andamento, Interrompida, Recusada (segredo)). Cada linha abre e mostra os passos, em português, com o motivo de um passo pulado e o erro técnico à parte. Uma execução "Em andamento" há mais de 6 minutos aparece como Interrompida.
- **Rodar agora**: roda a rotina inteira, depois de uma confirmação, e leva até 4 minutos (mantenha a tela aberta). É seguro repetir: os avisos que já saíram no dia não são enviados de novo. Limites: uma execução por vez ("Já tem uma execução em andamento") e no máximo uma a cada 2 minutos para todo o app ("A rotina rodou há pouco. Espere N s…"). Cada uso fica na Atividade ("Ana rodou a rotina diária"), sem segredo.

**Origem da execução.** A rota marca a origem pelo cabeçalho `User-Agent`: `vercel-cron/1.0` vira "Automática (Vercel)" e qualquer outro, "Manual (curl)". Isso é uma **suposição a confirmar no primeiro cron real**: ninguém ainda conferiu o valor neste app. A origem é só um rótulo: quem autentica é o `CRON_SECRET`.

**Chamada recusada.** Se a Vercel chama a rota e ela responde 401 (sem `CRON_SECRET` em Production, ou com um valor diferente), a rota grava uma linha "Recusada (segredo)" em `job_runs`, no máximo uma por hora, sem corpo, cabeçalhos nem segredo. Chamadas sem esse `User-Agent` (um curl sem o segredo, por exemplo) só recebem o 401 e não deixam linha.

**Quando o cron não roda**, confira, nesta ordem:

1. No painel da Vercel, em **Schedules › Cron Jobs**: o job `/api/cron/daily` aparece e está ativo? (O cron só existe no deploy de produção.)
2. Em **Settings › Environment Variables**: `CRON_SECRET` definido em **Production**. Depois de criar ou mudar a variável, faça um **novo deploy** de produção: o deploy atual não enxerga o valor novo.
3. Para disparar na hora pela Vercel: `vercel crons run /api/cron/daily`. A tela Rotina diária mostra a execução (ou a recusa) em seguida.


### Avisos do Assistente

Além do cron diário, o `vercel.json` agenda `GET /api/cron/assistant/[slot]` nas horas que a pessoa pode escolher (14, 17, 19, 20, 21 e 22, horário de Brasília; o `slot` só valida a chamada). A cada execução, a rota envia o que já venceu no horário de cada pessoa e ainda não saiu (inclusive os lembretes por hábito, no máximo 3 por dia), no máximo uma vez por aviso e por dia, e o que falhou sai na execução seguinte. A autenticação é a mesma (`Bearer <CRON_SECRET>`). Para testar no local: `curl -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/assistant/20`. Os crons só rodam em produção.

## Observabilidade

O app grava um log JSON de acesso (login, falhas, bloqueios do limitador, primeiro acesso, recuperação e convite) nos logs da Vercel, com e-mail e IP só como HMAC e o país. O Sentry é opcional: sem DSN fica desligado e nada muda. Trocar `BETTER_AUTH_SECRET` muda os hashes do log e invalida os PINs de desbloqueio.

O que configurar no Sentry:

1. Crie um projeto Next.js. Prefira a região **UE** (dados na Europa).
2. Copie o DSN para `SENTRY_DSN` e `NEXT_PUBLIC_SENTRY_DSN` (o mesmo valor) **só em Production** na Vercel; em Preview e Development, deixe vazio. Faça novo deploy: a pública entra no build.
3. Em **Settings › Security & Privacy**, ligue **Data Scrubber**, **Use Default Scrubbers** e **Prevent Storing of IP Addresses**.
4. Em **Alerts**, crie o alerta por e-mail de pico de erros. O monitor de cron `daily-job` (Crons) nasce no primeiro check-in do job diário; crie para ele um alerta por e-mail (falha e execução perdida).
5. Não há source maps nem tracing: os erros chegam sem o código original.

## Segurança

- **Bloqueio por inatividade** (flag `bloqueio_inatividade`, desligada por padrão): depois de um tempo sem uso (1, 5, 15, 30 min, 1 hora, 4 horas ou Nunca, escolhido em Ajustes › Segurança; 15 min por padrão), o Prumo pede o PIN de 6 números, ou a passkey ou a senha, antes de mostrar qualquer tela. O servidor mede o tempo por sessão (`session.last_active_at`) e recusa páginas, Server Actions, rotas de API e endpoints do Better Auth (menos entrar e sair) enquanto a sessão estiver bloqueada; o navegador só antecipa a camada. Com PIN (criado em Ajustes › Segurança), desbloquear mantém a mesma sessão: só regrava o último uso. O PIN não renova o frescor do login (exportar ou excluir dados, senha, passkeys e a Administração continuam pedindo login de verdade). 5 erros seguidos bloqueiam o PIN até um login por senha, passkey ou Google; a sessão não é encerrada. "Esqueci o PIN" leva à passkey ou à senha e depois a "Crie um PIN novo". Criar um PIN sem o atual exige login nas últimas 24 horas. O PIN é guardado com scrypt, sal e um pepper derivado do `BETTER_AUTH_SECRET`: trocar o segredo invalida os PINs (as pessoas entram pela senha e criam outro). Redefinir o acesso (link do painel ou `/recuperar`) apaga o PIN. Sem PIN, desbloquear é entrar de novo, com os mesmos limites de tentativas, e cria uma sessão nova. Na demo, a Lia tem o PIN 731946. Com o app aberto, a camada cobre a tela e o que estava digitado continua lá: é a única exceção à regra de que entrar recarrega a página, e vale só para a mesma pessoa (outra conta ou "Não é você? Sair" recarregam). Abrir o app do zero leva a `/desbloquear`. Todo login por passkey passa a exigir Face ID, digital ou PIN. Com o Google vinculado, quem está com o aparelho e a conta Google aberta nele ainda consegue entrar por "Sair". `IDLE_LOCK_SECONDS` (só encurta o tempo, para testes) está no `.env.example`.
- **Sessão verificada no servidor** em toda página, Server Action e rota de API. O `proxy.ts` só redireciona para `/entrar` quem chega sem cookie de sessão; ele não é a proteção. Ficam de fora apenas `/api/auth/*` (Better Auth), `/api/cron/daily` (protegida pelo `CRON_SECRET`), os arquivos públicos (inclusive a imagem de pré-visualização `/opengraph-image`, `/twitter-image` e o splash `/splash/*`) as páginas `/termos` e `/privacidade` (estáticas, sem sessão e sem dados) e as páginas `/entrar`, `/primeiro-acesso`, `/recuperar` e `/convite/[token]` (as três últimas só abrem com o próprio token). O aceite dos termos é um portão em `requireUser()`: quem não aceitou a versão atual vai para `/aceitar-termos` em toda página e Server Action; só `requireSignedIn()` (a própria tela de aceite e a sua action) passa sem ele.
- **Login mais duro**: além do limite por endereço, há um limite por e-mail (10 tentativas em 15 min; a passkey não é afetada). Senhas que aparecem em vazamentos (Have I Been Pwned: só 5 caracteres do hash saem do servidor) são recusadas ao criar ou trocar a senha. `PASSWORD_LEAK_CHECK=off` desliga a checagem (testes e desenvolvimento sem internet).
- **Entrar com Google sem abrir porta nova**: o Google só entra em conta que a pessoa vinculou com a sessão aberta, com o mesmo e-mail verificado; nunca cria usuário, nunca vincula pelo e-mail, não guarda tokens e a sessão dele não vale como passkey (a Administração continua pedindo passkey). Redefinição com "remover passkeys" e `/recuperar` apagam o vínculo. Detalhes no doc 01 §11.2 e ADR-15.
- **Cada conta só vê o que é dela**: toda consulta é filtrada pelo usuário da sessão, e o id de tudo que chega do navegador tem a posse conferida.
- **Exceção do compartilhamento (ADR-13)**: os dados de um grupo moram só nas tabelas compartilhadas (`share_*` e `shared_*`), lidas só por membros ativos do grupo e alteradas só por uma ação explícita de um membro. As tabelas privadas continuam lidas só pela dona, e ninguém escreve nas tabelas privadas de outra pessoa. Quem não é membro recebe "Grupo não encontrado.", igual a um id que não existe. O convite não revela se um e-mail tem conta (resposta neutra, 20 e-mails por dia por pessoa e 3 por e-mail em 30 dias); até aceitar, quem convida vê só o e-mail que digitou. A auditoria registra convite, aceite, recusa, saída e remoção, sem valores nem o nome do grupo.
- **Administração**: `requireAdmin()` nas páginas e `adminAction` nas Server Actions releem o papel no banco a cada requisição e exigem uma sessão aberta ou confirmada com passkey (coluna `session.passkey_verified_at`, carimbada só por `/passkey/verify-authentication`; `/update-session` fica desligado); as regras (ninguém age sobre a própria conta, sempre sobra um administrador ativo, a conta do dono não é excluída nem redefinida) e a auditoria rodam na mesma transação da mudança, com as contas travadas. As rotas HTTP do plugin admin do Better Auth ficam desligadas, e não existe personificação.
- **Convites e links de redefinição**: token em duas partes (seletor + verificador de 32 bytes), só o SHA-256 do verificador no banco, comparação em tempo constante, uso único, 72 h, limite de tentativas por endereço na página e na action; o token nunca vai para log nem para a auditoria.
- **Limite por pessoa nas ações caras**: analisar extrato (20 a cada 10 min), confirmar importação (10 a cada 10 min), lançamento por texto (30 por minuto) e exportar CSV (10 a cada 10 min; a rota responde 429 com `Retry-After`). Regras em `src/server/security/limits.ts`.
- **Cabeçalhos** ([`next.config.ts`](next.config.ts)): HSTS, Content-Security-Policy, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy` e `X-Robots-Tag: noindex, nofollow`. O `robots.txt` bloqueia todos os robôs, exceto o do LinkedIn (`LinkedInBot`), para a prévia do link.
- **CSP sem nonce.** Tudo fica restrito à própria origem (scripts, estilos, imagens, fontes, conexões e formulários), e o app não pode ser exibido em iframe. Scripts e estilos inline continuam permitidos (`'unsafe-inline'`), porque o Next.js entrega a página pré-renderizada (Cache Components) com scripts inline, e nonces exigiriam renderizar cada página a cada requisição. A defesa contra XSS fica com o escape do React, a ausência de HTML vindo de dados do usuário e as restrições de origem da CSP, que limitam para onde um script injetado conseguiria enviar dados. O caminho para uma CSP com nonce está descrito no próprio `next.config.ts`.
- A CSP bloqueia a Vercel Toolbar nos previews. Se ela fizer falta, desative-a em **Settings → General → Vercel Toolbar**, ou ignore os avisos no console.
- Segredos só em variáveis de ambiente do servidor, nunca com o prefixo `NEXT_PUBLIC_` (a exceção é o DSN do Sentry, que não é segredo).

## Scripts

| Comando | O que faz |
|---|---|
| `npm run demo` | Cria o `.env.local` (se faltar) e recria o banco local: 13 meses de dados da Ana (administradora, com a conta de benefício "Vale-refeição"), o Bruno (usuário comum), a Dani (sem aceite dos termos) e um convite pendente; com `-- --sem-dicas`, desliga os balões de dicas |
| `npm run dev` | Servidor de desenvolvimento (aplica as migrações no banco local antes) |
| `npm run db:local -- reset` | Apaga e recria o banco local vazio |
| `npm run build` | Build de produção (não acessa o banco) |
| `npm run build:vercel` | Migrações e build; é o comando de build da Vercel |
| `npm run start` | Serve o build de produção |
| `npm run lint` | Biome: lint, formatação e ordem dos imports |
| `npm run format` | Formata os arquivos com o Biome |
| `npm run typecheck` | Gera os tipos de rotas do Next.js e roda o `tsc` |
| `npm run test` | Testes (Vitest) |
| `npm run test:watch` | Testes em modo observação |
| `npm run test:coverage` | Testes com cobertura |
| `npm run check` | Lint, tipos e testes (rode antes de abrir um pull request) |
| `npm run test:e2e` | Recria os dados de demonstração (com as dicas desligadas), faz o build e roda o Playwright num celular emulado; os specs importam `test` e `expect` de `./test` (`e2e/test.ts`: `goto` e `reload` esperam a hidratação; depois de uma carga completa feita por um toque, como entrar ou sair, chame `waitUntilHydrated`); `e2e/tips.spec.ts` liga as dicas, testa e desliga de novo; o setup cadastra uma passkey para a Ana num autenticador virtual (CDP) e confirma com ela, salvando a sessão confirmada (`e2e/.auth/owner.json`) e a credencial (`e2e/.auth/owner-passkey.json`, usada por `e2e/admin-passkey.spec.ts`), e salva também a sessão do Bruno (`e2e/.auth/bruno.json`) para as telas em que duas pessoas agem e para as que só precisam de uma conta comum (o login tem limite de 5 por minuto); o setup marca a retrospectiva do mês como vista nas duas sessões, para o convite "{mês} fechou" (dias 1 a 7) não cobrir o Início; `e2e/axe.ts` (`expectNoA11yViolations`) roda o axe-core com as regras WCAG 2.0, 2.1 e 2.2 A e AA |
| `npm run db:generate` | Gera uma migração SQL a partir do schema Drizzle |
| `npm run db:migrate` | Aplica as migrações pendentes |
| `npm run db:studio` | Abre o Drizzle Studio |
| `npm run db:seed` | Cria as preferências e as categorias padrão que faltarem na conta do dono (`OWNER_EMAIL` ou, sem ele, a do primeiro acesso) |

## Estrutura

```
meu-finan/
├─ docs/                     # especificação do produto (veja abaixo)
├─ drizzle/                  # migrações SQL geradas pelo drizzle-kit (não editar à mão)
├─ e2e/                      # testes Playwright (celular emulado, build de produção)
├─ public/                   # arquivos estáticos
├─ scripts/                  # banco local, dados de demonstração e seed
├─ src/
│  ├─ app/
│  │  ├─ (auth)/             # entrar, primeiro acesso, recuperação e convite
│  │  ├─ (legal)/            # /termos e /privacidade (públicas e estáticas)
│  │  ├─ aceitar-termos/     # aceite da versão atual dos termos (portão do requireUser)
│  │  ├─ (app)/              # telas autenticadas: início, extrato, contas, cartões,
│  │  │                      # planejar, relatórios, ajustes e administração (admin/)
│  │  ├─ api/auth/           # rotas do Better Auth
│  │  ├─ api/cron/daily/     # job diário (Vercel Cron)
│  │  └─ robots.ts           # bloqueia os robôs, exceto o do LinkedIn
│  ├─ components/
│  │  ├─ ui/                 # componentes base (Button, Sheet, SegmentedControl…)
│  │  ├─ app/ · brand/ · finance/ · money/ · charts/
│  │  ├─ dashboard/ · accounts/ · transactions/ · quick-add/ · planning/ · reports/
│  │  └─ tips/ · admin/ · flags/ · onboarding/ · imports/ · legal/
│  ├─ lib/
│  │  ├─ finance/            # motor financeiro puro (juros, IR, faturas, orçamento…), com testes
│  │  ├─ flags/              # registro das feature flags e a resolução (pessoa > global > padrão)
│  │  ├─ legal/              # LEGAL_VERSION e quem precisa aceitar de novo
│  │  ├─ admin/              # papéis, status, regras da administração e frases da atividade
│  │  ├─ tips/               # registro das dicas e novidades, seleção por tela e geometria do balão
│  │  ├─ import/             # leitura de extratos OFX e CSV, sem duplicar, e o CSV de exportação
│  │  ├─ theme.ts            # tema (escuro por padrão) e quando o aparelho adota o tema da conta
│  │  └─ format/             # formatação pt-BR (moeda, datas, percentuais)
│  ├─ server/
│  │  ├─ auth.ts             # instância do Better Auth
│  │  ├─ dal.ts              # getSession, requireUser (com o portão dos termos) e requireAdmin
│  │  ├─ safe-action.ts      # clientes das Server Actions (authAction, adminAction, flaggedAction)
│  │  ├─ flags.ts            # getFlags e isFlagEnabled (feature flags no servidor)
│  │  ├─ env.ts              # variáveis de ambiente validadas com Zod
│  │  ├─ domain/             # regras de negócio sobre o banco (lançamentos, faturas…)
│  │  ├─ actions/            # Server Actions das telas
│  │  ├─ db/                 # cliente Drizzle (Neon ou PGlite) e schema
│  │  └─ jobs/               # passos do cron diário
│  ├─ stores/                # estado do cliente (privacidade, lançamento rápido, dicas)
│  └─ proxy.ts               # redirecionamento otimista para /entrar
├─ next.config.ts            # Cache Components e cabeçalhos de segurança
└─ vercel.json               # região, comando de build e cron
```

## Documentação

- [`docs/README.md`](docs/README.md): visão geral e decisões em uma linha.
- [`docs/01-system-design.md`](docs/01-system-design.md): requisitos, arquitetura, modelo de dados, API, cache, jobs, segurança e CI/CD.
- [`docs/02-frontend-design.md`](docs/02-frontend-design.md): design tokens, navegação, componentes, telas, microcopy, acessibilidade e PWA.
- [`docs/03-motor-financeiro.md`](docs/03-motor-financeiro.md): fórmulas e algoritmos (juros compostos, CDI, IPCA+, IR regressivo, faturas, parcelamento, orçamento).
- [`docs/04-seguranca.md`](docs/04-seguranca.md): auditoria de segurança e o caminho até o beta e os planos pagos.
- [`docs/tarefas.md`](docs/tarefas.md): o que falta fazer, em ordem de prioridade (o que ficou de fora de cada tarefa).

O desenvolvimento passa por quatro agentes do Claude Code, definidos em [`.claude/agents/`](.claude/agents/): `arquiteto` (planeja), `dev` (implementa), `qa-ui-ux` (revisa as telas no navegador contra o doc 02) e `testador-documentador-versionador` (testa, documenta e commita em etapas). O fluxo está no [`CLAUDE.md`](CLAUDE.md).

Quando os docs e este README divergirem, valem as decisões do dono do produto: contas só por convite de um administrador (sem cadastro público), cada uma com as próprias finanças, autenticação obrigatória, Neon sem Redis (limite de tentativas de login pelo Better Auth, guardado no banco) e Vercel Hobby (uso pessoal, não comercial).
