import { Currency, DocumentType, PaymentMethod } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Min,
  ValidateNested,
} from 'class-validator';

export class DocumentItemInputDto {
  @IsUUID()
  productId: string;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  quantity: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  unitPriceUsd?: number;
}

export class DocumentPaymentInputDto {
  @IsEnum(PaymentMethod)
  paymentMethod: PaymentMethod;

  @IsEnum(Currency)
  currency: Currency;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  amount: number;

  @IsOptional()
  @IsBoolean()
  isForeignCurrency?: boolean;

  @IsOptional()
  @IsString()
  referenceNumber?: string;
}

export class CreateCommercialDocumentDto {
  @IsEnum([DocumentType.FAC, DocumentType.NE])
  documentType: 'FAC' | 'NE';

  @IsUUID()
  customerId: string;

  @IsOptional()
  @IsUUID()
  quoteId?: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsString()
  retentionNumber?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  retainedTaxBs?: number;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => DocumentItemInputDto)
  items: DocumentItemInputDto[];

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => DocumentPaymentInputDto)
  payments: DocumentPaymentInputDto[];
}
