import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsInt, IsOptional, IsUUID, Max, Min, IsString, MaxLength } from 'class-validator';

export class StartTrialDto {
  @ApiPropertyOptional({ description: 'Plan UUID; por defecto DEMO_15_DIAS' })
  @IsOptional()
  @IsUUID()
  planId?: string;

  @ApiPropertyOptional({ default: 15, minimum: 1, maximum: 365 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(365)
  dias?: number;

  @ApiPropertyOptional({ maxLength: 500, description: 'Motivo de la operación administrativa' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  motivo?: string;
}

export class ActivateSubscriptionDto {
  @ApiPropertyOptional({ description: 'Plan UUID; conserva el actual si se omite' })
  @IsOptional()
  @IsUUID()
  planId?: string;

  @ApiPropertyOptional({ description: 'Fecha de vencimiento del período contratado' })
  @IsOptional()
  @IsDateString()
  finPeriodo?: string;

  @ApiPropertyOptional({ maxLength: 500, description: 'Motivo de la operación administrativa' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  motivo?: string;
}

export class RenewSubscriptionDto {
  @ApiPropertyOptional({ description: 'Plan UUID; conserva el actual si se omite' })
  @IsOptional()
  @IsUUID()
  planId?: string;

  @ApiPropertyOptional({ description: 'Nueva fecha de vencimiento, obligatoriamente futura' })
  @IsDateString()
  finPeriodo!: string;

  @ApiPropertyOptional({ maxLength: 500, description: 'Motivo de la renovación comercial' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  motivo?: string;
}

export class SubscriptionReasonDto {
  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  motivo?: string;
}

