// Feature flags of the app (doc 01 §11.10): the single source of truth for
// which flags exist. The database only stores what an administrator changed
// (src/server/db/schema/flags.ts), so a flag works with its default from the
// moment it is added here, and removing it here makes any stored value inert.
//
// How to add a flag (also in README › Feature flags):
//   1. Add an entry below: snake_case key, pt-BR label and description, its
//      grammar (gender and number of the label), the default, who owns it and since when.
//   2. Gate the feature on the server: `isFlagEnabled(key, userId)` in pages
//      and Route Handlers, `flaggedAction(key)` for Server Actions.
//   3. Hide or show UI: the server check above, or `useFlag(key)` in a Client
//      Component (inside <Suspense>). A tip or novidade about the feature
//      (src/lib/tips/registry.ts) gets `when: { flag: key }`.
//   4. Turn it on or off in Administração › Flags, globally or per person.

export type FlagGrammar = { gender: "masculine" | "feminine"; plural: boolean };

export type FlagDefinition = {
  /** Name shown in Administração › Flags (pt-BR). */
  label: string;
  /**
   * Gender and number of `label`, so the toast agrees with it ("Notificações
   * ligadas", "Importar extrato desligado"). Used by `switchedLabel`.
   */
  grammar: FlagGrammar;
  /** What changes when the flag is off (pt-BR, one sentence). */
  description: string;
  /** Value when nobody changed it. */
  defaultValue: boolean;
  /** Area of the app that owns the flag. */
  owner: string;
  /** When the flag was added, YYYY-MM-DD. */
  since: string;
};

