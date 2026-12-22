// Tips and novidades per user against a real (in-memory) Postgres: the
// snapshot the browser starts from, marking seen, turning tips off and
// "Rever dicas" (doc 02 §6.16).
import { beforeAll, describe, expect, it, vi } from "vitest";
import { unreadNewsIds } from "@/lib/tips";
import type { TipViewer } from "./tips";

vi.mock("server-only", () => ({}));
process.env.DATABASE_URL = "pglite:memory";

let tips: typeof import("./tips");
let accounts: typeof import("./accounts");
let db: typeof import("../db/client").db;
let schema: typeof import("../db/schema");

const ZONE = "America/Sao_Paulo";

beforeAll(async () => {
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  ({ db } = await import("../db/client"));
  await migrate(db as never, { migrationsFolder: "drizzle" });
  schema = await import("../db/schema");
  // 15/out/2026 02:00 UTC is still the 14th in São Paulo.
  await db.insert(schema.user).values([
    {
      id: "owner",
      name: "Ana",
      email: "ana@exemplo.com",
      createdAt: new Date("2026-10-15T02:00:00Z"),
    },
    { id: "other", name: "Bia", email: "bia@exemplo.com" },
  ]);
  tips = await import("./tips");
  accounts = await import("./accounts");
}, 120_000);

/** A regular account with importar_extrato on (the flag's default). */
const VIEWER: TipViewer = {
  role: "user",
  flags: {
    importar_extrato: true,
    notificacoes_push: false,
    inicio_personalizavel: false,
    alerta_dia_nao_util: false,
    central_notificacoes: false,
    lancamento_por_texto: false,
    financas_compartilhadas: false,
    entrar_com_google: false,
    assistente_pessoal: false,
    bloqueio_inatividade: false,
    veiculos: false,
  },
};

const snapshot = (userId = "owner", viewer = VIEWER) =>
  tips.getTipsSnapshot(userId, viewer, { timeZone: ZONE });

