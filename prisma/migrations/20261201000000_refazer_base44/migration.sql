-- Gabi OS refeito com base no app do Base44: entram os Roteiros e saem os módulos
-- Finanças, Remuneração TURBO, Financeiro Mentoria, Resultados, CRM, Mentorados,
-- Conteúdo, MAAS, Relatórios e Notificações (com os dados deles).

-- CreateEnum
CREATE TYPE "ScriptFormat" AS ENUM ('REELS', 'CAROUSEL', 'STORIES', 'POST', 'YOUTUBE', 'OTHER');

-- CreateEnum
CREATE TYPE "ScriptStatus" AS ENUM ('IDEA', 'WRITTEN', 'RECORDED', 'POSTED');

-- CreateTable
CREATE TABLE "Script" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "hook" TEXT,
    "body" TEXT,
    "format" "ScriptFormat" NOT NULL DEFAULT 'REELS',
    "status" "ScriptStatus" NOT NULL DEFAULT 'IDEA',
    "postDate" DATE,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Script_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Script_workspaceId_postDate_idx" ON "Script"("workspaceId", "postDate");

-- AddForeignKey
ALTER TABLE "Script" ADD CONSTRAINT "Script_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ─── Conteúdos viram roteiros ────────────────────────────────────
-- Cada conteúdo existente vira um roteiro com o mesmo id, para que anexos e
-- vínculos de anotações continuem apontando para ele.
INSERT INTO "Script" ("id", "workspaceId", "title", "hook", "body", "format", "status", "postDate", "deletedAt", "createdAt", "updatedAt")
SELECT
  ci."id",
  ci."workspaceId",
  ci."title",
  NULLIF(btrim(ci."hook"), ''),
  NULLIF(concat_ws(E'\n\n',
    NULLIF(btrim(ci."script"), ''),
    CASE WHEN NULLIF(btrim(ci."cta"), '') IS NOT NULL THEN 'Chamada para ação: ' || btrim(ci."cta") END,
    CASE WHEN NULLIF(btrim(ci."notes"), '') IS NOT NULL THEN 'Observações: ' || btrim(ci."notes") END
  ), ''),
  (CASE
    WHEN ci."format" IS NULL THEN 'REELS'
    WHEN ci."format" IN ('REELS', 'CAROUSEL', 'STORIES') THEN ci."format"
    WHEN ci."format" = 'STATIC' THEN 'POST'
    WHEN ci."format" = 'VIDEO' THEN 'YOUTUBE'
    ELSE 'OTHER'
  END)::"ScriptFormat",
  (CASE
    WHEN cs."isPublished" OR ci."publishedAt" IS NOT NULL THEN 'POSTED'
    WHEN cs."isScheduled" OR cs."name" ILIKE '%gravado%' OR cs."name" ILIKE '%edi__o%' OR cs."name" ILIKE 'revis_o final%' OR cs."name" = 'Aprovado' THEN 'RECORDED'
    WHEN NULLIF(btrim(ci."script"), '') IS NOT NULL THEN 'WRITTEN'
    ELSE 'IDEA'
  END)::"ScriptStatus",
  (COALESCE(ci."publishedAt", ci."publishDate") AT TIME ZONE 'UTC' AT TIME ZONE 'America/Sao_Paulo')::date,
  ci."deletedAt",
  ci."createdAt",
  ci."updatedAt"
FROM "ContentItem" ci
JOIN "ContentStatus" cs ON cs."id" = ci."statusId";

UPDATE "Attachment" SET "entityType" = 'script' WHERE "entityType" = 'content';
UPDATE "NoteLink" SET "entityType" = 'script' WHERE "entityType" = 'content';

-- Anexos e vínculos de módulos apagados (mentorados e leads)
DELETE FROM "Attachment" WHERE "entityType" IN ('mentee', 'lead');
DELETE FROM "NoteLink" WHERE "entityType" IN ('mentee', 'lead');

