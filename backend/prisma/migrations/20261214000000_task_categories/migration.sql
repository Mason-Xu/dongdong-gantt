-- Additive migration: project task parent/child categories (WBS tree up to 3 levels)
CREATE TABLE "task_categories" (
    "id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "parent_id" TEXT,
    "name" TEXT NOT NULL,
    "color" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_by_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "task_categories_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "tasks" ADD COLUMN "category_id" TEXT;

CREATE INDEX "task_categories_project_id_parent_id_sort_order_idx" ON "task_categories"("project_id", "parent_id", "sort_order");
CREATE INDEX "tasks_project_id_category_id_idx" ON "tasks"("project_id", "category_id");

ALTER TABLE "task_categories" ADD CONSTRAINT "task_categories_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "task_categories" ADD CONSTRAINT "task_categories_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "task_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "task_categories" ADD CONSTRAINT "task_categories_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "task_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;