describe("tips per user", () => {
  it("starts with nothing seen, tips on and the account's creation day", async () => {
    expect(await snapshot()).toEqual({
      seen: [],
      off: false,
      createdOn: "2026-10-14",
      context: {
        hasAccounts: false,
        hasPasskey: false,
        role: "user",
        flags: ["importar_extrato"],
      },
    });
  });

  it("takes the role and the flags tips ask about from the viewer", async () => {
    const admin = await snapshot("owner", {
      role: "admin",
      flags: {
        importar_extrato: false,
        notificacoes_push: false,
        inicio_personalizavel: false,
        alerta_dia_nao_util: false,
        central_notificacoes: false,
        lancamento_por_texto: false,
        financas_compartilhadas: false,
        entrar_com_google: false,
        assistente_pessoal: false,
        bloqueio_inatividade: false,
        veiculos: false,
      },
    });
    expect(admin.context.role).toBe("admin");
    expect(admin.context.flags).toEqual([]);
  });

  it("marks registry tips seen once, ignoring anything else", async () => {
    await tips.markTipsSeen("owner", [
      "inicio-lancamento-rapido",
      "inicio-lancamento-rapido",
      "nao-existe",
      tips.TIPS_OFF_ROW,
    ]);
    await tips.markTipsSeen("owner", ["inicio-lancamento-rapido"]);
    await tips.markTipsSeen("owner", []);
    const state = await snapshot();
    expect(state.seen).toEqual(["inicio-lancamento-rapido"]);
    expect(state.off).toBe(false);
    // Nothing leaked to the other user.
    expect((await snapshot("other")).seen).toEqual([]);
  });

  it("turns every tip off and back on without touching what was seen", async () => {
    await tips.setTipsOff("owner", true);
    await tips.setTipsOff("owner", true);
    let state = await snapshot();
    expect(state.off).toBe(true);
    expect(state.seen).toEqual(["inicio-lancamento-rapido"]);
    expect(await tips.getTipsOff("owner")).toBe(true);
    expect((await snapshot("other")).off).toBe(false);
    expect(await tips.getTipsOff("other")).toBe(false);

    await tips.setTipsOff("owner", false);
    state = await snapshot();
    expect(state.off).toBe(false);
    expect(state.seen).toEqual(["inicio-lancamento-rapido"]);
    expect(await tips.getTipsOff("owner")).toBe(false);
  });

  it("“Rever dicas” brings the basics back and keeps novidades read", async () => {
    await tips.markTipsSeen("owner", [
      "extrato-busca",
      "novidade-relatorios",
      "novidade-atalhos-do-app",
    ]);
    await tips.markTipsSeen("other", ["extrato-busca"]);
    await tips.setTipsOff("owner", true);

    await tips.resetTips("owner");
    const state = await snapshot();
    expect(state.off).toBe(false);
    expect([...state.seen].sort()).toEqual([
      "novidade-atalhos-do-app",
      "novidade-relatorios",
    ]);
    expect((await snapshot("other")).seen).toEqual(["extrato-busca"]);
  });

  it("reads the context from accounts and passkeys", async () => {
    const id = await accounts.createAccount("owner", {
      name: "Conta principal",
      type: "checking",
      initialBalanceCents: 0,
    });
    await db.insert(schema.passkey).values({
      id: "pk-1",
      publicKey: "chave",
      userId: "owner",
      credentialID: "credencial",
      counter: 0,
      deviceType: "multiDevice",
      backedUp: true,
    });
    expect((await snapshot()).context).toEqual({
      hasAccounts: true,
      hasPasskey: true,
      role: "user",
      flags: ["importar_extrato"],
    });
    expect((await snapshot("other")).context.hasAccounts).toBe(false);

    // An archived account does not count: the Início is the checklist again.
    await accounts.archiveAccount("owner", id);
    expect((await snapshot()).context.hasAccounts).toBe(false);
  });

  it("counts an invited account from the day it accepted the invite", async () => {
    // An administrator created the account on the 10th; that invite was
    // revoked and a second one accepted on the 20th. A later reset link does
    // not move the day.
    await db.insert(schema.user).values({
      id: "invited",
      name: "Caio",
      email: "caio@exemplo.com",
      createdAt: new Date("2026-10-10T15:00:00Z"),
    });
    const link = (selector: string, createdAt: string) => ({
      userId: "invited",
      selector,
      verifierHash: "hash",
      createdAt: new Date(createdAt),
      expiresAt: new Date(Date.parse(createdAt) + 72 * 60 * 60 * 1000),
    });
    await db.insert(schema.accessLinks).values([
      {
        ...link("convite-1", "2026-10-10T15:00:00Z"),
        purpose: "invite",
        revokedAt: new Date("2026-10-13T12:00:00Z"),
      },
      {
        ...link("convite-2", "2026-10-20T14:00:00Z"),
        purpose: "invite",
        usedAt: new Date("2026-10-20T15:00:00Z"),
      },
      {
        ...link("senha-1", "2026-11-01T12:00:00Z"),
        purpose: "reset",
        usedAt: new Date("2026-11-01T13:00:00Z"),
      },
    ]);
    const state = await snapshot("invited");
    expect(state.createdOn).toBe("2026-10-20");
    // The session's createdAt (tips-loader) saves a read, never the invite's.
    const fromSession = await tips.getTipsSnapshot("invited", VIEWER, {
      timeZone: ZONE,
      ownerCreatedAt: new Date("2026-09-01T12:00:00Z"),
    });
    expect(fromSession.createdOn).toBe("2026-10-20");
    // Only the novidades shipped after the invite was accepted are new to
    // this person (the flagged ones need their flag on).
    expect(
      unreadNewsIds({
        seen: new Set(),
        createdOn: state.createdOn,
        context: state.context,
      }),
    ).toEqual([
      "pagar-varios-de-uma-vez",
      "importacao-mais-esperta",
      "novidade-economizar",
      "nova-transacao-layout",
      "novidade-aporte-de-uma-conta",
      "novidade-exportar-e-excluir",
      "novidade-prumo",
      "novidade-etiquetas",
      "novidade-conta-beneficio",
      "novidade-categorias-organizar",
      "novidade-caixinhas",
      "novidade-subcategorias",
    ]);
  });

  it("takes the account's creation from the session when given", async () => {
    const state = await tips.getTipsSnapshot("owner", VIEWER, {
      timeZone: ZONE,
      ownerCreatedAt: new Date("2026-10-15T02:00:00Z"),
    });
    expect(state.createdOn).toBe((await snapshot()).createdOn);
    expect(state.createdOn).toBe("2026-10-14");
  });

  it("has no creation day for an unknown user", async () => {
    const state = await snapshot("ninguem");
    expect(state.createdOn).toBeNull();
    expect(state.seen).toEqual([]);
  });
});
