# 03 · Motor financeiro — Prumo

> Fórmulas e algoritmos de `src/lib/finance/`. Tudo aqui é **puro** (sem I/O, sem data/hora implícita, sem fuso): recebe dados, devolve dados. Roda igual no navegador (simulador instantâneo) e no servidor (metas, relatórios, cron). O código de referência abaixo foi executado contra todos os casos da §13.

**Sumário**

1. [Convenções](#1-convenções)
2. [Taxas e conversões](#2-taxas-e-conversões)
3. [Juros compostos: valor futuro](#3-juros-compostos-valor-futuro)
4. [Simulação mês a mês](#4-simulação-mês-a-mês)
5. [Imposto de renda regressivo](#5-imposto-de-renda-regressivo)
6. [Inflação e valores reais](#6-inflação-e-valores-reais)
7. [Cálculos reversos](#7-cálculos-reversos)
8. [Metas](#8-metas)
9. [Cartão de crédito: fatura e parcelas](#9-cartão-de-crédito-fatura-e-parcelas)
10. [Recorrência, período financeiro e dias úteis](#10-recorrência-e-período-financeiro)
11. [Orçamento: ritmo e "pode gastar por dia"](#11-orçamento-ritmo-e-pode-gastar-por-dia)
12. [Previsões e indicadores](#12-previsões-e-indicadores)
13. [Testes](#13-testes)

---

## 1. Convenções

| Tema | Regra |
|---|---|
| Dinheiro persistido | inteiro em **centavos** (`number` inteiro no TS, `bigint` no banco) |
| Dinheiro projetado | `number` em reais, sem arredondar durante o cálculo; arredonda **só na exibição** (2 casas, meio para cima) |
| Taxas | decimais: `0.01` = 1%. Sufixos no nome: `monthly`, `annual`, `daily` |
| Período de simulação | **mês**. Taxas anuais são convertidas por equivalência composta, nunca divididas por 12 |
| Datas | `LocalDate { year, month (1–12), day }` sem hora e sem fuso; o "hoje" é sempre parâmetro |
| Meses curtos | dia inexistente vira o último dia do mês (31 → 30/28/29) |

Utilitários de data:

```ts
export type LocalDate = { year: number; month: number; day: number };
export type YearMonth = { year: number; month: number };

export const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
export const atDay = (y: number, m: number, day: number): LocalDate =>
  ({ year: y, month: m, day: Math.min(day, daysInMonth(y, m)) });

export function addMonths(d: YearMonth, n: number): YearMonth {
  const idx = d.year * 12 + (d.month - 1) + n;
  return { year: Math.floor(idx / 12), month: (idx % 12) + 1 };
}

const toUTC = (d: LocalDate) => Date.UTC(d.year, d.month - 1, d.day);
export const compare = (a: LocalDate, b: LocalDate) => Math.sign(toUTC(a) - toUTC(b));
export const daysBetween = (a: LocalDate, b: LocalDate) => Math.round((toUTC(b) - toUTC(a)) / 86_400_000);
export function addDays(d: LocalDate, n: number): LocalDate {
  const t = new Date(toUTC(d) + n * 86_400_000);
  return { year: t.getUTCFullYear(), month: t.getUTCMonth() + 1, day: t.getUTCDate() };
}
```

---

## 2. Taxas e conversões

### 2.1 Fórmulas

| Conversão | Fórmula |
|---|---|
| anual → mensal | $i_m = (1 + i_a)^{1/12} - 1$ |
| mensal → anual | $i_a = (1 + i_m)^{12} - 1$ |
| anual → diária útil (CDI) | $i_d = (1 + i_a)^{1/252} - 1$ |
| **% do CDI** | aplica-se à taxa **diária**: $i_a^{p} = (1 + p \cdot i_d)^{252} - 1$ |
| IPCA + spread | $i_a = (1 + \pi)(1 + s) - 1$ |
| taxa real (Fisher) | $r = \dfrac{1 + i}{1 + \pi} - 1$ |
| poupança | Selic meta > 8,5% a.a. → 0,5% a.m. + TR; senão → 70% da Selic (mensalizada) + TR |

> **Atenção ao % do CDI**: 102% de um CDI de 13,65% a.a. **não** é 13,923% a.a. (`1,02 × 13,65%`). O percentual multiplica a taxa diária, e o resultado composto é **13,9411% a.a.** A diferença cresce com o prazo — mostrar o valor certo é um diferencial de confiança.

### 2.2 Código

```ts
export type RateInput =
  | { kind: 'monthly'; value: number }
  | { kind: 'annual'; value: number }
  | { kind: 'cdi'; pct: number; cdiAnnual: number }       // pct 1.02 = 102% do CDI
  | { kind: 'ipca'; spread: number; ipcaAnnual: number };  // IPCA + spread

export const annualToMonthly = (a: number) => Math.pow(1 + a, 1 / 12) - 1;
export const monthlyToAnnual = (m: number) => Math.pow(1 + m, 12) - 1;
export const realRate = (nominal: number, inflation: number) => (1 + nominal) / (1 + inflation) - 1;

export function toMonthlyRate(r: RateInput): number {
  switch (r.kind) {
    case 'monthly': return r.value;
    case 'annual': return annualToMonthly(r.value);
    case 'cdi': {
      const daily = Math.pow(1 + r.cdiAnnual, 1 / 252) - 1;
      return annualToMonthly(Math.pow(1 + daily * r.pct, 252) - 1);
    }
    case 'ipca': return annualToMonthly((1 + r.ipcaAnnual) * (1 + r.spread) - 1);
  }
}

export function savingsMonthlyRate(selicAnnual: number, trMonthly = 0) {
  return (selicAnnual > 0.085 ? 0.005 : annualToMonthly(0.7 * selicAnnual)) + trMonthly;
}
```

### 2.3 De onde vêm os índices

| Índice | Fonte (cron diário → `market_rates`) | Uso |
|---|---|---|
| CDI | SGS 4389 (CDI anualizado, base 252) | "% do CDI" no simulador, metas, contas de investimento |
| Selic meta | SGS 432 | regra da poupança, cenário de comparação |
| IPCA | SGS 433 (mensal) → acumulado 12 meses | inflação padrão do simulador, "IPCA +" |

O valor usado é sempre exibido com fonte e data ("CDI 13,65% a.a. · BCB, 13/out") e pode ser editado pelo usuário — a projeção é dele.

---

## 3. Juros compostos: valor futuro

Com valor inicial $PV$, aporte mensal $PMT$, taxa mensal $i$ e $n$ meses:

$$
FV = PV\,(1+i)^n \;+\; PMT \cdot \frac{(1+i)^n - 1}{i} \cdot (1 + i\,t)
$$

onde $t = 1$ se o aporte é no **início** do mês e $t = 0$ se no **fim** (padrão). Para $i = 0$: $FV = PV + PMT \cdot n$.

```ts
export function futureValue(pv: number, pmt: number, i: number, n: number, timing: 'start' | 'end' = 'end') {
  if (i === 0) return pv + pmt * n;
  const f = Math.pow(1 + i, n);
  return pv * f + pmt * ((f - 1) / i) * (timing === 'start' ? 1 + i : 1);
}
```

A fórmula fechada serve para metas e como **oráculo de teste**; o simulador usa a versão mês a mês (§4), que suporta IR, inflação e reajuste do aporte.

---

## 4. Simulação mês a mês

Por que um laço em vez da fórmula: precisamos da **série** (gráfico), do **ponto de virada** (mês em que os juros do mês superam o aporte), de **aportes que crescem** todo ano e do **IR por lote** de aporte. Com até 600 meses, o laço custa microssegundos — cabe em cada movimento de slider.

```ts
export type SimulationInput = {
  initial: number;                    // R$
  monthly: number;                    // aporte mensal (R$)
  months: number;                     // 0..600
  rate: RateInput;
  timing?: 'start' | 'end';           // padrão 'end'
  contributionGrowthAnnual?: number;  // 0.05 → aporte sobe 5% a cada 12 meses
  inflationAnnual?: number;           // para valores reais
  tax?: 'none' | 'regressive' | 'exempt';
};

export type SimulationPoint = {
  month: number; invested: number; balance: number;
  interest: number; interestThisMonth: number; realBalance: number;
};

export type SimulationResult = {
  monthlyRate: number;
  series: SimulationPoint[];          // month 0..n
  crossoverMonth: number | null;      // 1º mês com juros do mês ≥ aporte do mês
  final: { invested: number; gross: number; interest: number; tax: number; net: number; netReal: number };
};

export function simulate(input: SimulationInput): SimulationResult {
  const i = toMonthlyRate(input.rate);
  const n = input.months;
  const timing = input.timing ?? 'end';
  const growth = input.contributionGrowthAnnual ?? 0;
  const inflationMonthly = input.inflationAnnual ? annualToMonthly(input.inflationAnnual) : 0;

  const lots: { month: number; amount: number }[] = [];   // cada aporte e quando entrou
  let balance = input.initial;
  let invested = input.initial;
  if (input.initial > 0) lots.push({ month: 0, amount: input.initial });

  const series: SimulationPoint[] = [
    { month: 0, invested, balance, interest: 0, interestThisMonth: 0, realBalance: balance },
  ];
  let crossoverMonth: number | null = null;

  for (let m = 1; m <= n; m++) {
    const pmt = input.monthly * Math.pow(1 + growth, Math.floor((m - 1) / 12));
    if (timing === 'start' && pmt > 0) { balance += pmt; invested += pmt; lots.push({ month: m - 1, amount: pmt }); }
    const interestThisMonth = balance * i;
    balance += interestThisMonth;
    if (timing === 'end' && pmt > 0) { balance += pmt; invested += pmt; lots.push({ month: m, amount: pmt }); }
    if (crossoverMonth === null && pmt > 0 && interestThisMonth >= pmt) crossoverMonth = m;
    series.push({
      month: m, invested, balance, interest: balance - invested, interestThisMonth,
      realBalance: balance / Math.pow(1 + inflationMonthly, m),
    });
  }

  let tax = 0;
  if (input.tax === 'regressive') {
    for (const lot of lots) {
      const held = n - lot.month;                                   // meses aplicados até o resgate
      const gain = lot.amount * (Math.pow(1 + i, held) - 1);
      tax += gain * incomeTaxRate(monthsToDays(held));
    }
  }
  const net = balance - tax;
  return {
    monthlyRate: i,
    series,
    crossoverMonth,
    final: {
      invested, gross: balance, interest: balance - invested, tax, net,
      netReal: net / Math.pow(1 + inflationMonthly, n),
    },
  };
}
```

Saídas usadas pela interface (doc 02 §6.11):

| Campo | Rótulo na tela |
|---|---|
| `final.gross` | "Em 10 anos você terá" (herói) |
| `final.net` | chip "Líquido de IR" |
| `final.netReal` | chip "Em valores de hoje" |
| `final.invested` / `final.interest` | barra "Investido × Juros" |
| `series` (amostrada por ano no celular) | gráfico de área empilhada |
| `crossoverMonth` | insight "A partir do 6º ano, os juros do mês passam a render mais que o aporte" |
| `netReal × realRate mensal` | "Renda mensal estimada sem consumir o capital (valores de hoje)" |

---

## 5. Imposto de renda regressivo

Tabela da renda fixa (CDB, Tesouro, debêntures não incentivadas), sobre o **rendimento**, pelo prazo de cada aplicação:

| Prazo | Alíquota |
|---|---|
| até 180 dias | 22,5% |
| 181 a 360 dias | 20% |
| 361 a 720 dias | 17,5% |
| acima de 720 dias | 15% |

Como cada aporte mensal é uma aplicação com prazo próprio, o imposto é calculado **por lote**: o aporte do mês $k$ fica aplicado $n - k$ meses até o resgate, rende $a_k[(1+i)^{n-k} - 1]$ e paga a alíquota do seu prazo. Meses viram dias por $365{,}25/12$ — 12 meses = 365 dias (17,5%), não 360 (20%).

```ts
const IR_TABLE: ReadonlyArray<readonly [number, number]> = [[180, 0.225], [360, 0.2], [720, 0.175], [Infinity, 0.15]];
export const incomeTaxRate = (days: number) => IR_TABLE.find(([max]) => days <= max)![1];
export const monthsToDays = (months: number) => Math.round((months * 365.25) / 12);
```

Fora do escopo (avisado na tela): IOF (resgates < 30 dias), come-cotas de fundos (maio/novembro), isenção de IR para ações. `tax: 'exempt'` cobre LCI/LCA e poupança.

---

## 6. Inflação e valores reais

- Valor real no mês $m$: $V^{real}_m = V_m / (1 + \pi_m)^m$, com $\pi_m$ = inflação mensal equivalente.
- Mostrado como "em valores de hoje": quanto aquele dinheiro futuro compraria hoje.
- Renda passiva estimada (sem consumir o capital): $V^{real}_n \times r_m$, com $r_m$ = taxa real mensal (Fisher).
- Inflação padrão: IPCA acumulado em 12 meses (editável); pode usar expectativa do Focus quando disponível.

---

## 7. Cálculos reversos

### 7.1 Fórmulas fechadas (sem IR e sem reajuste)

| Pergunta | Fórmula |
|---|---|
| Quanto aportar por mês? | $PMT = \dfrac{(FV - PV(1+i)^n)\,i}{\big((1+i)^n - 1\big)(1 + i\,t)}$ |
| Em quantos meses? | $n = \dfrac{\ln\big((FV\,i + PMT')/(PV\,i + PMT')\big)}{\ln(1+i)}$, com $PMT' = PMT(1 + i\,t)$; arredonda para cima |

```ts
export function requiredPayment(fv: number, pv: number, i: number, n: number, timing: 'start' | 'end' = 'end') {
  if (n <= 0) return Infinity;
  if (i === 0) return Math.max(0, (fv - pv) / n);
  const f = Math.pow(1 + i, n);
  return Math.max(0, ((fv - pv * f) * i) / ((f - 1) * (timing === 'start' ? 1 + i : 1)));
}

export function periodsToReach(fv: number, pv: number, pmt: number, i: number, timing: 'start' | 'end' = 'end'): number | null {
  if (pv >= fv) return 0;
  const p = pmt * (timing === 'start' ? 1 + i : 1);
  if (i === 0) return p > 0 ? (fv - pv) / p : null;
  const num = fv * i + p;
  const den = pv * i + p;
  if (num <= 0 || den <= 0) return null;   // inatingível
  return Math.log(num / den) / Math.log(1 + i);
}
```

### 7.2 Solvers genéricos (com IR, inflação e reajuste)

Os modos "Quanto investir" e "Em quanto tempo" do simulador precisam respeitar IR e inflação, que não têm forma fechada. Como o resultado é **monotônico** no aporte e no prazo (o líquido de cada lote cresce com o tempo, porque o ganho cresce e a alíquota cai), usamos bisseção sobre `simulate`:

```ts
type Measure = 'gross' | 'net' | 'netReal';

export function solveMonthly(target: number, base: Omit<SimulationInput, 'monthly'>, measure: Measure = 'net'): number | null {
  const reach = (pmt: number) => simulate({ ...base, monthly: pmt }).final[measure];
  if (reach(0) >= target) return 0;
  let lo = 0;
  let hi = Math.max(target, 1);
  for (let k = 0; reach(hi) < target; k++) {
    if (k > 40) return null;
    hi *= 2;
  }
  for (let k = 0; k < 60; k++) {
    const mid = (lo + hi) / 2;
    if (reach(mid) >= target) hi = mid;
    else lo = mid;
  }
  return Math.ceil(hi * 100) / 100;   // arredonda para cima ao centavo: garante atingir
}

export function solveMonths(target: number, base: Omit<SimulationInput, 'months'>, measure: Measure = 'net', maxMonths = 600): number | null {
  const reach = (n: number) => simulate({ ...base, months: n }).final[measure];
  if (reach(0) >= target) return 0;
  if (reach(maxMonths) < target) return null;   // "não chega em 50 anos"
  let lo = 0;
  let hi = maxMonths;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (reach(mid) >= target) hi = mid;
    else lo = mid;
  }
  return hi;
}
```

Custo: ~60 simulações de até 600 meses → < 5 ms no celular. Se a taxa real for negativa, `netReal` pode cair com o tempo — nesse caso a UI informa "Com essa taxa, o dinheiro perde para a inflação" e resolve sobre o valor bruto.

---

## 8. Metas

Entradas: guardado hoje, alvo, aporte mensal planejado, taxa mensal esperada (CDI/prefixado/IPCA+ ou 0), prazo opcional. A projeção começa no mês seguinte ao atual.

```ts
export type GoalStatus = 'achieved' | 'ahead' | 'on_track' | 'behind' | 'no_plan';

export function projectGoal(g: {
  currentCents: number; targetCents: number; monthlyCents: number; monthlyRate: number;
  today: YearMonth; targetMonth?: YearMonth;
}) {
  if (g.currentCents >= g.targetCents) return { status: 'achieved' as GoalStatus, eta: null, requiredMonthlyCents: 0 };
  const n = periodsToReach(g.targetCents, g.currentCents, g.monthlyCents, g.monthlyRate);
  const eta = n === null ? null : addMonths(g.today, Math.ceil(n));
  let status: GoalStatus = eta ? 'on_track' : 'no_plan';
  let requiredMonthlyCents: number | null = null;
  if (g.targetMonth) {
    const monthsLeft = (g.targetMonth.year - g.today.year) * 12 + (g.targetMonth.month - g.today.month);
    requiredMonthlyCents = Math.ceil(requiredPayment(g.targetCents, g.currentCents, g.monthlyRate, monthsLeft) / 100) * 100;
    if (!eta) status = 'behind';
    else {
      const slack = (g.targetMonth.year - eta.year) * 12 + (g.targetMonth.month - eta.month);
      status = slack < 0 ? 'behind' : slack >= 2 ? 'ahead' : 'on_track';
    }
  }
  return { status, eta, requiredMonthlyCents };
}
```

| Status | Texto na tela |
|---|---|
| `on_track` | "No ritmo atual, você chega lá em ago/2027." |
| `ahead` | "Chega em ago/2029, 4 meses antes do prazo." |
| `behind` | "Para chegar em dez/2027, aporte R$ 931/mês (hoje: R$ 800)." |
| `no_plan` | "Defina um aporte mensal para ver quando você chega lá." |
| `achieved` | "Meta atingida!" |

O aporte necessário é arredondado **para cima ao real inteiro** (R$ 930,22 → R$ 931): mais fácil de lembrar e garante o prazo. Metas projetam valor **bruto** (antes de IR), indicado com "valores brutos" na tela de detalhe.

**Previsão além do ano 9999.** Um plano minúsculo (R$ 0,01 por mês para um objetivo grande) levaria a uma data que o calendário não representa. Nesse caso `eta` é `null`, sem erro: o status vem do prazo (`behind`, com o aporte necessário) ou de `no_plan`, e a tela não mostra data. Vale para as metas e para a caixinha compartilhada.

### 8.1 Projeção em conjunto (caixinha compartilhada)

`projectSharedBox` (`src/lib/finance/shared-box.ts`, pura) projeta a caixinha de um grupo (tarefa 9, ADR-13). Cada membro ativo entra com `savedCents` (o que **ele** guardou: entradas menos resgates dele, nunca abaixo de zero), `monthlyCents` (o plano dele, 0 se não definiu) e `weight` (o peso na parte do objetivo).

- **Total.** `projectGoal` com a soma do guardado e a soma dos planos, o objetivo da caixinha, o prazo e a taxa esperada (0 = dinheiro parado). Dá o texto da caixinha inteira: "No ritmo de vocês, chegam lá em ago/2027." / "Para chegar em jun/2027, vocês precisam guardar R$ 640/mês (hoje: R$ 700)." / "Chegam em mar/2027, 3 meses antes do prazo." / "Definam quanto cada um guarda por mês para ver quando chegam lá." / "Vocês chegaram ao objetivo!". Sem objetivo não há projeção: só o guardado e a soma dos planos.
- **Parte de cada um.** `allocate(objetivo, pesos)` (o maior resto de `split.ts`, empate para quem entrou primeiro): a soma das partes é sempre o objetivo, ao centavo. Pesos iguais (1 para cada) por padrão; em percentual, pontos-base que somam 10.000 (100%), definidos só pela criadora do grupo. A falta de cada um é `max(0, parte − guardado)`.
- **Por pessoa.** `projectGoal(guardadoᵢ, parteᵢ, planoᵢ)` com o mesmo prazo: dá `eta` ("chega em mai/2027") e `requiredMonthlyCents`. Quem não tem plano fica sem `eta`; quem já cobriu a parte aparece como "Parte completa".
- **Quem saiu** guarda o histórico mas não entra na lista de `members`: não conta no total, na projeção nem nas partes (as partes voltam a ser iguais para quem ficou).
- **Coerência.** Com uma pessoa só, o total e a parte dela são iguais ao `projectGoal` das metas (propriedade testada com fast-check, junto com "a soma das partes é o objetivo").

---

## 9. Cartão de crédito: fatura e parcelas

### 9.1 Em qual fatura cai uma compra

Regras:

1. O fechamento do mês é `closingDay` ajustado ao tamanho do mês.
2. Compra **no dia do fechamento ou depois** vai para a fatura seguinte — por isso o "melhor dia de compra" é o próprio dia do fechamento. (Alguns emissores usam o dia seguinte; se necessário, expor como configuração do cartão.)
3. Vencimento no mesmo mês do fechamento se `dueDay > closingDay`; senão, no mês seguinte.
4. A fatura é identificada pelo **mês do vencimento** (`reference_month`).

```ts
export type CardCycle = { closingDay: number; dueDay: number };

export function invoiceFor(purchase: LocalDate, card: CardCycle) {
  let closing = atDay(purchase.year, purchase.month, card.closingDay);
  if (compare(purchase, closing) >= 0) {
    const n = addMonths(purchase, 1);
    closing = atDay(n.year, n.month, card.closingDay);
  }
  const dueYM = card.dueDay > card.closingDay ? closing : addMonths(closing, 1);
  const due = atDay(dueYM.year, dueYM.month, card.dueDay);
  return { closingDate: closing, dueDate: due, referenceMonth: { year: due.year, month: due.month } };
}
```

### 9.2 Parcelamento

- Divisão em centavos: parcela base = ⌊total / n⌋; a **sobra vai para a 1ª parcela** (como nos extratos dos bancos). A soma sempre fecha com o total.
- Parcela $k$: data = compra + $(k-1)$ meses, **sempre a partir do dia original** (31/jan → 28/fev → 31/mar, sem "escorregar"); fatura = fatura da 1ª parcela + $(k-1)$ meses (consecutivas).
- Em relatórios por competência, cada parcela conta no mês da sua data — uma compra de 6x não pesa inteira no mês da compra.
- Limite comprometido = fatura atual em aberto + parcelas futuras.

```ts
export function splitInstallments(totalCents: number, count: number): number[] {
  const base = Math.floor(totalCents / count);
  const remainder = totalCents - base * count;
  return Array.from({ length: count }, (_, k) => (k === 0 ? base + remainder : base));
}

export function installmentSchedule(purchase: LocalDate, totalCents: number, count: number, card?: CardCycle) {
  const amounts = splitInstallments(totalCents, count);
  const first = card ? invoiceFor(purchase, card).referenceMonth : null;
  return amounts.map((amountCents, k) => {
    const ym = addMonths(purchase, k);
    return {
      number: k + 1,
      amountCents,
      occurredOn: atDay(ym.year, ym.month, purchase.day),
      invoiceMonth: first ? addMonths(first, k) : null,
    };
  });
}
```

### 9.3 Estado da fatura (derivado)

| Estado | Condição (com `hoje`) |
|---|---|
| Aberta | `hoje < closing_date` |
| Fechada | `closing_date ≤ hoje ≤ due_date` e pago < total |
| Paga | pagamentos (transferências com `invoice_id`) ≥ total |
| Vencida | `hoje > due_date` e pago < total |

Total = − Σ `amount_cents` das compras, estornos e ajustes da fatura; pago = Σ pagamentos vinculados. Pagamento parcial deixa saldo em aberto visível na fatura (o rotativo/juros do emissor ficam fora do escopo; o usuário lança encargos como despesa da categoria "Impostos e taxas").

### 9.4 Valor inicial do cartão

Ao criar um cartão, a "Fatura atual (valor devido hoje)" vira um lançamento de ajuste efetivado, "Valor inicial da fatura", datado de hoje (no fuso da pessoa) e ligado à fatura que recebe uma compra feita hoje (§9.1). O saldo inicial do cartão fica sempre 0. Assim o valor entra no total da fatura, no limite comprometido e no saldo, pela mesma conta. "Ajustar saldo" num cartão também liga o ajuste à fatura atual.

A migração `0015_card_opening_invoice` moveu o saldo inicial dos cartões que já existiam para esse lançamento, na fatura do dia em que o cartão foi criado. Ela só toca cartões com saldo inicial diferente de 0, então rodar de novo não muda nada.

### 9.5 Fatura paga por transferência importada

Quando a importação confirma o pagamento de um cartão, a perna que entra no cartão aponta para a fatura **paga** (`invoicePaidOn`, com a menor das duas datas): a fatura anterior, se a data é até o próximo dia útil depois do vencimento dela; senão, a seguinte. Usa o calendário bancário (§10.3).

---

## 10. Recorrência, período financeiro e dias úteis

### 10.1 Ocorrências

```ts
export type Recurrence = {
  freq: 'daily' | 'weekly' | 'monthly' | 'yearly';
  interval: number; start: LocalDate; end?: LocalDate; byMonthDay?: number;
};

export function occurrencesBetween(r: Recurrence, from: LocalDate, to: LocalDate): LocalDate[] {
  const out: LocalDate[] = [];
  for (let k = 0; k < 10_000; k++) {
    let d: LocalDate;
    if (r.freq === 'daily') d = addDays(r.start, k * r.interval);
    else if (r.freq === 'weekly') d = addDays(r.start, 7 * k * r.interval);
    else {
      const step = r.freq === 'monthly' ? k * r.interval : 12 * k * r.interval;
      const ym = addMonths(r.start, step);
      d = atDay(ym.year, ym.month, r.byMonthDay ?? r.start.day);
    }
    if (compare(d, to) > 0 || (r.end && compare(d, r.end) > 0)) break;
    if (compare(d, from) >= 0) out.push(d);
  }
  return out;
}
```

- Cada ocorrência é calculada **a partir da regra**, não da anterior: "todo dia 31" vira 28/fev e volta a 31/mar; 29/fev anual vira 28/fev em anos não bissextos.
- Materialização: o cron cria lançamentos `pending` até hoje + 60 dias e avança `generated_until`. Índice único (`recurrence_id`, `occurred_on`) garante idempotência.
- Edição com escopo:
  - **Só este**: altera a linha (ela continua ligada à regra).
  - **Este e os próximos**: encerra a regra em `data − 1`, cria regra nova a partir de `data` e regenera os pendentes futuros.
  - **Todos**: altera a regra e os pendentes futuros; lançamentos já pagos não mudam.
- "Assinatura" (bloco do Início, doc 02 §6.3): recorrência de despesa mensal (`interval = 1`) ativa. O aumento compara o próximo débito com a última ocorrência antes do início do mês financeiro atual, seguindo a divisão de "Este e os próximos" (a regra que terminou em `data − 1` faz parte da mesma série).

- **Sugestão mensal** (depois de importar, `detectMonthly`): despesas pagas da mesma conta e estabelecimento, sem recorrência, parcela, transferência ou meta. As 3 últimas com intervalos de 26 a 35 dias, valores a até 10% da última, que veio desta importação e tem até 35 dias. O dia é o mais comum (todas no último dia: 31). Fica fora o que foi dispensado, o que já tem recorrência (mesmo estabelecimento, ou mensal ativa na conta com valor parecido e dia a até 3). Ao aceitar, a despesa importada vira a primeira ocorrência e só se criam datas depois de hoje (e ao menos 15 dias depois dela), pendentes; datas com um lançamento do mesmo estabelecimento a até 3 dias são puladas.

### 10.2 Mês financeiro

Com dia de início $s \in [1, 28]$ (limitado a 28 para todo mês ter esse dia), o período que contém a data $d$ começa em $s$ do mês de $d$ se `d.day ≥ s`, senão em $s$ do mês anterior; termina na véspera do próximo início. O rótulo é o mês do início ("outubro" = 5/out – 4/nov).

```ts
export function periodContaining(date: LocalDate, startDay: number) {
  const startYM = date.day >= startDay ? date : addMonths(date, -1);
  const start = atDay(startYM.year, startYM.month, startDay);
  const next = addMonths(start, 1);
  const end = addDays(atDay(next.year, next.month, startDay), -1);
  return { start, end, label: { year: start.year, month: start.month } };
}
```

No SQL, agrupa-se por `date_trunc('month', occurred_on - (s - 1))` (doc 01 §6.5).

### 10.3 Dias úteis e feriados

`src/lib/finance/business-days.ts` (puro, só importa `dates`) diz se uma data é dia útil no **calendário bancário** brasileiro, para o aviso de conta que vence em dia não útil (doc 02 §6.3, §6.4, §6.8). Um dia é **não útil** se for sábado, domingo ou estiver no calendário de feriados. O calendário é um mapa `YYYY-MM-DD → { name, kind }`, com `kind` `holiday` ou `no_banking`.

**Páscoa** (Meeus/Butcher, calendário gregoriano, válido de 1583 a 9999): $a = y \bmod 19$, $b = \lfloor y/100 \rfloor$, $c = y \bmod 100$, $d = \lfloor b/4 \rfloor$, $e = b \bmod 4$, $f = \lfloor (b+8)/25 \rfloor$, $g = \lfloor (b-f+1)/3 \rfloor$, $h = (19a + b - d - g + 15) \bmod 30$, $i = \lfloor c/4 \rfloor$, $k = c \bmod 4$, $l = (32 + 2e + 2i - h - k) \bmod 7$, $m = \lfloor (a + 11h + 22l)/451 \rfloor$, $n = h + l - 7m + 114$; o mês é $\lfloor n/31 \rfloor$ e o dia, $(n \bmod 31) + 1$. Páscoa 2026 é 05/abr; 2027, 28/mar. Cai sempre num domingo entre 22/mar e 25/abr.

**Lista** (`nationalHolidays(ano)`, por data):

| Dia | Nome | Obs. |
|---|---|---|
| 01/01 | Confraternização Universal | |
| Páscoa − 48 e − 47 | Carnaval (segunda e terça) | ponto facultativo federal; os bancos fecham |
| Páscoa − 2 | Sexta-feira Santa | |
| 21/04 | Tiradentes | |
| 01/05 | Dia do Trabalho | |
| Páscoa + 60 | Corpus Christi | ponto facultativo federal; os bancos fecham |
| 07/09 | Independência do Brasil | |
| 12/10 | Nossa Senhora Aparecida | |
| 02/11 | Finados | |
| 15/11 | Proclamação da República | |
| 20/11 | Consciência Negra | só de 2024 em diante (Lei 14.759/2023) |
| 25/12 | Natal | |
| 31/12 | Último dia do ano | `no_banking`: sem expediente bancário, não é feriado |

**Quarta-feira de Cinzas** (os bancos abrem às 12h) e **24/12** são dias úteis. Duas datas iguais ficam com o primeiro nome da ordem acima (fixos, depois os da Páscoa, depois 31/12): o mapa não duplica. Feriados estaduais e municipais **não** entram (os bancos fecham neles, mas as APIs gratuitas só trazem os nacionais).

**Calendário efetivo** (`holidayCalendar(anos, extra)`): o cálculo acima, sempre, **mais** as datas que uma fonte externa trouxe (`extra`, a BrasilAPI em `holidays`, doc 01 §10). A fonte só **acrescenta** datas; numa data que o cálculo já tem, o nome do cálculo vale. Assim o app nunca fica sem calendário e uma lei nova (como a do 20/11) entra pela fonte sem mudar o código.

**Funções** (todas recebem o calendário, nenhuma lê a hora):

- `nonBusinessReason(d)`: `saturday` | `sunday` | `holiday` | `no_banking` | `null`. O dia da semana vem primeiro: 15/11/2026, domingo e feriado, é "domingo".
- `nextBusinessDay(d)` e `previousBusinessDay(d)`: o primeiro dia útil **estritamente** depois e o último estritamente antes (laço de até 10 passos; `RangeError` se passar). Nunca mais de 4 dias não úteis seguidos (Carnaval: sábado a terça).
- `nonBusinessDue(vencimento)`: `null` num dia útil; senão `{ reason, holidayName, nextBusinessDay, previousBusinessDay }`. O pagamento de um boleto ou de uma fatura costuma passar para o **próximo dia útil** sem encargos; "pague até" é o dia útil **anterior**.
- `calendarYearsFor(datas)`: os anos das datas e os vizinhos (31/12 passa para janeiro; 01/01 volta a dezembro).
- `isInGrace(vencimento, nb, hoje)`: $vencimento < hoje \le nb.nextBusinessDay$. Nesses dias o app mostra "Prazo até seg, 16 nov" no lugar de "Venceu" e o aviso de conta vencida espera. É só apresentação: o estado gravado da fatura (§9.3), a previsão e o fluxo de caixa não mudam.

Exemplo (2026): vencimento sáb 14/11 → próximo dia útil seg 16/11 (o domingo 15 é feriado e fim de semana), último antes sex 13/11; vencimento sex 20/11 (Consciência Negra) → seg 23/11 e qui 19/11; vencimento 31/12 → seg 04/01/2027 e qua 30/12.

---

## 11. Orçamento: ritmo e "pode gastar por dia"

Definições para um período de $D$ dias, hoje sendo o dia $E$ (inclusive):

| Grandeza | Fórmula |
|---|---|
| Fração decorrida (marcador "hoje") | $E / D$ |
| Gasto esperado até hoje | $B \cdot E / D$ |
| Disponível | $B - \text{gasto} - \text{agendado}$ |
| Pode gastar por dia | $\max(0, \text{disponível}) / (D - E + 1)$ — inclui hoje |
| Projeção de fim de período (a partir do 5º dia) | $\text{gasto}/E \cdot D + \text{agendado}$ |

Estados (sempre exibidos com ícone + rótulo):

| Estado | Condição |
|---|---|
| `over` — Estourou | gasto > orçamento |
| `scheduled` — Agendado | gasto = 0 e há agendado (contas fixas, ex.: aluguel) |
| `ahead` — Acima do ritmo | gasto > 110% do esperado **e** gasto ≥ 25% do orçamento (evita alarme no início do mês) |
| `on_track` — No ritmo | demais casos |

```ts
export type BudgetStatus = 'on_track' | 'ahead' | 'over' | 'scheduled';

export function budgetPace(a: {
  budgetCents: number; spentCents: number; scheduledCents: number;
  period: { start: LocalDate; end: LocalDate }; today: LocalDate;
}) {
  const totalDays = daysBetween(a.period.start, a.period.end) + 1;
  const elapsedDays = Math.min(totalDays, Math.max(0, daysBetween(a.period.start, a.today) + 1));
  const remainingDays = totalDays - elapsedDays + 1;
  const elapsedRatio = elapsedDays / totalDays;
  const expectedCents = a.budgetCents * elapsedRatio;
  const availableCents = a.budgetCents - a.spentCents - a.scheduledCents;
  const perDayCents = remainingDays > 0 ? Math.max(0, Math.floor(availableCents / remainingDays)) : 0;
  let status: BudgetStatus = 'on_track';
  if (a.spentCents > a.budgetCents) status = 'over';
  else if (a.spentCents === 0 && a.scheduledCents > 0) status = 'scheduled';
  else if (a.spentCents > expectedCents * 1.1 && a.spentCents >= a.budgetCents * 0.25) status = 'ahead';
  const projectedCents = elapsedDays >= 5 ? Math.round((a.spentCents / elapsedDays) * totalDays) + a.scheduledCents : null;
  return { totalDays, elapsedDays, remainingDays, elapsedRatio, expectedCents, availableCents, perDayCents, status, projectedCents };
}
```

Exemplo (mockups): orçamento R$ 4.500, gasto R$ 1.445, aluguel agendado R$ 2.100, 14/out de 31 dias → disponível R$ 955, **R$ 53,05 por dia** nos 18 dias restantes, marcador em 45%.

"Gasto" de uma categoria = − Σ despesas efetivadas da categoria (e subcategorias) no período, incluindo compras no cartão pela data da compra; estornos reduzem o gasto. **Subcategorias** (decisão do dono, 05/11/2026): o orçamento fica só em categorias principais e o gasto dele soma as subcategorias, pagas e pendentes, sem contar nada duas vezes (`getBudgets` agrupa os lançamentos por `coalesce(parent_id, id)`). "Criar orçamento" e as sugestões só listam categorias principais; um orçamento antigo numa subcategoria conta só os lançamentos dela, e "copiar do mês anterior" copia só os de categorias principais. "Agendado" = despesas pendentes da categoria com data dentro do período. **Mover** (mesclar ou arquivar com "Passar para", 06/11/2026): o orçamento da origem é **somado**, mês a mês (os passados também), no orçamento da categoria principal do destino (`coalesce(parent_id, id)`), e o da origem é apagado; o rollover do destino fica, e um orçamento criado ali leva o da origem. Ao arquivar uma mãe com mover, o orçamento das subcategorias ativas que foram junto também é somado.

Rollover (opcional por orçamento): sobra (ou excesso) do mês anterior soma ao orçamento do mês atual.

---

## 12. Previsões e indicadores

**Fechamento do mês** (tarefa 20, `month-closing.ts`; só leitura, nada é gravado): sobra = receitas pagas − despesas pagas do período financeiro que terminou (a mesma conta do Resumo mensal; transferências, pagamento de fatura, ajustes, pendentes e apagados ficam de fora). "Falta guardar" = max(0, sobra − líquido transferido para as caixinhas próprias, arquivadas também, do início do período até hoje); resgate subtrai, caixinha para caixinha se anula, pendente e apagado não contam, e receita lançada direto na caixinha ou rendimento não são "guardado". Orçamento estourado = pago > orçado (subcategoria soma na mãe). Sugestão de orçamento = média dos 3 últimos períodos (o fechado e os 2 anteriores, por categoria principal, `round(total / 3)`) arredondada para cima a R$ 10; sem média ou arredondada para zero, não há sugestão. Só o último mês fechado tem sugestão, "guardar a sobra", assinaturas e parcelas.

**Gasto variável** (humor × dinheiro e afins): vale o Tipo de gasto (§16.5), não mais só "tem recorrência". Variável é o que o tipo diz; recorrente é o resto da despesa (fixas e parcelas).

**Retrospectiva do mês** (`month-recap.ts`; só leitura): reaproveita o fechamento e acrescenta, do período fechado, as categorias principais (mesma regra de `categoryBreakdown`: só pagos, subcategoria soma na mãe; as 5 maiores e o resto somado), o maior gasto (`biggestExpenses` com a janela do mês: despesa paga, sem transferência, ajuste, pendente nem apagado) e o gasto pago de cada dia (`dailySpending`). O convite do Início vale do dia 1 ao 7 do período financeiro atual, se o mês que fechou teve receita ou despesa paga.

**Relatório por etiqueta** (tarefa 18, `tag-report.ts`): `tagBreakdown` e `tagDetail` somam só lançamentos pagos de despesa e receita, não excluídos, pela data da compra (competência), sem transferências nem ajustes, com `transactions.user_id` e `tags.user_id` iguais ao da pessoa. Um lançamento com duas etiquetas entra no total de cada uma, então a soma das etiquetas pode passar do total do período. Despesas aparecem positivas, receitas à parte. Etiqueta arquivada continua no relatório.

**Subcategorias nos relatórios** (D2, 05/11/2026): todo resumo por categoria soma as subcategorias na mãe: "Para onde foi o dinheiro", Visão geral, Categorias, o bloco do Início, "as categorias que mais pesaram" do resumo semanal, as médias das sugestões de orçamento e os insights (`categoryBreakdown` em `reports.ts` e `spentBy` em `dashboard.ts` agrupam pela raiz, com um JOIN e GROUP BY). A variação de categoria (abaixo) compara a mãe com a mãe. A divisão por subcategoria está no detalhe da categoria (`categoryDetail`, `category-report.ts`): mesmos filtros do ranking (pago, não excluído, competência, tipo da categoria); `bySubcategory` agrupa por `category_id` entre a categoria e as filhas (arquivadas inclusive), com os lançamentos da própria mãe como "Sem subcategoria"; a porcentagem de cada parte é sobre o total da categoria, e a da categoria é sobre o total do tipo na janela; "Mês a mês" usa o mesmo balde de mês financeiro de `monthlySeries`.

| Indicador | Definição |
|---|---|
| **Dinheiro para gastar** (`isSpendableAccount`, `src/lib/finance/spendable.ts`) | conta com `include_in_net_worth`, não arquivada e de tipo fora de `NON_SPENDABLE_ACCOUNT_TYPES` (`credit_card`, `savings_box`, `benefit`). É a **única** regra: o Saldo em contas, a variação do mês, o previsto, o Fluxo de caixa, o Resumo do dia e a Próxima receita leem a mesma lista (`spendableAccountsOf`). Poupança e investimento contam; cartão deve, a caixinha guarda à parte e o benefício (vale-refeição, vale-alimentação) só serve para o que ele cobre |
| **Benefício** (`isBenefitAccount`, `benefitPerDay`, 12/11/2026) | conta de tipo `benefit` não arquivada, qualquer que seja `include_in_net_worth`. Fica fora de todas as somas acima (Saldo em contas, variação do mês, previsto, Fluxo, Resumo do dia, Próxima receita) e do total do gasto por dia. Ganha uma linha própria no gasto por dia, calculada como a de uma conta para gastar com a série dela (`spendablePerDayByAccount` sem faturas): saldo de hoje e agendados dela, valor por dia $max(0, lfloor B_D / n_D 
floor)$ pelo mínimo sufixo. Nenhuma fatura é atribuída a um benefício; um pagamento de fatura agendado num benefício que veio de outro tipo conta como saída dele. Com o total zerado e dinheiro no benefício, o bloco mostra "Não sobra" e a linha do benefício abaixo. Entra no patrimônio líquido só com "Incluir no patrimônio" ligado |
| **Saldo em contas** | Σ saldos efetivados das contas para gastar (regra acima) |
| **Guardado em caixinhas** | Σ saldos das caixinhas com `include_in_net_worth` e não arquivadas (`isCountedSavingsBox`); `null` sem nenhuma. Fica fora do Saldo e entra no patrimônio |
| **Saldo previsto (fim do período)** | saldo em contas + receitas pendentes − despesas pendentes (com data ≤ fim do período, **fora de cartões**) − saldo em aberto das faturas com vencimento ≤ fim do período. Compras pendentes no cartão já estão dentro da fatura — não contar duas vezes |
| **Patrimônio líquido** | Σ saldos de todas as contas incluídas (cartões entram negativos; caixinhas entram). Guardar na caixinha é uma transferência: o patrimônio não muda, o Saldo em contas, o previsto e o "por dia até a próxima receita" caem. Uma transferência **agendada** para a caixinha entra no previsto como saída (e a de volta, como entrada), e o chip "em {mês}" do Saldo mostra a transferência paga como queda |
| **Taxa de poupança** | (receitas − despesas) / receitas no período, sem transferências; **só meses completos** quando o período inclui o mês corrente (no mockup: 26,8% de nov/25 a set/26) |
| **Fluxo de caixa diário** | saldo acumulado dia a dia: realizado até hoje; projeção com os pendentes conhecidos até o fim do período |
| **Variação de categoria** (`categoryTrend`, `categorySpendingTrend`; 14/11/2026) | gasto da categoria **principal** (a subcategoria soma na mãe) nos dias 1..E do período ÷ média dos 3 períodos anteriores **nos mesmos dias** − 1, com as janelas de `comparisonWindows` (cada período anterior limitado ao fim dele). A média é arredondada ao centavo; sem gasto em algum dos 3 períodos, não há padrão (`null`). Estorno abaixa a categoria, que nunca fica abaixo de 0. Despesas pagas, não excluídas, só com categoria. É o que o insight do Início lê (a partir do 4º dia; +25% e +R$ 80, ou −20% e −R$ 50) |
| **Gasto fora do padrão** (aviso, `isUnusualSpending`, `findUnusualSpending`; `src/lib/finance/category-trend.ts`, 14/11/2026) | a variação acima, só do **7º dia** do período em diante (`UNUSUAL_SPENDING_MIN_DAYS`), com gasto nos **3** períodos anteriores e média ≥ R$ 50,00; a categoria entra quando fica **≥ 40% e ≥ R$ 100,00 acima** da média (`compareAmounts`: `ratio` ≥ 0,40 e `diffCents` ≥ 10 000). Ordem: maior diferença, depois maior razão, depois id. Quem aplica "uma vez por categoria e mês" é o envio (doc 01 §9) |
| **Por dia até a próxima receita** (`spendablePerDay`) | $\min\big(\max(0, \lfloor P / n \rfloor),\ G\big)$, com $P$ = saldo previsto até o **dia anterior** à receita, $n$ = dias de hoje (inclusive) até a receita (exclusive) e $G$ = "pode gastar por dia" do orçamento do mês (§11), quando há orçamento. Sem dias restantes, 0. O teto do orçamento existe porque o dinheiro das contas não é todo para gastar (a reserva entra no saldo previsto) |
| **Gasto por dia** (`spendablePerDayByDay`, `src/lib/finance/spendable-by-day.ts`) | uma linha por dia $D$ de hoje até o fim do mês financeiro, no máximo 14 (`min(14, dias até o fim)`). Dias que faltam: $n_D$ = dias de $D$ até o último dia, **os dois contados** (a última linha tem $n = 1$). Base $B_D$ = o **menor** saldo previsto de $D$ ao fim do mês (mínimo sufixo, calculado de trás para frente em $O(n)$; uma fatura no dia 25 baixa todas as linhas antes dela). Valor: $max(0, lfloor B_D / n_D 
floor)$. **O orçamento não entra**: o saldo previsto é o saldo de hoje das contas para gastar mais as despesas e receitas agendadas, e as faturas de cartão contam como despesa agendada. `shortfallCents` = quanto o menor saldo previsto fica abaixo de zero (0 se não fica). O horizonte parte sempre de hoje, qualquer que seja o `?mes=`. Usa só as contas para gastar (`isSpendableAccount`) |
| **Gasto por dia por conta** (`src/lib/finance/spendable-by-account.ts`, 12/11/2026) | a mesma regra do gasto por dia, aplicada a **cada conta para gastar** com a série dela: abertura = saldo de hoje − pagos com data de hoje em diante; movimentos pagos, pendentes dela e as transferências agendadas entre contas para gastar (sai de uma, entra na outra). **Quem paga cada fatura** (`attributeInvoices`): primeiro as transferências agendadas daquela fatura, na ordem (parte = menor entre o resto e o valor, na conta de origem; origem que não é para gastar vira parte "sem conta"); o resto vai para a conta escolhida no cartão (`payment_account_id`) e, sem ela, para a do último pagamento pago (`invoicePayer`); conta escolhida que não é para gastar não cai para a seguinte. Cada parte guarda o vencimento da fatura e a soma das partes é o valor em aberto, ao centavo. Pagamentos agendados para depois do fim do mês não são lidos: a fatura vai para o pagador do cartão. Partes sem conta formam uma série própria (abertura 0). Em cada série vale o mínimo sufixo e `max(0, ⌊B/n⌋)`; valor 0 aparece como "Não sobra". **Invariante exata**: por dia, Σ das séries das contas + série sem conta = série do saldo previsto do total. **Os valores por dia não precisam somar o total** (mínimos em dias diferentes, `⌊⌋` por conta, `max(0)`). `unassignedCardIds` = cartões com parte sem conta vencendo até o fim do horizonte (vencidas entram). Com uma conta só, o resultado é o do gasto por dia |
| **Comparação com o mês anterior** (`comparisonWindows`, `compareAmounts`, `compareBreakdown`; `src/lib/finance/comparison.ts`, 14/11/2026) | janelas "até o mesmo ponto": dias 1..E do período, com E = dias de seu início até hoje (inclusive), contra os dias 1..E de cada período anterior, **limitados ao fim dele** (início dia 1, 30/mar: 1–28/fev; início dia 5, 03/abr: 5/fev–4/mar), então nunca invade o período seguinte. De o último dia do período em diante (ou num período passado), os períodos são comparados inteiros (`complete`); antes do início, `null`. `compareAmounts` dá diferença, razão (diferença ÷ base; **`null` quando a base é 0**, sem divisão por zero) e direção; `compareBreakdown` une as chaves (ausente vale 0; 0 nos dois lados some), ordena por \|diferença\| decrescente, depois valor atual, depois chave, e só filtra `items` com `limit` e `minAbsDiffCents`: o total cobre todas as chaves |
| **Comparação com a média semanal** (`compareToAverage`) | despesas pagas da semana (seg–dom) vs. a média das 4 semanas anteriores, contadas em blocos de 7 dias a partir do início da semana; **só entram semanas com despesa** (as de antes de usar o app não puxam a média para baixo). Menos de 2 semanas com despesa: sem comparação. Razão = (semana − média) / média; ±5% ou mais vira "X% abaixo/acima da sua média", entre −5% e +5% "perto da sua média" |

Exemplo (mockups, 14/out): saldo R$ 27.670,15 − aluguel R$ 2.100,00 − internet R$ 119,90 − fatura R$ 1.380,42 + freelance R$ 650,00 = **previsto R$ 24.719,83**.

Exemplos dos avisos (doc 02 §10.3): previsão R$ 426,00 até a véspera de uma receita daqui a 5 dias, sem orçamento → **R$ 85,20 por dia**; a mesma previsão com o orçamento permitindo R$ 26,66 por dia → **R$ 26,66 por dia** (vale o menor). Semana com R$ 1.245,30 e semanas anteriores de R$ 1.500, R$ 0, R$ 1.540 e R$ 1.516 → média R$ 1.518,67 (o R$ 0 fica de fora), **18% abaixo da sua média**.

Regras de insight (no máximo 1 por vez no Início; cada uma com `dedupe_key` mensal):

| Regra | Condição | Texto |
|---|---|---|
| Categoria abaixo da média | variação ≤ −20% e diferença ≥ R$ 50 | "Até hoje, você gastou 32% menos com Transporte do que a média dos últimos 3 meses." |
| Categoria acima da média | variação ≥ +25% e diferença ≥ R$ 80 | "Restaurantes está 40% acima do seu normal para esta altura do mês." |
| Assinaturas | Σ recorrentes da categoria Assinaturas | "Suas assinaturas somam R$ 164,80 por mês." |
| Fatura crescendo | fatura atual ≥ 120% da média das 3 anteriores | "A fatura do Cartão Principal está 22% maior que o normal." |
| Meta perto | progresso ≥ 90% | "Faltam R$ 1.200 para a meta Viagem ao Japão." |

---

## 13. Testes

Ferramentas: Vitest 5 + fast-check 4. Cobertura mínima de 95% em `lib/finance`.

### 13.1 Casos de referência (todos verificados com o código acima)

| Caso | Entrada | Esperado |
|---|---|---|
| Valor futuro simples | PV 1.000 · 1% a.m. · 12 meses | **1.126,83** |
| Aportes no fim | PMT 100 · 1% a.m. · 12 meses | **1.268,25** |
| Aportes no início | PMT 100 · 1% a.m. · 12 meses | **1.280,93** |
| Conversão | 12% a.a. → a.m. | **0,948879%** |
| % do CDI | 102% de CDI 13,65% a.a. | **13,9411% a.a.** |
| Simulação padrão | 10.000 + 1.000/mês · 12% a.a. · 120 meses · IR regressivo · IPCA 4,5% | bruto **252.988,52** · IR **18.538,31** · líquido **234.450,21** · em valores de hoje **150.968,98** · virada no **mês 65** |
| Aporte necessário | alvo 25.000 · PV 9.500 · 100% do CDI (13,65%) · 14 meses | **930,22** (fórmula = solver) |
| Prazo | alvo 30.000 · PV 18.600 · PMT 1.000 · 102% do CDI | 9,06 → **10 meses** (fórmula = solver) |
| Aporte com IR | alvo líquido 100.000 · 60 meses · 12% a.a. · IR regressivo | **1.295,34** |
| Parcelas | R$ 100,00 em 3x | **[33,34; 33,33; 33,33]** |
| Fatura (fecha 17, vence 25) | compra 14/out/26 · 17/out/26 · 31/out/26 · 20/dez/26 | vence 25/out · 25/nov · 25/nov · 25/jan/27 |
| Fatura (fecha 28, vence 5) | compra 10/out/26 · 28/out/26 | vence 05/nov · 05/dez |
| Fatura (fecha 31, vence 10) | compra 15/fev/26 · 28/fev/26 | fecha 28/fev, vence 10/mar · fecha 31/mar, vence 10/abr |
| Parcelas em fim de mês | 31/jan/27 em 3x (fecha 17) | datas 31/jan · 28/fev · 31/mar; faturas fev · mar · abr |
| Recorrência mensal dia 31 | jan–abr/26 | 31/jan · 28/fev · 31/mar · 30/abr |
| Recorrência anual 29/fev | 2024–2028 | 29/fev/24 · 28/fev/25 · 28/fev/26 · 28/fev/27 · 29/fev/28 |
| Recorrência quinzenal | início 02/out/26, janela 10/out–15/nov | 16/out · 30/out · 13/nov |
| Mês financeiro (início dia 5) | 04/out/26 | 05/set/26 – 04/out/26 |
| Orçamento | 4.500 · gasto 1.445 · agendado 2.100 · 14/out | **R$ 53,05/dia**, 18 dias restantes |
| Estados de orçamento | Mercado 640/900 · Restaurantes 410/400 · Transporte 180/450 · Moradia 0+2.100/2.100 | acima do ritmo · estourou · no ritmo · agendado |
| Comparação de períodos | `compareAmounts` 117,50 × 100,00 · 0 × 0 · 5,00 × 0 · 0 × 5,00 | razão **+17,5%** · `null`, igual · `null`, mais · **−100%** |
| Janelas do mesmo ponto | início 1: 14/nov/26 · 30/mar/27 · 31/mar/28 · 30/nov/26 (último dia) · 14/jan/27; início 5: 03/abr/27 | 1–14/out · 1–28/fev · 1–29/fev (bissexto) · 1–31/out inteiro · 1–14/dez/26; 5/fev–4/mar |
| Metas | Reserva 18.600→30.000, 1.000/mês, 102% CDI · Japão 9.500→25.000 até dez/27, 800/mês, 100% CDI · Carro 4.200→40.000 até dez/29, 900/mês, IPCA+6% (IPCA 4,5%) | ago/2027 no ritmo · fev/2028 atrasada, precisa **R$ 931/mês** · ago/2029 adiantada |

### 13.2 Propriedades (fast-check)

- `simulate` sem IR/reajuste == `futureValue` (erro < 10⁻⁶) para quaisquer PV, PMT ≥ 0, taxa ∈ [0, 5% a.m.], n ∈ [0, 600].
- `simulate(...requiredPayment(...))` atinge o alvo; `periodsToReach` é o menor inteiro que atinge.
- `final.net` é não decrescente em `months` e em `monthly`; `final.tax ≥ 0`; `net ≥ invested`.
- `Σ splitInstallments(total, n) === total` e todas as parcelas diferem em no máximo `n − 1` centavos da base.
- `invoiceFor`: o vencimento é sempre posterior ao fechamento; faturas de compras em datas crescentes nunca retrocedem.
- `occurrencesBetween`: datas estritamente crescentes; nenhuma fora de `[from, to]` ou depois de `end`.
- `periodContaining(d).start ≤ d ≤ end`, e períodos consecutivos não se sobrepõem nem deixam buraco.
- Divisão (`allocate`, `splitExpense`): Σ das partes = o total; nenhuma parte negativa; cada parte difere em menos de 1 centavo da exata; partes iguais diferem em no máximo 1 centavo; 100% para um só dá o total a ele; aumentar o peso de alguém nunca diminui a parte dele; empates dão o centavo ao menor índice.
- Acerto (`netFromTotals`, `settleUpPlan`): Σ dos saldos = 0; o plano zera todos os saldos com no máximo n − 1 pagamentos; `netFromTotals` ≡ `groupBalances`.
- Dias úteis (1900–2199): a Páscoa é sempre domingo entre 22/mar e 25/abr; `nextBusinessDay(d)` é posterior, útil e todo dia entre os dois é não útil (simétrico em `previousBusinessDay`); `nonBusinessDue(d) === null` se e só se `d` é útil; as datas de feriado de um ano são únicas e ordenadas; nenhuma sequência de dias não úteis passa de 4; `calendarYearsFor` cobre 31/12 e 01/01. Casos exatos: feriados de 2026 e 2027, Carnaval, Sexta-feira Santa, Corpus Christi, 31/12, 20/11 só desde 2024 e Quarta-feira de Cinzas e 24/12 úteis.
- Comparação (`comparison.test.ts`): diferença = atual − base; razão `null` ⇔ base 0; trocar os lados nega a diferença e inverte a direção; sem filtro, a soma dos itens = o total; itens ordenados por \|diferença\| não crescente, chaves únicas, e com `limit` são o prefixo da lista inteira; janelas: começam no início do período, terminam em min(hoje, fim), a anterior nunca passa do fim do período anterior (início 1–28, datas 1900–2199).
- Gasto por dia por conta (`spendable-by-account.test.ts`): por dia, Σ das séries das contas + sem conta = `dailyCashFlow` agregado (transferências em pares −x/+x); Σ das partes de fatura = Σ em aberto, cada parte > 0 e só em contas para gastar; sem parte sem conta, Σ dos saldos por conta ≤ total; uma conta só = `spendablePerDayByDay`; `unassignedCardIds` se e somente se há parte sem conta vencendo até o fim; `invoicePayer` com conta escolhida nunca cai para o último pagamento.

- Economizar (`savings.test.ts`): o total é a soma das economias; a ordem de entrada não muda o resultado; toda oportunidade tem economia > 0; aplicar o mesmo limite duas vezes é uma; o aporte nunca é negativo; os percentuais somam 100 ou 0; mais dinheiro não cobre menos meses.

---

## 14. Divisão e acerto de despesas compartilhadas

Código: `src/lib/finance/split.ts` e `settle.ts` (puros). O servidor refaz a conta em toda gravação; a tela só mostra a prévia (doc 02 §6.18). Dinheiro em centavos inteiros.

### 14.1 Maior resto

`allocate(total, pesos)` reparte `total` entre os pesos sem perder nem criar centavo:

```
soma    = Σ pesos          (erro se soma = 0 ou algum peso < 0)
exata_i = total · peso_i / soma
parte_i = ⌊exata_i⌋
sobra   = total − Σ parte_i              (0 ≤ sobra < n)
os `sobra` maiores restos (exata_i − parte_i) ganham +1 centavo;
empate de resto: ganha o índice menor (a ordem estável é a de entrada no grupo)
```

A conta é toda em inteiros, nunca em ponto flutuante; se `total × maior peso` passar de 2⁵³, a função recusa em vez de arredondar. Exemplo: R$ 100,01 em 2 partes iguais → 50,01 e 50,00 (o centavo vai para o primeiro).

### 14.2 As quatro formas de dividir

`splitExpense(total, método, entradas[{ memberId, valor }])`:

| Forma | Entrada de cada pessoa | Parte |
|---|---|---|
| `equal` (Iguais) | 1 (participa) ou 0 | `allocate(total, [1…])` entre quem participa |
| `shares` (Cotas) | peso inteiro (a tela e a action limitam a 0–9) | `allocate(total, pesos)` |
| `percent` (Percentual) | pontos-base (6000 = 60%) | `allocate(total, pontos)`; a soma precisa ser exatamente 10 000 |
| `amounts` (Valores) | centavos | a própria entrada; a soma precisa ser o total |

Erros, em vez de ajuste silencioso: `no_participant` (ninguém participa), `amounts_short` / `amounts_over` (com a diferença em centavos: "Faltam R$ 12,00…", "Passou R$ 3,00…") e `percent_sum` (com a soma: "Os percentuais somam 90%…").

### 14.3 Saldo e plano de acerto

Por pessoa, **desde sempre**:

```
net = pago − parte + acertos enviados − acertos recebidos
```

`pago` é a soma das despesas que a pessoa pagou; `parte`, a soma das partes dela; um acerto de A para B (A pagou B fora do app) soma ao net de A e subtrai do de B. Net positivo: o grupo deve a essa pessoa. `Σ net = 0` sempre. `netFromTotals` calcula a partir dos totais agrupados (3 consultas com GROUP BY); `groupBalances` é a versão expandida, usada nos testes para conferir a primeira.

`settleUpPlan(nets)`, guloso: o maior devedor paga ao maior credor o menor dos dois valores, e repete até zerar. Resulta em no máximo n − 1 pagamentos. Com 2 pessoas é um só ("Bruno te deve R$ 120,00"). `settleUp` só aceita acertar a transferência que o plano manda entre as duas pessoas (confere `expectedCents` dentro da transação) e até o valor da dívida; o acerto parcial vale.

## 15. Combustível e veículos

Código: `src/lib/finance/fuel.ts` (puro; exportado por `src/lib/finance/index.ts`). A tela e as ações só chamam estas funções (doc 02 §6.21). Dinheiro em centavos inteiros, litros em **ml** inteiros, distâncias em km inteiros e o preço por litro em **milésimos de real** ("millis": R$ 5,899 = 5899). `Math.round` só em valores positivos.

### 15.1 Trechos de consumo

Um abastecimento é um ponto `{ data, odômetro, ml, centavos, combustível, tanque cheio, faltou registrar, autonomia do painel }`, em ordem de (data, odômetro). O consumo só se mede **entre dois tanques cheios**:

```
âncora = nenhuma
para cada ponto, em ordem:
  se "faltou registrar o anterior": zera o acumulado; âncora = este ponto se for cheio, senão nenhuma
  senão, sem âncora: um tanque cheio vira âncora; um parcial é ignorado
  senão: acumula ml, centavos e combustível; se for cheio, fecha o trecho
    distância = odômetro − odômetro da âncora
    litros    = acumulado, parciais e este tanque cheio incluídos
    km/l      = distância · 1000 / ml
    e este ponto vira a nova âncora
trechos com distância ≤ 0 ou litros ≤ 0 são descartados
```

Os abastecimentos antes do primeiro tanque cheio e os de um trecho sem registro ficam fora do consumo, mas entram no gasto por mês e no preço médio.

### 15.2 Médias

```
consumo médio  = Σ distância · 1000 / Σ ml      (nunca a média dos km/l de cada trecho)
custo por km   = Σ centavos / Σ distância        (centavos por km, sem arredondar)
```

`averageKmPerLiter(trechos, combustível?)`: com combustível, só os trechos feitos só com ele (um flex que misturou os dois entra apenas na média geral). Sem trechos, `null`.

`monthlySpend` soma centavos e ml por mês do calendário ("AAAA-MM") e conta os abastecimentos; `averagePricePerLiterMillis` é ponderado (Σ centavos · 10 000 / Σ ml, arredondado).

### 15.3 Preço, litros e total

```
preço (millis) = round(centavos · 10 000 / ml)
total (centavos) = round(ml · millis / 10 000)
ml = round(centavos · 10 000 / millis)
```

Dois dos três campos determinam o terceiro. Como o preço guarda só três casas, `total → preço → total` erra no máximo **1 centavo** e `ml → preço → ml`, no máximo `1 + ml / 20 000` ml (teste de propriedade).

### 15.4 Precisão da autonomia do painel

Para cada tanque cheio com autonomia anotada que **abre** um trecho medido (o seguinte fecha), com a capacidade do tanque `T` (ml):

```
km reais = km/l do trecho · T / 1000
erro     = (autonomia do painel − km reais) / km reais      (positivo: o painel promete mais do que o carro roda)
```

`erro médio` é a média com sinal; `erro médio absoluto`, a de |erro|. Sem capacidade do tanque, não há leituras. Texto: |erro médio| < 1% é "O painel acerta".

### 15.4.1 Comparar a autonomia agora (v0.31.0)

`rangeReference(abastecimentos, leituras, odômetro agora?)` escolhe a **referência**: a mais recente, por odômetro, entre as leituras salvas e os tanques cheios com autonomia anotada (a leitura vence o empate). Se um abastecimento tem odômetro maior que o da referência (e até o de agora, quando dado), o tanque foi reabastecido e a comparação não vale ("abasteceu depois"). Sem referência, "sem leitura anterior".

```
rodou   = odômetro agora − odômetro da referência           (exige > 0)
baixou  = autonomia da referência − autonomia agora         (negativo se subiu)
erro    = (baixou − rodou) / rodou                           (positivo: o painel desconta mais do que o carro roda)
```

|erro| < 1% é "acertando".

**Precisão do computador de bordo** (v0.34.0): `precisão = max(0, 1 − |erro|)` (`rangePrecision`), em % inteiro. A medida principal compara a autonomia do painel com o que sobra no tanque (`checkDashboardRange`), e vale com uma só leitura:

```
litros restantes = min(tanque, tanque − km desde o último tanque cheio / km/l médio + litros dos parciais desde então)   (estimateFuelLeft)
km estimados     = litros restantes · km/l médio
erro             = (autonomia do painel − km estimados) / km estimados   (positivo: o painel promete mais)
```

Sem tanque, km/l médio ou tanque cheio até o odômetro de agora, ou se a estimativa der zero ou menos, a precisão vem do trecho desde a referência (acima). No card, a precisão média é `max(0, 1 − erro médio absoluto)` (15.4). O odômetro agora não pode ser menor que o maior entre as leituras e os abastecimentos.

### 15.5 Calculadoras

- **Viagem**: `litros = distância · (2 se ida e volta) / km/l`, em ml (`round`); `total = totalFromPrice(ml, preço)`.
- **Etanol ou gasolina**: `razão = preço do etanol / preço da gasolina`. Com o consumo dos dois medido, o limiar é `km/l etanol / km/l gasolina` e se compara também o custo por km; sem isso, a regra dos 70%. `razão < limiar` → etanol compensa; `>` → gasolina; igual → empate.

### 15.6 Ordem do odômetro

`checkOdometer(existentes, candidato, odômetro inicial)` recusa: `below_initial` (menor que o inicial do veículo), `duplicate` (o mesmo odômetro), `not_after_previous` (não é maior que o do abastecimento de data anterior mais alto) e `not_before_next` (não é menor que o do de data posterior mais baixo). Abastecimentos do mesmo dia só precisam de odômetros diferentes: valem na ordem do odômetro. Ao editar, o próprio abastecimento é ignorado. O servidor confere na transação, com o veículo travado (`FOR UPDATE`) e um índice único `(vehicle_id, odometer_km)` como rede de segurança.

### 15.7 Caso de referência (testes em `fuel.test.ts`)

| Abastecimento | Odômetro | Litros | Valor | Tanque |
|---|---|---|---|---|
| A | 10.000 | 40 | R$ 236,00 | cheio, painel 560 km |
| B | 10.200 | 20 | R$ 118,00 | parcial |
| C | 10.420 | 15 | R$ 88,50 | cheio |

Trecho A → C: 420 km / 35 l = **12,0 km/l**; custo 20 650 ¢ / 420 km = **49,17 ¢/km**; preço médio **5900** millis; com tanque de 44 l, autonomia real 12 · 44 = 528 km e erro (560 − 528) / 528 = **+6,06%**. Viagem de 300 km a 12 km/l e R$ 5,899/l: 25 000 ml e **R$ 147,48**. Etanol 4,090 × gasolina 5,890: razão 0,6944 → etanol (regra dos 70%); com 8,5 e 12 km/l medidos, limiar 0,7083 → etanol.

---

## 16. Economizar e Tipo de gasto

Funções puras em `src/lib/finance/savings.ts`, centavos inteiros; entrada inválida lança `RangeError`.

### 16.1 Oportunidades

- Base: gasto **variável pago** da categoria principal no último mês fechado, contra a média dos 3 anteriores, `round(soma / 3)`, meses sem gasto incluídos.
- Entra só se valem as quatro: gasto em pelo menos 2 dos 3 meses; média de pelo menos R$ 50,00; excesso de pelo menos R$ 30,00; excesso de pelo menos 15% da média.
- Limite sugerido = média arredondada para cima a R$ 10. Economia = último mês − limite sugerido.
- Ordem: maior economia, depois id. O total é a soma das economias mostradas.
- Exige 4 meses fechados completos (o primeiro começa em ou depois do primeiro registro). Sem categoria, não há oportunidade.

### 16.2 Aplicar um limite

- Faixa: de R$ 10 até a base (o maior entre o último mês e a base já aplicada), em passos de R$ 10.
- `base = max(base já aplicada, último mês)`; `economia = max(0, base − limite)`, ou 0 sem reserva; `aporte = max(0, aporte − economia anterior + economia)`. Reaplicar substitui, não soma.
- `orçamento = limite + fixas e parcelas da categoria no mês de destino`, porque o orçamento conta tudo.
- Mês de destino: até o 10º dia do mês financeiro, o atual; depois, o próximo.
- Categoria com limite no mês atual ou no próximo sai do total e aparece como "Limite aplicado".

### 16.3 Custo do mês

`custo = fixas de hoje + média das variáveis`. Parcelas ficam de fora porque acabam.

- Fixas de hoje: recorrências de despesa do tipo fixa, nem pausadas nem encerradas, por mês e arredondadas por regra (diária ×365/12, semanal ×52/12, mensal ×1, anual ÷12, tudo ÷ intervalo), mais a média dos lançamentos fixos sem recorrência.
- Médias sobre os últimos `min(3, completos)` meses fechados. Só o nome de uma recorrência **fixa ativa** é tirado das médias, para o mesmo gasto não contar duas vezes.
- Sem mês fechado completo, não há custo: a pessoa informa quanto custa o mês.

### 16.4 Reserva

- Alvo = custo × meses (1, 3 ou 6), arredondado para cima a R$ 100. Meses cobertos = guardado ÷ custo, truncado a 1 casa. A barra segue os meses cobertos pelo custo de hoje, não a razão com o alvo gravado.
- "Atualizar o alvo" quando o alvo recalculado difere do atual em 10% ou mais.
- Duas projeções (`projectGoal`): com o aporte planejado e somando o total das oportunidades.
- "Já guardado este mês" usa o mês do calendário, como os aportes da meta. Aporte só somado ao guardado não tem data e não conta.

### 16.5 Tipo de gasto

A regra é única, em SQL (`src/server/domain/expense-type.ts`), nesta ordem: parcela; correção do lançamento; correção do nome (só sem recorrência); correção da série; tem recorrência = fixa; senão, variável. O nome é comparado sem caixa, acento e espaços nas pontas. Parcela não se corrige.

A composição (`expenseMix`) divide fixas, parcelas e variáveis em percentuais inteiros por maior resto (somam 100; total 0 dá tudo 0).
