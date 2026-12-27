-- Additive migration: distinguish TEAM daily non-project tasks from PRIVATE personal inbox tasks
CREATE TYPE "TaskVisibility" AS ENUM ('PRIVATE', 'TEAM');

ALTER TABLE "tasks" ADD COLUMN "visibility" "TaskVisibility" NOT NULL DEFAULT 'PRIVATE';

-- Existing project-bound tasks are always team-visible
UPDATE "tasks" SET "visibility" = 'TEAM' WHERE "project_id" IS NOT NULL;

CREATE INDEX "tasks_project_id_visibility_idx" ON "tasks"("project_id", "visibility");
