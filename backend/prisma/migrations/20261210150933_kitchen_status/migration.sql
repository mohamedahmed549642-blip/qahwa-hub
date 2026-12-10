-- CreateEnum
CREATE TYPE "KitchenStatus" AS ENUM ('PENDING', 'READY');

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "kitchenStatus" "KitchenStatus" NOT NULL DEFAULT 'PENDING',
ADD COLUMN     "kitchenUpdatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateIndex
CREATE INDEX "Order_tenantId_kitchenStatus_idx" ON "Order"("tenantId", "kitchenStatus");
