import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { AuthUser, CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CreateExchangeRateDto } from './dto/create-exchange-rate.dto';
import { SelectExchangeRateSourceDto } from './dto/select-exchange-rate-source.dto';
import { ExchangeRateService } from './exchange-rate.service';

@UseGuards(JwtAuthGuard)
@Controller('exchange-rate')
export class ExchangeRateController {
  constructor(private readonly service: ExchangeRateService) {}

  @Get('active')
  getActive() {
    return this.service.getActiveRate();
  }

  @Get('sources')
  getSources() {
    return this.service.getSourcesOverview();
  }

  @Get('history')
  getHistory() {
    return this.service.getHistory();
  }

  @Post()
  create(@Body() dto: CreateExchangeRateDto, @CurrentUser() user: AuthUser) {
    return this.service.setDailyRate(dto, user.id);
  }

  @Post('sync')
  sync(@CurrentUser() user: AuthUser) {
    return this.service.syncExternalRates(user.id);
  }

  @Post('select-source')
  selectSource(
    @Body() dto: SelectExchangeRateSourceDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.selectSource(dto.source, user.id);
  }
}
