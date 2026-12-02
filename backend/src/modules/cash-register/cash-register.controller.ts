import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Response } from 'express';
import { AuthUser, CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CashRegisterService } from './cash-register.service';
import { CloseSessionDto, OpenSessionDto } from './dto/cash-register.dto';

@UseGuards(JwtAuthGuard)
@Controller('cash-register')
export class CashRegisterController {
  constructor(private readonly service: CashRegisterService) {}

  @Get('registers')
  listRegisters() {
    return this.service.listRegisters();
  }

  @Get('sessions')
  listSessions() {
    return this.service.listSessions();
  }

  @Get('sessions/active')
  getActive(@CurrentUser() user: AuthUser) {
    return this.service.getActiveSessionWithTotals(user.id);
  }

  @Post('sessions/open')
  open(@Body() dto: OpenSessionDto, @CurrentUser() user: AuthUser) {
    return this.service.openSession(dto, user.id);
  }

  @Post('sessions/:id/close')
  close(
    @Param('id') id: string,
    @Body() dto: CloseSessionDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.closeSession(id, dto, user.id);
  }

  @Get('sessions/:id/pdf')
  async downloadPdf(@Param('id') id: string, @Res() res: Response) {
    const buffer = await this.service.generateSessionPdf(id);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="cierre_caja_${id.slice(0, 8)}.pdf"`,
    });
    res.send(buffer);
  }
}
