import type { Metadata } from "next";
import { Suspense } from "react";

import { AssistantScreen } from "@/features/assistant/AssistantScreen";
import { loadAssistantScreen } from "@/features/assistant/load-assistant";
import { Skeleton } from "@/shared/ui/skeleton";

export const metadata: Metadata = {
  title: "AI assistant",
  description: "Chat with the milife AI assistant.",
};

async function AssistantData() {
  const { messages, context } = await loadAssistantScreen();
  return <AssistantScreen initialMessages={messages} context={context} />;
}

function AssistantFallback() {
  return (
    <div className="flex flex-col gap-5" aria-busy="true">
      <div className="flex items-end justify-between gap-3">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-7 w-40" />
      </div>
      <Skeleton className="h-9 w-72 max-w-full" />
      <Skeleton className="h-[58vh] min-h-[24rem] w-full" />
    </div>
  );
}

export default function AssistantPage() {
  return (
    <Suspense fallback={<AssistantFallback />}>
      <AssistantData />
    </Suspense>
  );
}
