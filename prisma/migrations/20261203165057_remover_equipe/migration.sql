-- O Gabi OS passa a ser de uso individual: remove convites, membros e papéis.
-- O acesso a cada ambiente passa a ser só pela dona (Workspace.ownerId).
-- DropForeignKey
ALTER TABLE "Invitation" DROP CONSTRAINT "Invitation_invitedById_fkey";

-- DropForeignKey
ALTER TABLE "Invitation" DROP CONSTRAINT "Invitation_workspaceId_fkey";

-- DropForeignKey
ALTER TABLE "WorkspaceMember" DROP CONSTRAINT "WorkspaceMember_userId_fkey";

-- DropForeignKey
ALTER TABLE "WorkspaceMember" DROP CONSTRAINT "WorkspaceMember_workspaceId_fkey";

-- DropTable
DROP TABLE "Invitation";

-- DropTable
DROP TABLE "WorkspaceMember";

-- DropEnum
DROP TYPE "MemberRole";
