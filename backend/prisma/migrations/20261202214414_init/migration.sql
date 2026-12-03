-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('ADMIN', 'CASHIER', 'SELLER', 'ACCOUNTANT');

-- CreateEnum
CREATE TYPE "UnitOfMeasure" AS ENUM ('UNIDAD', 'METRO', 'KG', 'CAJA');

-- CreateEnum
CREATE TYPE "TaxStatus" AS ENUM ('EXENTO', 'GRAVADO_16');

-- CreateEnum
CREATE TYPE "ImportBatchStatus" AS ENUM ('PENDING_PREVIEW', 'COMPLETED', 'COMPLETED_WITH_ERRORS', 'FAILED');

-- CreateEnum
CREATE TYPE "ImportRowAction" AS ENUM ('CREATE', 'UPDATE', 'ERROR', 'SKIPPED');

-- CreateEnum
CREATE TYPE "KardexMovementType" AS ENUM ('IN', 'OUT', 'ADJUSTMENT');

-- CreateEnum
CREATE TYPE "KardexReason" AS ENUM ('INITIAL_IMPORT', 'BULK_UPDATE', 'SALE_FAC', 'SALE_NE', 'CREDIT_NOTE', 'PURCHASE', 'MANUAL_ADJUSTMENT');

-- CreateEnum
CREATE TYPE "QuoteStatus" AS ENUM ('DRAFT', 'SENT', 'ACCEPTED', 'CONVERTED', 'EXPIRED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "DocumentType" AS ENUM ('FAC', 'NE', 'NC', 'ND');

-- CreateEnum
CREATE TYPE "DocumentStatus" AS ENUM ('ISSUED', 'VOIDED');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('PAID', 'PARTIAL', 'CREDIT');

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('CASH_BS', 'CASH_USD', 'POS_CARD', 'PAGO_MOVIL', 'TRANSFER_BS', 'ZELLE_USD', 'CREDIT');

-- CreateEnum
CREATE TYPE "Currency" AS ENUM ('BS', 'USD');

-- CreateEnum
CREATE TYPE "CashSessionStatus" AS ENUM ('OPEN', 'CLOSED');

-- CreateEnum
CREATE TYPE "WhatsappAutomationMode" AS ENUM ('COPILOT', 'AUTO_SAFE', 'MANUAL');

-- CreateEnum
CREATE TYPE "MessageDirection" AS ENUM ('INBOUND', 'OUTBOUND');

-- CreateEnum
CREATE TYPE "MessageSenderType" AS ENUM ('CUSTOMER', 'AGENT', 'BOT');

-- CreateEnum
CREATE TYPE "WhatsappMessageType" AS ENUM ('TEXT', 'IMAGE', 'DOCUMENT', 'AUDIO');

-- CreateEnum
CREATE TYPE "WhatsappMessageStatus" AS ENUM ('RECEIVED', 'SENT', 'DELIVERED', 'READ', 'FAILED');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "role" "UserRole" NOT NULL DEFAULT 'SELLER',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SequenceCounter" (
    "key" TEXT NOT NULL,
    "prefix" TEXT NOT NULL DEFAULT '',
    "currentVal" INTEGER NOT NULL DEFAULT 0,
    "padding" INTEGER NOT NULL DEFAULT 6,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SequenceCounter_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "ExchangeRate" (
    "id" TEXT NOT NULL,
    "rate" DECIMAL(18,2) NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'BCV',
    "effectiveDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExchangeRate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Category" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Category_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Product" (
    "id" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "barcode" TEXT,
    "description" TEXT NOT NULL,
    "categoryId" TEXT,
    "unitOfMeasure" "UnitOfMeasure" NOT NULL DEFAULT 'UNIDAD',
    "unitCostUsd" DECIMAL(18,2) NOT NULL,
    "profitMarginPct" DECIMAL(18,2) NOT NULL,
    "priceUsd" DECIMAL(18,2) NOT NULL,
    "currentStock" DECIMAL(18,3) NOT NULL DEFAULT 0,
    "minStock" DECIMAL(18,3) NOT NULL DEFAULT 0,
    "taxStatus" "TaxStatus" NOT NULL DEFAULT 'GRAVADO_16',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Product_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ImportBatch" (
    "id" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "totalRows" INTEGER NOT NULL DEFAULT 0,
    "createdCount" INTEGER NOT NULL DEFAULT 0,
    "updatedCount" INTEGER NOT NULL DEFAULT 0,
    "errorCount" INTEGER NOT NULL DEFAULT 0,
    "status" "ImportBatchStatus" NOT NULL DEFAULT 'PENDING_PREVIEW',
    "uploadedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "ImportBatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ImportBatchItem" (
    "id" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "rowNumber" INTEGER NOT NULL,
    "sku" TEXT,
    "productId" TEXT,
    "action" "ImportRowAction" NOT NULL,
    "errorMessage" TEXT,
    "rawPayload" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ImportBatchItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KardexMovement" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "movementType" "KardexMovementType" NOT NULL,
    "reason" "KardexReason" NOT NULL,
    "quantity" DECIMAL(18,3) NOT NULL,
    "previousStock" DECIMAL(18,3) NOT NULL,
    "newStock" DECIMAL(18,3) NOT NULL,
    "unitCostUsd" DECIMAL(18,2) NOT NULL,
    "notes" TEXT,
    "documentId" TEXT,
    "importBatchId" TEXT,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "KardexMovement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Customer" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "rif" TEXT NOT NULL,
    "phone" TEXT,
    "address" TEXT,
    "isSpecialTaxpayer" BOOLEAN NOT NULL DEFAULT false,
    "email" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Customer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Quote" (
    "id" TEXT NOT NULL,
    "quoteNumber" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "status" "QuoteStatus" NOT NULL DEFAULT 'DRAFT',
    "validUntil" TIMESTAMP(3) NOT NULL,
    "exchangeRate" DECIMAL(18,2) NOT NULL,
    "exemptSubtotalUsd" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "taxableBaseUsd" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "taxAmountUsd" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "totalUsd" DECIMAL(18,2) NOT NULL,
    "totalBs" DECIMAL(18,2) NOT NULL,
    "notes" TEXT,
    "whatsappConversationId" TEXT,
    "convertedDocumentId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Quote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuoteItem" (
    "id" TEXT NOT NULL,
    "quoteId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "quantity" DECIMAL(18,3) NOT NULL,
    "unitPriceUsd" DECIMAL(18,2) NOT NULL,
    "taxStatus" "TaxStatus" NOT NULL,
    "lineTotalUsd" DECIMAL(18,2) NOT NULL,

    CONSTRAINT "QuoteItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommercialDocument" (
    "id" TEXT NOT NULL,
    "documentType" "DocumentType" NOT NULL,
    "documentNumber" TEXT NOT NULL,
    "controlNumber" TEXT,
    "retentionNumber" TEXT,
    "affectedDocumentId" TEXT,
    "transactionType" TEXT NOT NULL DEFAULT '01',
    "customerId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "cashRegisterSessionId" TEXT,
    "status" "DocumentStatus" NOT NULL DEFAULT 'ISSUED',
    "paymentStatus" "PaymentStatus" NOT NULL DEFAULT 'PAID',
    "exchangeRate" DECIMAL(18,2) NOT NULL,
    "exemptSubtotalUsd" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "exemptSubtotalBs" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "taxableBaseUsd" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "taxableBaseBs" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "taxRatePct" DECIMAL(18,2) NOT NULL DEFAULT 16.00,
    "taxAmountUsd" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "taxAmountBs" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "retainedTaxBs" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "reimbursableExpensesBs" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "igtfBaseUsd" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "igtfAmountUsd" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "igtfAmountBs" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "totalUsd" DECIMAL(18,2) NOT NULL,
    "totalBs" DECIMAL(18,2) NOT NULL,
    "notes" TEXT,
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CommercialDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DocumentItem" (
    "id" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "skuSnapshot" TEXT NOT NULL,
    "descriptionSnapshot" TEXT NOT NULL,
    "quantity" DECIMAL(18,3) NOT NULL,
    "unitCostUsdSnapshot" DECIMAL(18,2) NOT NULL,
    "unitPriceUsd" DECIMAL(18,2) NOT NULL,
    "unitPriceBs" DECIMAL(18,2) NOT NULL,
    "taxStatus" "TaxStatus" NOT NULL,
    "lineTotalUsd" DECIMAL(18,2) NOT NULL,
    "lineTotalBs" DECIMAL(18,2) NOT NULL,

    CONSTRAINT "DocumentItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DocumentPayment" (
    "id" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "cashRegisterSessionId" TEXT,
    "paymentMethod" "PaymentMethod" NOT NULL,
    "currency" "Currency" NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "amountUsd" DECIMAL(18,2) NOT NULL,
    "amountBs" DECIMAL(18,2) NOT NULL,
    "isForeignCurrency" BOOLEAN NOT NULL DEFAULT false,
    "referenceNumber" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DocumentPayment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CashRegister" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "CashRegister_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CashRegisterSession" (
    "id" TEXT NOT NULL,
    "cashRegisterId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "status" "CashSessionStatus" NOT NULL DEFAULT 'OPEN',
    "openedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" TIMESTAMP(3),
    "openingCashBs" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "openingCashUsd" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "expectedCashBs" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "expectedCashUsd" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "expectedPosBs" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "expectedPagoMovilBs" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "expectedTransferBs" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "expectedZelleUsd" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "countedCashBs" DECIMAL(18,2),
    "countedCashUsd" DECIMAL(18,2),
    "countedPosBs" DECIMAL(18,2),
    "countedPagoMovilBs" DECIMAL(18,2),
    "countedTransferBs" DECIMAL(18,2),
    "countedZelleUsd" DECIMAL(18,2),
    "differenceBs" DECIMAL(18,2),
    "differenceUsd" DECIMAL(18,2),
    "notes" TEXT,

    CONSTRAINT "CashRegisterSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OperatingExpense" (
    "id" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "amountUsd" DECIMAL(18,2) NOT NULL,
    "amountBs" DECIMAL(18,2) NOT NULL,
    "exchangeRate" DECIMAL(18,2) NOT NULL,
    "expenseDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OperatingExpense_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WhatsappConversation" (
    "id" TEXT NOT NULL,
    "remoteJid" TEXT NOT NULL,
    "phoneNumber" TEXT NOT NULL,
    "contactName" TEXT,
    "customerId" TEXT,
    "automationMode" "WhatsappAutomationMode" NOT NULL DEFAULT 'COPILOT',
    "isAutoPaused" BOOLEAN NOT NULL DEFAULT false,
    "pauseReason" TEXT,
    "unreadCount" INTEGER NOT NULL DEFAULT 0,
    "assignedUserId" TEXT,
    "lastMessageAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WhatsappConversation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WhatsappMessage" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "externalMessageId" TEXT,
    "direction" "MessageDirection" NOT NULL,
    "senderType" "MessageSenderType" NOT NULL,
    "messageType" "WhatsappMessageType" NOT NULL DEFAULT 'TEXT',
    "body" TEXT,
    "mediaLocalPath" TEXT,
    "mediaMimeType" TEXT,
    "quotedDocumentId" TEXT,
    "suggestedFaqId" TEXT,
    "status" "WhatsappMessageStatus" NOT NULL DEFAULT 'RECEIVED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WhatsappMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FaqCategory" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "FaqCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FaqEntry" (
    "id" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "triggerKeywords" TEXT[],
    "sampleQuestions" TEXT[],
    "responseTemplate" TEXT NOT NULL,
    "attachmentPath" TEXT,
    "attachmentType" TEXT,
    "confidenceThreshold" DECIMAL(18,2) NOT NULL DEFAULT 0.80,
    "allowAutoReply" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "usageCount" INTEGER NOT NULL DEFAULT 0,
    "createdFromMessageId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FaqEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FaqInteractionLog" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "faqEntryId" TEXT NOT NULL,
    "userId" TEXT,
    "mode" "WhatsappAutomationMode" NOT NULL,
    "wasAutoSent" BOOLEAN NOT NULL DEFAULT false,
    "wasAccepted" BOOLEAN,
    "wasEdited" BOOLEAN NOT NULL DEFAULT false,
    "confidence" DECIMAL(18,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FaqInteractionLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "ExchangeRate_isActive_effectiveDate_idx" ON "ExchangeRate"("isActive", "effectiveDate" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "Category_name_key" ON "Category"("name");

-- CreateIndex
CREATE UNIQUE INDEX "Product_sku_key" ON "Product"("sku");

-- CreateIndex
CREATE UNIQUE INDEX "Product_barcode_key" ON "Product"("barcode");

-- CreateIndex
CREATE INDEX "Product_description_idx" ON "Product"("description");

-- CreateIndex
CREATE INDEX "Product_barcode_idx" ON "Product"("barcode");

-- CreateIndex
CREATE INDEX "Product_categoryId_idx" ON "Product"("categoryId");

-- CreateIndex
CREATE INDEX "ImportBatchItem_batchId_action_idx" ON "ImportBatchItem"("batchId", "action");

-- CreateIndex
CREATE INDEX "KardexMovement_productId_createdAt_idx" ON "KardexMovement"("productId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "KardexMovement_documentId_idx" ON "KardexMovement"("documentId");

-- CreateIndex
CREATE INDEX "KardexMovement_importBatchId_idx" ON "KardexMovement"("importBatchId");

-- CreateIndex
CREATE UNIQUE INDEX "Customer_rif_key" ON "Customer"("rif");

-- CreateIndex
CREATE INDEX "Customer_name_idx" ON "Customer"("name");

-- CreateIndex
CREATE INDEX "Customer_phone_idx" ON "Customer"("phone");

-- CreateIndex
CREATE UNIQUE INDEX "Quote_quoteNumber_key" ON "Quote"("quoteNumber");

-- CreateIndex
CREATE UNIQUE INDEX "Quote_convertedDocumentId_key" ON "Quote"("convertedDocumentId");

-- CreateIndex
CREATE INDEX "Quote_customerId_idx" ON "Quote"("customerId");

-- CreateIndex
CREATE INDEX "Quote_status_idx" ON "Quote"("status");

-- CreateIndex
CREATE INDEX "Quote_createdAt_idx" ON "Quote"("createdAt" DESC);

-- CreateIndex
CREATE INDEX "QuoteItem_quoteId_idx" ON "QuoteItem"("quoteId");

-- CreateIndex
CREATE INDEX "CommercialDocument_issuedAt_idx" ON "CommercialDocument"("issuedAt");

-- CreateIndex
CREATE INDEX "CommercialDocument_documentType_issuedAt_idx" ON "CommercialDocument"("documentType", "issuedAt");

-- CreateIndex
CREATE INDEX "CommercialDocument_customerId_idx" ON "CommercialDocument"("customerId");

-- CreateIndex
CREATE UNIQUE INDEX "CommercialDocument_documentType_documentNumber_key" ON "CommercialDocument"("documentType", "documentNumber");

-- CreateIndex
CREATE INDEX "DocumentItem_documentId_idx" ON "DocumentItem"("documentId");

-- CreateIndex
CREATE INDEX "DocumentItem_productId_idx" ON "DocumentItem"("productId");

-- CreateIndex
CREATE INDEX "DocumentPayment_documentId_idx" ON "DocumentPayment"("documentId");

-- CreateIndex
CREATE INDEX "DocumentPayment_cashRegisterSessionId_idx" ON "DocumentPayment"("cashRegisterSessionId");

-- CreateIndex
CREATE UNIQUE INDEX "CashRegister_code_key" ON "CashRegister"("code");

-- CreateIndex
CREATE INDEX "CashRegisterSession_cashRegisterId_status_idx" ON "CashRegisterSession"("cashRegisterId", "status");

-- CreateIndex
CREATE INDEX "CashRegisterSession_openedAt_idx" ON "CashRegisterSession"("openedAt" DESC);

-- CreateIndex
CREATE INDEX "OperatingExpense_expenseDate_idx" ON "OperatingExpense"("expenseDate");

-- CreateIndex
CREATE UNIQUE INDEX "WhatsappConversation_remoteJid_key" ON "WhatsappConversation"("remoteJid");

-- CreateIndex
CREATE INDEX "WhatsappConversation_lastMessageAt_idx" ON "WhatsappConversation"("lastMessageAt" DESC);

-- CreateIndex
CREATE INDEX "WhatsappConversation_customerId_idx" ON "WhatsappConversation"("customerId");

-- CreateIndex
CREATE UNIQUE INDEX "WhatsappMessage_externalMessageId_key" ON "WhatsappMessage"("externalMessageId");

-- CreateIndex
CREATE INDEX "WhatsappMessage_conversationId_createdAt_idx" ON "WhatsappMessage"("conversationId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "FaqCategory_name_key" ON "FaqCategory"("name");

-- CreateIndex
CREATE INDEX "FaqEntry_categoryId_isActive_idx" ON "FaqEntry"("categoryId", "isActive");

-- CreateIndex
CREATE INDEX "FaqInteractionLog_conversationId_createdAt_idx" ON "FaqInteractionLog"("conversationId", "createdAt" DESC);

-- AddForeignKey
ALTER TABLE "ExchangeRate" ADD CONSTRAINT "ExchangeRate_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Product" ADD CONSTRAINT "Product_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImportBatch" ADD CONSTRAINT "ImportBatch_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImportBatchItem" ADD CONSTRAINT "ImportBatchItem_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "ImportBatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImportBatchItem" ADD CONSTRAINT "ImportBatchItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KardexMovement" ADD CONSTRAINT "KardexMovement_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KardexMovement" ADD CONSTRAINT "KardexMovement_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "CommercialDocument"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KardexMovement" ADD CONSTRAINT "KardexMovement_importBatchId_fkey" FOREIGN KEY ("importBatchId") REFERENCES "ImportBatch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KardexMovement" ADD CONSTRAINT "KardexMovement_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Quote" ADD CONSTRAINT "Quote_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Quote" ADD CONSTRAINT "Quote_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Quote" ADD CONSTRAINT "Quote_whatsappConversationId_fkey" FOREIGN KEY ("whatsappConversationId") REFERENCES "WhatsappConversation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Quote" ADD CONSTRAINT "Quote_convertedDocumentId_fkey" FOREIGN KEY ("convertedDocumentId") REFERENCES "CommercialDocument"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuoteItem" ADD CONSTRAINT "QuoteItem_quoteId_fkey" FOREIGN KEY ("quoteId") REFERENCES "Quote"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuoteItem" ADD CONSTRAINT "QuoteItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommercialDocument" ADD CONSTRAINT "CommercialDocument_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommercialDocument" ADD CONSTRAINT "CommercialDocument_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommercialDocument" ADD CONSTRAINT "CommercialDocument_cashRegisterSessionId_fkey" FOREIGN KEY ("cashRegisterSessionId") REFERENCES "CashRegisterSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommercialDocument" ADD CONSTRAINT "CommercialDocument_affectedDocumentId_fkey" FOREIGN KEY ("affectedDocumentId") REFERENCES "CommercialDocument"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentItem" ADD CONSTRAINT "DocumentItem_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "CommercialDocument"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentItem" ADD CONSTRAINT "DocumentItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentPayment" ADD CONSTRAINT "DocumentPayment_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "CommercialDocument"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentPayment" ADD CONSTRAINT "DocumentPayment_cashRegisterSessionId_fkey" FOREIGN KEY ("cashRegisterSessionId") REFERENCES "CashRegisterSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CashRegisterSession" ADD CONSTRAINT "CashRegisterSession_cashRegisterId_fkey" FOREIGN KEY ("cashRegisterId") REFERENCES "CashRegister"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CashRegisterSession" ADD CONSTRAINT "CashRegisterSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OperatingExpense" ADD CONSTRAINT "OperatingExpense_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WhatsappConversation" ADD CONSTRAINT "WhatsappConversation_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WhatsappConversation" ADD CONSTRAINT "WhatsappConversation_assignedUserId_fkey" FOREIGN KEY ("assignedUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WhatsappMessage" ADD CONSTRAINT "WhatsappMessage_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "WhatsappConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WhatsappMessage" ADD CONSTRAINT "WhatsappMessage_quotedDocumentId_fkey" FOREIGN KEY ("quotedDocumentId") REFERENCES "CommercialDocument"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WhatsappMessage" ADD CONSTRAINT "WhatsappMessage_suggestedFaqId_fkey" FOREIGN KEY ("suggestedFaqId") REFERENCES "FaqEntry"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FaqEntry" ADD CONSTRAINT "FaqEntry_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "FaqCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FaqInteractionLog" ADD CONSTRAINT "FaqInteractionLog_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "WhatsappConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FaqInteractionLog" ADD CONSTRAINT "FaqInteractionLog_faqEntryId_fkey" FOREIGN KEY ("faqEntryId") REFERENCES "FaqEntry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FaqInteractionLog" ADD CONSTRAINT "FaqInteractionLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
