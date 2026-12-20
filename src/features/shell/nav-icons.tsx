import {
  Brain,
  CalendarDays,
  ChartLine,
  CircleCheck,
  Flag,
  Grid2x2,
  Inbox,
  Lightbulb,
  Repeat2,
  Terminal,
} from "lucide-react";
import type { ShellNavId } from "./shell-nav";

const NAV_ICONS: Record<ShellNavId, typeof CalendarDays> = {
  today: CalendarDays,
  inbox: Inbox,
  tasks: CircleCheck,
  ideas: Lightbulb,
  areas: Grid2x2,
  skills: Terminal,
  plans: Flag,
  review: Repeat2,
  assistant: Brain,
  insights: ChartLine,
};

/** One icon per destination, shared by the desktop sidebar and mobile tabs. */
export function ShellNavIcon({ id, className }: { id: ShellNavId; className?: string }) {
  const Icon = NAV_ICONS[id];
  return (
    <Icon aria-hidden="true" className={className ?? "h-[18px] w-[18px] shrink-0"} />
  );
}