export const FLAGS = {
  importar_extrato: {
    label: "Importar extrato",
    grammar: { gender: "masculine", plural: false },
    description:
      "Importar arquivos OFX e CSV do banco em Ajustes › Dados. Quando desligado, a entrada some e o servidor recusa a importação.",
    defaultValue: true,
    owner: "Dados",
    since: "2026-10-17",
  },
  notificacoes_push: {
    label: "Notificações",
    grammar: { gender: "feminine", plural: true },
    description:
      "Notificações no aparelho, o número no ícone do app e os avisos diários (resumos, contas a vencer, próxima receita), em Ajustes › Notificações. Quando desligado, a entrada some e o servidor não envia avisos nem aceita inscrições.",
    defaultValue: false,
    owner: "Notificações",
    since: "2026-10-30",
  },
  inicio_personalizavel: {
    label: "Início personalizável",
    grammar: { gender: "masculine", plural: false },
    description:
      "Escolher, esconder e reordenar os blocos do Início, incluindo o calendário de gastos. Quando desligado, o Início fica no padrão do app, o botão Personalizar some e o servidor recusa a mudança.",
    defaultValue: false,
    owner: "Início",
    since: "2026-11-02",
  },
  alerta_dia_nao_util: {
    label: "Vencimento em dia não útil",
    grammar: { gender: "masculine", plural: false },
    description:
      "Avisa quando uma conta vence no fim de semana ou num feriado: nota no Início, no Extrato e na fatura, e o aviso por push para quem tem notificações. Quando desligado, a nota some, o aviso não sai e a escolha dele fica guardada.",
    defaultValue: false,
    owner: "Contas",
    since: "2026-11-12",
  },
  lancamento_por_texto: {
    label: "Lançamento por texto",
    grammar: { gender: "masculine", plural: false },
    description:
      "Um campo na Nova transação que entende uma frase como “café 12 no nubank ontem #viagem” e preenche o formulário para conferir. Se a pessoa salvar com outra categoria, a próxima frase igual já sugere a escolhida. Quando desligado, o campo some, o servidor recusa o pedido e para de aprender categorias.",
    defaultValue: false,
    owner: "Lançamentos",
    since: "2026-11-14",
  },
  central_notificacoes: {
    label: "Central de notificações",
    grammar: { gender: "feminine", plural: false },
    description:
      "O sino no Início e na barra lateral, com os avisos e os convites, e o número do ícone pelas não lidas. Quando desligado, o sino some, o servidor recusa as ações dele e abrir o app zera o número, como antes.",
    defaultValue: false,
    owner: "Notificações",
    since: "2026-11-12",
  },
  financas_compartilhadas: {
    label: "Finanças compartilhadas",
    grammar: { gender: "feminine", plural: true },
    description:
      "Grupos com outras pessoas do app para dividir despesas e guardar dinheiro juntos. Quando desligado, a área some, os avisos dela não aparecem e o servidor recusa as ações; os grupos ficam guardados.",
    defaultValue: false,
    owner: "Compartilhado",
    since: "2026-11-12",
  },
  entrar_com_google: {
    label: "Entrar com Google",
    grammar: { gender: "masculine", plural: false },
    description:
      "Botão Continuar com o Google na tela de entrada e vincular a conta Google em Ajustes › Segurança (só funciona com GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET definidos). Ligada só para uma pessoa, ela vincula em Ajustes; o botão da entrada segue o valor para todos. Quando desligado, o botão some, o servidor recusa entrar e vincular pelo Google e os vínculos ficam guardados.",
    defaultValue: false,
    owner: "Segurança",
    since: "2026-11-18",
  },
  assistente_pessoal: {
    label: "Assistente pessoal",
    grammar: { gender: "masculine", plural: false },
    description:
      "A área Assistente, com o humor do dia, os hábitos, as metas pessoais, o diário, a revisão da semana, as partes do Assistente na Retrospectiva do mês e como humor e hábitos se relacionam com os gastos, em acesso antecipado, com autorização específica na primeira abertura (revogável em Ajustes, que apaga os registros). Ligado, a aba Assistente ocupa na barra inferior o lugar de Planejar (que passa para Ajustes) e segurar o + abre atalhos. Quando desligado, a área some da barra lateral, de Ajustes e do Início, as páginas respondem 404 e o servidor recusa as ações; os registros ficam guardados e a revogação continua em Ajustes.",
    defaultValue: false,
    owner: "Assistente",
    since: "2026-12-02",
  },
  bloqueio_inatividade: {
    label: "Bloqueio por inatividade",
    grammar: { gender: "masculine", plural: false },
    description:
      "Pede o PIN (ou a passkey ou a senha) quando o app fica sem uso pelo tempo escolhido em Ajustes › Segurança (15 minutos por padrão; a pessoa pode escolher Nunca). Quando desligado, a sessão segue aberta como antes, o servidor não bloqueia e o card Bloqueio automático some.",
    defaultValue: false,
    owner: "Segurança",
    since: "2026-12-03",
  },
  veiculos: {
    label: "Veículos",
    grammar: { gender: "masculine", plural: true },
    description:
      "Cadastrar carros e motos, registrar abastecimentos (com lançamento opcional no extrato) e ver consumo em km/l, custo por km, gasto por mês e a precisão da autonomia do painel, na barra lateral, em Ajustes › Organização e ao segurar o +. Quando desligado, a área some, as páginas respondem 404 e o servidor recusa as ações; os veículos e abastecimentos ficam guardados.",
    defaultValue: false,
    owner: "Veículos",
    since: "2026-12-14",
  },
} as const satisfies Record<string, FlagDefinition>;

export type FlagKey = keyof typeof FLAGS;

/** Every flag's effective value for one person. */
export type Flags = Record<FlagKey, boolean>;

export const FLAG_KEYS = Object.keys(FLAGS) as FlagKey[];

export function isFlagKey(key: string): key is FlagKey {
  return Object.hasOwn(FLAGS, key);
}

/** The registry defaults, e.g. for a signed-out request. */
export function defaultFlags(): Flags {
  return Object.fromEntries(
    FLAG_KEYS.map((key) => [key, FLAGS[key].defaultValue]),
  ) as Flags;
}
