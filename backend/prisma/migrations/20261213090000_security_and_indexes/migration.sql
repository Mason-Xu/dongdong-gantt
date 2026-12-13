-- Security hardening & performance indexes migration (additive, zero data loss)
ALTER TABLE "users" ADD COLUMN "token_version" INTEGER NOT NULL DEFAULT 0;

CREATE INDEX "subtasks_task_id_idx" ON "subtasks"("task_id");
CREATE INDEX "task_comments_task_id_idx" ON "task_comments"("task_id");
CREATE INDEX "attachments_stored_path_idx" ON "attachments"("stored_path");
CREATE INDEX "attachments_task_id_idx" ON "attachments"("task_id");
CREATE INDEX "attachments_comment_id_idx" ON "attachments"("comment_id");
CREATE INDEX "attachments_requirement_id_idx" ON "attachments"("requirement_id");
CREATE INDEX "task_audit_logs_actor_id_created_at_idx" ON "task_audit_logs"("actor_id", "created_at");
