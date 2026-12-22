import type { Metadata } from "next";
import { Suspense } from "react";
import { loadMcpSettingsData } from "@/features/mcp/load-mcp-settings";
import { McpTokensScreen } from "@/features/mcp/McpTokensScreen";
import { Skeleton } from "@/shared/ui/skeleton";

export const metadata: Metadata = {
  title: "Tokens MCP",
  description: "Crie, revogue e audite os tokens MCP do milife.",
};

async function McpSettingsData() {
  const { tokens, audit } = await loadMcpSettingsData();
  return <McpTokensScreen initialTokens={tokens} initialAudit={audit} />;
}

function McpSettingsFallback() {
  return (
    <div className="flex flex-col gap-5" aria-busy="true">
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-28 w-full" />
      <Skeleton className="h-40 w-full" />
    </div>
  );
}

export default function McpSettingsPage() {
  return (
    <Suspense fallback={<McpSettingsFallback />}>
      <McpSettingsData />
    </Suspense>
  );
}
