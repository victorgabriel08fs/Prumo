import {
  Car,
  ChartColumn,
  House,
  type LucideIcon,
  ReceiptText,
  Settings,
  ShieldUser,
  Sprout,
  Target,
  Users,
} from "lucide-react";

export type NavItem = {
  /** Where the tab goes (the root of its area). */
  href: string;
  /** The tab is active on this path and everything below it. */
  match: string;
  label: string;
  icon: LucideIcon;
};

export const PLAN_NAV: NavItem = {
  href: "/planejar/orcamentos",
  match: "/planejar",
  label: "Planejar",
  icon: Target,
};

const HOME_NAV: NavItem = {
  href: "/inicio",
  match: "/inicio",
  label: "Início",
  icon: House,
};
const STATEMENT_NAV: NavItem = {
  href: "/extrato",
  match: "/extrato",
  label: "Extrato",
  icon: ReceiptText,
};
const REPORTS_NAV: NavItem = {
  href: "/relatorios/visao-geral",
  match: "/relatorios",
  label: "Relatórios",
  icon: ChartColumn,
};

/** The four areas of the sidebar (doc 02 §4.1, §4.2), in order. */
export const PRIMARY_NAV: readonly NavItem[] = [
  HOME_NAV,
  STATEMENT_NAV,
  PLAN_NAV,
  REPORTS_NAV,
];

/**
 * The four tabs of the phone bar. With `assistente_pessoal` the third one is
 * the Assistente and Planejar moves to Ajustes › Organização.
 */
export function primaryTabs(assistant: boolean): readonly NavItem[] {
  return [
    HOME_NAV,
    STATEMENT_NAV,
    assistant ? ASSISTANT_NAV : PLAN_NAV,
    REPORTS_NAV,
  ];
}

/** Reached from the avatar on phones; listed in the sidebar on desktop. */
export const SETTINGS_NAV: NavItem = {
  href: "/ajustes",
  match: "/ajustes",
  label: "Ajustes",
  icon: Settings,
};

/**
 * Compartilhado (financas_compartilhadas): in the sidebar after Relatórios;
 * on phones from the Início and Ajustes.
 */
export const SHARED_NAV: NavItem = {
  href: "/compartilhado",
  match: "/compartilhado",
  label: "Compartilhado",
  icon: Users,
};

/**
 * Assistente (assistente_pessoal): in the sidebar after Compartilhado; on
 * phones from the Início and Ajustes.
 */
export const ASSISTANT_NAV: NavItem = {
  href: "/assistente",
  match: "/assistente",
  label: "Assistente",
  icon: Sprout,
};

/**
 * Veículos (veiculos): in the sidebar after the Assistente; on phones from
 * Ajustes › Organização and the "+" menu's "Abastecer".
 */
export const VEHICLES_NAV: NavItem = {
  href: "/veiculos",
  match: "/veiculos",
  label: "Veículos",
  icon: Car,
};

/** Administrators only: from Ajustes on phones, in the sidebar on desktop. */
export const ADMIN_NAV: NavItem = {
  href: "/admin/usuarios",
  match: "/admin",
  label: "Administração",
  icon: ShieldUser,
};

export function isNavActive(pathname: string | null, match: string): boolean {
  if (!pathname) return false;
  return pathname === match || pathname.startsWith(`${match}/`);
}
