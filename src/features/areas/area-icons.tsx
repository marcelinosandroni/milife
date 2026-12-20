import {
  BookOpen,
  Briefcase,
  Circle,
  HeartPulse,
  Home,
  Landmark,
  type LucideIcon,
  Users,
} from "lucide-react";

/** Stitch screen 05 pillar glyphs, keyed by the stable area slug. */
const AREA_ICONS: Record<string, LucideIcon> = {
  carreira: Briefcase,
  estudos: BookOpen,
  saude: HeartPulse,
  financas: Landmark,
  relacoes: Users,
  casa: Home,
};

export function areaIcon(slug: string): LucideIcon {
  return AREA_ICONS[slug] ?? Circle;
}
