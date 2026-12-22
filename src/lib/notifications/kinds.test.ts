import { describe, expect, it } from "vitest";
import { defaultFlags } from "@/lib/flags/registry";
import type { NotificationPayload } from "@/server/db/schema/types";
import {
  ASSISTANT_REMINDER_MESSAGES,
  ASSISTANT_REMINDERS,
  assistantReminderUrl,
} from "./assistant";
import {
  HABIT_TIME_NOTICE,
  HABIT_TIME_URL,
  habitTimeMessage,
} from "./habit-times";
import {
  DISCREET_BODY,
  HOME_SUMMARY_HREF,
  payloadHasAmounts,
  pushTagOf,
  renderNotice,
  visibleNotificationTypes,
} from "./kinds";

const bills = {
  type: "bills_due",
  date: "2026-11-09",
  title: "2 contas vencem em breve",
  body: "Condomínio (R$ 650,00) e Internet (R$ 120,00)",
  url: "/extrato?status=pendente",
  amounts: true,
} as const;

describe("renderNotice", () => {
  it("renders a daily notice from the texts it stored, with its action", () => {
    expect(renderNotice(bills, { discreet: false })).toMatchObject({
      title: bills.title,
      body: bills.body,
      href: "/extrato?status=pendente",
      actions: [{ id: "open", label: "Ver contas" }],
    });
  });

  it("hides the body with amounts in the privacy mode, not one without", () => {
    expect(renderNotice(bills, { discreet: true })?.body).toBe(DISCREET_BODY);
    expect(
      renderNotice({ ...bills, amounts: false }, { discreet: true })?.body,
    ).toBe(bills.body);
    // Rows from before the field count as "may carry amounts".
    const { amounts: _amounts, ...old } = bills;
    expect(payloadHasAmounts(old)).toBe(true);
    expect(renderNotice(old, { discreet: true })?.body).toBe(DISCREET_BODY);
  });

  it("points the Início's summaries at the Saldo block, old rows too", () => {
    const daily = {
      type: "daily_summary",
      date: "2026-12-02",
      title: "Resumo do dia",
      body: "Nada vence hoje.",
      url: "/inicio",
      amounts: false,
    } as const;
    expect(renderNotice(daily, { discreet: false })).toMatchObject({
      href: HOME_SUMMARY_HREF,
      actions: [{ id: "open", label: "Ver resumo" }],
    });
    expect(
      renderNotice(
        { ...daily, type: "income_countdown", title: "Salário em 3 dias" },
        { discreet: false },
      )?.href,
    ).toBe(HOME_SUMMARY_HREF);
    // Another address stored by the job is kept.
    expect(
      renderNotice({ ...daily, url: "/extrato" }, { discreet: false })?.href,
    ).toBe("/extrato");
  });

  it("has no kind for a type nobody writes", () => {
    expect(
      renderNotice(
        { type: "goal_reached", goalId: "x", goalName: "Reserva" },
        { discreet: false },
      ),
    ).toBeNull();
  });
});

describe("visibleNotificationTypes", () => {
  it("lists the daily notices", () => {
    expect(visibleNotificationTypes(defaultFlags()).sort()).toEqual([
      "bills_due",
      "daily_summary",
      "income_countdown",
      "monthly_summary",
      "non_business_due",
      "reserve_payday",
      "unusual_spending",
      "weekly_summary",
    ]);
  });
});

