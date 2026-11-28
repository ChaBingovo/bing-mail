import { Show, createEffect, createResource, createSignal, onCleanup } from "solid-js";
import { EmailList } from "./components/EmailList";
import { EmailViewer } from "./components/EmailViewer";
import { LoginCard } from "./components/LoginCard";
import { RegisterCard } from "./components/RegisterCard";
import { SetupView } from "./components/SetupView";
import { Sidebar } from "./components/Sidebar";
import { AdminSettingsView } from "./components/AdminSettingsView";
import { UserSettingsView } from "./components/UserSettingsView";
import { ComposeView } from "./components/ComposeView";
import { SentView } from "./components/SentView";
import { NotificationIsland } from "./components/NotificationIsland";
import { Spotlight } from "./components/Spotlight";
import { ThemeSwitcher } from "./components/ThemeSwitcher";
import { AppProvider, useApp } from "./context/AppContext";
import { ThemeProvider } from "./context/ThemeContext";
import { VisibilityProvider, useVisibility } from "./context/VisibilityContext";
import type { AuthUser, MessageDetail, MessageMeta, SentMessage } from "./types";
import { useMailboxSession } from "./hooks/useMailboxSession";
import { useInboxNotifications } from "./hooks/useInboxNotifications";
import { createMailSyncController } from "./services/mailSyncController";
import { createSpotlightActionBuilder } from "./services/spotlightActions";
import { buildForwardPrefill, buildReplyPrefill, parseRecipientsInput, type ComposePrefill } from "./utils/compose";
import { encryptAuthPayload } from "./utils/payloadCrypto";

