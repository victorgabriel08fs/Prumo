"use client";

import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  type CSSProperties,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { Wordmark } from "@/components/brand/wordmark";
import { parseMoneyInput } from "@/components/planning/form/inputs";
import { actionErrorMessage } from "@/components/transactions/action-result";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { setCategoryArchivedAction } from "@/server/actions/categories";
import {
  createAccountAction,
  updatePreferencesAction,
} from "@/server/actions/planning";
import {
  AccountContent,
  type AccountDraft,
  AccountStage,
  type AccountType,
} from "./account-step";
import {
  CategoriesContent,
  CategoriesStage,
  type OnboardingCategory,
} from "./categories-step";
import { DoneContent, DoneStage } from "./done-step";
import { applyChange, categoryChanges } from "./model";
import { MonthContent, MonthStage, OTHER_DAY, START_DAYS } from "./month-step";
import { ONBOARDING_MOTION_VARS } from "./motion";
import { Progress } from "./progress";
import { Stage } from "./stage";
import { WelcomeContent, WelcomeStage } from "./welcome-step";

export type { OnboardingCategory };

type OnboardingFlowProps = {
  firstName: string;
  accountCount: number;
  monthStartDay: number;
  /** YYYY-MM of today, for the period example. */
  currentMonth: string;
  categories: OnboardingCategory[];
};

/** 5 is the final screen, outside the progress of 4. */
type Step = 1 | 2 | 3 | 4 | 5;
/** `dir` 0 is the first render: nothing slides in and the focus stays. */
type View = { step: Step; dir: 1 | -1 | 0 };

const NETWORK_ERROR = "Sem conexão. Tente de novo.";
const NAME_ERROR = "Dê um nome para a conta.";
const BALANCE_ERROR = "Use só números, como 1.234,56.";

/**
 * Onboarding (doc 02 §6.2). Cache Components keeps the page's state when the
 * person leaves (Activity); the key starts it over on a new visit.
 */
export function OnboardingFlow(props: OnboardingFlowProps) {
  const router = useRouter();
  return <Flow key={router.bfcacheId} {...props} />;
}

/**
 * Four steps with a progress indicator and "Pular", then a summary. Each step
 * saves as it goes (account, archived categories, month start), so leaving
 * halfway keeps what was done; finishing or skipping marks the onboarding as
 * done.
 */
