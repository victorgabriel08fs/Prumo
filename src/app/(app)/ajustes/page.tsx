import {
  Bell,
  BookOpen,
  CalendarClock,
  CalendarRange,
  Car,
  FileText,
  FileUp,
  History,
  Info,
  KeyRound,
  Lightbulb,
  LockKeyhole,
  PiggyBank,
  Shapes,
  ShieldCheck,
  ShieldOff,
  Sparkles,
  Sprout,
  SunMoon,
  Tag,
  Target,
  ToggleRight,
  Users,
  UsersRound,
} from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { plural } from "@/components/admin/labels";
import { InsetList, InsetListItem } from "@/components/app/inset-list";
import { PageHeader } from "@/components/app/page-header";
import { SectionHeader } from "@/components/app/section-header";
import { ThemeLabel } from "@/components/app/theme-switcher";
import { ExportListItem } from "@/components/imports/export-list-item";
import { DataExportListItem } from "@/components/settings/data-export-list-item";
import { DeleteAccountListItem } from "@/components/settings/delete-account-list-item";
import { NewsBadge, TipsStateLabel } from "@/components/tips/news";
import { LoadingRegion, Skeleton } from "@/components/ui/skeleton";
import { vehiclesSettingsLine } from "@/components/vehicles/model";
import { adminGatePath } from "@/lib/admin/second-factor";
import { fullDateLabel } from "@/lib/format/date";
import { localDayOf } from "@/lib/format/datetime";
import { hasActiveAssistantConsent } from "@/lib/legal/assistant-consent";
import { getAdminAccess, requireUser } from "@/server/dal";
import { getAssistantConsent } from "@/server/domain/assistant-consent";
import { listCategories } from "@/server/domain/categories";
import { getUserContext } from "@/server/domain/context";
import { flagsOverview } from "@/server/domain/flag-admin";
import { getLegalAcceptance } from "@/server/domain/legal";
import { getThemePreference } from "@/server/domain/preferences";
import { sharingCounts } from "@/server/domain/sharing/groups";
import { countActiveTags } from "@/server/domain/tags";
import { getTipsOff } from "@/server/domain/tips";
import { selfDeleteStatus, usersOverview } from "@/server/domain/users";
import { vehicleCount } from "@/server/domain/vehicles";
import { getFlags } from "@/server/flags";
import packageJson from "../../../../package.json";

export const metadata: Metadata = { title: "Ajustes" };

export default function AjustesPage() {
  return (
    <div className="flex flex-col gap-7">
      <PageHeader title="Ajustes" />
      <Suspense fallback={<SettingsSkeleton />}>
        <Settings />
      </Suspense>
    </div>
  );
}