function GuestView() {
  const app = useApp();
  const [tab, setTab] = createSignal<"login" | "register">("login");
  const [loading, setLoading] = createSignal(false);
  const [error, setError] = createSignal("");
  const [turnstileResetNonce, setTurnstileResetNonce] = createSignal(0);
  const [loginFailureTriggered, setLoginFailureTriggered] = createSignal(false);

  type SetupStatus = {
    ok: boolean;
    initialized: boolean;
    allowRegister: boolean;
    schemaReady: boolean;
    hasJwtSecret: boolean;
    httpStatus?: number;
  };

  const [setup, { refetch: refetchSetup }] = createResource(async (): Promise<SetupStatus> => {
    try {
      const res = await fetch("/api/setup/status");
      if (!res.ok) {
        return {
          ok: false,
          initialized: false,
          allowRegister: false,
          schemaReady: false,
          hasJwtSecret: false,
          httpStatus: res.status,
        };
      }
      const data = (await res.json()) as {
        initialized?: boolean;
        allowRegister?: boolean;
        schemaReady?: boolean;
        hasJwtSecret?: boolean;
      };
      return {
        ok: true,
        initialized: Boolean(data.initialized),
        allowRegister: Boolean(data.allowRegister),
        schemaReady: data.schemaReady !== false,
        hasJwtSecret: data.hasJwtSecret !== false,
      };
    } catch {
      return {
        ok: false,
        initialized: false,
        allowRegister: false,
        schemaReady: false,
        hasJwtSecret: false,
      };
    }
  });

  createEffect(() => {
    if (tab() !== "register") return;
    if (setup()?.allowRegister) return;
    setTab("login");
  });

  const [domains] = createResource(async () => {
    try {
      const res = await fetch("/api/domains");
      if (!res.ok) return [] as string[];
      const data = (await res.json()) as { domains: string[] };
      return Array.isArray(data.domains) ? data.domains : [];
    } catch {
      return [] as string[];
    }
  });

  const [turnstile] = createResource(async () => {
    try {
      const res = await fetch("/api/turnstile/config");
      if (!res.ok) return { mode: "off", siteKey: "" };
      const data = (await res.json()) as { mode?: string; siteKey?: string };
      return {
        mode: typeof data.mode === "string" ? data.mode : "off",
        siteKey: typeof data.siteKey === "string" ? data.siteKey : "",
      };
    } catch {
      return { mode: "off", siteKey: "" };
    }
  });

  const loginTurnstileRequired = () => {
    const cfg = turnstile();
    if (!cfg?.siteKey || cfg.mode === "off") return false;
    return cfg.mode === "always" || (cfg.mode === "on_failure" && loginFailureTriggered());
  };

  const registerTurnstileRequired = () => {
    const cfg = turnstile();
    return Boolean(cfg?.siteKey && cfg.mode !== "off");
  };

  const login = async (username: string, password: string, turnstileToken?: string) => {
    setLoading(true);
    setError("");
    try {
      const encryptedAuth = await encryptAuthPayload({ password });
      const data = await app.api.apiJson<{ user: AuthUser }>("/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username, encryptedAuth, turnstileToken }),
      });
      app.login(data.user);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "登录失败";
      if (msg === "turnstile_required" || msg === "turnstile_failed" || turnstile()?.mode === "on_failure") {
        setLoginFailureTriggered(true);
      }
      setTurnstileResetNonce((n) => n + 1);
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const register = async (
    username: string,
    password: string,
    mailboxLocal: string,
    domain: string,
    turnstileToken?: string,
  ) => {
    setLoading(true);
    setError("");
    try {
      const encryptedAuth = await encryptAuthPayload({ password });
      const data = await app.api.apiJson<{ user: AuthUser }>("/api/auth/register", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username, encryptedAuth, mailboxLocal, domain, turnstileToken }),
      });
      app.login(data.user);
    } catch (err) {
      setTurnstileResetNonce((n) => n + 1);
      setError(err instanceof Error ? err.message : "注册失败");
    } finally {
      setLoading(false);
    }
  };

  const setupErrorReason = () => {
    const s = setup();
    if (!s) return "";
    if (!s.ok) {
      return s.httpStatus
        ? `后端服务检测失败（HTTP ${s.httpStatus}），请检查 Worker 绑定（DB / R2 / Queue / DO）和部署日志。`
        : "无法连接后端 `/api/setup/status`，请稍后重试。";
    }
    if (!s.schemaReady) {
      return "D1 数据库尚未初始化表结构（未执行迁移）。请在 Workers Builds 的 Deploy command 中改为 `bun run deploy`，或执行 `npx wrangler d1 migrations apply DB --remote`。";
    }
    if (!s.hasJwtSecret) {
      return "尚未配置 `JWT_SECRET` Secret。请在 Cloudflare Worker 的 Settings → Variables and Secrets 中添加 `JWT_SECRET` 后重新部署或刷新。";
    }
    return "";
  };

  return (
    <div class="relative h-dvh w-full">
      <Show
        when={!setup.loading}
        fallback={
          <div class="flex h-dvh w-full items-center justify-center p-6">
            <div class="glass-panel rounded-2xl px-6 py-4 text-sm text-zinc-300">
              正在检查服务状态…
            </div>
          </div>
        }
      >
        <Show
          when={!setupErrorReason()}
          fallback={
            <div class="flex h-dvh w-full items-center justify-center p-6">
              <div class="glass-panel w-full max-w-lg rounded-2xl p-6 space-y-4">
                <div class="text-base font-semibold text-zinc-100">服务尚未就绪</div>
                <div class="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs leading-relaxed text-zinc-200">
                  {setupErrorReason()}
                </div>
                <div class="flex items-center justify-end">
                  <button
                    type="button"
                    class="rounded-md bg-indigo-500/15 px-4 py-2 text-sm font-semibold text-indigo-200 transition hover:bg-indigo-500/20"
                    onClick={() => void refetchSetup()}
                  >
                    重新检测
                  </button>
                </div>
              </div>
            </div>
          }
        >
          <Show
            when={setup()?.initialized === false}
            fallback={
              <div class="flex h-dvh w-full items-center justify-center p-6">
                <Show
                  when={tab() === "login"}
                  fallback={
                    <RegisterCard
                      onRegister={register}
                      domains={domains() || []}
                      onGoLogin={() => setTab("login")}
                      loading={loading()}
                      error={error()}
                      turnstileRequired={registerTurnstileRequired()}
                      turnstileSiteKey={turnstile()?.siteKey || ""}
                      turnstileResetNonce={turnstileResetNonce()}
                    />
                  }
                >
                  <LoginCard
                    onLogin={login}
                    showRegister={Boolean(setup()?.allowRegister)}
                    onGoRegister={() => setTab("register")}
                    loading={loading()}
                    error={error()}
                    turnstileRequired={loginTurnstileRequired()}
                    turnstileSiteKey={turnstile()?.siteKey || ""}
                    turnstileResetNonce={turnstileResetNonce()}
                  />
                </Show>
              </div>
            }
          >
            <SetupView onInitialized={(user) => app.login(user)} />
          </Show>
        </Show>
      </Show>
      <div class="fixed bottom-6 left-6 z-40">
        <ThemeSwitcher />
      </div>
    </div>
  );
}

