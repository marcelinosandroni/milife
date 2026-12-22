"use client";

import { Check, Copy, KeyRound, Trash2 } from "lucide-react";
import { type FormEvent, useCallback, useMemo, useState } from "react";
import { useLocale, useT } from "@/lib/i18n/client";
import type { McpAuditView, McpTokenView } from "@/lib/mcp/manage";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";

export interface McpTokensScreenProps {
  initialTokens: McpTokenView[];
  initialAudit: McpAuditView[];
}

interface CreateResponse {
  token?: string;
  record?: McpTokenView;
  error?: string;
}

function formatStamp(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "America/Sao_Paulo",
  }).format(new Date(iso));
}

/**
 * `/settings/mcp` — the signed-in owner manages MCP tokens: create (raw token
 * shown once with a copy button), list (name, scopes, created, last use,
 * status), revoke with confirmation, and recent audit entries. Talks only to
 * `/api/mcp/tokens` and `/api/mcp/audit`, which scope everything by session.
 */
export function McpTokensScreen({ initialTokens, initialAudit }: McpTokensScreenProps) {
  const t = useT();
  const locale = useLocale();

  const [tokens, setTokens] = useState<McpTokenView[]>(initialTokens);
  const [audit, setAudit] = useState<McpAuditView[]>(initialAudit);
  const [name, setName] = useState("");
  const [scopeRead, setScopeRead] = useState(true);
  const [scopeWrite, setScopeWrite] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdToken, setCreatedToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  const tokenNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const token of tokens) map.set(token.id, token.name);
    return map;
  }, [tokens]);

  const refreshAudit = useCallback(async () => {
    try {
      const response = await fetch("/api/mcp/audit", { credentials: "same-origin" });
      if (!response.ok) return;
      const body = (await response.json()) as { entries?: McpAuditView[] };
      if (Array.isArray(body.entries)) setAudit(body.entries);
    } catch {
      // Audit refresh is best-effort; the list above stays usable.
    }
  }, []);

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (creating) return;
    const scopes: string[] = [];
    if (scopeRead) scopes.push("read");
    if (scopeWrite) scopes.push("write");
    if (name.trim().length === 0 || scopes.length === 0) {
      setError(t("mcp.create.invalid"));
      return;
    }
    setCreating(true);
    setError(null);
    setCopied(false);
    try {
      const response = await fetch("/api/mcp/tokens", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: name.trim(), scopes }),
      });
      const body = (await response.json().catch(() => ({}))) as CreateResponse;
      if (!response.ok || !body.token || !body.record) {
        setError(
          response.status === 429 ? t("mcp.create.rateLimited") : t("mcp.create.error"),
        );
        return;
      }
      setCreatedToken(body.token);
      setTokens((current) => [body.record as McpTokenView, ...current]);
      setName("");
      setScopeRead(true);
      setScopeWrite(false);
      void refreshAudit();
    } catch {
      setError(t("mcp.create.error"));
    } finally {
      setCreating(false);
    }
  }

  async function handleCopy() {
    if (!createdToken) return;
    try {
      await navigator.clipboard.writeText(createdToken);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  async function handleRevoke(id: string) {
    if (revokingId) return;
    setRevokingId(id);
    setError(null);
    try {
      const response = await fetch(`/api/mcp/tokens/${encodeURIComponent(id)}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      const body = (await response.json().catch(() => ({}))) as { token?: McpTokenView };
      if (!response.ok || !body.token) {
        setError(t("mcp.list.revokeError"));
        return;
      }
      const updated = body.token;
      setTokens((current) => current.map((token) => (token.id === id ? updated : token)));
      setConfirmId(null);
    } catch {
      setError(t("mcp.list.revokeError"));
    } finally {
      setRevokingId(null);
    }
  }

  return (
    <section data-mcp-settings="" className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <p className="font-mono text-label-mono uppercase text-text-secondary">
          {t("mcp.eyebrow")}
        </p>
        <h1 className="text-headline-md font-semibold text-text-primary">
          {t("mcp.title")}
        </h1>
        <p className="max-w-2xl text-body-sm text-text-secondary">{t("mcp.subtitle")}</p>
      </div>

      {createdToken ? (
        <div
          data-mcp-created=""
          role="alert"
          className="flex flex-col gap-3 rounded-lg border border-primary-container/40 bg-surface-raised p-4"
        >
          <p className="text-body-md font-semibold text-text-primary">
            {t("mcp.created.heading")}
          </p>
          <p className="text-body-sm text-text-secondary">{t("mcp.created.warning")}</p>
          <div className="flex flex-col gap-2 md:flex-row md:items-center">
            <code
              data-mcp-created-token=""
              className="flex-1 break-all rounded-md border border-border-subtle bg-surface-base px-3 py-2 font-mono text-body-sm text-text-primary"
            >
              {createdToken}
            </code>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={handleCopy}>
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                {copied ? t("mcp.created.copied") : t("mcp.created.copy")}
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  setCreatedToken(null);
                  setCopied(false);
                }}
              >
                {t("mcp.created.dismiss")}
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      <form
        data-mcp-create-form=""
        onSubmit={handleCreate}
        className="flex flex-col gap-3 rounded-lg border border-border-subtle bg-surface-raised p-4"
      >
        <h2 className="text-body-md font-semibold text-text-primary">
          {t("mcp.create.heading")}
        </h2>
        <div className="flex flex-col gap-3 md:flex-row md:items-end">
          <label
            htmlFor="mcp-token-name"
            className="flex flex-1 flex-col gap-1 text-body-sm text-text-secondary"
          >
            {t("mcp.create.name")}
            <Input
              id="mcp-token-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={t("mcp.create.namePlaceholder")}
              maxLength={80}
              autoComplete="off"
            />
          </label>
          <fieldset className="flex items-center gap-4 pb-2 md:pb-3">
            <legend className="sr-only">{t("mcp.create.scopes")}</legend>
            <label className="flex items-center gap-2 text-body-sm text-text-primary">
              <input
                type="checkbox"
                checked={scopeRead}
                onChange={(event) => setScopeRead(event.target.checked)}
                className="h-4 w-4"
              />
              {t("mcp.create.scopeRead")}
            </label>
            <label className="flex items-center gap-2 text-body-sm text-text-primary">
              <input
                type="checkbox"
                checked={scopeWrite}
                onChange={(event) => setScopeWrite(event.target.checked)}
                className="h-4 w-4"
              />
              {t("mcp.create.scopeWrite")}
            </label>
          </fieldset>
          <Button type="submit" disabled={creating}>
            <KeyRound className="h-4 w-4" />
            {creating ? t("mcp.create.creating") : t("mcp.create.submit")}
          </Button>
        </div>
        {error ? (
          <p role="alert" data-mcp-error="" className="text-body-sm text-error">
            {error}
          </p>
        ) : null}
      </form>

      <div className="flex flex-col gap-3">
        <h2 className="text-body-md font-semibold text-text-primary">
          {t("mcp.list.heading")}
        </h2>
        {tokens.length === 0 ? (
          <p
            data-mcp-empty=""
            className="rounded-lg border border-border-subtle bg-surface-raised px-4 py-6 text-body-sm text-text-secondary"
          >
            {t("mcp.list.empty")}
          </p>
        ) : (
          <ul data-mcp-token-list="" className="flex flex-col gap-2">
            {tokens.map((token) => (
              <li
                key={token.id}
                data-mcp-token={token.id}
                className="flex flex-col gap-3 rounded-lg border border-border-subtle bg-surface-raised p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-body-md font-semibold text-text-primary">
                      {token.name}
                    </span>
                    {token.scopes.map((scope) => (
                      <Badge key={scope} variant="outline">
                        {scope}
                      </Badge>
                    ))}
                    <Badge variant={token.active ? "live" : "quiet"}>
                      {token.active ? t("mcp.list.active") : t("mcp.list.revoked")}
                    </Badge>
                  </div>
                  {token.active ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setConfirmId(token.id)}
                      disabled={revokingId === token.id}
                    >
                      <Trash2 className="h-4 w-4" />
                      {t("mcp.list.revoke")}
                    </Button>
                  ) : null}
                </div>
                <dl className="grid grid-cols-1 gap-1 text-body-sm text-text-secondary md:grid-cols-3">
                  <div>
                    <dt className="font-mono text-label-mono uppercase text-text-secondary">
                      {t("mcp.list.created")}
                    </dt>
                    <dd>{formatStamp(token.createdAt, locale)}</dd>
                  </div>
                  <div>
                    <dt className="font-mono text-label-mono uppercase text-text-secondary">
                      {t("mcp.list.lastUsed")}
                    </dt>
                    <dd>
                      {token.lastUsedAt
                        ? formatStamp(token.lastUsedAt, locale)
                        : t("mcp.list.never")}
                    </dd>
                  </div>
                  {token.revokedAt ? (
                    <div>
                      <dt className="font-mono text-label-mono uppercase text-text-secondary">
                        {t("mcp.list.revokedAt")}
                      </dt>
                      <dd>{formatStamp(token.revokedAt, locale)}</dd>
                    </div>
                  ) : null}
                </dl>
                {confirmId === token.id ? (
                  <div
                    data-mcp-confirm=""
                    className="flex flex-col gap-2 rounded-md border border-border-prominent bg-surface-base p-3 md:flex-row md:items-center md:justify-between"
                  >
                    <p className="text-body-sm text-text-primary">
                      {t("mcp.list.confirm")}
                    </p>
                    <div className="flex gap-2">
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => handleRevoke(token.id)}
                        disabled={revokingId === token.id}
                      >
                        {revokingId === token.id
                          ? t("mcp.list.revoking")
                          : t("mcp.list.confirmYes")}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setConfirmId(null)}
                        disabled={revokingId === token.id}
                      >
                        {t("mcp.list.confirmNo")}
                      </Button>
                    </div>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-body-md font-semibold text-text-primary">
            {t("mcp.audit.heading")}
          </h2>
          <Button variant="ghost" size="sm" onClick={() => void refreshAudit()}>
            {t("mcp.audit.refresh")}
          </Button>
        </div>
        {audit.length === 0 ? (
          <p
            data-mcp-audit-empty=""
            className="rounded-lg border border-border-subtle bg-surface-raised px-4 py-6 text-body-sm text-text-secondary"
          >
            {t("mcp.audit.empty")}
          </p>
        ) : (
          <ul
            data-mcp-audit-list=""
            className="flex flex-col divide-y divide-border-subtle rounded-lg border border-border-subtle bg-surface-raised"
          >
            {audit.map((entry) => (
              <li
                key={entry.id}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-body-sm"
              >
                <span className="font-mono text-text-primary">{entry.tool}</span>
                <span className="text-text-secondary">
                  {entry.tokenId
                    ? (tokenNames.get(entry.tokenId) ?? entry.tokenId)
                    : t("mcp.audit.unknownToken")}
                </span>
                <span className="text-text-secondary">
                  {formatStamp(entry.createdAt, locale)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="flex flex-col gap-1 rounded-lg border border-border-subtle bg-surface-raised p-4 text-body-sm text-text-secondary">
        <h2 className="text-body-md font-semibold text-text-primary">
          {t("mcp.cli.heading")}
        </h2>
        <p>{t("mcp.cli.hint")}</p>
        <code className="break-all font-mono text-body-sm text-text-primary">
          pnpm mcp:token list --email &lt;email&gt; · pnpm mcp:token create --name
          &lt;label&gt; --scopes read,write --email &lt;email&gt; · pnpm mcp:token revoke
          --id &lt;uuid&gt; · pnpm mcp:token audit --email &lt;email&gt;
        </code>
      </div>
    </section>
  );
}
