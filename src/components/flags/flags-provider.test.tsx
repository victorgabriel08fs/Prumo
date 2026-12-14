import { Suspense } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { prerender } from "react-dom/static";
import { describe, expect, it } from "vitest";
import type { Flags } from "@/lib/flags/registry";
import { FlagsProvider, useFlag } from "./flags-provider";

function ImportEntry() {
  return useFlag("importar_extrato") ? <a href="/importar">Importar</a> : null;
}

async function prerenderToString(node: React.ReactNode): Promise<string> {
  const { prelude } = await prerender(node);
  return new Response(prelude).text();
}

describe("useFlag", () => {
  it("falls back to the registry default outside a provider", () => {
    expect(renderToStaticMarkup(<ImportEntry />)).toContain("Importar");
  });

  it("reads flags a Server Component already has", () => {
    const off: Flags = {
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
    };
    expect(
      renderToStaticMarkup(
        <FlagsProvider flags={off}>
          <ImportEntry />
        </FlagsProvider>,
      ),
    ).toBe("");
  });

  it("waits for flags streamed as a promise", async () => {
    const flags = Promise.resolve<Flags>({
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
    });
    const html = await prerenderToString(
      <FlagsProvider flags={flags}>
        <Suspense fallback={<p>carregando</p>}>
          <ImportEntry />
          <span>pronto</span>
        </Suspense>
      </FlagsProvider>,
    );
    expect(html).toContain("pronto");
    expect(html).not.toContain("Importar");
    expect(html).not.toContain("carregando");
  });
});