function ConsoleView() {
  const app = useApp();
  const { isVisible } = useVisibility();

  const [spotlightOpen, setSpotlightOpen] = createSignal(false);
  const [mobileNavOpen, setMobileNavOpen] = createSignal(false);
  const [composePrefill, setComposePrefill] = createSignal<ComposePrefill | null>(null);
  const session = useMailboxSession(app, isVisible);
  const notifications = useInboxNotifications({
    mailboxAddress: () => session.mailboxAddress() || "",
    messages: () => session.messages() || [],
    readMarker: () => session.readMarker(),
    markerLoaded: () => session.readMarkerLoaded(),
  });

  const sync = createMailSyncController({
    getSessionKey: () => app.currentUser()?.id || "",
    getAddress: () => (session.mailboxAddress() || "").trim().toLowerCase(),
    getIsVisible: isVisible,
    apiJson: app.api.apiJson,
    onUnreadChange: (address, count) => app.setUnseen(address, count),
    onReadMarker: (since) => session.setReadMarker(Math.max(session.readMarker(), since)),
    onConnectionStateChange: session.setConnectionState,
    onHint: notifications.bumpHint,
    onRefetchRequested: () => session.refetchMessages(),
  });

  createEffect(() => {
    const address = (session.mailboxAddress() || "").trim().toLowerCase();
    isVisible();
    if (app.mode() === "user" && address) {
      sync.start();
      return;
    }
    sync.stop();
  });

  onCleanup(() => sync.stop());

  createEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      if (e.key.toLowerCase() !== "k") return;
      const el = document.activeElement as HTMLElement | null;
      const tag = (el?.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea" || (el as any)?.isContentEditable) return;
      e.preventDefault();
      setSpotlightOpen(true);
    };
    window.addEventListener("keydown", onKeyDown);
    onCleanup(() => window.removeEventListener("keydown", onKeyDown));
  });

  const canCompose = () => Boolean(session.mailboxAddress());

  const getSpotlightActions = createSpotlightActionBuilder({
    app,
    mailbox: () => session.mailboxAddress() || "",
    aliases: () => session.aliases()?.aliases || [],
    displayAddress: session.displayAddress,
    setDisplayAddress: session.setDisplayAddress,
    messages: () => session.messages() || [],
    canSend: canCompose,
  });

  /** Server-side FTS search for the Spotlight palette. */
  const searchMessages = async (q: string, opts: { advanced: boolean; allMailboxes: boolean }) => {
    const address = opts.allMailboxes
      ? "*"
      : (session.displayAddress() || session.mailboxAddress() || "").trim().toLowerCase();
    if (!address) return [];
    const params = new URLSearchParams({ address, q, limit: "20" });
    if (opts.advanced) params.set("mode", "advanced");
    const data = await app.api.apiJson<{ messages: MessageMeta[] }>(`/api/search?${params.toString()}`);
    return (data.messages || []).map((m) => ({
      key: `hit-${m.id}`,
      title: m.subject || "(无主题)",
      subtitle: m.fromName || m.fromAddress || "",
      right: "服务器",
      onPick: () => {
        app.setPage("inbox");
        app.setSelectedId(m.id);
      },
    }));
  };

  const startReply = (detail: MessageDetail) => {
    setComposePrefill(
      buildReplyPrefill({
        detail,
        text: session.text() || "",
        html: session.html() || "",
        fromAddress: detail.toAddress || session.displayAddress() || session.mailboxAddress() || "",
      }),
    );
    app.setPage("compose");
  };

  const startForward = (detail: MessageDetail) => {
    setComposePrefill(
      buildForwardPrefill({
        detail,
        text: session.text() || "",
        html: session.html() || "",
        fromAddress: detail.toAddress || session.displayAddress() || session.mailboxAddress() || "",
      }),
    );
    app.setPage("compose");
  };

  const startResend = (item: SentMessage) => {
    setComposePrefill({
      nonce: crypto.randomUUID(),
      mode: "resend",
      from: item.fromAddress,
      to: parseRecipientsInput(item.toAddress),
      subject: item.subject || "",
      body: item.snippet || "",
    });
    app.setPage("compose");
  };

  const sidebar = () => (
    <Sidebar
      user={app.currentUser()!}
      page={app.page()}
      setPage={app.setPage}
      mailbox={session.mailboxAddress() || ""}
      aliases={session.aliases()?.aliases || []}
      filterAddress={session.displayAddress()}
      onSelectFilter={(addr) => session.setDisplayAddress(addr)}
      currentUnseen={session.currentUnseen()}
      onRefresh={() => session.refetchMessages()}
      onLogout={() => app.logout()}
      onOpenSpotlight={() => setSpotlightOpen(true)}
      canSend={canCompose()}
      connectionState={session.connectionState()}
      onNavigate={() => setMobileNavOpen(false)}
    />
  );

  const mobilePageTitle = () => {
    const p = app.page();
    if (p === "compose") return "写邮件";
    if (p === "sent") return "已发邮件";
    if (p === "settings") return "账户设置";
    if (p === "admin") return "管理员设置";
    return session.displayAddress() || "收件箱";
  };

  return (
    <div class="relative h-dvh w-full overflow-hidden p-0 sm:p-4">
      <Show when={notifications.island()}>
        <NotificationIsland data={notifications.island()!} closing={notifications.islandClosing()} onClose={notifications.closeIsland} />
      </Show>
      <Spotlight
        open={spotlightOpen()}
        onClose={() => setSpotlightOpen(false)}
        getActions={getSpotlightActions}
        canSearchAllMailboxes={Boolean(app.currentUser()?.isAdmin)}
        search={searchMessages}
      />

      <div class="glass-shell flex h-full flex-col overflow-hidden rounded-none border-0 sm:rounded-[28px] sm:border">
        <header class="flex shrink-0 items-center justify-between gap-2 border-b border-white/10 bg-white/5 px-3 py-2.5 md:hidden">
          <div class="flex min-w-0 items-center gap-2">
            <button
              type="button"
              aria-label="打开菜单"
              class="pressable spring-colors flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-zinc-200 hover:bg-white/10"
              onClick={() => setMobileNavOpen(true)}
            >
              <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path stroke-linecap="round" d="M4 7h16M4 12h16M4 17h16" />
              </svg>
            </button>
            <div class="min-w-0 truncate text-sm font-semibold text-zinc-100">{mobilePageTitle()}</div>
            <Show when={session.currentUnseen() > 0}>
              <span class="shrink-0 rounded-full bg-rose-500/15 px-1.5 py-0.5 text-[11px] font-semibold text-rose-200">
                {session.currentUnseen()}
              </span>
            </Show>
          </div>
          <div class="flex shrink-0 items-center gap-1.5">
            <Show when={canCompose() && app.page() !== "compose"}>
              <button
                type="button"
                class="spring-colors rounded-xl bg-indigo-500/20 px-2.5 py-1.5 text-xs font-semibold text-indigo-100 hover:bg-indigo-500/30"
                onClick={() => app.setPage("compose")}
              >
                写邮件
              </button>
            </Show>
            <Show when={app.page() === "inbox"}>
              <button
                type="button"
                class="spring-colors rounded-xl bg-white/5 px-2.5 py-1.5 text-xs font-semibold text-zinc-200 hover:bg-white/10"
                onClick={() => session.refetchMessages()}
              >
                刷新
              </button>
            </Show>
            <span
              title={
                session.connectionState() === "connected"
                  ? "在线"
                  : session.connectionState() === "disconnected"
                    ? "离线"
                    : "繁忙"
              }
              class="ml-0.5 h-2 w-2 rounded-full"
              classList={{
                "bg-emerald-400": session.connectionState() === "connected",
                "bg-amber-400": session.connectionState() === "reconnecting",
                "bg-rose-500": session.connectionState() === "disconnected",
              }}
            />
          </div>
        </header>

        <div class="relative min-h-0 flex-1 overflow-hidden">
          <Show when={mobileNavOpen()}>
            <div class="fixed inset-0 z-40 flex md:hidden">
              <div
                class="fixed inset-0 bg-black/45 backdrop-blur-xs"
                onClick={() => setMobileNavOpen(false)}
              />
              <div class="mobile-drawer relative z-50 h-full w-[272px] max-w-[82vw] overflow-y-auto shadow-glass">
                {sidebar()}
              </div>
            </div>
          </Show>

          <Show
            when={app.page() === "inbox"}
            fallback={
              <div class="grid h-full grid-cols-1 gap-0 md:grid-cols-[240px_minmax(0,1fr)] xl:grid-cols-[264px_minmax(0,1fr)]">
                <div class="hidden h-full min-w-0 md:block">{sidebar()}</div>
                <Show when={app.page() === "compose"}>
                  <ComposeView
                    api={app.api}
                    userId={app.currentUser()?.id || ""}
                    mailbox={session.mailboxAddress() || ""}
                    aliases={session.aliases()?.aliases || []}
                    canSendExternal={session.canSend()}
                    sendableAddresses={session.sendableAddresses()}
                    prefill={composePrefill()}
                    onConsumePrefill={() => setComposePrefill(null)}
                    onOpenSent={() => app.setPage("sent")}
                  />
                </Show>
                <Show when={app.page() === "sent"}>
                  <SentView
                    api={app.api}
                    onResend={startResend}
                    onNewCompose={() => app.setPage("compose")}
                    canSend={canCompose()}
                  />
                </Show>
                <Show when={app.page() === "settings"}>
                  <UserSettingsView user={app.currentUser()!} api={app.api} />
                </Show>
                <Show when={app.page() === "admin"}>
                  <AdminSettingsView api={app.api} onDomainsChanged={() => void session.refetchMailbox()} />
                </Show>
              </div>
            }
          >
            <div class="grid h-full grid-cols-1 gap-0 md:grid-cols-[240px_minmax(280px,340px)_minmax(0,1fr)] xl:grid-cols-[264px_380px_minmax(0,1fr)]">
              <div class="hidden h-full min-w-0 md:block">{sidebar()}</div>

              <div class="h-full min-w-0" classList={{ "hidden md:block": Boolean(session.selectedId()) }}>
                <EmailList
                  mailboxAddress={session.displayAddress()}
                  messages={session.messages()}
                  loading={session.messagesLoading()}
                  selectedId={session.selectedId()}
                  setSelectedId={(id) => app.setSelectedId(id)}
                  hasMore={session.hasMore()}
                  loadingMore={session.loadingMore()}
                  loadMoreError={session.loadMoreError()}
                  onLoadMore={() => void session.loadMoreMessages()}
                  onMarkAllRead={() => void session.markAllRead()}
                  markingAllRead={session.markingAllRead()}
                />
              </div>

              <div class="h-full min-w-0" classList={{ "hidden md:block": !session.selectedId() }}>
                <EmailViewer
                  detail={session.detail() || null}
                  loading={session.detailLoading()}
                  error={session.detailError()}
                  html={session.html() || ""}
                  text={session.text() || ""}
                  onReply={canCompose() ? startReply : undefined}
                  onForward={canCompose() ? startForward : undefined}
                  onToggleRead={(id, read) => void session.toggleMessageRead(id, read)}
                  onRetry={(id) => session.retryMessage(id)}
                  onDelete={(id) => session.deleteMessage(id)}
                  onBack={() => app.setSelectedId(null)}
                />
              </div>
            </div>
          </Show>
        </div>
      </div>
    </div>
  );
}

function Root() {
  const app = useApp();
  return <Show when={app.mode() === "user"} fallback={<GuestView />}><ConsoleView /></Show>;
}

export default function App() {
  return (
    <ThemeProvider>
      <AppProvider>
        <VisibilityProvider>
          <Root />
        </VisibilityProvider>
      </AppProvider>
    </ThemeProvider>
  );
}
