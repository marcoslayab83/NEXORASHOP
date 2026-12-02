import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { DocumentType } from '@prisma/client';
import { AuthUser, CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CreateCreditNoteDto } from './dto/create-credit-note.dto';
import { CreateCommercialDocumentDto } from './dto/create-document.dto';
import { PosService } from './pos.service';

@UseGuards(JwtAuthGuard)
@Controller('pos')
export class PosController {
  constructor(private readonly service: PosService) {}

  @Get('documents')
  listDocuments(
    @Query('type') type?: DocumentType,
    @Query('limit') limit?: string,
  ) {
    return this.service.listDocuments({
      documentType: type,
      limit: limit ? Number(limit) : 50,
    });
  }

  @Get('documents/:id')
  getDocument(@Param('id') id: string) {
    return this.service.findById(id);
  }

  @Post('documents')
  issueDocument(
    @Body() dto: CreateCommercialDocumentDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.issueDocument(dto, user.id);
  }

  @Post('credit-notes')
  issueCreditNote(
    @Body() dto: CreateCreditNoteDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.issueCreditNote(dto, user.id);
  }
}