function Flow({
  firstName,
  accountCount,
  monthStartDay,
  currentMonth,
  categories,
}: OnboardingFlowProps) {
  const router = useRouter();
  const ids = useId();
  const [view, setView] = useState<View>({ step: 1, dir: 0 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const footerRef = useRef<HTMLDivElement>(null);

  const [created, setCreated] = useState<AccountDraft | null>(null);
  const [accountName, setAccountName] = useState("Conta principal");
  const [accountType, setAccountType] = useState<AccountType>("checking");
  const [balance, setBalance] = useState<number | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [balanceError, setBalanceError] = useState<string | null>(null);

  // The first list only: saving refreshes the page, which drops the archived
  // ones, and going back must still be able to switch them on.
  const [list] = useState(() => categories);
  const [off, setOff] = useState<ReadonlySet<string>>(() => new Set());
  const [archived, setArchived] = useState<ReadonlySet<string>>(
    () => new Set(),
  );

  const preset = START_DAYS.find((day) => Number(day) === monthStartDay);
  const [startChoice, setStartChoice] = useState<string>(preset ?? OTHER_DAY);
  const [otherDay, setOtherDay] = useState(monthStartDay);
  const startDay = startChoice === OTHER_DAY ? otherDay : Number(startChoice);

  const { step, dir } = view;
  const existing = accountCount > 0 || created !== null;
  const nameId = `${ids}-name`;
  const balanceId = `${ids}-balance`;
  const formId = `${ids}-account`;

  useEffect(() => {
    if (view.dir === 0) return;
    titleRef.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [view]);

  // The button is disabled while it saves, which drops its focus: after an
  // error it comes back, in view, ready for another try.
  useEffect(() => {
    if (error && !busy) footerRef.current?.querySelector("button")?.focus();
  }, [error, busy]);

  function go(next: Step) {
    setError(null);
    setView({ step: next, dir: next > step ? 1 : -1 });
  }

  async function run(task: () => Promise<string | null>, next: Step | null) {
    setBusy(true);
    setError(null);
    try {
      const message = await task();
      if (message) {
        setError(message);
        return false;
      }
      if (next) go(next);
      return true;
    } catch {
      setError(NETWORK_ERROR);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function finish(withMonthStart: boolean) {
    const done = await run(
      async () =>
        actionErrorMessage(
          await updatePreferencesAction({
            onboardingDone: true,
            ...(withMonthStart ? { monthStartDay: startDay } : {}),
          }),
        ),
      withMonthStart ? 5 : null,
    );
    // Skipping leaves the page: no sheet is open here, a plain navigation.
    if (done && !withMonthStart) router.push("/inicio");
  }

  function saveAccount() {
    if (busy) return;
    if (existing) {
      go(3);
      return;
    }
    const name = accountName.trim();
    if (!name) {
      setNameError(NAME_ERROR);
      document.getElementById(nameId)?.focus();
      return;
    }
    // Text the field cannot read reports null, which would save as zero.
    const input = document.getElementById(balanceId) as HTMLInputElement | null;
    if (input && parseMoneyInput(input.value).kind === "invalid") {
      setBalanceError(BALANCE_ERROR);
      input.focus();
      return;
    }
    const draft = { name, type: accountType, balanceCents: balance ?? 0 };
    void run(async () => {
      const result = await createAccountAction({
        name: draft.name,
        type: draft.type,
        initialBalanceCents: draft.balanceCents,
      });
      const message = actionErrorMessage(result);
      if (!message) setCreated(draft);
      return message;
    }, 3);
  }

  function saveCategories() {
    const changes = categoryChanges(off, archived);
    if (changes.length === 0) {
      go(4);
      return;
    }
    void run(async () => {
      for (const change of changes) {
        const message = actionErrorMessage(
          await setCategoryArchivedAction(change),
        );
        if (message) return message;
        // One by one: if the next fails, this one is not sent again.
        setArchived((current) => applyChange(current, change));
      }
      return null;
    }, 4);
  }

  function toggle(id: string) {
    setOff((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  let stage: ReactNode;
  let body: ReactNode;
  let primary: ReactNode;
  // Each primary button has its own key: reusing the DOM node would turn the
  // click that changed the step into a submit of the next step's form.
  if (step === 1) {
    stage = <WelcomeStage />;
    body = <WelcomeContent firstName={firstName} titleRef={titleRef} />;
    primary = (
      <Button key="start" size="lg" className="w-full" onClick={() => go(2)}>
        Começar
      </Button>
    );
  } else if (step === 2) {
    stage = (
      <AccountStage
        account={
          created ??
          (accountCount > 0
            ? null
            : {
                name: accountName,
                type: accountType,
                balanceCents: balance ?? 0,
              })
        }
        accountCount={accountCount}
      />
    );
    body = (
      <AccountContent
        ids={{ name: nameId, type: `${ids}-type`, balance: balanceId }}
        formId={formId}
        existing={existing}
        name={accountName}
        nameError={nameError}
        type={accountType}
        balance={balance}
        balanceError={balanceError}
        onName={(value) => {
          setAccountName(value);
          setNameError(null);
        }}
        onType={setAccountType}
        onBalance={(value) => {
          setBalance(value);
          setBalanceError(null);
        }}
        onSubmit={saveAccount}
        titleRef={titleRef}
      />
    );
    primary = (
      <Button
        key="account"
        size="lg"
        className="w-full"
        loading={busy}
        type={existing ? "button" : "submit"}
        form={existing ? undefined : formId}
        onClick={existing ? () => go(3) : undefined}
      >
        Continuar
      </Button>
    );
  } else if (step === 3) {
    stage = <CategoriesStage categories={list} off={off} />;
    body = (
      <CategoriesContent
        categories={list}
        off={off}
        onToggle={toggle}
        titleRef={titleRef}
      />
    );
    primary = (
      <Button
        key="categories"
        size="lg"
        className="w-full"
        loading={busy}
        onClick={saveCategories}
      >
        Continuar
      </Button>
    );
  } else if (step === 4) {
    stage = <MonthStage month={currentMonth} startDay={startDay} />;
    body = (
      <MonthContent
        ids={{ start: `${ids}-start`, other: `${ids}-other` }}
        choice={startChoice}
        otherDay={otherDay}
        startDay={startDay}
        month={currentMonth}
        onChoice={setStartChoice}
        onOtherDay={setOtherDay}
        titleRef={titleRef}
      />
    );
    primary = (
      <Button
        key="month"
        size="lg"
        className="w-full"
        loading={busy}
        onClick={() => void finish(true)}
      >
        Concluir
      </Button>
    );
  } else {
    stage = <DoneStage />;
    body = (
      <DoneContent
        firstName={firstName}
        account={created}
        categoriesOn={list.filter((item) => !off.has(item.id)).length}
        startDay={startDay}
        month={currentMonth}
        titleRef={titleRef}
      />
    );
    primary = (
      <Button key="done" asChild size="lg" className="w-full">
        <Link href="/inicio" replace>
          Ir para o Início
        </Link>
      </Button>
    );
  }

  const enter = dir === 0 ? undefined : dir === 1 ? "forward" : "back";

  return (
    <div
      className="flex flex-1 flex-col gap-5 max-lg:[@media(max-height:699px)]:gap-3.5 lg:grid lg:min-h-[min(40rem,calc(100dvh-3rem))] lg:flex-none lg:grid-cols-[minmax(0,1fr)_minmax(0,440px)] lg:grid-rows-[auto_1fr_auto] lg:gap-x-12"
      style={ONBOARDING_MOTION_VARS as CSSProperties}
    >
      <p className="sr-only" aria-live="polite">
        {dir !== 0 && step < 5 ? `Passo ${step} de 4` : ""}
      </p>
      {/* With large text the dots go to a line of their own. */}
      <header className="@container lg:col-start-2 lg:row-start-1">
        <div className="grid min-h-11 grid-cols-[1fr_auto_1fr] items-center gap-x-[min(0.75rem,12px)] gap-y-2 @max-tight:grid-cols-[auto_1fr_auto]">
          {step === 5 ? (
            <Wordmark label="Prumo" className="col-start-2 h-6" />
          ) : (
            <>
              {step > 1 ? (
                <Button
                  variant="ghost"
                  size="sm"
                  className="col-start-1 row-start-1 -ml-[min(0.5rem,8px)] justify-self-start px-[min(0.875rem,14px)]"
                  disabled={busy}
                  onClick={() => go((step - 1) as Step)}
                >
                  <ChevronLeft aria-hidden="true" />
                  Voltar
                </Button>
              ) : null}
              <div className="col-start-2 row-start-1 @max-tight:col-span-3 @max-tight:col-start-1 @max-tight:row-start-2 @max-tight:justify-self-center">
                <Progress step={step} />
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="col-start-3 row-start-1 -mr-[min(0.5rem,8px)] justify-self-end px-[min(0.875rem,14px)]"
                disabled={busy}
                onClick={() => void finish(false)}
              >
                Pular
              </Button>
            </>
          )}
        </div>
      </header>

      <Stage
        size={step === 1 || step === 5 ? "hero" : "compact"}
        follow={step === 3}
      >
        <div
          key={step}
          data-onb-enter={step === 5 ? undefined : enter}
          className="flex w-full flex-1 flex-col"
        >
          {stage}
        </div>
      </Stage>

      <section
        key={step}
        data-onb-enter={enter}
        className="flex min-w-0 flex-col gap-5 lg:col-start-2 lg:row-start-2 lg:self-center"
      >
        {body}
      </section>

      <div
        ref={footerRef}
        className="mt-auto flex flex-col gap-3 lg:col-start-2 lg:row-start-3 lg:pt-3"
      >
        {error ? <FieldError id={`${ids}-error`}>{error}</FieldError> : null}
        {primary}
      </div>
    </div>
  );
}
