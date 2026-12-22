import { expect, type Page, test } from "@playwright/test";
import { withGoldenFixture } from "./helpers/golden-fixture";
import { E2E_GOLDEN_EMAIL, reloadPage, signInWithMagicLink } from "./helpers/session";

const CAPTURE_TEXT = "Revisar proposta golden E2E";
const BLOCKERS = "Golden E2E: reuniões tardias na terça";
const DROPS = "Golden E2E: refatoração infinita";
const NEXT_WEEK = "Golden E2E: 2 blocos de estudo pela manhã";

async function setLocale(
  page: Page,
  baseURL: string | undefined,
  locale: string,
): Promise<void> {
  const origin = new URL(baseURL ?? "http://localhost:3000").origin;
  await page
    .context()
    .addCookies([{ name: "milife.locale", value: locale, url: origin }]);
}

async function mainNav(page: Page) {
  return page.getByRole("navigation", { name: "Navegação principal" });
}

async function navTo(page: Page, name: string): Promise<void> {
  await (await mainNav(page))
    .getByRole("link", { name: new RegExp(`^${name}(\\s|$)`) })
    .click();
}

test.describe("golden flow E2E (production build)", () => {
  test.describe.configure({ mode: "serial" });

  test("fluxo dourado: login → Hoje → capturar → triage no inbox → concluir tarefa com XP → revisão semanal → chat IA → insights", async ({
    page,
    baseURL,
  }) => {
    test.setTimeout(240_000);
    await page.setViewportSize({ width: 1440, height: 1024 });
    await setLocale(page, baseURL, "pt-BR");

    await withGoldenFixture(async ({ ownerId, admin }) => {
      // 1. Login lands on Hoje with the golden dashboard rendered.
      await signInWithMagicLink(page, baseURL, "/", E2E_GOLDEN_EMAIL, { fresh: true });
      await expect(page.getByTestId("today-screen")).toBeVisible();
      await expect(
        page.getByRole("heading", { level: 1, name: "Painel de Comando: Hoje" }),
      ).toBeVisible();
      await expect(page.getByTestId("today-priorities-count")).toHaveText(
        "1 / 3 concluídas",
      );
      await expect(page.getByTestId("today-priority")).toHaveCount(3);
      await expect(page.getByTestId("today-consistency-percent")).toHaveText("84%");
      await expect(page.getByTestId("today-habits-count")).toHaveText("3/4");
      await expect(page.getByTestId("today-area-card")).toHaveCount(6);
      const counters = page.locator("[data-counter]");
      await expect(counters.first()).toBeVisible();
      const nav = await mainNav(page);
      await expect(nav.locator('[data-counter="inbox"]')).toHaveText("07");
      // Sidebar "tasks" = open queue (14 active); the 16 weekly completions
      // live on the tasks screen, not in the counter.
      await expect(nav.locator('[data-counter="tasks"]')).toHaveText("14");
      await expect(nav.locator('[data-counter="ideas"]')).toHaveText("09");

      // 2. Capture from Hoje: overlay opens, saves, nav counter bumps 07 → 08.
      await page.getByTestId("today-capture-cta").click();
      const dialog = page.getByRole("dialog");
      await expect(dialog).toBeVisible();
      await dialog.getByRole("textbox", { name: "Nova captura" }).fill(CAPTURE_TEXT);
      await dialog.getByRole("button", { name: "Capturar", exact: true }).click();
      await expect(page.getByText("Capturado no Inbox")).toBeVisible();
      await expect(nav.locator('[data-counter="inbox"]')).toHaveText("08");

      // 3. Inbox: the fresh item is pending triage; turn it into a task.
      await navTo(page, "Inbox");
      await expect(page).toHaveURL(/\/inbox$/);
      await expect(page.getByRole("heading", { level: 1, name: "Inbox" })).toBeVisible();
      await expect(page.getByText("8 itens sem triagem")).toBeVisible();
      const inboxItem = page.locator("[data-inbox-item]", { hasText: CAPTURE_TEXT });
      await expect(inboxItem).toBeVisible();
      await inboxItem.getByRole("button", { name: "Tarefa", exact: true }).click();
      await expect(page.getByText("Item virou tarefa.")).toBeVisible();
      await expect(
        page.locator("[data-inbox-item]", { hasText: CAPTURE_TEXT }),
      ).toHaveCount(0);
      await expect(page.getByText("7 itens sem triagem")).toBeVisible();
      await expect(nav.locator('[data-counter="inbox"]')).toHaveText("07");

      const { data: createdTask, error: taskError } = await admin
        .from("tasks")
        .select("id, title, status, priority")
        .eq("owner_id", ownerId)
        .eq("title", CAPTURE_TEXT)
        .single();
      if (taskError || !createdTask) {
        throw new Error(`Triaged task missing: ${taskError?.message ?? "no row"}`);
      }
      expect(createdTask.status).toBe("pendente");
      expect(createdTask.priority).toBeNull();

      // 4. Tasks: the triaged task is listed (14 → 15), completes with +5 XP and moves to Concluída.
      await navTo(page, "Tarefas");
      await expect(page).toHaveURL(/\/tarefas$/);
      await expect(page.locator("[data-task-row]")).toHaveCount(16);
      await expect(
        page.getByRole("heading", { level: 1, name: "Tarefas por Área e Energia" }),
      ).toBeVisible();
      await expect(nav.locator('[data-counter="tasks"]')).toHaveText("15");
      const taskRow = page.locator(`[data-task-id="${createdTask.id}"]`);
      await expect(taskRow).toBeVisible();
      await taskRow.locator("[data-status-badge]").waitFor();
      await expect(
        page.getByRole("checkbox", { name: `Concluir: ${CAPTURE_TEXT}` }),
      ).toBeChecked({ checked: false });
      await page.getByRole("checkbox", { name: `Concluir: ${CAPTURE_TEXT}` }).click();
      await expect(page.getByText("Tarefa concluída · +5 XP")).toBeVisible();
      await expect(taskRow).toHaveAttribute("data-status", "concluida");
      await expect(taskRow.locator("[data-status-badge]")).toHaveText("Concluída");
      await expect(nav.locator('[data-counter="tasks"]')).toHaveText("14");
      await expect(page.locator("[data-task-row]")).toHaveCount(16);

      const { data: completedTask } = await admin
        .from("tasks")
        .select("status, completed_at")
        .eq("id", createdTask.id)
        .single();
      expect(completedTask?.status).toBe("concluida");
      expect(completedTask?.completed_at).not.toBeNull();
      const { data: xpRows } = await admin
        .from("xp_events")
        .select("kind, points")
        .eq("owner_id", ownerId)
        .eq("ref_id", createdTask.id);
      expect(xpRows).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ kind: "task_completed", points: 5 }),
        ]),
      );

      // 5. Weekly review: fill steps 2–4, save draft, finish and earn 50 XP.
      await navTo(page, "Revisão");
      await expect(page).toHaveURL(/\/revisao$/);
      await expect(
        page.getByRole("heading", { level: 1, name: "Revisão semanal" }),
      ).toBeVisible();
      await expect(page.getByTestId("review-status")).toHaveText("Rascunho");
      await expect(page.getByText("Etapa 1 de 4", { exact: true })).toBeVisible();
      await page.getByTestId("review-next").click();
      await expect(page.getByText("Etapa 2 de 4", { exact: true })).toBeVisible();
      await expect(page.getByTestId("review-save-state")).toHaveText("Rascunho salvo");
      await page.getByTestId("blockers-input").fill(BLOCKERS);
      await page.getByTestId("review-next").click();
      await expect(page.getByText("Etapa 3 de 4", { exact: true })).toBeVisible();
      await page.getByTestId("drops-input").fill(DROPS);
      await page.getByTestId("review-next").click();
      await expect(page.getByText("Etapa 4 de 4", { exact: true })).toBeVisible();
      await page.getByTestId("next-week-input").fill(NEXT_WEEK);
      await page.getByTestId("save-draft").click();
      await expect(page.getByTestId("review-save-state")).toHaveText("Rascunho salvo");
      await page.getByTestId("complete-review").click();
      await expect(page.getByTestId("review-status")).toHaveText("Concluída");
      const banner = page.getByTestId("review-complete-banner");
      await expect(banner).toBeVisible();
      await expect(banner).toContainText("Revisão concluída");
      const awarded = Number((await banner.innerText()).match(/\+(\d+) XP/)?.[1] ?? "0");
      expect(awarded).toBeGreaterThanOrEqual(50);
      const { data: doneReview } = await admin
        .from("reviews")
        .select("id, status, blockers, drops, next_week")
        .eq("owner_id", ownerId)
        .eq("status", "done")
        .single();
      expect(doneReview?.blockers).toBe(BLOCKERS);
      expect(doneReview?.drops).toBe(DROPS);
      expect(doneReview?.next_week).toBe(NEXT_WEEK);
      const { data: reviewXp } = await admin
        .from("xp_events")
        .select("kind, points")
        .eq("owner_id", ownerId)
        .eq("ref_id", doneReview?.id ?? "");
      expect(reviewXp).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ kind: "review_done", points: 50 }),
        ]),
      );

      // 6. AI chat: send a turn, get the deterministic persona answer with an action,
      //    and the thread survives a reload.
      await navTo(page, "IA");
      await expect(page).toHaveURL(/\/ia$/);
      await expect(
        page.getByRole("heading", { level: 1, name: "Assistente IA" }),
      ).toBeVisible();
      const assistantBody = page.locator('[data-role="assistant"] [data-message-body]');
      const userBody = page.locator('[data-role="user"] [data-message-body]');
      await expect(assistantBody).toHaveCount(0);
      await page
        .getByRole("textbox", { name: "Mensagem para a IA" })
        .fill("Como estão minhas prioridades hoje?");
      await page.getByRole("button", { name: "Enviar" }).click();
      await expect(userBody.first()).toContainText("Como estão minhas prioridades hoje?");
      await expect(assistantBody.first()).toContainText("Ação:", { timeout: 20_000 });
      await expect(assistantBody.first()).not.toBeEmpty();
      const { data: messages } = await admin
        .from("ai_messages")
        .select("role")
        .eq("owner_id", ownerId)
        .order("created_at", { ascending: true });
      expect(messages?.map((message) => message.role)).toEqual(["user", "assistant"]);
      await reloadPage(page);
      await expect(
        page.getByRole("heading", { level: 1, name: "Assistente IA" }),
      ).toBeVisible();
      await expect(userBody.first()).toContainText("Como estão minhas prioridades hoje?");
      await expect(assistantBody.first()).toContainText("Ação:");

      // 7. Insights: live numbers after the golden day (25+1 completed tasks → 4,0x).
      await navTo(page, "Insights");
      await expect(page).toHaveURL(/\/insights$/);
      await expect(
        page.getByRole("heading", { level: 1, name: "Insights" }),
      ).toBeVisible();
      await expect(page.locator('[data-testid^="insight-card-"]')).toHaveCount(4);
      await expect(page.getByTestId("insight-metric-procrastination")).toHaveText("4,0x");
      await expect(page.getByTestId("insight-metric-focus")).toHaveText("14h20m");
      await expect(page.getByTestId("insight-metric-idea-conversion")).toHaveText("22%");
      await expect(page.getByTestId("insight-metric-balance")).toHaveText("68/32");
      await expect(page.getByTestId("insights-diagnosis")).toBeVisible();
      await expect(page.getByTestId("insights-diagnosis-summary")).not.toBeEmpty();
    });
  });

  test("filtros de tarefas: área + energia combinam e limpam sem perder estado", async ({
    page,
    baseURL,
  }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1440, height: 1024 });
    await setLocale(page, baseURL, "pt-BR");

    await withGoldenFixture(async () => {
      await signInWithMagicLink(page, baseURL, "/tarefas", E2E_GOLDEN_EMAIL);
      await expect(page).toHaveURL(/\/tarefas$/);
      const rows = page.locator("[data-task-row]");
      await expect(rows).toHaveCount(15);

      const areaList = page.getByRole("listbox", { name: "Filtrar por área" });
      await expect(areaList.getByRole("option", { name: "Todas (15)" })).toHaveAttribute(
        "aria-selected",
        "true",
      );
      await areaList.getByRole("option", { name: "Carreira (4)" }).click();
      await expect(
        areaList.getByRole("option", { name: "Carreira (4)" }),
      ).toHaveAttribute("aria-selected", "true");
      await expect(rows).toHaveCount(4);
      for (const text of await rows.allTextContents()) {
        expect(text).toContain("Carreira");
      }

      const energyList = page.getByRole("listbox", { name: "Filtrar por energia" });
      await energyList.getByRole("option", { name: "Alta" }).click();
      await expect(rows).toHaveCount(1);
      await expect(areaList.getByRole("option", { name: "Casa (0)" })).toBeVisible();

      await areaList.getByRole("option", { name: "Todas (2)" }).click();
      await expect(rows).toHaveCount(2);
      await areaList.getByRole("option", { name: "Saúde (0)" }).click();
      await expect(rows).toHaveCount(0);
      await expect(
        page.getByRole("heading", { name: "Nenhuma tarefa com esses filtros." }),
      ).toBeVisible();
      await page.getByRole("button", { name: "Limpar filtros" }).click();
      await expect(rows).toHaveCount(15);
    });
  });

  test("troca de idioma: pt-BR ↔ en-US aplica na hora e persiste no reload", async ({
    page,
    baseURL,
  }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1440, height: 1024 });
    await setLocale(page, baseURL, "pt-BR");

    await withGoldenFixture(async () => {
      await signInWithMagicLink(page, baseURL, "/", E2E_GOLDEN_EMAIL);
      await expect(
        page.getByRole("heading", { level: 1, name: "Painel de Comando: Hoje" }),
      ).toBeVisible();
      await expect(
        page.getByRole("heading", { name: "Execução inegociável" }),
      ).toBeVisible();
      await expect(
        page.getByRole("heading", { name: "Consistência da semana" }),
      ).toBeVisible();

      await page.getByRole("button", { name: "English (US)" }).click();
      await expect(
        page.getByRole("heading", { level: 1, name: "Command Panel: Today" }),
      ).toBeVisible();
      await expect(
        page.getByRole("heading", { name: "Non-negotiable execution" }),
      ).toBeVisible();
      await expect(page.getByRole("heading", { name: "Week consistency" })).toBeVisible();
      await expect(
        page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", {
          name: "Today",
        }),
      ).toBeVisible();
      const cookiesAfterEn = await page.context().cookies();
      expect(
        cookiesAfterEn.find((cookie) => cookie.name === "milife.locale")?.value,
      ).toBe("en-US");

      await reloadPage(page);
      await expect(
        page.getByRole("heading", { level: 1, name: "Command Panel: Today" }),
      ).toBeVisible();
      await expect(
        page.getByRole("heading", { name: "Non-negotiable execution" }),
      ).toBeVisible();

      await page.getByRole("button", { name: "Português (Brasil)" }).click();
      await expect(
        page.getByRole("heading", { level: 1, name: "Painel de Comando: Hoje" }),
      ).toBeVisible();
      await expect(
        page.getByRole("heading", { name: "Execução inegociável" }),
      ).toBeVisible();
      await reloadPage(page);
      await expect(
        page.getByRole("heading", { level: 1, name: "Painel de Comando: Hoje" }),
      ).toBeVisible();
    });
  });

  test("rotas protegidas: sem sessão cai em /login?next=… (e /landing segue pública)", async ({
    page,
  }) => {
    const protectedPaths = [
      "/",
      "/inbox",
      "/tarefas",
      "/ideias",
      "/areas",
      "/habilidades",
      "/planos",
      "/revisao",
      "/ia",
      "/insights",
    ];
    for (const path of protectedPaths) {
      await page.goto(path, { waitUntil: "domcontentloaded" });
      await expect(page).toHaveURL(
        (url) => url.pathname === "/login" && url.searchParams.get("next") === path,
      );
      await expect(page.getByRole("heading", { level: 1, name: "Entrar" })).toBeVisible();
      await expect(page.getByRole("textbox", { name: "E-mail" })).toBeVisible();
    }

    await page.goto("/landing", { waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL(/\/landing$/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  });
});
