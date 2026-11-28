import { For, Show } from "solid-js";
import type { MessageMeta } from "../types";
import { formatTime } from "../utils/format";
import { AiCodeCard } from "./AiCodeCard";

export function EmailList(props: {
  mailboxAddress: string;
  messages: MessageMeta[];
  loading: boolean;
  selectedId: string | null;
  setSelectedId: (id: string) => void;
  hasMore?: boolean;
  loadingMore?: boolean;
  loadMoreError?: string;
  onLoadMore?: () => void;
  onMarkAllRead?: () => void;
  markingAllRead?: boolean;
}) {
  return (
    <section class="flex h-full min-w-0 flex-col border-r border-white/10 bg-white/0">
      <div class="flex shrink-0 items-center justify-between gap-2 border-b border-white/10 px-4 py-3 text-xs font-medium text-zinc-400">
        <span class="min-w-0 truncate">
          <Show when={props.mailboxAddress} fallback={"全部收件箱"}>
            {props.mailboxAddress}
          </Show>
        </span>
        <Show when={props.onMarkAllRead}>
          <button
            type="button"
            disabled={Boolean(props.markingAllRead)}
            class="spring-colors shrink-0 rounded-lg bg-white/5 px-2 py-1 text-[11px] font-semibold text-zinc-300 hover:bg-white/10 disabled:opacity-50"
            onClick={() => props.onMarkAllRead?.()}
          >
            {props.markingAllRead ? "处理中…" : "一键已读"}
          </button>
        </Show>
      </div>

      <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <Show when={!props.loading} fallback={<div class="px-4 py-6 text-sm text-zinc-500">加载中…</div>}>
          <Show when={props.messages.length > 0} fallback={<div class="px-4 py-6 text-sm text-zinc-500">暂无邮件</div>}>
            <For each={props.messages}>
              {(m) => {
                const code = m.aiCode;
                const service = m.aiService;
                const unread = () => !m.isRead;
                return (
                  <button
                    class="spring-colors block w-full border-b border-l-2 border-b-white/5 border-l-transparent px-4 py-3 text-left hover:bg-white/5"
                    classList={{ "bg-indigo-500/10 !border-l-indigo-400": props.selectedId === m.id }}
                    onClick={() => props.setSelectedId(m.id)}
                  >
                    <div class="flex items-center justify-between gap-2">
                      <div class="flex min-w-0 flex-1 items-center gap-2">
                        <Show when={unread()}>
                          <span class="h-2 w-2 shrink-0 rounded-full bg-indigo-400" title="未读" />
                        </Show>
                        <div
                          class="min-w-0 flex-1 truncate text-sm"
                          classList={{
                            "font-semibold text-zinc-100": unread(),
                            "font-normal text-zinc-300": !unread(),
                          }}
                        >
                          {m.subject || "(无主题)"}
                        </div>
                      </div>
                      <div class="shrink-0 text-xs text-zinc-500">{formatTime(m.receivedAt)}</div>
                    </div>
                    <div class="mt-1 flex items-baseline justify-between gap-2">
                      <div class="min-w-0 flex-1 truncate text-xs text-zinc-400">{m.fromName || m.fromAddress || ""}</div>
                      <Show when={code}>
                        <div class="shrink-0">
                          <AiCodeCard code={code || ""} service={service} size="sm" />
                        </div>
                      </Show>
                    </div>
                    <Show when={!props.mailboxAddress && m.toAddress}>
                      <div class="mt-1 truncate text-[11px] text-zinc-500">收件：{m.toAddress}</div>
                    </Show>
                    <Show when={m.snippet}>
                      <div class="mt-2 max-h-10 overflow-hidden text-ellipsis text-xs leading-relaxed text-zinc-500">
                        {m.snippet}
                      </div>
                    </Show>
                    <Show when={m.status === "FAILED"}>
                      <div class="mt-2 inline-flex rounded-lg bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold text-amber-200">
                        解析失败
                      </div>
                    </Show>
                  </button>
                );
              }}
            </For>

            <div class="flex flex-col items-center gap-2 p-3">
              <Show when={props.loadMoreError}>
                <div class="w-full rounded-xl border border-rose-500/20 bg-rose-500/10 px-3 py-2 text-center text-xs text-rose-200">
                  {props.loadMoreError}
                </div>
              </Show>
              <Show when={props.hasMore}>
                <button
                  type="button"
                  disabled={props.loadingMore}
                  class="spring-colors w-full rounded-2xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold text-zinc-300 hover:bg-white/10 disabled:opacity-60"
                  onClick={() => props.onLoadMore?.()}
                >
                  {props.loadingMore ? "加载中…" : "加载更早的邮件"}
                </button>
              </Show>
            </div>
          </Show>
        </Show>
      </div>
    </section>
  );
}