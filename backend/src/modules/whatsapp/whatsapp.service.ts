import { Injectable, NotFoundException } from '@nestjs/common';
import {
  MessageDirection,
  MessageSenderType,
  WhatsappAutomationMode,
  WhatsappMessageStatus,
  WhatsappMessageType,
} from '@prisma/client';
import * as fs from 'fs';
import * as path from 'path';
import * as PDFDocument from 'pdfkit';
import { PrismaService } from '../../prisma/prisma.service';
import { RealtimeGateway } from '../../realtime/realtime.gateway';
import { FaqService } from '../faq/faq.service';
import { QuotesService } from '../quotes/quotes.service';

@Injectable()
export class WhatsappService {
  private readonly mediaDir: string;
  private readonly evoUrl = process.env.EVOLUTION_API_URL || 'http://evolution-api:8080';
  private readonly evoKey = process.env.EVOLUTION_API_KEY || 'nexora_evo_key_2026';
  private readonly evoInstance =
    process.env.EVOLUTION_INSTANCE_NAME || 'ferreelectric_el_bosque';

  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeGateway,
    private readonly faqService: FaqService,
    private readonly quotesService: QuotesService,
  ) {
    const baseStorage = process.env.STORAGE_PATH || '/app/storage';
    this.mediaDir = path.join(baseStorage, 'whatsapp-media');
    fs.mkdirSync(this.mediaDir, { recursive: true });
  }

  private async callEvolution(endpoint: string, body: unknown) {
    try {
      await fetch(`${this.evoUrl}${endpoint}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: this.evoKey,
        },
        body: JSON.stringify(body),
      });
    } catch {
      // En entorno sin Evolution conectado, el mensaje queda guardado localmente
    }
  }

  async listConversations() {
    return this.prisma.whatsappConversation.findMany({
      orderBy: { lastMessageAt: 'desc' },
      include: {
        customer: { select: { id: true, name: true, rif: true, phone: true } },
        messages: {
          take: 1,
          orderBy: { createdAt: 'desc' },
        },
      },
    });
  }

  async getConversationDetail(id: string) {
    const conv = await this.prisma.whatsappConversation.findUnique({
      where: { id },
      include: {
        customer: true,
        quotes: { orderBy: { createdAt: 'desc' }, take: 5 },
        messages: {
          orderBy: { createdAt: 'asc' },
          include: {
            suggestedFaq: true,
            quotedDocument: {
              select: { id: true, documentType: true, documentNumber: true, totalUsd: true },
            },
          },
        },
      },
    });
    if (!conv) throw new NotFoundException('Conversación no encontrada');

    if (conv.unreadCount > 0) {
      await this.prisma.whatsappConversation.update({
        where: { id },
        data: { unreadCount: 0 },
      });
    }

    // Resolver vista previa de la última sugerencia FAQ si aplica
    const lastInboundWithFaq = [...conv.messages]
      .reverse()
      .find((m) => m.direction === 'INBOUND' && m.suggestedFaq);

    let activeSuggestion: {
      faqId: string;
      title: string;
      resolvedText: string;
    } | null = null;

    if (lastInboundWithFaq?.suggestedFaq) {
      const resolvedText = await this.faqService.resolveTemplateVariables(
        lastInboundWithFaq.suggestedFaq.responseTemplate,
        (lastInboundWithFaq.body || '').toLowerCase(),
        conv.id,
      );
      activeSuggestion = {
        faqId: lastInboundWithFaq.suggestedFaq.id,
        title: lastInboundWithFaq.suggestedFaq.title,
        resolvedText,
      };
    }

    return { ...conv, activeSuggestion };
  }

  async updateAutomationMode(
    id: string,
    automationMode: WhatsappAutomationMode,
    resume = false,
  ) {
    return this.prisma.whatsappConversation.update({
      where: { id },
      data: {
        automationMode,
        isAutoPaused: resume ? false : undefined,
        pauseReason: resume ? null : undefined,
      },
    });
  }

  async linkCustomer(conversationId: string, customerId: string) {
    return this.prisma.whatsappConversation.update({
      where: { id: conversationId },
      data: { customerId },
      include: { customer: true },
    });
  }

  async handleWebhook(payload: Record<string, unknown>) {
    const data = (payload.data as Record<string, unknown>) || payload;
    const key = (data.key as Record<string, unknown>) || {};
    const remoteJid = String(key.remoteJid || data.remoteJid || '');
    if (!remoteJid || key.fromMe === true) {
      return { ignored: true };
    }

    const phoneNumber = remoteJid.split('@')[0];
    const contactName = String(data.pushName || phoneNumber);
    const externalMessageId = key.id ? String(key.id) : undefined;
    const msgObj = (data.message as Record<string, unknown>) || {};

    let messageType: WhatsappMessageType = WhatsappMessageType.TEXT;
    let body =
      (msgObj.conversation as string) ||
      ((msgObj.extendedTextMessage as Record<string, unknown>)?.text as string) ||
      (data.text as string) ||
      '';
    let mediaLocalPath: string | null = null;
    let mediaMimeType: string | null = null;

    const imageMsg = msgObj.imageMessage as Record<string, unknown> | undefined;
    if (imageMsg) {
      messageType = WhatsappMessageType.IMAGE;
      body = String(imageMsg.caption || body || '[Imagen recibida]');
      mediaMimeType = String(imageMsg.mimetype || 'image/jpeg');
      const base64 = data.base64 ? String(data.base64) : null;
      if (base64) {
        const fileName = `in_${Date.now()}_${phoneNumber}.jpg`;
        const fullPath = path.join(this.mediaDir, fileName);
        fs.writeFileSync(fullPath, Buffer.from(base64, 'base64'));
        mediaLocalPath = fullPath;
      }
    }

    // Buscar o crear conversación
    let conv = await this.prisma.whatsappConversation.findUnique({
      where: { remoteJid },
    });

    if (!conv) {
      const matchedCustomer = await this.prisma.customer.findFirst({
        where: { phone: { contains: phoneNumber.slice(-7) } },
      });
      conv = await this.prisma.whatsappConversation.create({
        data: {
          remoteJid,
          phoneNumber,
          contactName,
          customerId: matchedCustomer?.id || null,
        },
      });
    }

    // Evaluar FAQ y reglas de pausa
    let suggestedFaqId: string | null = null;
    if (messageType === WhatsappMessageType.IMAGE) {
      if (conv.automationMode === WhatsappAutomationMode.AUTO_SAFE && !conv.isAutoPaused) {
        conv = await this.prisma.whatsappConversation.update({
          where: { id: conv.id },
          data: { isAutoPaused: true, pauseReason: 'IMAGE_RECEIVED' },
        });
        this.realtime.emitWhatsappPaused({
          conversationId: conv.id,
          reason: 'IMAGE_RECEIVED',
        });
      }
    } else if (body.trim()) {
      const match = await this.faqService.matchInboundMessage(body, conv.id);
      if (match.shouldPauseAuto && conv.automationMode === WhatsappAutomationMode.AUTO_SAFE) {
        conv = await this.prisma.whatsappConversation.update({
          where: { id: conv.id },
          data: { isAutoPaused: true, pauseReason: match.pauseReason },
        });
        this.realtime.emitWhatsappPaused({
          conversationId: conv.id,
          reason: match.pauseReason || 'MANUAL_REVIEW',
        });
      } else if (match.matchedFaq) {
        suggestedFaqId = match.matchedFaq.id;

        if (
          conv.automationMode === WhatsappAutomationMode.AUTO_SAFE &&
          !conv.isAutoPaused &&
          match.matchedFaq.allowAutoReply
        ) {
          await this.sendAutomatedReply(conv.id, conv.remoteJid, match.matchedFaq);
        }
      }
    }

    const savedMsg = await this.prisma.whatsappMessage.create({
      data: {
        conversationId: conv.id,
        externalMessageId,
        direction: MessageDirection.INBOUND,
        senderType: MessageSenderType.CUSTOMER,
        messageType,
        body,
        mediaLocalPath,
        mediaMimeType,
        suggestedFaqId,
        status: WhatsappMessageStatus.RECEIVED,
      },
    });

    await this.prisma.whatsappConversation.update({
      where: { id: conv.id },
      data: { lastMessageAt: new Date(), unreadCount: { increment: 1 } },
    });

    this.realtime.emitWhatsappMessage({ conversationId: conv.id, message: savedMsg });
    return { ok: true, messageId: savedMsg.id };
  }

  private async sendAutomatedReply(
    conversationId: string,
    remoteJid: string,
    matchedFaq: { id: string; resolvedText: string; confidence: number },
  ) {
    await this.callEvolution(`/message/sendText/${this.evoInstance}`, {
      number: remoteJid,
      text: matchedFaq.resolvedText,
    });

    const botMsg = await this.prisma.whatsappMessage.create({
      data: {
        conversationId,
        direction: MessageDirection.OUTBOUND,
        senderType: MessageSenderType.BOT,
        messageType: WhatsappMessageType.TEXT,
        body: matchedFaq.resolvedText,
        suggestedFaqId: matchedFaq.id,
        status: WhatsappMessageStatus.SENT,
      },
    });

    await this.prisma.faqEntry.update({
      where: { id: matchedFaq.id },
      data: { usageCount: { increment: 1 } },
    });

    await this.prisma.faqInteractionLog.create({
      data: {
        conversationId,
        faqEntryId: matchedFaq.id,
        mode: WhatsappAutomationMode.AUTO_SAFE,
        wasAutoSent: true,
        wasAccepted: true,
        confidence: matchedFaq.confidence,
      },
    });

    this.realtime.emitWhatsappMessage({ conversationId, message: botMsg });
  }

  async sendTextMessage(
    conversationId: string,
    body: string,
    userId: string,
    faqId?: string,
  ) {
    const conv = await this.prisma.whatsappConversation.findUnique({
      where: { id: conversationId },
    });
    if (!conv) throw new NotFoundException('Conversación no encontrada');

    await this.callEvolution(`/message/sendText/${this.evoInstance}`, {
      number: conv.remoteJid,
      text: body,
    });

    // Intervención humana pausa AUTO_SAFE automáticamente
    if (conv.automationMode === WhatsappAutomationMode.AUTO_SAFE && !conv.isAutoPaused) {
      await this.prisma.whatsappConversation.update({
        where: { id: conv.id },
        data: { isAutoPaused: true, pauseReason: 'MANUAL_INTERVENTION', lastMessageAt: new Date() },
      });
    } else {
      await this.prisma.whatsappConversation.update({
        where: { id: conv.id },
        data: { lastMessageAt: new Date() },
      });
    }

    if (faqId) {
      await this.prisma.faqEntry.update({
        where: { id: faqId },
        data: { usageCount: { increment: 1 } },
      });
      await this.prisma.faqInteractionLog.create({
        data: {
          conversationId,
          faqEntryId: faqId,
          userId,
          mode: conv.automationMode,
          wasAutoSent: false,
          wasAccepted: true,
          confidence: 1,
        },
      });
    }

    const msg = await this.prisma.whatsappMessage.create({
      data: {
        conversationId,
        direction: MessageDirection.OUTBOUND,
        senderType: MessageSenderType.AGENT,
        messageType: WhatsappMessageType.TEXT,
        body,
        suggestedFaqId: faqId || null,
        status: WhatsappMessageStatus.SENT,
      },
    });

    this.realtime.emitWhatsappMessage({ conversationId, message: msg });
    return msg;
  }

  async sendImageMessage(
    conversationId: string,
    file: Express.Multer.File,
    caption: string | undefined,
    _userId: string,
  ) {
    const conv = await this.prisma.whatsappConversation.findUnique({
      where: { id: conversationId },
    });
    if (!conv) throw new NotFoundException('Conversación no encontrada');

    const safeName = `out_${Date.now()}_${file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    const fullPath = path.join(this.mediaDir, safeName);
    fs.writeFileSync(fullPath, file.buffer);

    await this.callEvolution(`/message/sendMedia/${this.evoInstance}`, {
      number: conv.remoteJid,
      mediatype: 'image',
      mimetype: file.mimetype,
      caption: caption || '',
      media: file.buffer.toString('base64'),
      fileName: safeName,
    });

    const msg = await this.prisma.whatsappMessage.create({
      data: {
        conversationId,
        direction: MessageDirection.OUTBOUND,
        senderType: MessageSenderType.AGENT,
        messageType: WhatsappMessageType.IMAGE,
        body: caption || '[Imagen enviada]',
        mediaLocalPath: fullPath,
        mediaMimeType: file.mimetype,
        status: WhatsappMessageStatus.SENT,
      },
    });

    this.realtime.emitWhatsappMessage({ conversationId, message: msg });
    return msg;
  }

  async sendQuoteFromChat(
    conversationId: string,
    dto: {
      customerId: string;
      items: Array<{ productId: string; quantity: number }>;
      notes?: string;
    },
    userId: string,
  ) {
    const conv = await this.prisma.whatsappConversation.findUnique({
      where: { id: conversationId },
    });
    if (!conv) throw new NotFoundException('Conversación no encontrada');

    const quote = await this.quotesService.create(
      {
        customerId: dto.customerId,
        whatsappConversationId: conversationId,
        notes: dto.notes,
        items: dto.items,
      },
      userId,
    );

    const lines = quote.items
      .map(
        (i) =>
          `• ${Number(i.quantity)} x ${i.description} — $${Number(i.lineTotalUsd).toFixed(2)}`,
      )
      .join('\n');

    const text =
      `*COTIZACIÓN ${quote.quoteNumber}* — Ferreelectric El Bosque\n` +
      `${lines}\n\n` +
      `*Total USD:* $${Number(quote.totalUsd).toFixed(2)}\n` +
      `*Total Bs.:* Bs. ${Number(quote.totalBs).toFixed(2)}\n` +
      `Válida hasta: ${new Date(quote.validUntil).toLocaleDateString()}`;

    await this.sendTextMessage(conversationId, text, userId);
    return quote;
  }

  async sendDocumentPdf(conversationId: string, documentId: string, userId: string) {
    const conv = await this.prisma.whatsappConversation.findUnique({
      where: { id: conversationId },
    });
    if (!conv) throw new NotFoundException('Conversación no encontrada');

    const doc = await this.prisma.commercialDocument.findUnique({
      where: { id: documentId },
      include: { customer: true, items: true },
    });
    if (!doc) throw new NotFoundException('Documento no encontrado');

    const pdfBuffer = await new Promise<Buffer>((resolve) => {
      const pdf = new PDFDocument({ margin: 40, size: 'A4' });
      const chunks: Buffer[] = [];
      pdf.on('data', (c: Buffer) => chunks.push(c));
      pdf.on('end', () => resolve(Buffer.concat(chunks)));
      pdf.fontSize(15).font('Helvetica-Bold').text('FERREELECTRIC EL BOSQUE', { align: 'center' });
      pdf.fontSize(11).text(`${doc.documentType} ${doc.documentNumber}`, { align: 'center' });
      pdf.moveDown();
      pdf.fontSize(10).font('Helvetica').text(`Cliente: ${doc.customer.name} (${doc.customer.rif})`);
      pdf.moveDown();
      doc.items.forEach((i) => {
        pdf.text(
          `${Number(i.quantity)} x ${i.descriptionSnapshot} -> $${Number(i.lineTotalUsd).toFixed(2)}`,
        );
      });
      pdf.moveDown();
      pdf.font('Helvetica-Bold').text(
        `Total: $${Number(doc.totalUsd).toFixed(2)} / Bs. ${Number(doc.totalBs).toFixed(2)}`,
      );
      pdf.end();
    });

    await this.callEvolution(`/message/sendMedia/${this.evoInstance}`, {
      number: conv.remoteJid,
      mediatype: 'document',
      mimetype: 'application/pdf',
      caption: `Adjunto ${doc.documentType} ${doc.documentNumber}`,
      media: pdfBuffer.toString('base64'),
      fileName: `${doc.documentNumber}.pdf`,
    });

    const msg = await this.prisma.whatsappMessage.create({
      data: {
        conversationId,
        direction: MessageDirection.OUTBOUND,
        senderType: MessageSenderType.AGENT,
        messageType: WhatsappMessageType.DOCUMENT,
        body: `Documento PDF enviado: ${doc.documentNumber}`,
        quotedDocumentId: doc.id,
        status: WhatsappMessageStatus.SENT,
      },
    });

    this.realtime.emitWhatsappMessage({ conversationId, message: msg });
    return msg;
  }

  async getMessageMedia(messageId: string) {
    const msg = await this.prisma.whatsappMessage.findUnique({ where: { id: messageId } });
    if (!msg || !msg.mediaLocalPath || !fs.existsSync(msg.mediaLocalPath)) {
      throw new NotFoundException('Archivo multimedia no encontrado');
    }
    return {
      path: msg.mediaLocalPath,
      mimeType: msg.mediaMimeType || 'application/octet-stream',
    };
  }

  private async fetchEvolutionJson<T>(
    endpoint: string,
    init: RequestInit = {},
  ): Promise<{ ok: boolean; status: number; data: T | null }> {
    const res = await fetch(`${this.evoUrl}${endpoint}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        apikey: this.evoKey,
        ...(init.headers || {}),
      },
      signal: AbortSignal.timeout(8000),
    });
    const data = (await res.json().catch(() => null)) as T | null;
    return { ok: res.ok, status: res.status, data };
  }

  async getConnectionStatus() {
    try {
      const res = await this.fetchEvolutionJson<{
        instance?: { instanceName?: string; state?: string };
        state?: string;
      }>(`/instance/connectionState/${this.evoInstance}`);

      if (!res.ok) {
        return {
          reachable: true,
          instanceName: this.evoInstance,
          evoUrl: this.evoUrl,
          state: res.status === 404 ? 'NOT_CREATED' : 'DISCONNECTED',
        };
      }

      const state = (
        res.data?.instance?.state ||
        res.data?.state ||
        'close'
      ).toUpperCase();

      return {
        reachable: true,
        instanceName: this.evoInstance,
        evoUrl: this.evoUrl,
        state: state === 'OPEN' ? 'CONNECTED' : state,
      };
    } catch {
      return {
        reachable: false,
        instanceName: this.evoInstance,
        evoUrl: this.evoUrl,
        state: 'UNREACHABLE',
      };
    }
  }

  async connectInstance() {
    const status = await this.getConnectionStatus();
    if (!status.reachable) {
      return {
        ...status,
        qrBase64: null,
        pairingCode: null,
        error: `Evolution API no está corriendo en ${this.evoUrl}. Inicia Docker Desktop y ejecuta: docker compose -f docker-compose.evolution.yml up -d`,
      };
    }

    if (status.state === 'NOT_CREATED') {
      await this.fetchEvolutionJson('/instance/create', {
        method: 'POST',
        body: JSON.stringify({
          instanceName: this.evoInstance,
          qrcode: true,
          integration: 'WHATSAPP-BAILEYS',
          webhook: {
            url: 'http://host.docker.internal:3001/api/whatsapp/webhook',
            byEvents: false,
            base64: true,
          },
        }),
      });
    }

    const connectRes = await this.fetchEvolutionJson<{
      base64?: string;
      code?: string;
      pairingCode?: string;
      instance?: { state?: string };
    }>(`/instance/connect/${this.evoInstance}`);

    const updated = await this.getConnectionStatus();
    return {
      ...updated,
      qrBase64: connectRes.data?.base64 || null,
      pairingCode: connectRes.data?.pairingCode || null,
      code: connectRes.data?.code || null,
    };
  }
}
