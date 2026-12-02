-- Rotina como no Base44: status, prioridade, categorias, recorrências, plano do dia.
-- Converte os dados existentes: "done" vira status e a rotina padrão vira recorrência.

-- CreateEnum
CREATE TYPE "RoutineStatus" AS ENUM ('PENDING', 'IN_PROGRESS', 'DONE', 'SKIPPED');

-- CreateEnum
CREATE TYPE "RoutineFrequency" AS ENUM ('DAILY', 'WEEKDAYS', 'DAYS_OF_WEEK', 'WEEKLY', 'MONTHLY', 'INTERVAL');

-- CreateTable
CREATE TABLE "RoutineCategory" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "color" TEXT NOT NULL DEFAULT '#A66F7C',
    "icon" TEXT NOT NULL DEFAULT 'Circle',
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RoutineCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RoutineRecurrence" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "workspaceId" TEXT,
    "categoryId" TEXT,
    "taskId" TEXT,
    "title" TEXT NOT NULL,
    "startTime" TEXT,
    "endTime" TEXT,
    "notes" TEXT,
    "priority" "Priority" NOT NULL DEFAULT 'MEDIUM',
    "project" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "frequency" "RoutineFrequency" NOT NULL DEFAULT 'DAILY',
    "weekdays" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "dayOfMonth" INTEGER,
    "interval" INTEGER NOT NULL DEFAULT 1,
    "startDate" DATE NOT NULL,
    "endDate" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RoutineRecurrence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DayPlan" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "priorities" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "dayStart" TEXT NOT NULL DEFAULT '06:00',
    "dayEnd" TEXT NOT NULL DEFAULT '22:00',
    "notes" TEXT,
    "achievement" TEXT,
    "tomorrowPriority" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewNotes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DayPlan_pkey" PRIMARY KEY ("id")
);

-- AlterTable: novas colunas da atividade
ALTER TABLE "RoutineItem"
ADD COLUMN     "categoryId" TEXT,
ADD COLUMN     "completedAt" TIMESTAMP(3),
ADD COLUMN     "isExtra" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "movedTo" DATE,
ADD COLUMN     "originDate" DATE,
ADD COLUMN     "position" DOUBLE PRECISION NOT NULL DEFAULT 1440,
ADD COLUMN     "priority" "Priority" NOT NULL DEFAULT 'MEDIUM',
ADD COLUMN     "project" TEXT,
ADD COLUMN     "recurrenceId" TEXT,
ADD COLUMN     "removed" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "status" "RoutineStatus" NOT NULL DEFAULT 'PENDING',
ADD COLUMN     "taskId" TEXT;

-- Dados: "feito" vira CONCLUÍDA (com a última alteração como data de conclusão); o resto fica PENDENTE
UPDATE "RoutineItem" SET "status" = 'DONE', "completedAt" = "updatedAt" WHERE "done" = true;

-- Dados: posição no dia = minutos do início (sem horário fica no fim, 1440)
UPDATE "RoutineItem"
SET "position" = split_part("startTime", ':', 1)::int * 60 + split_part("startTime", ':', 2)::int
WHERE "startTime" ~ '^\d{2}:\d{2}$';

ALTER TABLE "RoutineItem" DROP COLUMN "done";

-- Dados: cada bloco da rotina padrão vira uma recorrência nos mesmos dias da semana.
-- Começa na data da migração, para não criar ocorrências em dias que já passaram.
INSERT INTO "RoutineRecurrence" ("id", "userId", "workspaceId", "title", "startTime", "endTime", "notes", "frequency", "weekdays", "startDate", "createdAt", "updatedAt")
SELECT "id", "userId", "workspaceId", "title", "startTime", "endTime", "notes", 'DAYS_OF_WEEK', "weekdays", CURRENT_DATE, "createdAt", "updatedAt"
FROM "RoutineTemplateItem";

-- DropForeignKey
ALTER TABLE "RoutineTemplateItem" DROP CONSTRAINT "RoutineTemplateItem_userId_fkey";

-- DropForeignKey
ALTER TABLE "RoutineTemplateItem" DROP CONSTRAINT "RoutineTemplateItem_workspaceId_fkey";

-- DropTable
DROP TABLE "RoutineTemplateItem";

-- CreateIndex
CREATE INDEX "RoutineCategory_userId_position_idx" ON "RoutineCategory"("userId", "position");

-- CreateIndex
CREATE INDEX "RoutineRecurrence_userId_idx" ON "RoutineRecurrence"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "DayPlan_userId_date_key" ON "DayPlan"("userId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "RoutineItem_recurrenceId_originDate_key" ON "RoutineItem"("recurrenceId", "originDate");

-- AddForeignKey
ALTER TABLE "RoutineCategory" ADD CONSTRAINT "RoutineCategory_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoutineRecurrence" ADD CONSTRAINT "RoutineRecurrence_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoutineRecurrence" ADD CONSTRAINT "RoutineRecurrence_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoutineRecurrence" ADD CONSTRAINT "RoutineRecurrence_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "RoutineCategory"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoutineRecurrence" ADD CONSTRAINT "RoutineRecurrence_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoutineItem" ADD CONSTRAINT "RoutineItem_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "RoutineCategory"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoutineItem" ADD CONSTRAINT "RoutineItem_recurrenceId_fkey" FOREIGN KEY ("recurrenceId") REFERENCES "RoutineRecurrence"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoutineItem" ADD CONSTRAINT "RoutineItem_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DayPlan" ADD CONSTRAINT "DayPlan_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
