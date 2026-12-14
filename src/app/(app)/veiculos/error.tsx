"use client";

import {
  RouteError,
  type RouteErrorProps,
} from "@/components/dashboard/route-error";

export default function VeiculosError(props: RouteErrorProps) {
  return (
    <RouteError
      {...props}
      title="Não deu para carregar os veículos"
      back={{ href: "/inicio", label: "Voltar para o Início" }}
    />
  );
}
