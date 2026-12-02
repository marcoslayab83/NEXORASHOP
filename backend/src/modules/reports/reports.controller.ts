import { Body, Controller, Get, Post, Query, Res, UseGuards } from '@nestjs/common';
import { Response } from 'express';
import { AuthUser, CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ReportsService } from './reports.service';

@UseGuards(JwtAuthGuard)
@Controller('reports')
export class ReportsController {
  constructor(private readonly service: ReportsService) {}

  private parsePeriod(year?: string, month?: string) {
    const now = new Date();
    return {
      year: year ? Number(year) : now.getFullYear(),
      month: month ? Number(month) : now.getMonth() + 1,
    };
  }

  @Get('seniat-sales-book')
  getSeniatBook(@Query('year') year?: string, @Query('month') month?: string) {
    const p = this.parsePeriod(year, month);
    return this.service.getSeniatSalesBook(p.year, p.month);
  }

  @Get('seniat-sales-book/excel')
  async exportExcel(
    @Res() res: Response,
    @Query('year') year?: string,
    @Query('month') month?: string,
  ) {
    const p = this.parsePeriod(year, month);
    const buffer = await this.service.exportSeniatExcel(p.year, p.month);
    res.set({
      'Content-Type':
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="libro_ventas_seniat_${p.year}_${p.month}.xlsx"`,
    });
    res.send(buffer);
  }

  @Get('seniat-sales-book/pdf')
  async exportPdf(
    @Res() res: Response,
    @Query('year') year?: string,
    @Query('month') month?: string,
  ) {
    const p = this.parsePeriod(year, month);
    const buffer = await this.service.exportSeniatPdf(p.year, p.month);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="libro_ventas_seniat_${p.year}_${p.month}.pdf"`,
    });
    res.send(buffer);
  }

  @Get('income-statement')
  getIncomeStatement(@Query('year') year?: string, @Query('month') month?: string) {
    const p = this.parsePeriod(year, month);
    return this.service.getIncomeStatement(p.year, p.month);
  }

  @Post('expenses')
  createExpense(
    @Body()
    body: {
      description: string;
      category: string;
      amountUsd: number;
      expenseDate?: string;
    },
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.createExpense(body, user.id);
  }
}