async function Settings() {
  const user = await requireUser();
  const flagsRead = getFlags(user.id);
  const adminRead = getAdminAccess();
  const [
    ctx,
    categories,
    tags,
    theme,
    tipsOff,
    flags,
    adminAccess,
    legal,
    selfDelete,
    admin,
    sharing,
    assistantConsent,
    vehicles,
  ] = await Promise.all([
    getUserContext(user.id),
    listCategories(user.id),
    countActiveTags(user.id),
    getThemePreference(user.id),
    getTipsOff(user.id),
    flagsRead,
    adminRead,
    getLegalAcceptance(user.id),
    selfDeleteStatus(user.id),
    // The counts only for a session confirmed with a passkey (doc 01 §11.9);
    // otherwise the section is one row to the confirmation.
    adminRead.then((access) =>
      access?.secondFactor === "ok"
        ? Promise.all([usersOverview(), flagsOverview()])
        : null,
    ),
    // Compartilhado (financas_compartilhadas): "2 grupos · 1 convite".
    flagsRead.then((on) =>
      on.financas_compartilhadas ? sharingCounts(user.id) : null,
    ),
    getAssistantConsent(user.id),
    // Veículos (veiculos): "2 veículos".
    flagsRead.then((on) => (on.veiculos ? vehicleCount(user.id) : null)),
  ]);
  // The Assistente's consent shows while active even with the flag off, so
  // it can still be revoked.
  const assistantActive = hasActiveAssistantConsent(assistantConsent);
  const expenses = categories.filter(
    (category) => category.kind === "expense",
  ).length;
  const incomes = categories.length - expenses;

  return (
    <>
      <section aria-labelledby="ajustes-perfil">
        <SectionHeader id="ajustes-perfil" title="Perfil" />
        <InsetList aria-labelledby="ajustes-perfil">
          <InsetListItem
            icon={
              <span className="text-callout font-bold">
                {user.name.trim().charAt(0).toUpperCase() || "?"}
              </span>
            }
            label={user.name}
            description={user.email}
          />
        </InsetList>
      </section>

      <section aria-labelledby="ajustes-novidades">
        <SectionHeader id="ajustes-novidades" title="Novidades" />
        <InsetList aria-labelledby="ajustes-novidades">
          <InsetListItem
            icon={<Sparkles />}
            label="Novidades"
            description="O que mudou no app"
            trailing={<NewsBadge />}
            href="/ajustes/novidades"
            data-tip="news"
          />
        </InsetList>
      </section>

      <section aria-labelledby="ajustes-seguranca">
        <SectionHeader id="ajustes-seguranca" title="Segurança" />
        <InsetList aria-labelledby="ajustes-seguranca">
          <InsetListItem
            icon={<ShieldCheck />}
            label="Segurança"
            description="Passkeys, senha e sessões ativas"
            href="/ajustes/seguranca"
            data-tip="security"
          />
        </InsetList>
      </section>

      <section aria-labelledby="ajustes-preferencias">
        <SectionHeader id="ajustes-preferencias" title="Preferências" />
        <InsetList aria-labelledby="ajustes-preferencias">
          <InsetListItem
            icon={<SunMoon />}
            label="Aparência"
            trailing={<ThemeLabel fallback={theme} />}
            href="/ajustes/preferencias"
          />
          <InsetListItem
            icon={<CalendarRange />}
            label="Mês financeiro"
            trailing={`Dia ${ctx.monthStartDay}`}
            href="/ajustes/preferencias"
          />
          <InsetListItem
            icon={<Lightbulb />}
            label="Dicas de uso"
            trailing={<TipsStateLabel fallback={tipsOff} />}
            href="/ajustes/preferencias#preferencias-dicas"
            data-tip="preferences"
          />
        </InsetList>
      </section>

      <section aria-labelledby="ajustes-organizacao">
        <SectionHeader id="ajustes-organizacao" title="Organização" />
        <InsetList aria-labelledby="ajustes-organizacao">
          {flags.assistente_pessoal ? (
            <InsetListItem
              icon={<Target />}
              label="Planejar"
              description="Orçamentos, metas e simulador"
              href="/planejar/orcamentos"
            />
          ) : null}
          <InsetListItem
            icon={<PiggyBank />}
            label="Economizar"
            description="Onde economizar e a sua reserva"
            href="/planejar/economizar"
          />
          <InsetListItem
            icon={<Shapes />}
            label="Categorias"
            description={`${expenses} de despesa · ${incomes} de receita`}
            href="/ajustes/categorias"
          />
          <InsetListItem
            icon={<Tag />}
            label="Etiquetas"
            description={
              tags === 0
                ? "Junte lançamentos, como os de uma viagem"
                : plural(tags, "etiqueta", "etiquetas")
            }
            href="/ajustes/etiquetas"
          />
          {sharing ? (
            <InsetListItem
              icon={<Users />}
              label="Compartilhado"
              description={
                sharing.groups === 0 && sharing.invites === 0
                  ? "Divida despesas com outras pessoas"
                  : [
                      plural(sharing.groups, "grupo", "grupos"),
                      sharing.invites > 0
                        ? plural(sharing.invites, "convite", "convites")
                        : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")
              }
              href="/compartilhado"
            />
          ) : null}
          {vehicles !== null ? (
            <InsetListItem
              icon={<Car />}
              label="Veículos"
              description={vehiclesSettingsLine(vehicles)}
              href="/veiculos"
            />
          ) : null}
        </InsetList>
      </section>

      {flags.assistente_pessoal || assistantActive ? (
        <section aria-labelledby="ajustes-assistente">
          <SectionHeader id="ajustes-assistente" title="Assistente" />
          <InsetList aria-labelledby="ajustes-assistente">
            {flags.assistente_pessoal ? (
              <InsetListItem
                icon={<Sprout />}
                label="Assistente"
                description="Humor, hábitos, metas, diário e semana"
                href="/assistente"
              />
            ) : null}
            <InsetListItem
              icon={assistantActive ? <ShieldCheck /> : <ShieldOff />}
              label="Autorização e dados"
              description={
                assistantActive && assistantConsent
                  ? `Autorizado em ${fullDateLabel(localDayOf(assistantConsent.grantedAt, ctx.timeZone))}`
                  : "Não autorizado"
              }
              href="/ajustes/assistente"
            />
          </InsetList>
        </section>
      ) : null}

      {flags.notificacoes_push ? (
        <section aria-labelledby="ajustes-notificacoes">
          <SectionHeader id="ajustes-notificacoes" title="Notificações" />
          <InsetList aria-labelledby="ajustes-notificacoes">
            <InsetListItem
              icon={<Bell />}
              label="Notificações"
              description="Resumos e contas a vencer"
              href="/ajustes/notificacoes"
            />
          </InsetList>
        </section>
      ) : null}

      <section aria-labelledby="ajustes-dados">
        <SectionHeader id="ajustes-dados" title="Dados" />
        <InsetList aria-labelledby="ajustes-dados">
          {flags.importar_extrato ? (
            <InsetListItem
              icon={<FileUp />}
              label="Importar extrato"
              description="Arquivo OFX ou CSV do seu banco"
              href="/importar"
            />
          ) : null}
          <ExportListItem />
          <DataExportListItem />
          {/* Danger zone: always the last row (doc 02 §6.14). */}
          <DeleteAccountListItem
            userId={user.id}
            email={user.email}
            name={user.name}
            blocker={selfDelete.blocker}
            inGroups={(sharing?.groups ?? 0) > 0}
          />
        </InsetList>
      </section>

      {adminAccess && !admin ? (
        <section aria-labelledby="ajustes-administracao">
          <SectionHeader id="ajustes-administracao" title="Administração" />
          <InsetList aria-labelledby="ajustes-administracao">
            <InsetListItem
              icon={<KeyRound />}
              label="Administração"
              description={
                adminAccess.secondFactor === "register"
                  ? "Cadastre uma passkey para abrir"
                  : "Confirme com sua passkey para abrir"
              }
              href={adminGatePath("/admin/usuarios")}
            />
          </InsetList>
        </section>
      ) : null}

      {admin ? (
        <section aria-labelledby="ajustes-administracao">
          <SectionHeader id="ajustes-administracao" title="Administração" />
          <InsetList aria-labelledby="ajustes-administracao">
            <InsetListItem
              icon={<UsersRound />}
              label="Usuários"
              description={[
                plural(admin[0].accounts, "pessoa", "pessoas"),
                admin[0].pendingInvites > 0
                  ? plural(
                      admin[0].pendingInvites,
                      "convite pendente",
                      "convites pendentes",
                    )
                  : null,
              ]
                .filter(Boolean)
                .join(" · ")}
              href="/admin/usuarios"
            />
            <InsetListItem
              icon={<ToggleRight />}
              label="Flags"
              description={
                admin[1].changed === 0
                  ? "Todas no padrão"
                  : plural(admin[1].changed, "flag ajustada", "flags ajustadas")
              }
              href="/admin/flags"
            />
            <InsetListItem
              icon={<History />}
              label="Atividade"
              description="Quem fez o quê na administração"
              href="/admin/atividade"
            />
            <InsetListItem
              icon={<CalendarClock />}
              label="Rotina diária"
              description="Cron e avisos"
              href="/admin/rotina"
            />
          </InsetList>
        </section>
      ) : null}

      <section aria-labelledby="ajustes-sobre">
        <SectionHeader id="ajustes-sobre" title="Sobre" />
        <InsetList aria-labelledby="ajustes-sobre">
          <InsetListItem
            icon={<BookOpen />}
            label="Como o app calcula"
            description="Juros, CDI, IR, metas e orçamentos"
            href="/ajustes/sobre"
          />
          <InsetListItem
            icon={<FileText />}
            label="Termos de uso"
            description={
              legal.acceptedAt
                ? `Aceitos em ${fullDateLabel(localDayOf(legal.acceptedAt, ctx.timeZone))}`
                : "As regras para usar o app"
            }
            href="/termos"
          />
          <InsetListItem
            icon={<LockKeyhole />}
            label="Política de privacidade"
            description="O que guardamos e os seus direitos"
            href="/privacidade"
          />
          <InsetListItem
            icon={<Info />}
            label="Versão"
            trailing={
              <span className="tabular-nums">{packageJson.version}</span>
            }
          />
        </InsetList>
      </section>
    </>
  );
}

/**
 * One block per section, in page order, each with its section's height
 * (header 36px, rows of 52 or 64px, 1px hairlines between rows).
 * Administração, Assistente and Notificações (off by default, behind their
 * flags) are left out: the role and flags are unknown here, and they stream in below the fold.
 */
function SettingsSkeleton() {
  return (
    <LoadingRegion className="flex flex-col gap-7">
      {/* Perfil */}
      <Skeleton className="h-25 rounded-2xl" />
      {/* Novidades */}
      <Skeleton className="h-25 rounded-2xl" />
      {/* Segurança */}
      <Skeleton className="h-25 rounded-2xl" />
      {/* Preferências: 36 + 3 × 52 + 2 hairlines = 194 */}
      <Skeleton className="h-48.5 rounded-2xl" />
      {/* Organização: 36 + 3 × 64 + 2 hairlines = 230. The "Compartilhado" row (+65)
          only shows with financas_compartilhadas, "Planejar" (+65) with
          assistente_pessoal and "Veículos" (+65) with veiculos, all off by
          default: size for the default. */}
      <Skeleton className="h-57.5 rounded-2xl" />
      {/* Dados, with importar_extrato on (the default): importar, exportar
          CSV, exportar tudo and excluir, 36 + 4 × 64 + 3 hairlines = 295 */}
      <Skeleton className="h-73.75 rounded-2xl" />
      {/* Sobre: 36 + 3 × 64 + 3 hairlines + 52 = 283 */}
      <Skeleton className="h-70.75 rounded-2xl" />
    </LoadingRegion>
  );
}
