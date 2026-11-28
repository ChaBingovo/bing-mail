import { For, Show, createMemo, createResource, createSignal } from "solid-js";
import type { AuthUser } from "../types";
import { DropdownSelect } from "./DropdownSelect";
import { TurnstileWidget } from "./TurnstileWidget";
import { useTheme } from "../context/ThemeContext";
import { encryptAuthPayload } from "../utils/payloadCrypto";

type SendProvider = "none" | "cloudflare" | "resend";

export function SetupView(props: {
  onInitialized: (user: AuthUser) => void;
}) {
  const theme = useTheme();
  const [step, setStep] = createSignal<1 | 2 | 3 | 4>(1);
  const [username, setUsername] = createSignal("");
  const [password, setPassword] = createSignal("");
  const [domainInput, setDomainInput] = createSignal("");
  const [mailboxLocal, setMailboxLocal] = createSignal("");
  const [selectedDomain, setSelectedDomain] = createSignal("");
  const [sendProvider, setSendProvider] = createSignal<SendProvider>("none");
  const [turnstileToken, setTurnstileToken] = createSignal("");
  const [turnstileResetNonce, setTurnstileResetNonce] = createSignal(0);
  const [loading, setLoading] = createSignal(false);
  const [error, setError] = createSignal("");

  const [turnstileCfg] = createResource(async () => {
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
  const needTurnstile = () => Boolean(turnstileCfg()?.mode !== "off" && turnstileCfg()?.siteKey);

  const [capabilities] = createResource(async () => {
    try {
      const res = await fetch("/api/setup/capabilities");
      if (!res.ok) return { cloudflare: false, resend: false };
      const data = (await res.json()) as { capabilities?: { cloudflare?: boolean; resend?: boolean } };
      return {
        cloudflare: Boolean(data.capabilities?.cloudflare),
        resend: Boolean(data.capabilities?.resend),
      };
    } catch {
      return { cloudflare: false, resend: false };
    }
  });

  const [domains, { refetch: refetchDomains }] = createResource(async () => {
    try {
      const res = await fetch("/api/domains");
      if (!res.ok) return [] as string[];
      const data = (await res.json()) as { domains: string[] };
      return Array.isArray(data.domains) ? data.domains : [];
    } catch {
      return [] as string[];
    }
  });

  const domainOptions = createMemo(() => {
    const items = [{ value: "", label: "选择域名" }];
    for (const d of domains() || []) {
      items.push({ value: d, label: d });
    }
    return items;
  });

  const init = async () => {
    setLoading(true);
    setError("");
    try {
      const encryptedAuth = await encryptAuthPayload({ password: password() });
      const res = await fetch("/api/setup/init", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          username: username().trim(),
          encryptedAuth,
          domain: selectedDomain().trim(),
          mailboxLocal: mailboxLocal().trim(),
          sendProvider: sendProvider(),
          turnstileToken: turnstileToken() || undefined,
        }),
      });
      if (!res.ok) {
        let msg = String(res.status);
        try {
          const data = (await res.clone().json()) as { error?: unknown };
          if (typeof data?.error === "string") msg = data.error;
        } catch {}
        throw new Error(msg);
      }
      const data = (await res.json()) as { user: AuthUser };
      props.onInitialized(data.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "初始化失败");
      setTurnstileResetNonce((n) => n + 1);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div class="flex h-dvh w-full items-center justify-center bg-zinc-950 p-6">
      <div class="mx-auto w-full max-w-md rounded-xl border border-white/10 bg-zinc-950/60 p-6 shadow-[0_0_0_1px_rgba(255,255,255,0.02)]">
        <div class="text-sm font-semibold tracking-wide text-zinc-100">初始化 Bingmail</div>
        <div class="mt-1 text-xs text-zinc-500">创建管理员账户 → 绑定域名 → 发信服务（可选）→ 分配主邮箱</div>

        <div class="mt-6 space-y-4">
          <Show when={step() === 1}>
            <div>
              <div class="text-xs font-medium text-zinc-400">管理员用户名</div>
              <input
                value={username()}
                onInput={(e) => setUsername(e.currentTarget.value)}
                placeholder="admin"
                class="mt-2 w-full rounded-md border border-white/10 bg-white/5 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              />
            </div>
            <div>
              <div class="text-xs font-medium text-zinc-400">管理员密码</div>
              <input
                value={password()}
                onInput={(e) => setPassword(e.currentTarget.value)}
                type="password"
                placeholder="••••••••"
                class="mt-2 w-full rounded-md border border-white/10 bg-white/5 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              />
            </div>
            <button
              disabled={loading()}
              class="w-full rounded-md bg-indigo-500/15 px-3 py-2 text-sm font-semibold text-indigo-200 hover:bg-indigo-500/20 disabled:opacity-60"
              onClick={() => setStep(2)}
            >
              下一步
            </button>
          </Show>

          <Show when={step() === 2}>
            <div>
              <div class="text-xs font-medium text-zinc-400">域名</div>
              <div class="mt-2 flex gap-2">
                <input
                  value={domainInput()}
                  onInput={(e) => setDomainInput(e.currentTarget.value)}
                  placeholder="example.com"
                  class="w-full rounded-md border border-white/10 bg-white/5 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                />
              </div>
            </div>
            <div class="flex gap-2">
              <button
                disabled={loading() || !domainInput().trim()}
                class="w-full rounded-md bg-indigo-500/15 px-3 py-2 text-sm font-semibold text-indigo-200 hover:bg-indigo-500/20 disabled:opacity-60"
                onClick={async () => {
                  const d = domainInput().trim().toLowerCase();
                  if (!d) return;
                  setLoading(true);
                  setError("");
                  try {
                    const res = await fetch("/api/setup/domains", {
                      method: "POST",
                      headers: { "content-type": "application/json" },
                      body: JSON.stringify({ domain: d }),
                    });
                    if (!res.ok) {
                      let msg = String(res.status);
                      try {
                        const data = (await res.clone().json()) as { error?: unknown };
                        if (typeof data?.error === "string") msg = data.error;
                      } catch {}
                      throw new Error(msg);
                    }
                    setSelectedDomain(d);
                    refetchDomains();
                    setStep(3);
                  } catch (err) {
                    setError(err instanceof Error ? err.message : "添加失败");
                  } finally {
                    setLoading(false);
                  }
                }}
              >
                下一步
              </button>
              <button
                class="w-full rounded-md bg-white/5 px-3 py-2 text-sm font-semibold text-zinc-200 hover:bg-white/10"
                onClick={() => setStep(1)}
              >
                上一步
              </button>
            </div>
          </Show>

          <Show when={step() === 3}>
            <div>
              <div class="text-xs font-medium text-zinc-400">发信服务配置（可选，可跳过）</div>
              <div class="mt-1 text-[11px] text-zinc-500">
                为域名 {selectedDomain() || domainInput().trim().toLowerCase() || "当前域名"} 选择发信商；若暂不配置，前端将隐藏写邮件入口。
              </div>
              <div class="mt-3 space-y-2">
                <button
                  type="button"
                  onClick={() => setSendProvider("none")}
                  class="w-full rounded-lg border px-3 py-2.5 text-left text-xs transition"
                  classList={{
                    "border-indigo-400/50 bg-indigo-500/15 text-indigo-100": sendProvider() === "none",
                    "border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10": sendProvider() !== "none",
                  }}
                >
                  <div class="font-semibold">暂不配置（仅收信）</div>
                  <div class="mt-0.5 text-[11px] text-zinc-400">稍后可在管理员设置中随时为各域名启用发信</div>
                </button>
                <button
                  type="button"
                  onClick={() => setSendProvider("cloudflare")}
                  class="w-full rounded-lg border px-3 py-2.5 text-left text-xs transition"
                  classList={{
                    "border-indigo-400/50 bg-indigo-500/15 text-indigo-100": sendProvider() === "cloudflare",
                    "border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10": sendProvider() !== "cloudflare",
                  }}
                >
                  <div class="flex items-center justify-between">
                    <span class="font-semibold">Cloudflare Email Service</span>
                    <span
                      class="rounded px-1.5 py-0.5 text-[10px]"
                      classList={{
                        "bg-emerald-500/15 text-emerald-300": Boolean(capabilities()?.cloudflare),
                        "bg-amber-500/15 text-amber-300": !capabilities()?.cloudflare,
                      }}
                    >
                      {capabilities()?.cloudflare ? "已检测到 EMAIL 绑定" : "需配置 EMAIL 绑定"}
                    </span>
                  </div>
                  <div class="mt-0.5 text-[11px] text-zinc-400">通过 Cloudflare Workers send_email 绑定发送</div>
                </button>
                <button
                  type="button"
                  onClick={() => setSendProvider("resend")}
                  class="w-full rounded-lg border px-3 py-2.5 text-left text-xs transition"
                  classList={{
                    "border-indigo-400/50 bg-indigo-500/15 text-indigo-100": sendProvider() === "resend",
                    "border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10": sendProvider() !== "resend",
                  }}
                >
                  <div class="flex items-center justify-between">
                    <span class="font-semibold">Resend</span>
                    <span
                      class="rounded px-1.5 py-0.5 text-[10px]"
                      classList={{
                        "bg-emerald-500/15 text-emerald-300": Boolean(capabilities()?.resend),
                        "bg-amber-500/15 text-amber-300": !capabilities()?.resend,
                      }}
                    >
                      {capabilities()?.resend ? "已检测到 RESEND_API_KEY" : "需在 Secrets Store 配置 RESEND_API_KEY"}
                    </span>
                  </div>
                  <div class="mt-0.5 text-[11px] text-zinc-400">通过 Resend REST API 发送（密钥由 Secrets Store 托管）</div>
                </button>
              </div>
            </div>
            <div class="flex gap-2">
              <button
                type="button"
                disabled={loading()}
                class="w-full rounded-md bg-indigo-500/15 px-3 py-2 text-sm font-semibold text-indigo-200 hover:bg-indigo-500/20 disabled:opacity-60"
                onClick={async () => {
                  const d = (selectedDomain() || domainInput()).trim().toLowerCase();
                  if (!d) {
                    setStep(4);
                    return;
                  }
                  setLoading(true);
                  setError("");
                  try {
                    const res = await fetch("/api/setup/domains", {
                      method: "POST",
                      headers: { "content-type": "application/json" },
                      body: JSON.stringify({ domain: d, sendProvider: sendProvider() }),
                    });
                    if (!res.ok) throw new Error(String(res.status));
                    setStep(4);
                  } catch (err) {
                    setError(err instanceof Error ? err.message : "保存失败");
                  } finally {
                    setLoading(false);
                  }
                }}
              >
                下一步
              </button>
              <button
                type="button"
                class="w-full rounded-md bg-white/5 px-3 py-2 text-sm font-semibold text-zinc-200 hover:bg-white/10"
                onClick={() => {
                  setSendProvider("none");
                  setError("");
                  setStep(4);
                }}
              >
                跳过
              </button>
              <button
                type="button"
                class="rounded-md bg-white/5 px-3 py-2 text-sm font-semibold text-zinc-400 hover:bg-white/10"
                onClick={() => setStep(2)}
              >
                上一步
              </button>
            </div>
          </Show>

          <Show when={step() === 4}>
            <div>
              <div class="text-xs font-medium text-zinc-400">主邮箱</div>
              <div class="mt-2 flex gap-2">
                <input
                  value={mailboxLocal()}
                  onInput={(e) => setMailboxLocal(e.currentTarget.value)}
                  placeholder="admin"
                  class="w-full rounded-md border border-white/10 bg-white/5 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                />
                <DropdownSelect
                  value={selectedDomain()}
                  options={domainOptions()}
                  placeholder="选择域名"
                  wrapperClass="relative shrink-0"
                  class="min-w-[140px]"
                  onChange={(v) => setSelectedDomain(v)}
                />
              </div>
            </div>

          <Show when={needTurnstile()}>
            <TurnstileWidget
              siteKey={turnstileCfg()?.siteKey || ""}
              theme={theme.resolvedTheme()}
              resetNonce={turnstileResetNonce()}
              onToken={setTurnstileToken}
            />
          </Show>

          <button
            disabled={loading() || (needTurnstile() && !turnstileToken())}
            class="w-full rounded-md bg-indigo-500/15 px-3 py-2 text-sm font-semibold text-indigo-200 hover:bg-indigo-500/20 disabled:opacity-60"
            onClick={init}
          >
            完成初始化
          </button>
          <button
            class="w-full rounded-md bg-white/5 px-3 py-2 text-sm font-semibold text-zinc-200 hover:bg-white/10"
            onClick={() => setStep(3)}
          >
            上一步
          </button>
          </Show>

          <Show when={error()}>
            <div class="rounded-md border border-rose-500/20 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              {error()}
            </div>
          </Show>
        </div>
      </div>
    </div>
  );
}
