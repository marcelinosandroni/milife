import { createClient } from "@supabase/supabase-js";
import { E2E_SKILLS_EMAIL, ensureE2eUser } from "./session";

/**
 * Fixed UUIDs for the /habilidades fixtures. Deterministic so parallel specs
 * (and browsers) that seed at the same time upsert the same 18 rows instead
 * of multiplying them — the page shows 12 skills for the E2E owner.
 */
const SKILL_IDS = [
  "eeeeeeee-0000-4000-8000-000000000101",
  "eeeeeeee-0000-4000-8000-000000000102",
  "eeeeeeee-0000-4000-8000-000000000103",
  "eeeeeeee-0000-4000-8000-000000000104",
  "eeeeeeee-0000-4000-8000-000000000105",
  "eeeeeeee-0000-4000-8000-000000000106",
  "eeeeeeee-0000-4000-8000-000000000107",
  "eeeeeeee-0000-4000-8000-000000000108",
  "eeeeeeee-0000-4000-8000-000000000109",
  "eeeeeeee-0000-4000-8000-000000000110",
  "eeeeeeee-0000-4000-8000-000000000111",
  "eeeeeeee-0000-4000-8000-000000000112",
] as const;

const EXPERIENCE_IDS = [
  "eeeeeeee-0000-4000-8000-000000000201",
  "eeeeeeee-0000-4000-8000-000000000202",
  "eeeeeeee-0000-4000-8000-000000000203",
  "eeeeeeee-0000-4000-8000-000000000204",
  "eeeeeeee-0000-4000-8000-000000000205",
  "eeeeeeee-0000-4000-8000-000000000206",
] as const;

const SKILL_FIXTURES: Array<{
  name: string;
  level: 1 | 2 | 3 | 4 | 5;
  description: string;
  evidence: string;
}> = [
  {
    name: "Sistemas Distribuídos & Event-Driven",
    level: 5,
    description: "Desenho de sistemas tolerantes a falha e entrega exactly-once.",
    evidence: "Projeto Ledger Core (2025) · Artigo: Outbox Pattern em Escala",
  },
  {
    name: "Go & Observabilidade",
    level: 4,
    description: "Serviços de alta vazão com tracing e métricas acionáveis.",
    evidence: "Gateway PIX v3 · 100M msgs/dia em produção",
  },
  {
    name: "PostgreSQL & Modelagem de Dados",
    level: 4,
    description: "Particionamento, índices e consistência transacional.",
    evidence: "Migração Ledger Core para particionamento por tenant",
  },
  {
    name: "Arquitetura Hexagonal & DDD",
    level: 4,
    description: "Fronteiras explícitas entre domínio e infraestrutura.",
    evidence: "PayStream: monólito → hexagonal (−68% incidentes)",
  },
  {
    name: "Kafka & Streaming de Dados",
    level: 4,
    description: "Pipelines idempotentes e replay seguro.",
    evidence: "Pipeline de 100M msgs/dia com exactly-once",
  },
  {
    name: "Liderança Técnica & Mentoria",
    level: 4,
    description: "Times pequenos com autonomia e alto padrão.",
    evidence: "Time de 8 engenheiros · 3 promoções em 2 anos",
  },
  {
    name: "Kubernetes & Infraestrutura Cloud",
    level: 3,
    description: "Deploy multi-região, custos e confiabilidade.",
    evidence: "Rollout multi-região ativo-ativo em staging",
  },
  {
    name: "TypeScript & Next.js",
    level: 3,
    description: "Produto próprio de ponta a ponta.",
    evidence: "milife OS (este app) · App Router + Supabase",
  },
  {
    name: "Finanças Pessoais & Investimentos",
    level: 3,
    description: "Carteira internacional e disciplina de aportes.",
    evidence: "Carteira 35% internacional · meta Q4 92%",
  },
  {
    name: "Escrita Técnica",
    level: 3,
    description: "Ensaios que explicam decisões de engenharia com clareza.",
    evidence: "Série Outbox Pattern em Escala · 4 posts",
  },
  {
    name: "Rust & WebAssembly",
    level: 2,
    description: "CLI tools e parsing de alto desempenho.",
    evidence: "Repo: log-slicer-rs (GitHub)",
  },
  {
    name: "Shell & Automação",
    level: 1,
    description: "Scripts de deploy e rotinas de manutenção.",
    evidence: "Scripts de deploy · 12 pipelines",
  },
];

const EXPERIENCE_FIXTURES: Array<{
  role: string;
  company: string;
  startYear: number;
  endYear: number | null;
  impact: string;
}> = [
  {
    role: "Staff Software Engineer",
    company: "FinCore",
    startYear: 2024,
    endYear: null,
    impact:
      "Liderança técnica da plataforma de liquidação com R$ 24M/ano economizados em infraestrutura cloud.",
  },
  {
    role: "Tech Lead",
    company: "PayStream",
    startYear: 2021,
    endYear: 2024,
    impact:
      "Migração de monólito para arquitetura hexagonal e redução de incidentes críticos em 68%.",
  },
  {
    role: "Senior Backend Engineer",
    company: "CloudOps",
    startYear: 2019,
    endYear: 2021,
    impact: "APIs de telemetria em tempo real e pipelines de ingestão distribuídos.",
  },
  {
    role: "Backend Engineer",
    company: "Banco Aurora",
    startYear: 2017,
    endYear: 2019,
    impact: "Microsserviços de pagamentos e conciliação financeira diária.",
  },
  {
    role: "Desenvolvedor Júnior",
    company: "LabWare",
    startYear: 2015,
    endYear: 2017,
    impact: "Sistemas de faturamento e integrações com parceiros.",
  },
  {
    role: "Estágio em Engenharia de Software",
    company: "Nuvem Labs",
    startYear: 2014,
    endYear: 2015,
    impact: "Automação de deploy e monitoramento interno.",
  },
];

function adminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRole = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceRole) {
    throw new Error("E2E needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY");
  }
  return createClient(url, serviceRole, {
    auth: { persistSession: false, autoRefreshToken: false },
    db: { schema: process.env.SUPABASE_DB_SCHEMA ?? "milife" },
  });
}

/** Upserts the 12 skills + 6 experiences the /habilidades E2E asserts. Idempotent. */
export async function seedSkillsScreenFixtures(): Promise<void> {
  const ownerId = await ensureE2eUser(E2E_SKILLS_EMAIL);
  const admin = adminClient();

  const skills = SKILL_FIXTURES.map((row, index) => ({
    id: SKILL_IDS[index],
    owner_id: ownerId,
    name: row.name,
    level: row.level,
    description: row.description,
    evidence: row.evidence,
    sort: index + 1,
  }));
  const { error: skillsError } = await admin
    .from("skills")
    .upsert(skills, { onConflict: "id" });
  if (skillsError) throw new Error(`skills seed failed: ${skillsError.message}`);

  const experiences = EXPERIENCE_FIXTURES.map((row, index) => ({
    id: EXPERIENCE_IDS[index],
    owner_id: ownerId,
    role: row.role,
    company: row.company,
    start_year: row.startYear,
    end_year: row.endYear,
    impact: row.impact,
    sort: index + 1,
  }));
  const { error: experiencesError } = await admin
    .from("experiences")
    .upsert(experiences, { onConflict: "id" });
  if (experiencesError) {
    throw new Error(`experiences seed failed: ${experiencesError.message}`);
  }
}