-- Permissões de equipe dos módulos apagados
UPDATE "WorkspaceMember" SET "modules" = array_remove(array_remove(array_remove("modules", 'finance'), 'crm'), 'mentees');
UPDATE "Invitation" SET "modules" = array_remove(array_remove(array_remove("modules", 'finance'), 'crm'), 'mentees');

-- ─── Remoção dos módulos Finanças, Remuneração, CRM, Mentorados, Conteúdo, MAAS e Notificações ───
-- DropForeignKey
ALTER TABLE "BonusRule" DROP CONSTRAINT "BonusRule_goalId_fkey";

-- DropForeignKey
ALTER TABLE "BonusRule" DROP CONSTRAINT "BonusRule_workspaceId_fkey";

-- DropForeignKey
ALTER TABLE "CardInvoice" DROP CONSTRAINT "CardInvoice_cardId_fkey";

-- DropForeignKey
ALTER TABLE "CardPurchase" DROP CONSTRAINT "CardPurchase_cardId_fkey";

-- DropForeignKey
ALTER TABLE "CardPurchase" DROP CONSTRAINT "CardPurchase_categoryId_fkey";

-- DropForeignKey
ALTER TABLE "CompensationRecord" DROP CONSTRAINT "CompensationRecord_bonusRuleId_fkey";

-- DropForeignKey
ALTER TABLE "CompensationRecord" DROP CONSTRAINT "CompensationRecord_workspaceId_fkey";

-- DropForeignKey
ALTER TABLE "ContentItem" DROP CONSTRAINT "ContentItem_profileId_fkey";

-- DropForeignKey
ALTER TABLE "ContentItem" DROP CONSTRAINT "ContentItem_statusId_fkey";

-- DropForeignKey
ALTER TABLE "ContentItem" DROP CONSTRAINT "ContentItem_workspaceId_fkey";

-- DropForeignKey
ALTER TABLE "ContentMetric" DROP CONSTRAINT "ContentMetric_contentItemId_fkey";

-- DropForeignKey
ALTER TABLE "ContentReference" DROP CONSTRAINT "ContentReference_profileId_fkey";

-- DropForeignKey
ALTER TABLE "ContentReference" DROP CONSTRAINT "ContentReference_workspaceId_fkey";

-- DropForeignKey
ALTER TABLE "ContentStatus" DROP CONSTRAINT "ContentStatus_workspaceId_fkey";

-- DropForeignKey
ALTER TABLE "CreditCard" DROP CONSTRAINT "CreditCard_paymentAccountId_fkey";

-- DropForeignKey
ALTER TABLE "CreditCard" DROP CONSTRAINT "CreditCard_workspaceId_fkey";

-- DropForeignKey
ALTER TABLE "FinancialAccount" DROP CONSTRAINT "FinancialAccount_workspaceId_fkey";

-- DropForeignKey
ALTER TABLE "FinancialCategory" DROP CONSTRAINT "FinancialCategory_parentId_fkey";

-- DropForeignKey
ALTER TABLE "FinancialCategory" DROP CONSTRAINT "FinancialCategory_workspaceId_fkey";

-- DropForeignKey
ALTER TABLE "FinancialTransaction" DROP CONSTRAINT "FinancialTransaction_accountId_fkey";

-- DropForeignKey
ALTER TABLE "FinancialTransaction" DROP CONSTRAINT "FinancialTransaction_categoryId_fkey";

-- DropForeignKey
ALTER TABLE "FinancialTransaction" DROP CONSTRAINT "FinancialTransaction_compensationRecordId_fkey";

-- DropForeignKey
ALTER TABLE "FinancialTransaction" DROP CONSTRAINT "FinancialTransaction_importBatchId_fkey";

-- DropForeignKey
ALTER TABLE "FinancialTransaction" DROP CONSTRAINT "FinancialTransaction_receivableId_fkey";

-- DropForeignKey
ALTER TABLE "FinancialTransaction" DROP CONSTRAINT "FinancialTransaction_workspaceId_fkey";

-- DropForeignKey
ALTER TABLE "ImportBatch" DROP CONSTRAINT "ImportBatch_accountId_fkey";