describe("Gasto fora do padrão", () => {
  const unusual: NotificationPayload = {
    type: "unusual_spending",
    date: "2026-11-14",
    title: "Mercado está 40% acima da média",
    body: "R$ 820,00 até hoje, contra R$ 585,00 na média dos 3 meses anteriores até este ponto do mês. Toque para ver os lançamentos.",
    url: "/extrato?categoria=c1&tipo=despesa",
    itemKeys: ["c1:2026-11"],
    amounts: true,
  };

  it("opens its destination with Ver gastos, under its own push tag", () => {
    expect(renderNotice(unusual, { discreet: false })).toMatchObject({
      title: "Mercado está 40% acima da média",
      href: "/extrato?categoria=c1&tipo=despesa",
      actions: [{ id: "open", label: "Ver gastos" }],
    });
    expect(pushTagOf("unusual_spending")).toBe("gasto-fora-do-padrao");
  });

  it("hides the body with amounts in the privacy mode", () => {
    expect(renderNotice(unusual, { discreet: true })?.body).toBe(DISCREET_BODY);
    expect(
      renderNotice({ ...unusual, amounts: false }, { discreet: true })?.body,
    ).toMatch(/^R\$ 820,00 até hoje/);
  });
});

describe("the notices of a group", () => {
  const invite = {
    type: "share_invite",
    groupId: "g1",
    memberId: "m1",
    groupName: "Casa",
    inviterName: "Ana",
    inviterEmail: "ana@exemplo.com",
  } as const;
  const settled = {
    type: "share_settled",
    groupId: "g1",
    groupName: "Casa",
    actorName: "Ana",
    settlementId: "s1",
    amountCents: 12_000,
    direction: "paid_you",
    date: "2026-11-12",
  } as const;

  it("exist only with financas_compartilhadas", () => {
    const on = visibleNotificationTypes({
      ...defaultFlags(),
      financas_compartilhadas: true,
    });
    expect(on).toContain("share_invite");
    expect(on).toContain("shared_activity");
    expect(visibleNotificationTypes(defaultFlags())).not.toContain(
      "share_invite",
    );
  });

  it("offer Aceitar and Recusar on an invite, and Lançar no extrato on a settlement", () => {
    expect(renderNotice(invite, { discreet: false })).toMatchObject({
      title: "Convite para dividir",
      href: "/compartilhado",
      actions: [
        { id: "accept_share", label: "Aceitar" },
        { id: "decline_share", label: "Recusar" },
      ],
    });
    expect(renderNotice(settled, { discreet: false })).toMatchObject({
      href: "/compartilhado/g1",
      actions: [
        { id: "record_settlement", label: "Lançar no extrato" },
        { id: "open", label: "Ver grupo" },
      ],
    });
  });

  it("hide the amount of a settlement in the privacy mode, never an invite", () => {
    expect(payloadHasAmounts(invite)).toBe(false);
    expect(payloadHasAmounts(settled)).toBe(true);
    expect(renderNotice(settled, { discreet: true })?.body).toBe(DISCREET_BODY);
    expect(renderNotice(invite, { discreet: true })?.body).toContain(
      "convidou você",
    );
  });
});

describe("the notices of a shared box", () => {
  const activity = {
    type: "box_activity",
    groupId: "g1",
    groupName: "Casa",
    boxId: "b1",
    boxName: "Viagem",
    actorName: "Bruno",
    saved: 1,
    savedCents: 50_000,
    withdrawn: 0,
    withdrawnCents: 0,
  } as const;
  const reached = {
    type: "box_reached",
    groupId: "g1",
    groupName: "Casa",
    boxId: "b1",
    boxName: "Viagem",
  } as const;

  it("open the box, only with financas_compartilhadas", () => {
    expect(visibleNotificationTypes(defaultFlags())).not.toContain(
      "box_activity",
    );
    expect(
      visibleNotificationTypes({
        ...defaultFlags(),
        financas_compartilhadas: true,
      }),
    ).toEqual(expect.arrayContaining(["box_activity", "box_reached"]));
    expect(renderNotice(activity, { discreet: false })).toMatchObject({
      title: "Casa",
      href: "/compartilhado/g1/caixinhas/b1",
      actions: [{ id: "open", label: "Ver caixinha" }],
    });
    expect(renderNotice(reached, { discreet: false })?.body).toBe(
      "A caixinha Viagem chegou ao objetivo. Que tal a próxima?",
    );
  });

  it("say who saved or took out how much, and hide it in the privacy mode", () => {
    const body = (payload: Parameters<typeof renderNotice>[0]) =>
      renderNotice(payload, { discreet: false })?.body.replace(/\s/g, " ");
    expect(body(activity)).toBe("Bruno guardou R$ 500,00 na caixinha Viagem.");
    expect(
      body({
        ...activity,
        saved: 0,
        savedCents: 0,
        withdrawn: 1,
        withdrawnCents: 20_000,
      }),
    ).toBe("Bruno resgatou R$ 200,00 da caixinha Viagem.");
    expect(body({ ...activity, withdrawn: 1, withdrawnCents: 20_000 })).toBe(
      "Bruno guardou R$ 500,00 e resgatou R$ 200,00 na caixinha Viagem.",
    );
    expect(payloadHasAmounts(activity)).toBe(true);
    expect(payloadHasAmounts(reached)).toBe(false);
    expect(renderNotice(activity, { discreet: true })?.body).toBe(
      DISCREET_BODY,
    );
  });
});

