"use client";

import {
  RouteError,
  type RouteErrorProps,
} from "@/components/dashboard/route-error";

export default function SonoError(props: RouteErrorProps) {
  return (
    <RouteError
      {...props}
      title="Não deu para carregar o sono"
      back={{ href: "/assistente", label: "Voltar para o Assistente" }}
    />
  );
}