-- DropForeignKey
ALTER TABLE "ImportBatch" DROP CONSTRAINT "ImportBatch_userId_fkey";

-- DropForeignKey
ALTER TABLE "ImportBatch" DROP CONSTRAINT "ImportBatch_workspaceId_fkey";

-- DropForeignKey
ALTER TABLE "Installment" DROP CONSTRAINT "Installment_invoiceId_fkey";

-- DropForeignKey
ALTER TABLE "Installment" DROP CONSTRAINT "Installment_purchaseId_fkey";

-- DropForeignKey
ALTER TABLE "Lead" DROP CONSTRAINT "Lead_menteeId_fkey";

-- DropForeignKey
ALTER TABLE "Lead" DROP CONSTRAINT "Lead_programId_fkey";

-- DropForeignKey
ALTER TABLE "Lead" DROP CONSTRAINT "Lead_stageId_fkey";

-- DropForeignKey
ALTER TABLE "Lead" DROP CONSTRAINT "Lead_workspaceId_fkey";

-- DropForeignKey
ALTER TABLE "LeadActivity" DROP CONSTRAINT "LeadActivity_leadId_fkey";

-- DropForeignKey
ALTER TABLE "MaasArea" DROP CONSTRAINT "MaasArea_userId_fkey";

-- DropForeignKey
ALTER TABLE "MaasAssessment" DROP CONSTRAINT "MaasAssessment_userId_fkey";

-- DropForeignKey
ALTER TABLE "MaasScore" DROP CONSTRAINT "MaasScore_areaId_fkey";

-- DropForeignKey
ALTER TABLE "MaasScore" DROP CONSTRAINT "MaasScore_assessmentId_fkey";

-- DropForeignKey
ALTER TABLE "Mentee" DROP CONSTRAINT "Mentee_programId_fkey";

-- DropForeignKey
ALTER TABLE "Mentee" DROP CONSTRAINT "Mentee_workspaceId_fkey";

-- DropForeignKey
ALTER TABLE "MenteeGoal" DROP CONSTRAINT "MenteeGoal_menteeId_fkey";

-- DropForeignKey
ALTER TABLE "MenteeMaterial" DROP CONSTRAINT "MenteeMaterial_menteeId_fkey";

-- DropForeignKey
ALTER TABLE "MenteeTimelineEntry" DROP CONSTRAINT "MenteeTimelineEntry_menteeId_fkey";

-- DropForeignKey
ALTER TABLE "MentoringSession" DROP CONSTRAINT "MentoringSession_menteeId_fkey";

-- DropForeignKey
ALTER TABLE "MentorshipProgram" DROP CONSTRAINT "MentorshipProgram_workspaceId_fkey";

-- DropForeignKey
ALTER TABLE "Notification" DROP CONSTRAINT "Notification_userId_fkey";

-- DropForeignKey
ALTER TABLE "Notification" DROP CONSTRAINT "Notification_workspaceId_fkey";

-- DropForeignKey
ALTER TABLE "NotificationPreference" DROP CONSTRAINT "NotificationPreference_userId_fkey";

-- DropForeignKey
ALTER TABLE "PipelineStage" DROP CONSTRAINT "PipelineStage_workspaceId_fkey";

-- DropForeignKey
ALTER TABLE "ProfileMetricSnapshot" DROP CONSTRAINT "ProfileMetricSnapshot_profileId_fkey";

-- DropForeignKey
ALTER TABLE "Receivable" DROP CONSTRAINT "Receivable_accountId_fkey";

-- DropForeignKey
ALTER TABLE "Receivable" DROP CONSTRAINT "Receivable_saleId_fkey";

-- DropForeignKey
ALTER TABLE "Sale" DROP CONSTRAINT "Sale_leadId_fkey";

-- DropForeignKey
ALTER TABLE "Sale" DROP CONSTRAINT "Sale_menteeId_fkey";

-- DropForeignKey
ALTER TABLE "Sale" DROP CONSTRAINT "Sale_programId_fkey";

-- DropForeignKey
ALTER TABLE "Sale" DROP CONSTRAINT "Sale_workspaceId_fkey";

