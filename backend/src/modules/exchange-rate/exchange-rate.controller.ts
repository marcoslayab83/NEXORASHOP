import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { AuthUser, CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CreateExchangeRateDto } from './dto/create-exchange-rate.dto';
import { ExchangeRateService } from './exchange-rate.service';

@UseGuards(JwtAuthGuard)
@Controller('exchange-rate')
export class ExchangeRateController {
  constructor(private readonly service: ExchangeRateService) {}

  @Get('active')
  getActive() {
    return this.service.getActiveRate();
  }

  @Get('history')
  getHistory() {
    return this.service.getHistory();
  }

  @Post()
  create(@Body() dto: CreateExchangeRateDto, @CurrentUser() user: AuthUser) {
    return this.service.setDailyRate(dto, user.id);
  }
}
