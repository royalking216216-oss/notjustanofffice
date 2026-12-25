import type { ProjectTask } from "@/components/suite-context"

export const SEED_PROJECT_TASKS: ProjectTask[] = [
  { id: "T1", name: "Define project vision", phase: "Initiation", owner: "Leadership", duration: 3, start: "2026-10-05", status: "In progress", dependency: "", milestone: true, description: "Align the team on outcomes and decision owners." },
  { id: "T2", name: "Create project charter", phase: "Planning", owner: "Product", duration: 4, start: "2026-10-08", status: "Ready", dependency: "T1", milestone: false, description: "Document scope, success metrics, budget, and risks." },
  { id: "T3", name: "Map requirements", phase: "Planning", owner: "Design", duration: 6, start: "2026-10-12", status: "Not started", dependency: "T2", milestone: false, description: "Turn stakeholder needs into testable requirements." },
  { id: "T4", name: "Build first increment", phase: "Execution", owner: "Engineering", duration: 10, start: "2026-10-20", status: "Not started", dependency: "T3", milestone: false, description: "Deliver the smallest valuable working slice." },
  { id: "T5", name: "Quality review", phase: "Execution", owner: "Operations", duration: 5, start: "2026-11-02", status: "Not started", dependency: "T4", milestone: false, description: "Validate acceptance criteria and resolve critical defects." },
  { id: "T6", name: "Launch readiness", phase: "Launch", owner: "Marketing", duration: 4, start: "2026-11-09", status: "Not started", dependency: "T5", milestone: true, description: "Prepare communications, training, and release checklist." },
]