describe("the notices of the Assistente", () => {
  const assistant = (
    type: (typeof ASSISTANT_REMINDERS)[number],
  ): NotificationPayload => ({
    type,
    date: "2026-12-05",
    ...ASSISTANT_REMINDER_MESSAGES[type],
    url: assistantReminderUrl(type, "2026-12-05"),
    amounts: false,
  });

  it("exist only with assistente_pessoal", () => {
    expect(
      visibleNotificationTypes(defaultFlags()).filter((type) =>
        type.startsWith("assistant_"),
      ),
    ).toEqual([]);
    expect(
      visibleNotificationTypes({
        ...defaultFlags(),
        assistente_pessoal: true,
      }).filter((type) => type.startsWith("assistant_")),
    ).toEqual([...ASSISTANT_REMINDERS, HABIT_TIME_NOTICE]);
  });

  it("open their screen with their action, and keep the body in the privacy mode", () => {
    const expected = {
      assistant_weekly_review: ["compass", "cat-4", "Revisar a semana"],
      assistant_mood: ["smile", "cat-5", "Registrar"],
      assistant_habits: ["list-checks", "cat-3", "Ver hábitos"],
      assistant_journal: ["book-open", "cat-7", "Escrever"],
    } as const;
    for (const type of ASSISTANT_REMINDERS) {
      const payload = assistant(type);
      const [icon, tone, label] = expected[type];
      expect(payloadHasAmounts(payload)).toBe(false);
      expect(renderNotice(payload, { discreet: true })).toEqual({
        icon,
        tone,
        title: ASSISTANT_REMINDER_MESSAGES[type].title,
        body: ASSISTANT_REMINDER_MESSAGES[type].body,
        href: assistantReminderUrl(type, "2026-12-05"),
        actions: [{ id: "open", label }],
      });
    }
    expect(pushTagOf("assistant_journal")).toBe("assistente-diario");
  });

  it("render a habit's reminder from its fixed texts, with its own push tag", () => {
    const payload: NotificationPayload = {
      type: HABIT_TIME_NOTICE,
      date: "2026-12-05",
      ...habitTimeMessage(2),
      url: HABIT_TIME_URL,
      amounts: false,
    };
    expect(renderNotice(payload, { discreet: true })).toEqual({
      icon: "list-checks",
      tone: "cat-3",
      title: "Hora dos seus hábitos",
      body: "São 2 para agora. Quando der, é só marcar por aqui.",
      href: "/assistente/habitos",
      actions: [{ id: "open", label: "Ver hábitos" }],
    });
    expect(pushTagOf(HABIT_TIME_NOTICE)).toBe("assistente-habito-hora");
    expect(pushTagOf(HABIT_TIME_NOTICE)).not.toBe(
      pushTagOf("assistant_habits"),
    );
  });
});