-- DropForeignKey
ALTER TABLE "SocialConnection" DROP CONSTRAINT "SocialConnection_userId_fkey";

-- DropForeignKey
ALTER TABLE "SocialProfile" DROP CONSTRAINT "SocialProfile_connectionId_fkey";

-- DropForeignKey
ALTER TABLE "SocialProfile" DROP CONSTRAINT "SocialProfile_workspaceId_fkey";

-- DropForeignKey
ALTER TABLE "Task" DROP CONSTRAINT "Task_menteeId_fkey";

-- DropForeignKey
ALTER TABLE "Transfer" DROP CONSTRAINT "Transfer_cardInvoiceId_fkey";

-- DropForeignKey
ALTER TABLE "Transfer" DROP CONSTRAINT "Transfer_fromAccountId_fkey";

-- DropForeignKey
ALTER TABLE "Transfer" DROP CONSTRAINT "Transfer_fromWorkspaceId_fkey";

-- DropForeignKey
ALTER TABLE "Transfer" DROP CONSTRAINT "Transfer_toAccountId_fkey";

-- DropForeignKey
ALTER TABLE "Transfer" DROP CONSTRAINT "Transfer_toWorkspaceId_fkey";

-- DropIndex
DROP INDEX "Task_menteeId_idx";

-- AlterTable
ALTER TABLE "Task" DROP COLUMN "menteeId";

-- DropTable
DROP TABLE "BonusRule";

-- DropTable
DROP TABLE "CardInvoice";

-- DropTable
DROP TABLE "CardPurchase";

-- DropTable
DROP TABLE "CompensationRecord";

-- DropTable
DROP TABLE "ContentItem";

-- DropTable
DROP TABLE "ContentMetric";

-- DropTable
DROP TABLE "ContentReference";

-- DropTable
DROP TABLE "ContentStatus";

-- DropTable
DROP TABLE "CreditCard";

-- DropTable
DROP TABLE "FinancialAccount";

-- DropTable
DROP TABLE "FinancialCategory";

-- DropTable
DROP TABLE "FinancialTransaction";

-- DropTable
DROP TABLE "ImportBatch";

-- DropTable
DROP TABLE "Installment";

-- DropTable
DROP TABLE "Lead";

-- DropTable
DROP TABLE "LeadActivity";

-- DropTable
DROP TABLE "MaasArea";

-- DropTable
DROP TABLE "MaasAssessment";

-- DropTable
DROP TABLE "MaasScore";

-- DropTable
DROP TABLE "Mentee";

-- DropTable
DROP TABLE "MenteeGoal";

-- DropTable
DROP TABLE "MenteeMaterial";

-- DropTable
DROP TABLE "MenteeTimelineEntry";

-- DropTable
DROP TABLE "MentoringSession";

-- DropTable
DROP TABLE "MentorshipProgram";

-- DropTable
DROP TABLE "Notification";

-- DropTable
DROP TABLE "NotificationPreference";

-- DropTable
DROP TABLE "PipelineStage";

-- DropTable
DROP TABLE "ProfileMetricSnapshot";

-- DropTable
DROP TABLE "Receivable";

-- DropTable
DROP TABLE "Sale";

-- DropTable
DROP TABLE "SocialConnection";

-- DropTable
DROP TABLE "SocialProfile";

-- DropTable
DROP TABLE "Transfer";

-- DropEnum
DROP TYPE "AccountType";

-- DropEnum
DROP TYPE "CategoryKind";

-- DropEnum
DROP TYPE "CompensationKind";

-- DropEnum
DROP TYPE "CompensationStatus";

-- DropEnum
DROP TYPE "InvoiceStatus";

-- DropEnum
DROP TYPE "MenteeStatus";

-- DropEnum
DROP TYPE "ReceivableStatus";

-- DropEnum
DROP TYPE "SaleStatus";

-- DropEnum
DROP TYPE "TransactionStatus";

-- DropEnum
DROP TYPE "TransactionType";

-- DropEnum
DROP TYPE "TransferKind";

