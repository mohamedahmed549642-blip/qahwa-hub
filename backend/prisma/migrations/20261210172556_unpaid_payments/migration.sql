-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "customerName" TEXT;

-- AlterTable
ALTER TABLE "Payment" ADD COLUMN     "cashReceived" DECIMAL(10,2),
ADD COLUMN     "changeGiven" DECIMAL(10,2);
