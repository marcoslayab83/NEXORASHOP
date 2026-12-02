import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';

export class CreateFaqCategoryDto {
  @IsString()
  name: string;

  @IsOptional()
  @IsString()
  description?: string;
}

export class CreateFaqEntryDto {
  @IsUUID()
  categoryId: string;

  @IsString()
  title: string;

  @IsArray()
  @IsString({ each: true })
  triggerKeywords: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  sampleQuestions?: string[];

  @IsString()
  responseTemplate: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.1)
  @Max(1)
  confidenceThreshold?: number;

  @IsOptional()
  @IsBoolean()
  allowAutoReply?: boolean;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsUUID()
  createdFromMessageId?: string;
}

export class UpdateFaqEntryDto {
  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @IsOptional()
  @IsString()
  title?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  triggerKeywords?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  sampleQuestions?: string[];

  @IsOptional()
  @IsString()
  responseTemplate?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.1)
  @Max(1)
  confidenceThreshold?: number;

  @IsOptional()
  @IsBoolean()
  allowAutoReply?: boolean;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
