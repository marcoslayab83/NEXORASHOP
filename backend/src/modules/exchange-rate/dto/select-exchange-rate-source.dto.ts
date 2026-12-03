import { IsIn } from 'class-validator';

export const AUTO_RATE_SOURCES = ['BCV', 'PARALELO', 'EUR_BCV'] as const;
export type AutoRateSource = (typeof AUTO_RATE_SOURCES)[number];

export class SelectExchangeRateSourceDto {
  @IsIn(AUTO_RATE_SOURCES)
  source: AutoRateSource;
}
