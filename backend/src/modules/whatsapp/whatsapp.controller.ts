import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { WhatsappAutomationMode } from '@prisma/client';
import { Response } from 'express';
import { AuthUser, CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { WhatsappService } from './whatsapp.service';

@Controller('whatsapp')
export class WhatsappController {
  constructor(private readonly service: WhatsappService) {}

  // Webhook público para Evolution API
  @Post('webhook')
  webhook(@Body() payload: Record<string, unknown>) {
    return this.service.handleWebhook(payload);
  }

  @UseGuards(JwtAuthGuard)
  @Get('connection/status')
  getConnectionStatus() {
    return this.service.getConnectionStatus();
  }

  @UseGuards(JwtAuthGuard)
  @Post('connection/connect')
  connectInstance() {
    return this.service.connectInstance();
  }

  @UseGuards(JwtAuthGuard)
  @Get('conversations')
  listConversations() {
    return this.service.listConversations();
  }

  @UseGuards(JwtAuthGuard)
  @Get('conversations/:id')
  getConversation(@Param('id') id: string) {
    return this.service.getConversationDetail(id);
  }

  @UseGuards(JwtAuthGuard)
  @Patch('conversations/:id/mode')
  updateMode(
    @Param('id') id: string,
    @Body() body: { automationMode: WhatsappAutomationMode; resume?: boolean },
  ) {
    return this.service.updateAutomationMode(id, body.automationMode, body.resume);
  }

  @UseGuards(JwtAuthGuard)
  @Patch('conversations/:id/link-customer')
  linkCustomer(
    @Param('id') id: string,
    @Body() body: { customerId: string },
  ) {
    return this.service.linkCustomer(id, body.customerId);
  }

  @UseGuards(JwtAuthGuard)
  @Post('conversations/:id/messages')
  sendMessage(
    @Param('id') id: string,
    @Body() body: { text: string; faqId?: string },
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.sendTextMessage(id, body.text, user.id, body.faqId);
  }

  @UseGuards(JwtAuthGuard)
  @Post('conversations/:id/images')
  @UseInterceptors(FileInterceptor('file'))
  sendImage(
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
    @Body('caption') caption: string | undefined,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.sendImageMessage(id, file, caption, user.id);
  }

  @UseGuards(JwtAuthGuard)
  @Post('conversations/:id/quote')
  sendQuote(
    @Param('id') id: string,
    @Body()
    body: {
      customerId: string;
      items: Array<{ productId: string; quantity: number }>;
      notes?: string;
    },
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.sendQuoteFromChat(id, body, user.id);
  }

  @UseGuards(JwtAuthGuard)
  @Post('conversations/:id/send-document/:documentId')
  sendDocument(
    @Param('id') id: string,
    @Param('documentId') documentId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.sendDocumentPdf(id, documentId, user.id);
  }

  @UseGuards(JwtAuthGuard)
  @Get('messages/:messageId/media')
  async getMedia(@Param('messageId') messageId: string, @Res() res: Response) {
    const media = await this.service.getMessageMedia(messageId);
    res.setHeader('Content-Type', media.mimeType);
    res.sendFile(media.path);
  }
}
