"use client";

import {
  RouteError,
  type RouteErrorProps,
} from "@/components/dashboard/route-error";

export default function EconomizarError(props: RouteErrorProps) {
  return (
    <RouteError
      {...props}
      title="Não deu para carregar a economia"
      back={{ href: "/planejar/orcamentos", label: "Voltar para Planejar" }}
    />
  );
}
